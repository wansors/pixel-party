// Pixel Putt wire shapes and the ball physics shared by the server and the client (D57). Mini golf:
// everyone plays their own ball on the same seeded hole — rivals show as ghost balls in their colour, no
// ball ever touches another — and the fewest strokes to sink it wins. The hole is walled (the ball
// bounces off the walls and off springy bumpers), with slopes that push the ball one way, mounds that
// push it off (or a bowl that draws it in), sand that brakes it hard and water that costs a stroke and
// sends it back to where it was struck.
//
// A putt is a velocity: the course is static, so the whole roll follows from where the ball rests and
// the putt alone. It's integrated on a fixed PUTT.dtMs grid with plain arithmetic (+ − × ÷ and
// Math.sqrt, all exactly rounded in every JS engine), so the server and every client compute the very
// same roll bit for bit: the client plays your putt the moment you strike it and replays rivals' putts
// from the snapshot; the server only says when each one was struck.

export const PUTT = {
  // The course's logical size (units); the scene fits it to the screen (turned upright on a phone).
  w: 320,
  h: 200,
  ballR: 3,
  // The cup: a ball whose centre is over it at no more than `sinkSpeed` drops; faster, it's pulled
  // toward the middle (`cupPull`, the lip) and rolls on over.
  cupR: 5.5,
  sinkSpeed: 150,
  cupPull: 600,
  dtMs: 5,
  // A full-power putt (units/s); weaker than `minSpeed` is ignored (a stray tap).
  maxSpeed: 300,
  minSpeed: 12,
  // Rolling resistance (units/s²): a constant brake plus a little drag that grows with the speed.
  friction: 90,
  sandFriction: 520,
  drag: 0.25,
  // Velocity kept off a wall (along its normal), and a bumper's kick (restitution, then outward speed).
  wallBounce: 0.78,
  bumperBounce: 1,
  bumperKick: 60,
  // Below this speed, off any slope steeper than the friction, the ball stops.
  stopSpeed: 4,
  // A roll never lasts longer than this (it stops where it is).
  maxRollMs: 20_000,
  // A putt sent while your last one is still rolling this close to its end is taken (clock slack).
  restSlackMs: 500,
} as const

export type PuttZoneRect = readonly [x: number, y: number, w: number, h: number]

// A slope: inside the rectangle the ball is pushed by (ax, ay) units/s² — downhill. Steeper than the
// friction, a ball never rests on it.
export interface PuttSlope {
  readonly rect: PuttZoneRect
  readonly ax: number
  readonly ay: number
}

// A mound (k > 0, pushes the ball out from the centre, k units/s² at the rim) or a bowl (k < 0).
export interface PuttMound {
  readonly x: number
  readonly y: number
  readonly r: number
  readonly k: number
}

export interface PuttBumper {
  readonly x: number
  readonly y: number
  readonly r: number
}

export interface PuttCourse {
  // Stable id (the hole's name key: game.pixelPutt.course.<id>).
  readonly id: string
  readonly par: number
  // A player who hasn't sunk it after this many strokes (penalties included) is out: DNF.
  readonly cap: number
  readonly tee: readonly [number, number]
  readonly hole: readonly [number, number]
  // The green's outline: a closed polygon as a flat x,y list. The ball stays inside it.
  readonly outline: readonly number[]
  // Solid blocks on the green (closed polygons, flat x,y lists).
  readonly blocks: readonly (readonly number[])[]
  readonly bumpers: readonly PuttBumper[]
  readonly slopes: readonly PuttSlope[]
  readonly mounds: readonly PuttMound[]
  readonly sand: readonly PuttZoneRect[]
  readonly water: readonly PuttZoneRect[]
}

