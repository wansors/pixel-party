import { describe, expect, test } from 'bun:test'
import {
  type PixelPuttSnapshot,
  PUTT,
  PUTT_COURSES,
  puttClamp,
  puttCourse,
  puttDistance,
  puttInPoly,
  puttInWater,
  puttRoll,
  puttScore,
} from '@pp/shared'
import { SeededRandom } from '../../infrastructure/driven/random/SeededRandom'
import { PixelPutt, type PixelPuttState } from './pixelPutt'

const game = new PixelPutt()
const init = (players: string[], course = 'hairpin', seed = 4): PixelPuttState =>
  game.init({
    players,
    seed,
    random: new SeededRandom(seed),
    now: 0,
    config: { durationMs: 90_000, course },
  })
const nn = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) throw new Error('unexpected nullish')
  return x
}
const hairpin = puttCourse('hairpin')
const volcano = puttCourse('volcano')
const [HX, HY] = hairpin.hole
// Puts a player's ball somewhere (tests start putts from chosen spots).
const place = (s: PixelPuttState, id: string, x: number, y: number): void => {
  const ball = nn(s.balls.get(id))
  ball.x = x
  ball.y = y
}
const snap = (s: PixelPuttState, now: number): PixelPuttSnapshot => game.snapshot(s, now)

// Perfect aim: the putt (angle × power grid) that ends nearest the cup along the green.
function bestPutt(course: typeof hairpin, x: number, y: number): [number, number] {
  let best: [number, number] = [0, 0]
  let bestD = Number.POSITIVE_INFINITY
  for (let a = 0; a < 360; a += 3) {
    for (let p = 0.06; p <= 1.001; p += 0.04) {
      const ang = (a * Math.PI) / 180
      const vx = Math.cos(ang) * p * PUTT.maxSpeed
      const vy = Math.sin(ang) * p * PUTT.maxSpeed
      const r = puttRoll(course, x, y, vx, vy)
      const d =
        r.end === 'sunk'
          ? -1
          : r.end === 'water'
            ? puttDistance(course, x, y) + 60
            : puttDistance(course, r.x, r.y)
      if (d < bestD) {
        bestD = d
        best = [vx, vy]
      }
    }
  }
  return best
}

