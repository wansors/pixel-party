import { describe, expect, test } from 'bun:test'
import {
  CLAY,
  CLAY_LUMP,
  CLAY_MODELS,
  type ClayCmd,
  type ClaySpinSnapshot,
  clayMatch,
  clayTarget,
  handFalloff,
  type WheelBody,
  wheelFaults,
  wheelNewBody,
  wheelRun,
} from '@pp/shared'
import { SeededRandom } from '../../infrastructure/driven/random/SeededRandom'
import { ClaySpin, type ClaySpinState, pickModel } from './claySpin'

const game = new ClaySpin()
const init = (players: string[], seed = 5): ClaySpinState =>
  game.init({
    players,
    seed,
    random: new SeededRandom(seed),
    now: 0,
    config: { durationMs: 60_000 },
  })
const nn = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) throw new Error('unexpected nullish')
  return x
}
const GO = CLAY.startDelayMs
const target = clayTarget(0)
const ctl = (at: number, fields: Omit<ClayCmd, 'at' | 'op'>): ClayCmd => ({
  at,
  op: 'ctl',
  ...fields,
})
const run = (cmds: ClayCmd[], until: number, body: WheelBody = wheelNewBody(target)): WheelBody => {
  wheelRun(body, until, cmds, target)
  return body
}
// The row under a hand height (aim) of `aim`.
const rowAt = (aim: number): number => Math.round((aim * (CLAY.rows - 1)) / 1000)

