import { describe, expect, test } from 'bun:test'
import {
  BURRITO,
  type BurritoOrder,
  type BurritoRushSnapshot,
  FILLING_BEEF,
  FILLING_CHICKEN,
  FILLING_VEGGIE,
  grillState,
  type KitchenCmd,
  kitchenNewBody,
  kitchenRun,
  ORDER_MISSED,
  ORDER_OPEN,
  ORDER_SERVED,
  orderOpen,
} from '@pp/shared'
import { SeededRandom } from '../../infrastructure/driven/random/SeededRandom'
import { BurritoRush, type BurritoRushState, buildOrders } from './burritoRush'

const game = new BurritoRush()
const init = (players: string[], seed = 5): BurritoRushState =>
  game.init({
    players,
    seed,
    random: new SeededRandom(seed),
    now: 0,
    config: { durationMs: 75_000 },
  })
const nn = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) throw new Error('unexpected nullish')
  return x
}
const GO = BURRITO.startDelayMs
const [CHICKEN_COOK, BEEF_COOK, VEG_COOK] = BURRITO.cookMs
const [CHICKEN_BURN] = BURRITO.burnMs
const RICE = 0
const CHEESE = 2
const order = (at: number, filling: number, toppings = 0, patience = 20_000): BurritoOrder => ({
  at,
  filling,
  toppings,
  patience,
  look: 0,
})
const cmd = (at: number, op: KitchenCmd['op'], arg?: number): KitchenCmd => ({
  at,
  op,
  ...(arg !== undefined ? { arg } : {}),
})