// The holes, one per round (seeded). Each one is a tricky par: banks off angled walls save strokes.
export const PUTT_COURSES: readonly PuttCourse[] = [
  {
    // A hairpin: up the left lane over a rise, round the bumper at the top, down the right lane past
    // the bunker and the pond. The angled corners turn a well-banked putt round the bend.
    id: 'hairpin',
    par: 3,
    cap: 8,
    tee: [60, 170],
    hole: [246, 164],
    outline: [10, 190, 10, 50, 50, 10, 270, 10, 310, 50, 310, 190],
    blocks: [[140, 190, 140, 92, 160, 72, 180, 92, 180, 190]],
    bumpers: [{ x: 160, y: 34, r: 9 }],
    slopes: [
      { rect: [10, 92, 130, 44], ax: 0, ay: 140 },
      { rect: [180, 84, 130, 40], ax: 0, ay: 100 },
    ],
    mounds: [],
    sand: [[186, 146, 30, 40]],
    water: [[282, 128, 28, 40]],
  },
  {
    // A volcano: the cup sits on top of a mound inside a moat, and the only way in is the bridge on
    // the far side. Round the moat — over the sand at the top or past the bumper at the bottom — then
    // putt up the slope just hard enough: too soft rolls back, too hard flies over.
    id: 'volcano',
    par: 3,
    cap: 8,
    tee: [40, 100],
    hole: [190, 100],
    outline: [10, 50, 50, 10, 270, 10, 310, 50, 310, 150, 270, 190, 50, 190, 10, 150],
    blocks: [],
    bumpers: [
      { x: 190, y: 174, r: 8 },
      { x: 92, y: 100, r: 9 },
    ],
    slopes: [],
    mounds: [{ x: 190, y: 100, r: 38, k: 210 }],
    sand: [[156, 12, 68, 22]],
    water: [
      [140, 46, 100, 11],
      [140, 143, 100, 11],
      [140, 57, 11, 86],
      [229, 57, 11, 28],
      [229, 115, 11, 28],
    ],
  },
  {
    // Pinball alley: three corridors in a zig-zag. Right along the bottom between the bumpers, up the
    // angled corner, left along the middle — tilted toward the pond — up again, then right along the
    // top through the bumpers guarding the cup.
    id: 'pinball',
    par: 4,
    cap: 9,
    tee: [34, 165],
    hole: [284, 35],
    outline: [50, 10, 310, 10, 310, 150, 270, 190, 10, 190, 10, 50],
    blocks: [
      [10, 128, 250, 128, 250, 140, 10, 140],
      [70, 60, 310, 60, 310, 72, 70, 72],
      [280, 72, 310, 72, 310, 102],
      [10, 98, 10, 128, 40, 128],
    ],
    bumpers: [
      { x: 118, y: 160, r: 8 },
      { x: 192, y: 172, r: 8 },
      { x: 252, y: 21, r: 6 },
      { x: 252, y: 49, r: 6 },
    ],
    slopes: [{ rect: [90, 72, 150, 56], ax: 0, ay: 80 }],
    mounds: [],
    sand: [[140, 40, 50, 20]],
    water: [[110, 113, 100, 15]],
  },
]

export const puttCourse = (id: string): PuttCourse =>
  PUTT_COURSES.find((c) => c.id === id) ?? (PUTT_COURSES[0] as PuttCourse)

export type PuttEnd = 'rest' | 'sunk' | 'water'

// Something worth a sound along a roll, `step` steps in: a wall or bumper hit (`power` = the impact
// speed over the full-power speed), rolling into sand, rolling over the cup too fast (lip), the splash
// and the drop.
export type PuttEventKind = 'wall' | 'bumper' | 'sand' | 'lip' | 'water' | 'sunk'

export interface PuttEvent {
  step: number
  kind: PuttEventKind
  x: number
  y: number
  power: number
}

export interface PuttRoll {
  end: PuttEnd
  // Where the ball ends up: at rest, in the cup, or where it splashed.
  x: number
  y: number
  // How long it rolls, in PUTT.dtMs steps.
  steps: number
  // With `record`: the ball's x,y at every step (index 0 = where it was struck), and the events.
  path?: Float64Array
  events?: PuttEvent[]
}

// A course's walls as segments, precomputed once: x1, y1, dx, dy, length² per segment.
interface Prepared {
  segs: Float64Array
}

const prepared = new Map<string, Prepared>()

function prepare(course: PuttCourse): Prepared {
  const hit = prepared.get(course.id)
  if (hit) return hit
  const list: number[] = []
  for (const poly of [course.outline, ...course.blocks]) {
    for (let i = 0; i < poly.length; i += 2) {
      const x1 = poly[i] as number
      const y1 = poly[i + 1] as number
      const j = (i + 2) % poly.length
      const dx = (poly[j] as number) - x1
      const dy = (poly[j + 1] as number) - y1
      list.push(x1, y1, dx, dy, dx * dx + dy * dy)
    }
  }
  const out = { segs: Float64Array.from(list) }
  prepared.set(course.id, out)
  return out
}