describe('Clay Spin wheel (shared)', () => {
  test('the models: smooth profiles through their points, never too thin or overhanging', () => {
    CLAY_MODELS.forEach((m, i) => {
      const t = clayTarget(i)
      expect(t).toHaveLength(CLAY.rows)
      expect(t[0]).toBe(m.points[0])
      expect(t[CLAY.rows - 1]).toBe(m.points[m.points.length - 1] as number)
      for (let r = 0; r < CLAY.rows; r++) {
        expect(t[r] as number).toBeGreaterThan(CLAY.thin)
        if (r > 0) expect((t[r] as number) - (t[r - 1] as number)).toBeLessThan(CLAY.overhang)
      }
      // A model that already is a model isn't faulty.
      const body = wheelNewBody(t)
      body.r = [...t]
      const f = wheelFaults(body)
      expect(f.thinRow).toBe(-1)
      expect(f.overRow).toBe(-1)
    })
  })

  test('match: the lump scores 0, the model 1000, halfway about 500', () => {
    expect(clayMatch(CLAY_LUMP, target)).toBe(0)
    expect(clayMatch(target, target)).toBe(1000)
    const half = target.map((t, i) => Math.round((t + (CLAY_LUMP[i] as number)) / 2))
    expect(Math.abs(clayMatch(half, target) - 500)).toBeLessThanOrEqual(5)
    // Further than the lump is still 0, never negative.
    expect(
      clayMatch(
        Array.from({ length: CLAY.rows }, () => CLAY.full),
        target,
      ),
    ).toBe(0)
  })

  test('the wheel speeds up toward the pedal; the hand travels toward its aim', () => {
    const b = run([ctl(GO, { pedal: 600, aim: 1000 })], GO + 10 * CLAY.stepMs)
    expect(b.speed).toBe(10 * CLAY.accel)
    expect(b.hand).toBe(500 + 10 * CLAY.handRate)
    run([], GO + 2000, b)
    expect(b.speed).toBe(600)
    expect(b.hand).toBe(1000)
    expect(b.t).toBe(GO + 2000)
  })

  test('pressing in on a turning wheel narrows the rows under the hand, pulling out widens them', () => {
    const aim = 500
    const row = rowAt(aim)
    const b = run(
      [ctl(GO, { pedal: 600, aim }), ctl(GO + 1000, { push: -1 }), ctl(GO + 1600, { push: 0 })],
      GO + 2000,
    )
    expect(b.r[row] as number).toBeLessThan(CLAY_LUMP[row] as number)
    // Its neighbours less, and the far rows not at all.
    expect(CLAY_LUMP[row] as number).toBeGreaterThan(0)
    const dip = (i: number): number => (CLAY_LUMP[i] as number) - (b.r[i] as number)
    expect(dip(row)).toBeGreaterThan(dip(row + 1))
    expect(dip(row + 1)).toBeGreaterThan(dip(row + 2))
    expect(dip(0)).toBe(0)
    expect(dip(CLAY.rows - 1)).toBe(0)
    const out = run(
      [ctl(GO, { pedal: 600, aim }), ctl(GO + 1000, { push: 1 }), ctl(GO + 1600, { push: 0 })],
      GO + 2000,
    )
    expect(out.r[row] as number).toBeGreaterThan(CLAY_LUMP[row] as number)
    expect(handFalloff(0)).toBe(1)
    expect(handFalloff(CLAY.reach)).toBe(0)
  })

  test('a faster wheel shapes faster; pressure builds up gently and lets go fast', () => {
    const shaped = (pedal: number): number => {
      const b = run([ctl(GO, { pedal, aim: 500 }), ctl(GO + 1000, { push: -1 })], GO + 1600)
      return (CLAY_LUMP[rowAt(500)] as number) - (b.r[rowAt(500)] as number)
    }
    expect(shaped(750)).toBeGreaterThan(shaped(450))
    const b = run(
      [ctl(GO, { pedal: 600 }), ctl(GO + 1000, { push: 1 })],
      GO + 1000 + 2 * CLAY.stepMs,
    )
    expect(b.press).toBe(2 * CLAY.pressUp)
    run([ctl(b.t, { push: 0 })], b.t + CLAY.stepMs, b)
    expect(b.press).toBe(0)
  })

  test('your hands drag the wheel below the pedal', () => {
    const b = run([ctl(GO, { pedal: 700, aim: 500 }), ctl(GO + 1000, { push: -1 })], GO + 3000)
    expect(b.press).toBe(-1000)
    expect(b.speed).toBe(700 - CLAY.drag)
  })

  test('pressing on a stopped wheel tears the clay: it collapses, and a fresh lump lands later', () => {
    const b = run([ctl(GO, { aim: 500, push: -1 })], GO + 1200)
    expect(b.wrecks).toBe(1)
    expect(b.downUntil).toBeGreaterThan(GO)
    expect(b.r).toEqual([...CLAY_LUMP])
    expect(b.match).toBe(0)
    // Hands off and the wheel stopped.
    expect(b.push).toBe(0)
    expect(b.pedal).toBe(0)
    const down = b.downUntil
    // Nothing shapes while it's down…
    run([ctl(b.t, { pedal: 600, push: -1 })], down - CLAY.stepMs, b)
    expect(b.r).toEqual([...CLAY_LUMP])
    // …but the wheel can get going for the next lump.
    expect(b.speed).toBeGreaterThan(0)
    run([], down + CLAY.stepMs, b)
    expect(b.downUntil).toBe(-1)
    expect(b.wrecks).toBe(1)
  })

  test('spinning too fast flings it off — sooner while you press', () => {
    const spin = run([ctl(GO, { pedal: 1000 })], GO + 12_000)
    expect(spin.wrecks).toBeGreaterThanOrEqual(1)
    const flat = (push: number): number => {
      const b = wheelNewBody(target)
      Object.assign(b, { speed: 1000, pedal: 1000, push, press: push * 1000 })
      run([], GO + CLAY.stepMs, b)
      return b.strain
    }
    expect(flat(0)).toBe(CLAY.overspin)
    expect(flat(1)).toBeGreaterThan(4 * CLAY.overspin)
    // Your hands drag a full-pedal wheel back to the edge of the band.
    const pressing = run(
      [ctl(GO, { pedal: 1000, aim: 500 }), ctl(GO + 1000, { push: 1 })],
      GO + 3000,
    )
    expect(pressing.speed).toBe(1000 - CLAY.drag)
    // In the band, nothing strains.
    const fine = run([ctl(GO, { pedal: 600, aim: 500 })], GO + 12_000)
    expect(fine.wrecks).toBe(0)
    expect(fine.strain).toBe(0)
  })

  test('a wall pressed too thin, or a rim that overhangs, strains until it collapses', () => {
    const thin = wheelNewBody(target)
    thin.r = thin.r.map(() => CLAY.thin - 600)
    expect(wheelFaults(thin).thinRow).toBe(0)
    expect(wheelFaults(thin).overRow).toBe(-1)
    run([], GO + 400, thin)
    expect(thin.strain).toBeGreaterThan(0)
    run([], GO + 10_000, thin)
    expect(thin.wrecks).toBe(1)
    const over = wheelNewBody(target)
    over.r = over.r.map((r, i) => (i < 15 ? r : 5000 + CLAY.overhang + 1500))
    expect(wheelFaults(over).overRow).toBe(15)
    expect(wheelFaults(over).thinRow).toBe(-1)
    run([], GO + 10_000, over)
    expect(over.wrecks).toBe(1)
    // A strained piece left alone in good shape relaxes.
    const relax = wheelNewBody(target)
    relax.strain = 500
    run([], GO + 1000, relax)
    expect(relax.strain).toBe(500 - (1000 / CLAY.stepMs) * CLAY.relax)
  })

  test('FIRE locks the piece in: its match is frozen and nothing more takes', () => {
    const b = run(
      [
        ctl(GO, { pedal: 600, aim: 500 }),
        ctl(GO + 1000, { push: 1 }),
        { at: GO + 1600, op: 'fire' },
      ],
      GO + 1700,
    )
    expect(b.done).toBe(true)
    const frozen = b.match
    expect(frozen).toBeGreaterThan(0)
    run([ctl(GO + 1700, { push: -1 })], GO + 4000, b)
    expect(b.match).toBe(frozen)
    expect(b.push).toBe(0)
    // Not while a piece is down.
    const down = run([ctl(GO, { aim: 500, push: -1 }), { at: GO + 2500, op: 'fire' }], GO + 2600)
    expect(down.wrecks).toBe(1)
    expect(down.done).toBe(false)
  })
})