describe('Pixel Putt physics (shared)', () => {
  test('a putt is capped at full power; too weak or not a number is no putt', () => {
    expect(puttClamp(30, 40)).toEqual([30, 40])
    const [vx, vy] = nn(puttClamp(600, 800))
    expect(Math.sqrt(vx * vx + vy * vy)).toBeCloseTo(PUTT.maxSpeed, 9)
    expect(vx / vy).toBeCloseTo(0.75, 9)
    expect(puttClamp(3, 4)).toBeNull()
    expect(puttClamp(Number.NaN, 100)).toBeNull()
    expect(puttClamp(1e308, 1e308)).toBeNull()
  })

  test('a putt on the flat slows down and stops, the same every time', () => {
    const a = puttRoll(hairpin, 40, 175, 120, 0, { record: true })
    const b = puttRoll(hairpin, 40, 175, 120, 0)
    expect(a.end).toBe('rest')
    expect(a.x).toBeGreaterThan(80)
    expect(a.x).toBeLessThan(140)
    expect(a.y).toBe(175)
    expect([b.x, b.y, b.steps]).toEqual([a.x, a.y, a.steps])
    const path = nn(a.path)
    expect(path.length).toBe((a.steps + 1) * 2)
    expect([path[0], path[1]]).toEqual([40, 175])
    expect([path.at(-2), path.at(-1)]).toEqual([a.x, a.y])
  })

  test('walls bounce the ball back, losing some speed, and never let it through', () => {
    // Straight down into the bottom wall from just above it.
    const r = puttRoll(hairpin, 60, 170, 0, 200, { record: true })
    const hit = nn(nn(r.events).find((e) => e.kind === 'wall'))
    expect(hit.y).toBeCloseTo(190 - PUTT.ballR, 9)
    const path = nn(r.path)
    let lowest = 0
    for (let i = 1; i < path.length; i += 2) lowest = Math.max(lowest, path[i] as number)
    expect(lowest).toBeLessThanOrEqual(190 - PUTT.ballR)
    // Back up the way it came, slower than it went down.
    const y = (step: number): number => path[step * 2 + 1] as number
    const down = y(hit.step - 1) - y(hit.step - 2)
    const up = y(hit.step + 1) - y(hit.step + 2)
    expect(up).toBeGreaterThan(0)
    expect(up).toBeLessThan(down)
    expect(r.y).toBeLessThan(170)
  })

  test('a slope rolls a soft putt back down, and the ball never rests on it', () => {
    // The hairpin's left lane climbs from y 136 to y 92.
    const soft = puttRoll(hairpin, 60, 150, 0, -110)
    expect(soft.end).toBe('rest')
    expect(soft.y).toBeGreaterThan(136)
    const hard = puttRoll(hairpin, 60, 150, 0, -230)
    expect(hard.y).toBeLessThan(92)
  })

  test('sand brakes hard', () => {
    // Across the hairpin's bunker (x 186–216) vs the same putt beside it.
    const sand = puttRoll(hairpin, 200, 140, 0, 90, { record: true })
    expect(nn(sand.events).some((e) => e.kind === 'sand')).toBe(true)
    const green = puttRoll(hairpin, 230, 128, 0, 90)
    expect(sand.y - 140).toBeLessThan(green.y - 128)
  })

  test('water: the splash costs a stroke and the ball goes back where it was struck', () => {
    const r = puttRoll(hairpin, 250, 150, 280, 0)
    expect(r.end).toBe('water')
    expect(puttInWater(hairpin, r.x, r.y)).toBe(true)
    expect(puttScore(hairpin, 2, [250, 150], r)).toEqual({
      strokes: 4,
      x: 250,
      y: 150,
      sunk: false,
      out: false,
    })
  })

  test('a gentle putt drops; a hard one lips out and rolls on', () => {
    const drop = puttRoll(hairpin, HX - 20, HY, 60, 0, { record: true })
    expect(drop.end).toBe('sunk')
    expect([drop.x, drop.y]).toEqual([HX, HY])
    expect(nn(drop.events).at(-1)?.kind).toBe('sunk')
    const lip = puttRoll(hairpin, HX - 20, HY, 280, 0, { record: true })
    expect(lip.end).not.toBe('sunk')
    expect(nn(lip.events).some((e) => e.kind === 'lip')).toBe(true)
  })

  test('the volcano rolls a soft putt back off; just right drops in', () => {
    const [cx, cy] = volcano.hole
    const soft = puttRoll(volcano, cx + 45, cy, -90, 0)
    expect(soft.end).toBe('rest')
    expect(soft.x).toBeGreaterThan(cx + 38)
    const right = puttRoll(volcano, cx + 45, cy, -175, 0)
    expect(right.end).toBe('sunk')
    const hard = puttRoll(volcano, cx + 45, cy, -300, 0)
    expect(hard.end).toBe('water')
  })

  test('bumpers kick the ball away', () => {
    // Straight at the hairpin's bumper (160, 34) from its left: kicked back faster than it came.
    const r = puttRoll(hairpin, 130, 34, 120, 0, { record: true })
    const hit = nn(nn(r.events).find((e) => e.kind === 'bumper'))
    const path = nn(r.path)
    const x = (step: number): number => path[step * 2] as number
    const went = x(hit.step - 1) - x(hit.step - 2)
    const back = x(hit.step + 1) - x(hit.step + 2)
    expect(back).toBeGreaterThan(went)
    expect(r.x).toBeLessThan(130)
  })

  test('distance to the cup goes round the walls', () => {
    expect(puttDistance(hairpin, HX, HY)).toBeLessThan(PUTT.ballR * 2)
    const [tx, ty] = hairpin.tee
    const straight = Math.sqrt((tx - HX) ** 2 + (ty - HY) ** 2)
    expect(puttDistance(hairpin, tx, ty)).toBeGreaterThan(straight * 1.4)
  })

  for (const course of PUTT_COURSES) {
    test(`${course.id}: a fair hole a perfect putter sinks within par`, () => {
      const [tx, ty] = course.tee
      const [hx, hy] = course.hole
      for (const [x, y] of [course.tee, course.hole]) {
        expect(puttInPoly(course.outline, x, y)).toBe(true)
        expect(course.blocks.some((b) => puttInPoly(b, x, y))).toBe(false)
        expect(puttInWater(course, x, y)).toBe(false)
      }
      expect(Number.isFinite(puttDistance(course, tx, ty))).toBe(true)
      expect(course.cap).toBeGreaterThan(course.par)
      let x = tx
      let y = ty
      let strokes = 0
      let sunk = false
      while (!sunk && strokes <= course.par) {
        const [vx, vy] = bestPutt(course, x, y)
        const res = puttScore(course, strokes, [x, y], puttRoll(course, x, y, vx, vy))
        ;({ strokes, x, y, sunk } = res)
      }
      expect(sunk).toBe(true)
      expect([x, y]).toEqual([hx, hy])
      expect(strokes).toBeLessThanOrEqual(course.par)
    })
  }
})