const inRect = (r: PuttZoneRect, x: number, y: number): boolean =>
  x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]

// Even-odd point-in-polygon (flat x,y list).
export function puttInPoly(poly: readonly number[], x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i] as number
    const yi = poly[i + 1] as number
    const xj = poly[j] as number
    const yj = poly[j + 1] as number
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export const puttInWater = (course: PuttCourse, x: number, y: number): boolean =>
  course.water.some((r) => inRect(r, x, y))

export const puttInSand = (course: PuttCourse, x: number, y: number): boolean =>
  course.sand.some((r) => inRect(r, x, y))

// The putt actually struck for an asked velocity: no faster than full power; null when too weak (or
// not a number at all).
export function puttClamp(vx: number, vy: number): [number, number] | null {
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return null
  if (Math.abs(vx) > 1e6 || Math.abs(vy) > 1e6) return null
  const speed = Math.sqrt(vx * vx + vy * vy)
  if (speed < PUTT.minSpeed) return null
  if (speed <= PUTT.maxSpeed) return [vx, vy]
  const k = PUTT.maxSpeed / speed
  return [vx * k, vy * k]
}

// Rolls a ball struck at (x, y) with velocity (vx, vy) (already clamped) until it rests, drops or
// splashes — or for `maxSteps` steps at most (where a bell catches it). Deterministic: the same course,
// spot and putt give the same roll everywhere.
export function puttRoll(
  course: PuttCourse,
  x0: number,
  y0: number,
  vx0: number,
  vy0: number,
  opts: { record?: boolean; maxSteps?: number } = {},
): PuttRoll {
  const { segs } = prepare(course)
  const dt = PUTT.dtMs / 1000
  const r = PUTT.ballR
  const r2 = r * r
  const [hx, hy] = course.hole
  const cup2 = PUTT.cupR * PUTT.cupR
  const limit = Math.min(opts.maxSteps ?? Number.POSITIVE_INFINITY, PUTT.maxRollMs / PUTT.dtMs)
  const path = opts.record ? new Float64Array((limit + 1) * 2) : undefined
  const events: PuttEvent[] | undefined = opts.record ? [] : undefined
  const note = (step: number, kind: PuttEventKind, ex: number, ey: number, power: number): void => {
    events?.push({ step, kind, x: ex, y: ey, power: Math.min(1, power) })
  }
  let x = x0
  let y = y0
  let vx = vx0
  let vy = vy0
  let wasSand = puttInSand(course, x, y)
  let wasCup = false
  if (path) {
    path[0] = x
    path[1] = y
  }
  let step = 0
  const done = (end: PuttEnd): PuttRoll => ({
    end,
    x,
    y,
    steps: step,
    ...(path ? { path: path.subarray(0, (step + 1) * 2) } : {}),
    ...(events ? { events } : {}),
  })
  while (step < limit) {
    // The ground's push: slopes, mounds and bowls, the cup's lip.
    let ax = 0
    let ay = 0
    for (const s of course.slopes) {
      if (inRect(s.rect, x, y)) {
        ax += s.ax
        ay += s.ay
      }
    }
    for (const m of course.mounds) {
      const dx = x - m.x
      const dy = y - m.y
      if (dx * dx + dy * dy < m.r * m.r) {
        ax += (m.k * dx) / m.r
        ay += (m.k * dy) / m.r
      }
    }
    const cx = hx - x
    const cy = hy - y
    const c2 = cx * cx + cy * cy
    const inCup = c2 < cup2
    let speed = Math.sqrt(vx * vx + vy * vy)
    if (inCup) {
      if (speed <= PUTT.sinkSpeed) {
        x = hx
        y = hy
        note(step, 'sunk', x, y, speed / PUTT.maxSpeed)
        return done('sunk')
      }
      if (!wasCup) note(step, 'lip', x, y, speed / PUTT.maxSpeed)
      const c = Math.sqrt(c2)
      if (c > 0) {
        ax += (PUTT.cupPull * cx) / c
        ay += (PUTT.cupPull * cy) / c
      }
    }
    wasCup = inCup
    const sand = puttInSand(course, x, y)
    if (sand && !wasSand) note(step, 'sand', x, y, speed / PUTT.maxSpeed)
    wasSand = sand
    vx += ax * dt
    vy += ay * dt
    // Rolling resistance, never past a standstill.
    const fr = sand ? PUTT.sandFriction : PUTT.friction
    speed = Math.sqrt(vx * vx + vy * vy)
    const brake = (fr + PUTT.drag * speed) * dt
    if (speed <= brake) {
      vx = 0
      vy = 0
      speed = 0
    } else {
      const k = (speed - brake) / speed
      vx *= k
      vy *= k
      speed -= brake
    }
    if (speed < PUTT.stopSpeed && ax * ax + ay * ay <= fr * fr) {
      if (path) {
        path[(step + 1) * 2] = x
        path[(step + 1) * 2 + 1] = y
      }
      step += 1
      return done('rest')
    }
    x += vx * dt
    y += vy * dt
    // Walls: pushed back out to touching, bounced off along the normal.
    for (let i = 0; i < segs.length; i += 5) {
      const sx = segs[i] as number
      const sy = segs[i + 1] as number
      const sdx = segs[i + 2] as number
      const sdy = segs[i + 3] as number
      const l2 = segs[i + 4] as number
      let t = ((x - sx) * sdx + (y - sy) * sdy) / l2
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const qx = sx + t * sdx
      const qy = sy + t * sdy
      const ex = x - qx
      const ey = y - qy
      const d2 = ex * ex + ey * ey
      if (d2 >= r2 || d2 === 0) continue
      const d = Math.sqrt(d2)
      const nx = ex / d
      const ny = ey / d
      x = qx + nx * r
      y = qy + ny * r
      const vn = vx * nx + vy * ny
      if (vn < 0) {
        vx -= (1 + PUTT.wallBounce) * vn * nx
        vy -= (1 + PUTT.wallBounce) * vn * ny
        if (-vn > 12) note(step + 1, 'wall', x, y, -vn / PUTT.maxSpeed)
      }
    }
    // Bumpers: the same, with a kick.
    for (const b of course.bumpers) {
      const ex = x - b.x
      const ey = y - b.y
      const rr = b.r + r
      const d2 = ex * ex + ey * ey
      if (d2 >= rr * rr || d2 === 0) continue
      const d = Math.sqrt(d2)
      const nx = ex / d
      const ny = ey / d
      x = b.x + nx * rr
      y = b.y + ny * rr
      const vn = vx * nx + vy * ny
      if (vn < 0) {
        vx += (-(1 + PUTT.bumperBounce) * vn + PUTT.bumperKick) * nx
        vy += (-(1 + PUTT.bumperBounce) * vn + PUTT.bumperKick) * ny
        const s = Math.sqrt(vx * vx + vy * vy)
        if (s > PUTT.maxSpeed) {
          vx = (vx * PUTT.maxSpeed) / s
          vy = (vy * PUTT.maxSpeed) / s
        }
        note(step + 1, 'bumper', x, y, -vn / PUTT.maxSpeed)
      }
    }
    step += 1
    if (path) {
      path[step * 2] = x
      path[step * 2 + 1] = y
    }
    if (puttInWater(course, x, y)) {
      note(step, 'water', x, y, speed / PUTT.maxSpeed)
      return done('water')
    }
  }
  return done('rest')
}