describe('Burrito Rush kitchen (shared)', () => {
  test('a filling cooks, then burns — each at its own pace', () => {
    const item = { filling: FILLING_CHICKEN, at: 1000, burnt: false }
    expect(grillState(item, 1000 + CHICKEN_COOK - 1)).toBe('raw')
    expect(grillState(item, 1000 + CHICKEN_COOK)).toBe('cooked')
    expect(grillState(item, 1000 + CHICKEN_BURN)).toBe('burnt')
    expect(BURRITO.cookMs[FILLING_VEGGIE]).toBeLessThan(BURRITO.cookMs[FILLING_BEEF])
    expect(BURRITO.cookMs[FILLING_BEEF]).toBeLessThan(BURRITO.cookMs[FILLING_CHICKEN])
  })

  test('grill, take it off cooked, top it, serve it: points with a speed bonus', () => {
    const orders = [order(GO, FILLING_BEEF, (1 << RICE) | (1 << CHEESE))]
    const k = kitchenNewBody(orders.length)
    const t0 = GO + 100
    kitchenRun(
      k,
      t0 + BEEF_COOK + 500,
      [
        cmd(t0, 'grill', FILLING_BEEF),
        cmd(t0 + 50, 'top', RICE),
        cmd(t0 + 60, 'top', CHEESE),
        // Too early: still raw, stays on.
        cmd(t0 + 500, 'take', 0),
        cmd(t0 + BEEF_COOK, 'take', 0),
        cmd(t0 + BEEF_COOK + 100, 'serve'),
      ],
      orders,
    )
    expect(k.orders).toEqual([ORDER_SERVED])
    expect(k.griddle).toEqual([null, null, null])
    expect([k.filling, k.toppings]).toEqual([-1, 0])
    const waited = t0 + BEEF_COOK + 100 - GO
    const bonus = Math.floor((BURRITO.points.speedMax * (20_000 - waited)) / 20_000)
    const pts = BURRITO.points.burrito + 2 * BURRITO.points.topping + bonus
    expect([k.score, k.served, k.lastServed, k.lastPoints]).toEqual([pts, 1, 0, pts])
  })

  test('the griddle has three slots; the board takes one filling at a time', () => {
    const k = kitchenNewBody(0)
    kitchenRun(
      k,
      GO + 100,
      [0, 1, 2, 3].map((i) => cmd(GO + i, 'grill', FILLING_VEGGIE)),
      [],
    )
    expect(k.griddle.map((g) => g?.at)).toEqual([GO, GO + 1, GO + 2])
    kitchenRun(
      k,
      GO + VEG_COOK + 100,
      [cmd(GO + VEG_COOK + 10, 'take', 0), cmd(GO + VEG_COOK + 20, 'take', 1)],
      [],
    )
    expect(k.filling).toBe(FILLING_VEGGIE)
    expect(k.griddle.map((g) => g !== null)).toEqual([false, true, true])
  })

  test('a filling left on burns (once), and is scraped off', () => {
    const k = kitchenNewBody(0)
    kitchenRun(k, GO + CHICKEN_BURN + 2000, [cmd(GO, 'grill', FILLING_CHICKEN)], [])
    expect(nn(k.griddle[0]).burnt).toBe(true)
    expect(k.burnt).toBe(1)
    // The score never drops below 0.
    expect(k.score).toBe(0)
    kitchenRun(k, GO + CHICKEN_BURN + 3000, [cmd(GO + CHICKEN_BURN + 2500, 'take', 0)], [])
    expect(k.griddle[0]).toBeNull()
    expect(k.filling).toBe(-1)
    expect(k.burnt).toBe(1)
  })

  test('a wrong burrito costs points and is lost; the order stays open', () => {
    const orders = [order(GO, FILLING_VEGGIE, 1 << CHEESE)]
    const k = kitchenNewBody(orders.length)
    k.score = 10
    const t = GO + 100
    kitchenRun(
      k,
      t + VEG_COOK + 200,
      [
        cmd(t, 'grill', FILLING_VEGGIE),
        cmd(t + VEG_COOK, 'take', 0),
        cmd(t + VEG_COOK + 1, 'serve'),
      ],
      orders,
    )
    expect([k.score, k.wrong, k.served]).toEqual([10 + BURRITO.points.wrong, 1, 0])
    expect(k.orders).toEqual([ORDER_OPEN])
    expect(k.filling).toBe(-1)
  })

  test('the bin empties the board; serving an empty tortilla does nothing', () => {
    const k = kitchenNewBody(0)
    kitchenRun(k, GO + 100, [cmd(GO, 'top', RICE), cmd(GO + 1, 'serve'), cmd(GO + 2, 'trash')], [])
    expect([k.toppings, k.wrong]).toEqual([0, 0])
  })

  test('a burrito goes to the oldest open order it matches', () => {
    const orders = [order(GO, FILLING_BEEF, 1), order(GO, FILLING_BEEF), order(GO, FILLING_BEEF)]
    const k = kitchenNewBody(orders.length)
    kitchenRun(
      k,
      GO + BEEF_COOK + 100,
      [
        cmd(GO, 'grill', FILLING_BEEF),
        cmd(GO + BEEF_COOK, 'take', 0),
        cmd(GO + BEEF_COOK + 1, 'serve'),
      ],
      orders,
    )
    expect(k.orders).toEqual([ORDER_OPEN, ORDER_SERVED, ORDER_OPEN])
  })

  test('customers give up after their patience; the counter holds four, the rest wait in line', () => {
    const orders = Array.from({ length: 6 }, (_, i) => order(GO + i * 10, i % 3, 0, 5000))
    const k = kitchenNewBody(orders.length)
    kitchenRun(k, GO + 1000, [], orders)
    expect(k.arrived).toEqual([GO, GO + 10, GO + 20, GO + 30, -1, -1])
    expect(orderOpen(k, nn(orders[0]), 0, GO + 1000)).toBe(true)
    expect(orderOpen(k, nn(orders[4]), 4, GO + 1000)).toBe(false)
    // Serving one makes room: the next walks up at once.
    k.filling = FILLING_CHICKEN
    kitchenRun(k, GO + 2001, [cmd(GO + 2000, 'serve')], orders)
    expect(k.orders[0]).toBe(ORDER_SERVED)
    expect(k.arrived[4]).toBe(GO + 2000)
    // The rest walk out after 5 s at the counter, and the last one walks up as room frees.
    kitchenRun(k, GO + 20_000, [], orders)
    expect(k.orders).toEqual([
      ORDER_SERVED,
      ORDER_MISSED,
      ORDER_MISSED,
      ORDER_MISSED,
      ORDER_MISSED,
      ORDER_MISSED,
    ])
    expect(k.arrived[5]).toBe(GO + 10 + 5000)
    expect(k.missed).toBe(5)
  })
})