describe('Pixel Putt', () => {
  test('a seeded hole for everyone, every ball on the tee', () => {
    const ids = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const s = game.init({ players: ['a', 'b'], seed, random: new SeededRandom(seed), now: 0 })
      ids.add(s.course.id)
      expect(nn(s.balls.get('a'))).toMatchObject({ x: s.course.tee[0], y: s.course.tee[1] })
    }
    expect(ids.size).toBe(PUTT_COURSES.length)
    expect(init(['a'], 'volcano').course.id).toBe('volcano')
  })

  test('putts count, in order, only once the ball has stopped', () => {
    const s = init(['a', 'b'])
    game.onInput(s, 'a', { kind: 'putt', n: 2, vx: 0, vy: -150 }, 1000)
    expect(nn(s.balls.get('a')).putts).toBe(0)
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 120, vy: 0 }, 1000)
    const ball = nn(s.balls.get('a'))
    const shot = nn(ball.shot)
    const roll = puttRoll(hairpin, 60, 170, 120, 0)
    expect(shot).toEqual({
      n: 1,
      fromX: 60,
      fromY: 170,
      vx: 120,
      vy: 0,
      at: 1000,
      ms: roll.steps * PUTT.dtMs,
      end: 'rest',
    })
    expect(ball).toMatchObject({ x: roll.x, y: roll.y, strokes: 1, putts: 1 })
    // Still rolling: refused (and the same putt again is stale).
    game.onInput(s, 'a', { kind: 'putt', n: 2, vx: 0, vy: -100 }, 1100)
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 0, vy: -100 }, 9000)
    expect(ball.putts).toBe(1)
    // A little early (clock slack) is fine: struck when the last one stops.
    const stops = 1000 + shot.ms
    game.onInput(s, 'a', { kind: 'putt', n: 2, vx: 0, vy: -60 }, stops - 200)
    expect(ball.putts).toBe(2)
    expect(nn(ball.shot).at).toBe(stops)
    expect(nn(ball.shot)).toMatchObject({ fromX: roll.x, fromY: roll.y })
  })

  test('junk and weak putts are ignored', () => {
    const s = init(['a'])
    for (const bad of [
      null,
      { kind: 'nope', n: 1, vx: 100, vy: 0 },
      { kind: 'putt' },
      { kind: 'putt', n: 1 },
      { kind: 'putt', n: '1', vx: 100, vy: 0 },
      { kind: 'putt', n: 1, vx: 'x', vy: 0 },
      { kind: 'putt', n: 1, vx: 2, vy: 2 },
      { kind: 'putt', n: 1, vx: Number.NaN, vy: 0 },
    ]) {
      game.onInput(s, 'a', bad as never, 500)
    }
    expect(nn(s.balls.get('a')).putts).toBe(0)
  })

  test('sinking it: done once the ball has dropped', () => {
    const s = init(['a', 'b'])
    place(s, 'a', HX - 20, HY)
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 60, vy: 0 }, 2000)
    const ball = nn(s.balls.get('a'))
    expect(ball).toMatchObject({ sunk: true, strokes: 1, x: HX, y: HY })
    // Further putts do nothing.
    game.onInput(s, 'a', { kind: 'putt', n: 2, vx: 60, vy: 0 }, 9000)
    expect(ball.putts).toBe(1)
    place(s, 'b', HX - 20, HY)
    game.onInput(s, 'b', { kind: 'putt', n: 1, vx: 60, vy: 0 }, 3000)
    const ends = 3000 + nn(nn(s.balls.get('b')).shot).ms
    expect(game.isFinished(s, ends - 10)).toBe(false)
    expect(game.isFinished(s, ends)).toBe(true)
  })

  test('the water penalty, and running out of strokes', () => {
    const s = init(['a'])
    place(s, 'a', 250, 150)
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 280, vy: 0 }, 1000)
    const ball = nn(s.balls.get('a'))
    expect(ball).toMatchObject({ strokes: 2, putts: 1, x: 250, y: 150, sunk: false })
    expect(nn(ball.shot).end).toBe('water')
    let now = 1000
    for (let n = 2; !ball.out; n++) {
      now += nn(ball.shot).ms + 100
      game.onInput(s, 'a', { kind: 'putt', n, vx: 280, vy: 0 }, now)
    }
    expect(ball.strokes).toBeGreaterThanOrEqual(hairpin.cap)
    expect(game.getResult(s).stats).toEqual({ a: 'DNF' })
    game.onInput(s, 'a', { kind: 'putt', n: ball.putts + 1, vx: 60, vy: 0 }, now + 20_000)
    expect(ball.putts).toBe(hairpin.cap / 2)
  })

  test('the bell stops a ball still rolling: no drop it hadn’t reached', () => {
    const s = init(['a'])
    place(s, 'a', HX - 20, HY)
    // Struck 10 ms before the bell: the drop would come later.
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 60, vy: 0 }, 89_990)
    expect(nn(s.balls.get('a')).sunk).toBe(true)
    game.tick(s, 50, 90_000)
    const ball = nn(s.balls.get('a'))
    expect(ball.sunk).toBe(false)
    expect(ball.strokes).toBe(1)
    expect(ball.x).toBeGreaterThan(HX - 20)
    expect(ball.x).toBeLessThan(HX - 15)
    expect(nn(ball.shot)).toMatchObject({ ms: 10, end: 'rest' })
    expect(game.isFinished(s, 90_000)).toBe(true)
    expect(game.getResult(s).stats).toEqual({ a: 'DNF' })
    // No putts after the bell.
    game.onInput(s, 'a', { kind: 'putt', n: 2, vx: 60, vy: 0 }, 95_000)
    expect(ball.putts).toBe(1)
  })

  test('ranking: sunk by strokes (ties tie), then nearest the cup', () => {
    const s = init(['a', 'b', 'c', 'd', 'e'])
    const set = (id: string, strokes: number, sunk: boolean, x: number, y: number): void => {
      Object.assign(nn(s.balls.get(id)), { strokes, sunk, x, y })
    }
    set('a', 4, true, HX, HY)
    set('b', 2, true, HX, HY)
    set('c', 4, true, HX, HY)
    set('d', 3, false, 60, 170)
    set('e', 7, false, HX - 30, HY)
    const r = game.getResult(s)
    expect(r.placements).toEqual(['b', 'a', 'c', 'e', 'd'])
    expect(r.ranks).toEqual({ b: 0, a: 1, c: 1, e: 3, d: 4 })
    expect(r.stats).toEqual({ a: '4 strokes', b: '2 strokes', c: '4 strokes', d: 'DNF', e: 'DNF' })
    set('b', 1, true, HX, HY)
    expect(game.getResult(s).stats?.b).toBe('hole in one!')
  })

  test('a player who leaves is no longer waited for', () => {
    const s = init(['a', 'b'])
    place(s, 'a', HX - 20, HY)
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 60, vy: 0 }, 1000)
    expect(game.isFinished(s, 20_000)).toBe(false)
    game.leave(s, 'b', 20_000)
    expect(game.isFinished(s, 20_000)).toBe(true)
    game.onInput(s, 'b', { kind: 'putt', n: 1, vx: 60, vy: 0 }, 20_100)
    expect(nn(s.balls.get('b')).putts).toBe(0)
  })

  test('the snapshot is a copy: hole, balls, shots and the clock', () => {
    const s = init(['a', 'b'])
    game.onInput(s, 'a', { kind: 'putt', n: 1, vx: 120, vy: 0 }, 1000)
    const view = snap(s, 1500)
    expect(view.course).toBe('hairpin')
    expect(view.t).toBe(1500)
    expect(view.remainingMs).toBe(88_500)
    expect(view.balls.b).toEqual({
      x: 60,
      y: 170,
      strokes: 0,
      putts: 0,
      shot: null,
      sunk: false,
      out: false,
    })
    const shot = nn(view.balls.a?.shot)
    shot.at = 0
    expect(nn(nn(s.balls.get('a')).shot).at).toBe(1000)
    expect(snap(s, 99_000)).toMatchObject({ t: 90_000, remainingMs: 0 })
  })
})