// What a putt leaves behind: the strokes (a splash costs one more and the ball goes back to where it
// was struck), where the ball rests, sunk, or out of strokes (DNF).
export function puttScore(
  course: PuttCourse,
  strokes: number,
  from: readonly [number, number],
  roll: PuttRoll,
): { strokes: number; x: number; y: number; sunk: boolean; out: boolean } {
  const total = strokes + 1 + (roll.end === 'water' ? 1 : 0)
  const sunk = roll.end === 'sunk'
  return {
    strokes: total,
    x: roll.end === 'water' ? from[0] : roll.x,
    y: roll.end === 'water' ? from[1] : roll.y,
    sunk,
    out: !sunk && total >= course.cap,
  }
}

// --- How far from the cup (around the walls) ---------------------------------------------------------

export const PUTT_FIELD_CELL = 4

interface Field {
  cols: number
  rows: number
  dist: Float64Array
}

const fields = new Map<string, Field>()

// Distance to the cup along the green (around blocks and water), on a PUTT_FIELD_CELL grid: ranks the
// players still out on the course at the bell, and lets bots judge a putt. Infinity where unreachable.
export function puttField(course: PuttCourse): Field {
  const hit = fields.get(course.id)
  if (hit) return hit
  const cell = PUTT_FIELD_CELL
  const cols = Math.ceil(PUTT.w / cell)
  const rows = Math.ceil(PUTT.h / cell)
  const open = new Uint8Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cell
      const y = (j + 0.5) * cell
      open[j * cols + i] =
        puttInPoly(course.outline, x, y) &&
        !course.blocks.some((b) => puttInPoly(b, x, y)) &&
        !course.bumpers.some((b) => (x - b.x) ** 2 + (y - b.y) ** 2 < b.r * b.r) &&
        !puttInWater(course, x, y)
          ? 1
          : 0
    }
  }
  const dist = new Float64Array(cols * rows).fill(Number.POSITIVE_INFINITY)
  const start =
    Math.min(rows - 1, Math.floor(course.hole[1] / cell)) * cols +
    Math.min(cols - 1, Math.floor(course.hole[0] / cell))
  dist[start] = 0
  // Dijkstra over 8 neighbours with a binary heap of cell indices.
  const heap: number[] = [start]
  const less = (a: number, b: number): boolean => (dist[a] as number) < (dist[b] as number)
  const push = (v: number): void => {
    heap.push(v)
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!less(heap[i] as number, heap[p] as number)) break
      ;[heap[i], heap[p]] = [heap[p] as number, heap[i] as number]
      i = p
    }
  }
  const pop = (): number => {
    const top = heap[0] as number
    const last = heap.pop() as number
    if (heap.length > 0) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < heap.length && less(heap[l] as number, heap[m] as number)) m = l
        if (r < heap.length && less(heap[r] as number, heap[m] as number)) m = r
        if (m === i) break
        ;[heap[i], heap[m]] = [heap[m] as number, heap[i] as number]
        i = m
      }
    }
    return top
  }
  const done = new Uint8Array(cols * rows)
  while (heap.length > 0) {
    const v = pop()
    if (done[v]) continue
    done[v] = 1
    const vi = v % cols
    const vj = (v - vi) / cols
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (di === 0 && dj === 0) continue
        const i = vi + di
        const j = vj + dj
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue
        const u = j * cols + i
        if (!open[u] || done[u]) continue
        // No cutting a corner between two closed cells.
        if (di !== 0 && dj !== 0 && (!open[vj * cols + i] || !open[j * cols + vi])) continue
        const d = (dist[v] as number) + (di !== 0 && dj !== 0 ? cell * Math.SQRT2 : cell)
        if (d < (dist[u] as number)) {
          dist[u] = d
          push(u)
        }
      }
    }
  }
  const out = { cols, rows, dist }
  fields.set(course.id, out)
  return out
}

