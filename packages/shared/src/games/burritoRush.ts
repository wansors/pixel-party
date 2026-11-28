// Burrito Rush wire shapes and the kitchen rules shared by the server and the client's prediction (D58).
// A cooking rush: everyone runs their own kitchen against the same seeded queue of customers. Each
// order wants a filling (chicken, beef or veggies) and a few toppings (rice, beans, cheese, salsa). Put
// fillings on the griddle — each cooks in its own time and burns not long after — take them off when
// they're done, add the toppings to the tortilla and serve. A burrito goes to the oldest open order it
// matches; the sooner, the more it's worth. Burnt fillings, wrong burritos and customers who give up
// waiting cost points. Orders come faster and want more toppings as the round goes on (D40).
//
// The queue is the same for everyone, but each kitchen's counter holds BURRITO.rail customers at most:
// the next one in line walks up at their seeded time or as soon as there's room, whichever is later —
// so a quicker cook gets more customers. Their patience starts when they reach the counter.
//
// The kitchen only changes on a command or a moment in time (a customer walking up or out, a filling
// burning), all in whole milliseconds, so the server and the client compute the very same kitchen from the
// same commands. Commands carry the time they were pressed and the server judges BURRITO.judgeMs
// behind real time, so the client predicts its own kitchen exactly.

export const BURRITO = {
  startDelayMs: 1500,
  judgeMs: 150,
  // Griddle slots, fillings and toppings.
  slots: 3,
  fillings: 3,
  toppings: 4,
  // Per filling (chicken, beef, veggies): cooked this long after going on, burnt at `burnMs`.
  cookMs: [3600, 2700, 1800],
  burnMs: [6000, 4600, 3300],
  // Customers at the counter at most (the rest wait in line).
  rail: 4,
  points: { burrito: 5, topping: 1, speedMax: 3, burnt: -2, missed: -3, wrong: -2 },
} as const

export const FILLING_CHICKEN = 0
export const FILLING_BEEF = 1
export const FILLING_VEGGIE = 2

export const ORDER_OPEN = 0
export const ORDER_SERVED = 1
export const ORDER_MISSED = 2

export interface BurritoOrder {
  // Round ms the customer would walk up (later if the counter is full), what they want (a filling, a bitmask of toppings), how long they'll
  // wait, and their look (cosmetic: an index into the avatar set).
  at: number
  filling: number
  toppings: number
  patience: number
  look: number
}

export interface GrillItem {
  filling: number
  // Round ms it went on the griddle.
  at: number
  burnt: boolean
}

export interface KitchenBody {
  t: number
  griddle: (GrillItem | null)[]
  // The burrito on the board: its filling (-1 = none yet) and its toppings (bitmask).
  filling: number
  toppings: number
  // Per order: ORDER_OPEN / ORDER_SERVED / ORDER_MISSED, and the round ms the customer reached the
  // counter (-1 = still in line).
  orders: number[]
  arrived: number[]
  score: number
  served: number
  burnt: number
  missed: number
  wrong: number
  // The order last served (-1 = none) and what it earned (for the client's moments).
  lastServed: number
  lastPoints: number
}

export type KitchenOp = 'grill' | 'take' | 'top' | 'serve' | 'trash'
export const KITCHEN_OPS: readonly KitchenOp[] = ['grill', 'take', 'top', 'serve', 'trash']

export interface KitchenCmd {
  // Round ms it was pressed; what; and which filling / griddle slot / topping.
  at: number
  op: KitchenOp
  arg?: number
}

export function kitchenNewBody(orders: number, t: number = BURRITO.startDelayMs): KitchenBody {
  return {
    t,
    griddle: Array.from({ length: BURRITO.slots }, () => null),
    filling: -1,
    toppings: 0,
    orders: Array.from({ length: orders }, () => ORDER_OPEN),
    arrived: Array.from({ length: orders }, () => -1),
    score: 0,
    served: 0,
    burnt: 0,
    missed: 0,
    wrong: 0,
    lastServed: -1,
    lastPoints: 0,
  }
}

export const kitchenClone = (k: KitchenBody): KitchenBody => ({
  ...k,
  griddle: k.griddle.map((g) => (g ? { ...g } : null)),
  orders: [...k.orders],
  arrived: [...k.arrived],
})

// How far a griddle item is at round ms `t`: raw, cooked (ready to take off) or burnt.
export function grillState(item: GrillItem, t: number): 'raw' | 'cooked' | 'burnt' {
  if (item.burnt || t >= item.at + (BURRITO.burnMs[item.filling] ?? 0)) return 'burnt'
  return t >= item.at + (BURRITO.cookMs[item.filling] ?? 0) ? 'cooked' : 'raw'
}

// Whether an order is waiting at the counter at round ms `t`, and when its customer gives up.
export const orderDeadline = (k: KitchenBody, o: BurritoOrder, i: number): number =>
  (k.arrived[i] ?? -1) < 0 ? Number.POSITIVE_INFINITY : (k.arrived[i] as number) + o.patience

export const orderOpen = (k: KitchenBody, o: BurritoOrder, i: number, t: number): boolean =>
  k.orders[i] === ORDER_OPEN &&
  (k.arrived[i] ?? -1) >= 0 &&
  (k.arrived[i] as number) <= t &&
  t < orderDeadline(k, o, i)