describe('Clay Spin', () => {
  test('a seeded model, the same for everyone; every wheel starts on the lump', () => {
    const s = init(['a', 'b'], 11)
    expect(s.model).toBe(pickModel(new SeededRandom(11)))
    expect(s.target).toEqual(clayTarget(s.model))
    expect(nn(s.boards.get('a')).body.r).toEqual([...CLAY_LUMP])
    const seen = new Set(Array.from({ length: 40 }, (_, i) => init(['a'], i).model))
    expect(seen.size).toBe(CLAY_MODELS.length)
  })

  test('commands: before GO, unknown or empty are dropped; press time is clamped', () => {
    const s = init(['a'])
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', pedal: 500, at: 100, seq: 1 }, 1000)
    game.onInput(s, 'a', { kind: 'clay', op: 'spin', at: 2000, seq: 2 }, 2000)
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', at: 2000, seq: 3 }, 2000)
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', pedal: Number.NaN, seq: 4 }, 2000)
    const board = nn(s.boards.get('a'))
    expect(board.cmds).toEqual([])
    expect(board.ack).toBe(4)
    // From the future → now; from before the judged wheel → the judged wheel.
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', pedal: 600, at: 9000, seq: 5 }, 2500)
    expect(board.cmds[0]).toEqual({ at: 2500, op: 'ctl', pedal: 600 })
    game.tick(s, 50, 3000)
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', aim: 900, at: 1600, seq: 6 }, 3000)
    expect(nn(board.cmds.at(-1)).at).toBe(board.body.t)
    game.onInput(s, 'a', { kind: 'clay', op: 'fire', seq: 7 }, 3100)
    expect(nn(board.cmds.at(-1))).toEqual({ at: 3100, op: 'fire' })
  })

  test('judged behind real time, so a press that arrives late still lands when it was pressed', () => {
    const s = init(['a'])
    game.tick(s, 50, GO + 1000)
    const board = nn(s.boards.get('a'))
    // Whole steps only.
    const judged = 1000 - CLAY.judgeMs
    expect(board.body.t).toBe(GO + judged - (judged % CLAY.stepMs))
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', pedal: 800, at: GO + 900, seq: 1 }, GO + 1000)
    game.tick(s, 50, GO + 2000)
    // Same as a wheel that had the command all along.
    expect(board.body).toEqual(run([ctl(GO + 900, { pedal: 800 })], GO + 2000 - CLAY.judgeMs))
    expect(board.cmds).toEqual([])
  })

  test('ranking by match, then fewer broken pieces; stats in percent', () => {
    const s = init(['a', 'b', 'c', 'd'])
    const set = (id: string, match: number, wrecks: number): void => {
      const body = nn(s.boards.get(id)).body
      body.match = match
      body.wrecks = wrecks
    }
    set('a', 712, 0)
    set('b', 885, 2)
    set('c', 712, 1)
    set('d', 712, 0)
    const r = game.getResult(s)
    expect(r.placements[0]).toBe('b')
    expect(r.ranks).toEqual({ b: 0, a: 1, d: 1, c: 3 })
    expect(nn(r.stats)).toEqual({ a: '71%', b: '88% · 2 broken', c: '71% · 1 broken', d: '71%' })
  })

  test('the round ends at the bell, or once every piece is fired (or its potter gone)', () => {
    const s = init(['a', 'b'])
    expect(game.isFinished(s, 30_000)).toBe(false)
    expect(game.isFinished(s, 60_000)).toBe(true)
    game.onInput(s, 'a', { kind: 'clay', op: 'fire', seq: 1 }, GO + 500)
    game.tick(s, 50, GO + 1000)
    expect(nn(s.boards.get('a')).body.done).toBe(true)
    expect(game.isFinished(s, GO + 1000)).toBe(false)
    game.leave(s, 'b', GO + 1000)
    expect(game.isFinished(s, GO + 1000)).toBe(true)
    // A wheel whose potter left stops.
    const t = nn(s.boards.get('b')).body.t
    game.tick(s, 50, GO + 5000)
    expect(nn(s.boards.get('b')).body.t).toBe(t)
  })

  test('the snapshot is a copy: the model, each wheel, the clock', () => {
    const s = init(['a'])
    game.onInput(s, 'a', { kind: 'clay', op: 'ctl', pedal: 600, seq: 3 }, GO + 100)
    const snap = game.snapshot(s, GO + 100) as ClaySpinSnapshot
    expect(snap.model).toBe(s.model)
    expect(snap.t).toBe(GO + 100)
    expect(snap.remainingMs).toBe(60_000 - GO - 100)
    const view = nn(snap.boards.a)
    expect(view.ack).toBe(3)
    expect(view.cmds).toEqual([{ at: GO + 100, op: 'ctl', pedal: 600 }])
    view.body.r[0] = 1
    view.cmds.length = 0
    expect(nn(s.boards.get('a')).body.r[0]).toBe(CLAY_LUMP[0] as number)
    expect(nn(s.boards.get('a')).cmds).toHaveLength(1)
  })
})