// Distance from (x, y) to the cup along the green (the nearest open cell's, when the spot itself
// isn't open — a ball resting against a wall).
export function puttDistance(course: PuttCourse, x: number, y: number): number {
  const { cols, rows, dist } = puttField(course)
  const ci = Math.floor(x / PUTT_FIELD_CELL)
  const cj = Math.floor(y / PUTT_FIELD_CELL)
  let best = Number.POSITIVE_INFINITY
  for (let ring = 0; ring <= 2 && !Number.isFinite(best); ring++) {
    for (let j = cj - ring; j <= cj + ring; j++) {
      for (let i = ci - ring; i <= ci + ring; i++) {
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue
        const d = dist[j * cols + i] as number
        if (d < best) best = d
      }
    }
  }
  return best
}

// --- Wire ---------------------------------------------------------------------------------------------

export interface PuttShot {
  // The player's putt number (1-based; penalties don't count).
  n: number
  fromX: number
  fromY: number
  vx: number
  vy: number
  // Round ms it was struck (never before the previous putt stopped), and how long it rolls.
  at: number
  ms: number
  end: PuttEnd
}

export interface PuttBallView {
  // Where the ball rests once its last putt is over (the cup when sunk).
  x: number
  y: number
  // Strokes so far (penalties included) and putts taken.
  strokes: number
  putts: number
  // The latest putt (null before the first one).
  shot: PuttShot | null
  sunk: boolean
  // Out of strokes (DNF).
  out: boolean
}

export interface PixelPuttSnapshot {
  // The hole (PUTT_COURSES id), the same for everyone.
  course: string
  balls: Record<string, PuttBallView>
  // Round ms at this snapshot.
  t: number
  remainingMs: number
}

// Putt number `n` (your putts so far + 1) at velocity (vx, vy), units/s.
export interface PixelPuttInput {
  kind: 'putt'
  n?: number
  vx?: number
  vy?: number
}
