import {
  type PixelPuttInput,
  type PixelPuttSnapshot,
  PUTT,
  PUTT_COURSES,
  type PuttBallView,
  type PuttCourse,
  type PuttShot,
  puttClamp,
  puttCourse,
  puttDistance,
  puttRoll,
  puttScore,
} from '@pp/shared'
import type { MiniGame, MiniGameInitCtx, NormalizedResult, PlayerId } from './MiniGame'

const DEFAULT_DURATION_MS = 90_000

interface Ball {
  // Where the ball rests once its last putt is over (the cup when sunk).
  x: number
  y: number
  strokes: number
  putts: number
  shot: PuttShot | null
  // The strokes before the latest putt (to re-score a putt the bell cuts short).
  before: number
  sunk: boolean
  out: boolean
  gone: boolean
}

export interface PixelPuttState {
  players: PlayerId[]
  course: PuttCourse
  balls: Map<PlayerId, Ball>
  startedAt: number
  endsAt: number
  // The bell has been rung on the putts still rolling.
  settled: boolean
}

// Round ms when a ball's latest putt stops rolling (0 before its first putt).
const restsAt = (ball: Ball): number => (ball.shot ? ball.shot.at + ball.shot.ms : 0)

// Pixel Putt (D57): real-time FFA mini golf. Everyone plays their own ball on the same seeded hole (no
// ball touches another): putt it round the walls, bumpers, slopes, mounds, sand and water into the cup
// in the fewest strokes. A splash costs a stroke and puts the ball back where it was struck; past the
// hole's stroke cap the ball is out (DNF). The physics lives in @pp/shared and is deterministic, so a
// putt's whole roll is known the moment it's struck: the server scores it at once and tells everyone
// when it was struck, the clients play it out. A ball the bell catches rolling stays where the bell
// finds it. Sunk balls rank by strokes (ties stay ties); the rest after them, nearest the cup first.
export class PixelPutt implements MiniGame<PixelPuttState, PixelPuttInput> {
  readonly id = 'pixel-putt'
  readonly format = 'ffa' as const

  init(ctx: MiniGameInitCtx): PixelPuttState {
    const durationMs =
      typeof ctx.config?.durationMs === 'number' ? ctx.config.durationMs : DEFAULT_DURATION_MS
    const course =
      typeof ctx.config?.course === 'string'
        ? puttCourse(ctx.config.course)
        : (PUTT_COURSES[Math.floor(ctx.random.next() * PUTT_COURSES.length)] as PuttCourse)
    return {
      players: [...ctx.players],
      course,
      balls: new Map(
        ctx.players.map((id) => [
          id,
          {
            x: course.tee[0],
            y: course.tee[1],
            strokes: 0,
            putts: 0,
            shot: null,
            before: 0,
            sunk: false,
            out: false,
            gone: false,
          },
        ]),
      ),
      startedAt: ctx.now,
      endsAt: ctx.now + durationMs,
      settled: false,
    }
  }

  onInput(
    state: PixelPuttState,
    playerId: PlayerId,
    input: PixelPuttInput,
    now: number,
  ): PixelPuttState {
    if (input?.kind !== 'putt' || now >= state.endsAt) return state
    const ball = state.balls.get(playerId)
    if (!ball || ball.gone || ball.sunk || ball.out) return state
    // Exactly the next putt (a resend or a stale one is dropped).
    if (input.n !== ball.putts + 1) return state
    if (typeof input.vx !== 'number' || typeof input.vy !== 'number') return state
    const v = puttClamp(input.vx, input.vy)
    if (!v) return state
    const t = now - state.startedAt
    const prevEnd = restsAt(ball)
    if (t < prevEnd - PUTT.restSlackMs) return state
    const roll = puttRoll(state.course, ball.x, ball.y, v[0], v[1])
    const res = puttScore(state.course, ball.strokes, [ball.x, ball.y], roll)
    ball.shot = {
      n: ball.putts + 1,
      fromX: ball.x,
      fromY: ball.y,
      vx: v[0],
      vy: v[1],
      at: Math.max(t, prevEnd),
      ms: roll.steps * PUTT.dtMs,
      end: roll.end,
    }
    ball.before = ball.strokes
    ball.putts += 1
    ball.strokes = res.strokes
    ball.x = res.x
    ball.y = res.y
    ball.sunk = res.sunk
    ball.out = res.out
    return state
  }