// Customers at the counter now (arrived, not yet served or gone).
const atCounter = (k: KitchenBody): number =>
  k.orders.reduce((n, s, i) => n + (s === ORDER_OPEN && (k.arrived[i] ?? -1) >= 0 ? 1 : 0), 0)

export const toppingCount = (mask: number): number =>
  (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1)

const add = (k: KitchenBody, pts: number): void => {
  k.score = Math.max(0, k.score + pts)
}

const isIndex = (v: unknown, n: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n

// Carries the kitchen's clock to `t`, one moment at a time in the order they happen: a filling burns,
// a customer gives up, the next one in line reaches the counter.
function advance(k: KitchenBody, t: number, orders: readonly BurritoOrder[]): void {
  for (;;) {
    let when = Number.POSITIVE_INFINITY
    let kind = -1
    let index = -1
    const consider = (at: number, kd: number, i: number): void => {
      if (at > t) return
      if (at < when || (at === when && (kd < kind || (kd === kind && i < index)))) {
        when = at
        kind = kd
        index = i
      }
    }
    k.griddle.forEach((item, s) => {
      if (item && !item.burnt) consider(item.at + (BURRITO.burnMs[item.filling] ?? 0), 0, s)
    })
    orders.forEach((o, i) => {
      if (k.orders[i] === ORDER_OPEN) consider(orderDeadline(k, o, i), 1, i)
    })
    const next = k.arrived.indexOf(-1)
    const o = orders[next]
    if (o && atCounter(k) < BURRITO.rail) consider(Math.max(o.at, k.t), 2, next)
    if (kind < 0) break
    k.t = Math.max(k.t, when)
    if (kind === 0) {
      const item = k.griddle[index]
      if (!item) continue
      item.burnt = true
      k.burnt += 1
      add(k, BURRITO.points.burnt)
    } else if (kind === 1) {
      k.orders[index] = ORDER_MISSED
      k.missed += 1
      add(k, BURRITO.points.missed)
    } else k.arrived[index] = k.t
  }
  if (t > k.t) k.t = t
}

// One command, at the kitchen's current time.
export function kitchenApply(
  k: KitchenBody,
  cmd: KitchenCmd,
  orders: readonly BurritoOrder[],
): void {
  const t = k.t
  switch (cmd.op) {
    case 'grill': {
      if (!isIndex(cmd.arg, BURRITO.fillings)) return
      const slot = k.griddle.indexOf(null)
      if (slot < 0) return
      k.griddle[slot] = { filling: cmd.arg, at: t, burnt: false }
      return
    }
    case 'take': {
      if (!isIndex(cmd.arg, BURRITO.slots)) return
      const item = k.griddle[cmd.arg]
      if (!item) return
      const state = grillState(item, t)
      // A burnt one is scraped into the bin; a raw one stays; a cooked one goes in the tortilla.
      if (state === 'burnt') k.griddle[cmd.arg] = null
      else if (state === 'cooked' && k.filling < 0) {
        k.filling = item.filling
        k.griddle[cmd.arg] = null
      }
      return
    }
    case 'top':
      if (isIndex(cmd.arg, BURRITO.toppings)) k.toppings |= 1 << cmd.arg
      return
    case 'serve': {
      if (k.filling < 0) return
      const i = orders.findIndex(
        (o, j) => orderOpen(k, o, j, t) && o.filling === k.filling && o.toppings === k.toppings,
      )
      const o = orders[i]
      if (o) {
        const pts =
          BURRITO.points.burrito +
          BURRITO.points.topping * toppingCount(o.toppings) +
          Math.floor((BURRITO.points.speedMax * (orderDeadline(k, o, i) - t)) / o.patience)
        k.orders[i] = ORDER_SERVED
        k.served += 1
        k.lastServed = i
        k.lastPoints = pts
        add(k, pts)
      } else {
        k.wrong += 1
        add(k, BURRITO.points.wrong)
      }
      k.filling = -1
      k.toppings = 0
      return
    }
    case 'trash':
      k.filling = -1
      k.toppings = 0
      return
  }
}

// Carries a kitchen forward to `until` (round ms), taking the commands (ascending) pressed before it at
// their times.
export function kitchenRun(
  k: KitchenBody,
  until: number,
  cmds: readonly KitchenCmd[],
  orders: readonly BurritoOrder[],
): void {
  for (const cmd of cmds) {
    if (cmd.at < k.t) continue
    if (cmd.at >= until) break
    advance(k, cmd.at, orders)
    kitchenApply(k, cmd, orders)
  }
  advance(k, until, orders)
}

export interface KitchenView {
  // Judged kitchen at body.t...
  body: KitchenBody
  // ...and the commands already pressed after it.
  cmds: KitchenCmd[]
  // The last input `seq` the server has taken (0 = none).
  ack: number
}

export interface BurritoRushSnapshot {
  // The seeded queue of customers, the same for everyone.
  orders: BurritoOrder[]
  boards: Record<string, KitchenView>
  // Round time (ms since the round started — GO is at BURRITO.startDelayMs) at this snapshot.
  t: number
  // playerId -> score, for the live standings.
  progress: Record<string, number>
  remainingMs: number
}

// One kitchen command: put filling `arg` on the griddle, take slot `arg` off it, add topping `arg`,
// serve, or bin the burrito on the board. `at` = when it was pressed.
export interface BurritoRushInput {
  kind: 'cook'
  op?: string
  arg?: number
  at?: number
  seq?: number
}