describe('Burrito Rush', () => {
  test('the seeded queue: the same for everyone, faster and fussier as the round goes on', () => {
    const a = buildOrders(75_000, new SeededRandom(9))
    expect(buildOrders(75_000, new SeededRandom(9))).toEqual(a)
    expect(a.length).toBeGreaterThan(18)
    for (let i = 1; i < a.length; i++) expect(nn(a[i]).at).toBeGreaterThan(nn(a[i - 1]).at)
    expect(nn(a.at(-1)).at).toBeLessThanOrEqual(75_000 - 5000)
    const early = a.slice(0, 5)
    const late = a.slice(-5)
    const avg = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length
    const toppings = (o: BurritoOrder): number => o.toppings.toString(2).replace(/0/g, '').length
    expect(avg(late.map(toppings))).toBeGreaterThan(avg(early.map(toppings)))
    expect(avg(late.map((o) => o.patience))).toBeLessThan(avg(early.map((o) => o.patience)))
    expect(nn(a[4]).at - nn(a[0]).at).toBeGreaterThan(nn(a.at(-1)).at - nn(a.at(-5)).at)
    for (const o of a) {
      expect(o.toppings).toBeLessThan(1 << BURRITO.toppings)
      expect(o.filling).toBeLessThan(BURRITO.fillings)
    }
  })

  test('commands: before GO, unknown or without an argument are dropped; press time is clamped', () => {
    const s = init(['a'])
    const board = nn(s.boards.get('a'))
    game.onInput(s, 'a', { kind: 'cook', op: 'grill', arg: 0, at: 100 }, 1000)
    game.onInput(s, 'a', { kind: 'cook', op: 'fry', arg: 0 }, 2000)
    game.onInput(s, 'a', { kind: 'cook', op: 'grill' }, 2000)
    game.onInput(s, 'a', { kind: 'nope', op: 'serve' } as never, 2000)
    expect(board.cmds).toEqual([])
    game.onInput(s, 'a', { kind: 'cook', op: 'grill', arg: 1, at: 99_999, seq: 3 }, 2000)
    game.onInput(s, 'a', { kind: 'cook', op: 'serve', at: 0, seq: 4 }, 2100)
    expect(board.cmds).toEqual([
      { at: GO, op: 'serve' },
      { at: 2000, op: 'grill', arg: 1 },
    ])
    expect(board.ack).toBe(4)
  })

  test('judged behind real time, so a press that arrives late still lands when it was pressed', () => {
    const s = init(['a'])
    game.tick(s, 50, 2100)
    const board = nn(s.boards.get('a'))
    expect(board.body.t).toBe(2100 - BURRITO.judgeMs)
    game.onInput(s, 'a', { kind: 'cook', op: 'grill', arg: 2, at: 2000 }, 2120)
    game.tick(s, 50, 2300)
    expect(nn(board.body.griddle[0]).at).toBe(2000)
    expect(board.cmds).toEqual([])
  })

  test('ranking by score, then fewer burnt + wrong + missed; stats in points', () => {
    const s = init(['a', 'b', 'c'])
    Object.assign(nn(s.boards.get('a')).body, { score: 30, burnt: 3 })
    Object.assign(nn(s.boards.get('b')).body, { score: 30, burnt: 0, missed: 1 })
    Object.assign(nn(s.boards.get('c')).body, { score: 41 })
    const r = game.getResult(s)
    expect(r.placements).toEqual(['c', 'b', 'a'])
    expect(r.ranks).toEqual({ c: 0, b: 1, a: 2 })
    expect(r.stats).toEqual({ a: '30 pts', b: '30 pts', c: '41 pts' })
  })

  test('the round runs to the bell; a kitchen whose cook left stops', () => {
    const s = init(['a', 'b'])
    expect(game.isFinished(s, 74_999)).toBe(false)
    expect(game.isFinished(s, 75_000)).toBe(true)
    game.leave(s, 'a', 5000)
    game.onInput(s, 'a', { kind: 'cook', op: 'grill', arg: 0 }, 5100)
    expect(nn(s.boards.get('a')).cmds).toEqual([])
    expect(game.isFinished(s, 6000)).toBe(false)
    game.leave(s, 'b', 6000)
    expect(game.isFinished(s, 6000)).toBe(true)
  })

  test('the snapshot is a copy: the queue, each kitchen, the clock', () => {
    const s = init(['a', 'b'])
    game.onInput(s, 'a', { kind: 'cook', op: 'grill', arg: 0, seq: 1 }, 2000)
    game.tick(s, 50, 3000)
    const view: BurritoRushSnapshot = game.snapshot(s, 3000)
    expect(view.orders).toEqual(s.orders)
    expect(view.t).toBe(3000)
    expect(view.remainingMs).toBe(72_000)
    expect(view.progress).toEqual({ a: 0, b: 0 })
    const a = nn(view.boards.a)
    expect(a.ack).toBe(1)
    expect(nn(a.body.griddle[0]).filling).toBe(0)
    nn(a.body.griddle[0]).at = 0
    expect(nn(nn(s.boards.get('a')).body.griddle[0]).at).toBe(2000)
    expect(game.snapshot(s, 99_000)).toMatchObject({ t: 75_000, remainingMs: 0 })
  })
})
