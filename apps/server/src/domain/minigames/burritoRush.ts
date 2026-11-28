import {
  AVATARS,
  BURRITO,
  type BurritoOrder,
  type BurritoRushInput,
  type BurritoRushSnapshot,
  KITCHEN_OPS,
  type KitchenBody,
  type KitchenCmd,
  type KitchenOp,
  type KitchenView,
  kitchenClone,
  kitchenNewBody,
  kitchenRun,
  rampEase,
} from '@pp/shared'
import type { Random } from '../ports/Random'
import type { MiniGame, MiniGameInitCtx, NormalizedResult, PlayerId } from './MiniGame'

const DEFAULT_DURATION_MS = 75_000
// The first customer walks up this long after GO; nobody new comes in the last few seconds.
const FIRST_MS = 500
const LAST_MS = 5000
// The queue's pace over the round (D40): the gap between customers and their patience shrink, the
// toppings they want grow (between half of this and this many).
const GAP_MS: readonly [number, number] = [3600, 1400]
const PATIENCE_MS: readonly [number, number] = [18_000, 10_000]
const MAX_TOPPINGS: readonly [number, number] = [1, 3]

// The seeded queue for a round of `durationMs`: the same customers, wanting the same burritos, in the
// same order for everyone. `at` is the earliest each walks up; a full counter keeps them in line.
export function buildOrders(durationMs: number, random: Random): BurritoOrder[] {
  const out: BurritoOrder[] = []
  for (let at = BURRITO.startDelayMs + FIRST_MS; at <= durationMs - LAST_MS; ) {
    const p = Math.min(1, (at - BURRITO.startDelayMs) / (durationMs - BURRITO.startDelayMs))
    const most = Math.round(rampEase(MAX_TOPPINGS[0], MAX_TOPPINGS[1], p))
    // Between half the most and the most, all different.
    const least = Math.floor(most / 2)
    const count = least + Math.floor(random.next() * (most - least + 1))
    const pool = Array.from({ length: BURRITO.toppings }, (_, i) => i)
    let toppings = 0
    for (let n = 0; n < count; n++) {
      const pick = pool.splice(Math.floor(random.next() * pool.length), 1)[0] as number
      toppings |= 1 << pick
    }
    out.push({
      at: Math.round(at),
      filling: Math.floor(random.next() * BURRITO.fillings),
      toppings,
      patience: Math.round(
        rampEase(PATIENCE_MS[0], PATIENCE_MS[1], p) * (0.9 + random.next() * 0.2),
      ),
      look: Math.floor(random.next() * AVATARS.length * 4),
    })
    at += rampEase(GAP_MS[0], GAP_MS[1], p) * (0.8 + random.next() * 0.4)
  }
  return out
}

interface Board {
  body: KitchenBody
  // Commands not yet judged (round ms, ascending, all ≥ body.t).
  cmds: KitchenCmd[]
  ack: number
  gone: boolean
}

export interface BurritoRushState {
  players: PlayerId[]
  orders: BurritoOrder[]
  boards: Map<PlayerId, Board>
  startedAt: number
  endsAt: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

// Burrito Rush (D58): a real-time FFA cooking rush. Everyone runs their own kitchen against the same
// seeded queue of customers: grill the filling (without burning it), add the toppings, serve the
// burrito to the order it matches — fast, for a speed bonus. Burnt fillings, wrong burritos and
// customers who walk out cost points. The kitchen rules live in @pp/shared (whole milliseconds, no
// floating time steps); commands carry the moment they were pressed and the server judges
// BURRITO.judgeMs behind real time, so the client predicts its own kitchen exactly. Highest score
// wins; fewer burnt, wrong and missed break ties.
export class BurritoRush implements MiniGame<BurritoRushState, BurritoRushInput> {
  readonly id = 'burrito-rush'
  readonly format = 'ffa' as const

  init(ctx: MiniGameInitCtx): BurritoRushState {
    const durationMs =
      typeof ctx.config?.durationMs === 'number' ? ctx.config.durationMs : DEFAULT_DURATION_MS
    const orders = buildOrders(durationMs, ctx.random)
    return {
      players: [...ctx.players],
      orders,
      boards: new Map(
        ctx.players.map((id) => [
          id,
          { body: kitchenNewBody(orders.length), cmds: [], ack: 0, gone: false },
        ]),
      ),
      startedAt: ctx.now,
      endsAt: ctx.now + durationMs,
    }
  }