  tick(state: PixelPuttState, _dt: number, now: number): PixelPuttState {
    if (now >= state.endsAt && !state.settled) this.settle(state)
    return state
  }

  // The bell: a putt still rolling stops where the bell finds it — it counts as a stroke, but a drop
  // or a splash it hadn't reached yet never happens.
  private settle(state: PixelPuttState): void {
    state.settled = true
    const bell = state.endsAt - state.startedAt
    for (const ball of state.balls.values()) {
      const s = ball.shot
      if (!s || s.at + s.ms <= bell) continue
      const steps = Math.max(0, Math.floor((bell - s.at) / PUTT.dtMs))
      const roll = puttRoll(state.course, s.fromX, s.fromY, s.vx, s.vy, { maxSteps: steps })
      const res = puttScore(state.course, ball.before, [s.fromX, s.fromY], roll)
      s.ms = roll.steps * PUTT.dtMs
      s.end = roll.end
      ball.strokes = res.strokes
      ball.x = res.x
      ball.y = res.y
      ball.sunk = res.sunk
      ball.out = res.out
    }
  }

  // A player who left: their ball stays where it is, and the round no longer waits on it.
  leave(state: PixelPuttState, playerId: PlayerId, _now: number): PixelPuttState {
    const ball = state.balls.get(playerId)
    if (ball) ball.gone = true
    return state
  }

  // Over at the bell, or once every ball still in play has dropped or run out of strokes — and
  // stopped rolling, so the last drop is seen.
  isFinished(state: PixelPuttState, now: number): boolean {
    if (now >= state.endsAt) return true
    const t = now - state.startedAt
    for (const ball of state.balls.values()) {
      if (ball.gone) continue
      if (!(ball.sunk || ball.out) || t < restsAt(ball)) return false
    }
    return true
  }

  // Sunk first, by strokes; then the rest, nearest the cup (around the walls) first.
  private cmp(state: PixelPuttState, a: PlayerId, b: PlayerId): number {
    const ba = state.balls.get(a)
    const bb = state.balls.get(b)
    if (!ba || !bb) return 0
    if (ba.sunk !== bb.sunk) return ba.sunk ? -1 : 1
    if (ba.sunk) return ba.strokes - bb.strokes
    const da = puttDistance(state.course, ba.x, ba.y)
    const db = puttDistance(state.course, bb.x, bb.y)
    return da === db ? 0 : da < db ? -1 : 1
  }

  getResult(state: PixelPuttState): NormalizedResult {
    if (!state.settled && state.players.some((id) => this.rolling(state, id))) {
      // The engine asked early (no tick at the bell): nothing more is struck, so settle now.
      this.settle(state)
    }
    const sorted = [...state.players].sort((a, b) => this.cmp(state, a, b))
    const ranks: Record<PlayerId, number> = {}
    let rank = 0
    sorted.forEach((id, idx) => {
      if (idx > 0 && this.cmp(state, sorted[idx - 1] as PlayerId, id) !== 0) rank = idx
      ranks[id] = rank
    })
    const stats: Record<PlayerId, string> = {}
    for (const id of state.players) {
      const ball = state.balls.get(id)
      if (!ball) continue
      stats[id] = !ball.sunk
        ? 'DNF'
        : ball.strokes === 1
          ? 'hole in one!'
          : `${ball.strokes} strokes`
    }
    return { placements: sorted, ranks, stats }
  }

  // Whether a player's last putt rolls on past the bell.
  private rolling(state: PixelPuttState, id: PlayerId): boolean {
    const ball = state.balls.get(id)
    return !!ball && restsAt(ball) > state.endsAt - state.startedAt
  }

  snapshot(state: PixelPuttState, now: number): PixelPuttSnapshot {
    const balls: Record<PlayerId, PuttBallView> = {}
    for (const id of state.players) {
      const ball = state.balls.get(id) as Ball
      balls[id] = {
        x: ball.x,
        y: ball.y,
        strokes: ball.strokes,
        putts: ball.putts,
        shot: ball.shot ? { ...ball.shot } : null,
        sunk: ball.sunk,
        out: ball.out,
      }
    }
    return {
      course: state.course.id,
      balls,
      t: Math.min(now, state.endsAt) - state.startedAt,
      remainingMs: Math.max(0, state.endsAt - now),
    }
  }
}
