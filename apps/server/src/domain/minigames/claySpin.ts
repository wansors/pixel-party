import {
  CLAY,
  CLAY_MODELS,
  CLAY_OPS,
  type ClayCmd,
  type ClayOp,
  type ClaySpinInput,
  type ClaySpinSnapshot,
  clayTarget,
  type WheelBody,
  type WheelView,
  wheelClone,
  wheelNewBody,
  wheelRun,
} from '@pp/shared'
import type { Random } from '../ports/Random'
import type { MiniGame, MiniGameInitCtx, NormalizedResult, PlayerId } from './MiniGame'

const DEFAULT_DURATION_MS = 60_000

interface Board {
  body: WheelBody
  // Commands not yet judged (round ms, ascending, all ≥ body.t).
  cmds: ClayCmd[]
  ack: number
  gone: boolean
}

export interface ClaySpinState {
  players: PlayerId[]
  model: number
  target: readonly number[]
  boards: Map<PlayerId, Board>
  startedAt: number
  endsAt: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

// The model for a round: any of them, seeded.
export const pickModel = (random: Random): number =>
  Math.min(CLAY_MODELS.length - 1, Math.floor(random.next() * CLAY_MODELS.length))

// Clay Spin (D61): a real-time FFA potter's wheel. Everyone throws a pot on their own wheel and tries
// to match the same seeded model: the pedal sets the wheel's speed, the hand moves up and down the
// piece and presses in or out. Handling it badly (pressing with the wheel too slow, spinning too fast,
// walls too thin, a rim overhanging) strains the clay until it collapses and a fresh lump lands. The
// wheel rules live in @pp/shared (fixed steps, integer state); commands carry the moment they were
// pressed and the server judges CLAY.judgeMs behind real time, so the client predicts its own wheel
// exactly. FIRE locks a piece in; the round ends when every piece is fired or at the bell. The best
// match wins; fewer collapsed pieces break ties.
export class ClaySpin implements MiniGame<ClaySpinState, ClaySpinInput> {
  readonly id = 'clay-spin'
  readonly format = 'ffa' as const

  init(ctx: MiniGameInitCtx): ClaySpinState {
    const durationMs =
      typeof ctx.config?.durationMs === 'number' ? ctx.config.durationMs : DEFAULT_DURATION_MS
    const model = pickModel(ctx.random)
    const target = clayTarget(model)
    return {
      players: [...ctx.players],
      model,
      target,
      boards: new Map(
        ctx.players.map((id) => [
          id,
          { body: wheelNewBody(target), cmds: [], ack: 0, gone: false },
        ]),
      ),
      startedAt: ctx.now,
      endsAt: ctx.now + durationMs,
    }
  }

  // Round ms at server time `now` (capped at the bell).
  private roundTime(state: ClaySpinState, now: number): number {
    return Math.min(now, state.endsAt) - state.startedAt
  }

  onInput(
    state: ClaySpinState,
    playerId: PlayerId,
    input: ClaySpinInput,
    now: number,
  ): ClaySpinState {
    if (input?.kind !== 'clay') return state
    const board = state.boards.get(playerId)
    if (!board || board.gone) return state
    if (Number.isInteger(input.seq) && (input.seq as number) > board.ack)
      board.ack = input.seq as number
    const op = CLAY_OPS.find((o) => o === input.op) as ClayOp | undefined
    if (!op) return state
    const live = this.roundTime(state, now)
    if (live < CLAY.startDelayMs || now >= state.endsAt) return state
    const cmd: ClayCmd = { at: 0, op }
    if (op === 'ctl') {
      for (const key of ['pedal', 'aim', 'push'] as const) {
        const v = input[key]
        if (typeof v === 'number' && Number.isFinite(v)) cmd[key] = v
      }
      if (cmd.pedal === undefined && cmd.aim === undefined && cmd.push === undefined) return state
    }
    // When it was pressed: never in the future, never before what's already judged.
    const asked = typeof input.at === 'number' && Number.isFinite(input.at) ? input.at : live
    cmd.at = Math.round(clamp(asked, Math.max(board.body.t, CLAY.startDelayMs), live))
    board.cmds.push(cmd)
    // Stable: commands pressed at the same moment keep their order.
    board.cmds.sort((a, b) => a.at - b.at)
    return state
  }

  tick(state: ClaySpinState, _dt: number, now: number): ClaySpinState {
    // Judged CLAY.judgeMs behind real time, except at the bell (nothing more can arrive).
    const live = this.roundTime(state, now)
    const until = Math.floor(now >= state.endsAt ? live : live - CLAY.judgeMs)
    for (const board of state.boards.values()) {
      if (board.gone || until < board.body.t + CLAY.stepMs) continue
      wheelRun(board.body, until, board.cmds, state.target)
      board.cmds = board.cmds.filter((c) => c.at >= board.body.t)
    }
    return state
  }

  // A player who left: their wheel stops where it is and the piece keeps its match.
  leave(state: ClaySpinState, playerId: PlayerId, _now: number): ClaySpinState {
    const board = state.boards.get(playerId)
    if (board) {
      board.gone = true
      board.cmds = []
    }
    return state
  }

  // At the bell, or once every piece is fired (or its potter gone) — judged, not just asked for.
  isFinished(state: ClaySpinState, now: number): boolean {
    if (now >= state.endsAt) return true
    for (const board of state.boards.values()) if (!board.gone && !board.body.done) return false
    return true
  }

  private cmp(state: ClaySpinState, a: PlayerId, b: PlayerId): number {
    const wa = state.boards.get(a)?.body
    const wb = state.boards.get(b)?.body
    if (!wa || !wb) return 0
    return wb.match - wa.match || wa.wrecks - wb.wrecks
  }

  getResult(state: ClaySpinState): NormalizedResult {
    const sorted = [...state.players].sort((a, b) => this.cmp(state, a, b))
    const ranks: Record<PlayerId, number> = {}
    let rank = 0
    sorted.forEach((id, idx) => {
      if (idx > 0 && this.cmp(state, sorted[idx - 1] as PlayerId, id) !== 0) rank = idx
      ranks[id] = rank
    })
    const stats: Record<PlayerId, string> = {}
    for (const id of state.players) {
      const body = state.boards.get(id)?.body
      const pct = Math.floor((body?.match ?? 0) / 10)
      const wrecks = body?.wrecks ?? 0
      stats[id] = wrecks > 0 ? `${pct}% · ${wrecks} broken` : `${pct}%`
    }
    return { placements: sorted, ranks, stats }
  }

  snapshot(state: ClaySpinState, now: number): ClaySpinSnapshot {
    const boards: Record<PlayerId, WheelView> = {}
    for (const id of state.players) {
      const board = state.boards.get(id) as Board
      boards[id] = {
        body: wheelClone(board.body),
        cmds: board.cmds.map((c) => ({ ...c })),
        ack: board.ack,
      }
    }
    return {
      model: state.model,
      boards,
      t: Math.min(now, state.endsAt) - state.startedAt,
      remainingMs: Math.max(0, state.endsAt - now),
    }
  }
}