  // Round ms at server time `now` (capped at the bell).
  private roundTime(state: BurritoRushState, now: number): number {
    return Math.min(now, state.endsAt) - state.startedAt
  }

  onInput(
    state: BurritoRushState,
    playerId: PlayerId,
    input: BurritoRushInput,
    now: number,
  ): BurritoRushState {
    if (input?.kind !== 'cook') return state
    const board = state.boards.get(playerId)
    if (!board || board.gone) return state
    if (Number.isInteger(input.seq) && (input.seq as number) > board.ack)
      board.ack = input.seq as number
    const op = KITCHEN_OPS.find((o) => o === input.op) as KitchenOp | undefined
    if (!op) return state
    const needsArg = op === 'grill' || op === 'take' || op === 'top'
    if (needsArg && !Number.isInteger(input.arg)) return state
    const live = this.roundTime(state, now)
    if (live < BURRITO.startDelayMs || now >= state.endsAt) return state
    // When it was pressed: never in the future, never before what's already judged.
    const asked = typeof input.at === 'number' && Number.isFinite(input.at) ? input.at : live
    const at = Math.round(clamp(asked, Math.max(board.body.t, BURRITO.startDelayMs), live))
    board.cmds.push({ at, op, ...(needsArg ? { arg: input.arg as number } : {}) })
    // Stable: commands pressed at the same moment keep their order.
    board.cmds.sort((a, b) => a.at - b.at)
    return state
  }

  tick(state: BurritoRushState, _dt: number, now: number): BurritoRushState {
    // Judged BURRITO.judgeMs behind real time, except at the bell (nothing more can arrive).
    const live = this.roundTime(state, now)
    const until = Math.floor(now >= state.endsAt ? live : live - BURRITO.judgeMs)
    for (const board of state.boards.values()) {
      if (board.gone || until <= board.body.t) continue
      kitchenRun(board.body, until, board.cmds, state.orders)
      board.cmds = board.cmds.filter((c) => c.at >= board.body.t)
    }
    return state
  }

  // A player who left closes their kitchen: it stops where it is and keeps its score.
  leave(state: BurritoRushState, playerId: PlayerId, _now: number): BurritoRushState {
    const board = state.boards.get(playerId)
    if (board) {
      board.gone = true
      board.cmds = []
    }
    return state
  }

  isFinished(state: BurritoRushState, now: number): boolean {
    if (now >= state.endsAt) return true
    for (const board of state.boards.values()) if (!board.gone) return false
    return true
  }

  private cmp(state: BurritoRushState, a: PlayerId, b: PlayerId): number {
    const ka = state.boards.get(a)?.body
    const kb = state.boards.get(b)?.body
    if (!ka || !kb) return 0
    const slips = (k: KitchenBody): number => k.burnt + k.wrong + k.missed
    return kb.score - ka.score || slips(ka) - slips(kb)
  }

  getResult(state: BurritoRushState): NormalizedResult {
    const sorted = [...state.players].sort((a, b) => this.cmp(state, a, b))
    const ranks: Record<PlayerId, number> = {}
    let rank = 0
    sorted.forEach((id, idx) => {
      if (idx > 0 && this.cmp(state, sorted[idx - 1] as PlayerId, id) !== 0) rank = idx
      ranks[id] = rank
    })
    const stats: Record<PlayerId, string> = {}
    for (const id of state.players) stats[id] = `${state.boards.get(id)?.body.score ?? 0} pts`
    return { placements: sorted, ranks, stats }
  }

  snapshot(state: BurritoRushState, now: number): BurritoRushSnapshot {
    const boards: Record<PlayerId, KitchenView> = {}
    const progress: Record<PlayerId, number> = {}
    for (const id of state.players) {
      const board = state.boards.get(id) as Board
      boards[id] = {
        body: kitchenClone(board.body),
        cmds: board.cmds.map((c) => ({ ...c })),
        ack: board.ack,
      }
      progress[id] = board.body.score
    }
    return {
      orders: state.orders,
      boards,
      t: Math.min(now, state.endsAt) - state.startedAt,
      progress,
      remainingMs: Math.max(0, state.endsAt - now),
    }
  }
}
