// Clay Spin wire shapes and the potter's-wheel rules shared by the server and the client's prediction
// (D61). Everyone throws a pot on their own wheel and tries to match the same model: the piece is a
// profile of CLAY.rows radii, bottom to top, in ten-thousandths of the wheel's reach (the pot is round,
// so one side is all there is). You run the wheel's speed with the pedal, move your hand up and down
// the piece and press in (narrower) or out (wider); the faster the wheel, the faster the clay moves.
//
// The clay strains when it's handled badly — pressing with the wheel too slow drags and tears it,
// spinning too fast flings it off (worse while you press), a wall pressed too thin or a rim that
// overhangs too much sags — and it recovers while nothing's wrong. Full strain and the piece
// collapses: a fresh lump lands on the wheel after a moment and you start again. FIRE locks your piece
// in; the bell fires whatever is left on the wheels. The closer to the model, the better.
//
// The wheel moves in fixed steps of CLAY.stepMs and its state is all integers, so the server and the
// client compute the very same piece from the same commands. Commands carry the time they were pressed
// and the server judges CLAY.judgeMs behind real time, so the client predicts its own wheel exactly.

export const CLAY = {
  startDelayMs: 1500,
  judgeMs: 150,
  stepMs: 20,
  rows: 20,
  // A radius of the full reach.
  full: 10_000,
  // Wheel speed (thousandths) eases toward the pedal this much per step: 0 → full in ~0.8 s. Your
  // hands drag it: at full pressure it settles this far below the pedal.
  accel: 24,
  drag: 200,
  // The working band: pressing below `slow` drags the clay, spinning above `fast` flings it.
  slow: 300,
  fast: 800,
  // The hand travels this much of the piece's height (thousandths) per step: bottom → top in ~1.1 s.
  handRate: 18,
  // Pressure (thousandths) builds up this much per step while you press and lets go this fast.
  pressUp: 60,
  pressDown: 200,
  // At full pressure and full speed, the row under the hand moves this much per step...
  shape: 80,
  // ...and the rows around it less, out to this many rows away.
  reach: 2.4,
  // Strain (thousandths) per step: pressing too slow at full pressure / a standstill, pressing too
  // fast, just spinning too fast (both at full speed), a wall thinner than `thin` (at nothing), a rim
  // wider than the row below by more than `overhang` (per `overhang` of excess); `relax` per quiet step.
  tear: 32,
  spin: 32,
  overspin: 6,
  thin: 1200,
  thinRate: 40,
  overhang: 1600,
  overhangRate: 20,
  relax: 8,
  // A collapsed piece is cleared and a fresh lump lands after this long.
  downMs: 1800,
} as const

// The lump every wheel starts with (and gets back after a collapse): a rounded block of clay.
export const CLAY_LUMP: readonly number[] = Array.from({ length: CLAY.rows }, (_, i) =>
  i === CLAY.rows - 1 ? 4300 : i === CLAY.rows - 2 ? 4800 : 5000,
)

// The models, bottom to top (control points, spread evenly over the height).
export const CLAY_MODELS = [
  { id: 'vase', points: [4200, 5800, 6800, 6400, 4600, 3000, 2600, 3400] },
  { id: 'bowl', points: [3200, 4400, 5800, 7000, 7900, 8500] },
  { id: 'bottle', points: [6000, 6400, 6400, 6000, 4200, 2600, 2300, 2600] },
  { id: 'amphora', points: [3400, 5400, 6800, 7000, 5600, 3600, 3200, 4000] },
  { id: 'goblet', points: [5600, 3200, 2400, 3000, 5000, 6800, 7600, 7800] },
  { id: 'hourglass', points: [7000, 5600, 3800, 3000, 3800, 5600, 7000] },
] as const

const targets = new Map<number, readonly number[]>()

// A model's profile over CLAY.rows (a Catmull-Rom curve through its points; plain arithmetic, so
// it's the same everywhere).
export function clayTarget(model: number): readonly number[] {
  const hit = targets.get(model)
  if (hit) return hit
  const pts = CLAY_MODELS[model]?.points ?? CLAY_MODELS[0].points
  const n = pts.length
  const at = (j: number): number => pts[Math.max(0, Math.min(n - 1, j))] as number
  const out = Array.from({ length: CLAY.rows }, (_, i) => {
    const u = (i * (n - 1)) / (CLAY.rows - 1)
    const j = Math.min(n - 2, Math.floor(u))
    const f = u - j
    const [p0, p1, p2, p3] = [at(j - 1), at(j), at(j + 1), at(j + 2)]
    const v =
      0.5 *
      (2 * p1 +
        (p2 - p0) * f +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
        (3 * p1 - p0 - 3 * p2 + p3) * f * f * f)
    return Math.round(v)
  })
  targets.set(model, out)
  return out
}

// How close a piece is to the model, 0..1000: the lump scores 0, the model itself 1000.
export function clayMatch(r: readonly number[], target: readonly number[]): number {
  let err = 0
  let base = 0
  for (let i = 0; i < CLAY.rows; i++) {
    const t = target[i] ?? 0
    err += Math.abs((r[i] ?? 0) - t)
    base += Math.abs((CLAY_LUMP[i] ?? 0) - t)
  }
  const scale = Math.max(base, CLAY.rows * 1200)
  return Math.max(0, Math.min(1000, Math.round(1000 * (1 - err / scale))))
}

export interface WheelBody {
  // Round ms (a multiple of CLAY.stepMs).
  t: number
  // The piece: one radius per row, bottom to top.
  r: number[]
  // Wheel speed and the pedal it eases toward (thousandths).
  speed: number
  pedal: number
  // The hand's height on the piece and where it's heading (thousandths, 0 = the foot).
  hand: number
  aim: number
  // What you're asking for (-1 in, 0 nothing, 1 out) and the pressure actually on the clay (-1000..1000).
  push: number
  press: number
  strain: number
  // Pieces lost so far, and the round ms the fresh lump lands while one is down (-1 = none).
  wrecks: number
  downUntil: number
  // Fired (locked in) and the match (0..1000) — live until fired, then frozen.
  done: boolean
  match: number
}

export type ClayOp = 'ctl' | 'fire'
export const CLAY_OPS: readonly ClayOp[] = ['ctl', 'fire']

export interface ClayCmd {
  // Round ms it was pressed. `ctl` sets any of the pedal (0..1000), the hand's aim (0..1000) and the push
  // (-1, 0, 1); `fire` locks the piece in.
  at: number
  op: ClayOp
  pedal?: number
  aim?: number
  push?: number
}

export function wheelNewBody(target: readonly number[], t: number = CLAY.startDelayMs): WheelBody {
  const r = [...CLAY_LUMP]
  return {
    t,
    r,
    speed: 0,
    pedal: 0,
    hand: 500,
    aim: 500,
    push: 0,
    press: 0,
    strain: 0,
    wrecks: 0,
    downUntil: -1,
    done: false,
    match: clayMatch(r, target),
  }
}

export const wheelClone = (b: WheelBody): WheelBody => ({ ...b, r: [...b.r] })

const clampInt = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(v)))

const toward = (v: number, goal: number, rate: number): number =>
  v < goal ? Math.min(goal, v + rate) : Math.max(goal, v - rate)

// The row position (fractional) the hand is at.
export const handRow = (hand: number): number => (hand * (CLAY.rows - 1)) / 1000

// How much of the hand's push reaches a row `d` rows away (1 under the hand, 0 beyond CLAY.reach).
export function handFalloff(d: number): number {
  const q = d / CLAY.reach
  if (q >= 1) return 0
  const s = 1 - q * q
  return s * s
}

// One command, at the wheel's current time. A fired piece takes nothing more; the controls still take
// while a piece is down (you can get the wheel going for the next lump).
export function wheelApply(b: WheelBody, cmd: ClayCmd, target: readonly number[]): void {
  if (b.done) return
  if (cmd.op === 'fire') {
    if (b.downUntil >= 0) return
    b.done = true
    b.match = clayMatch(b.r, target)
    b.push = 0
    b.press = 0
    return
  }
  if (typeof cmd.pedal === 'number' && Number.isFinite(cmd.pedal))
    b.pedal = clampInt(cmd.pedal, 0, 1000)
  if (typeof cmd.aim === 'number' && Number.isFinite(cmd.aim)) b.aim = clampInt(cmd.aim, 0, 1000)
  if (typeof cmd.push === 'number' && Number.isFinite(cmd.push)) b.push = clampInt(cmd.push, -1, 1)
}

export interface WheelFaults {
  // Pressing with the wheel too slow; the wheel spinning too fast.
  slow: boolean
  fast: boolean
  // The thinnest row under CLAY.thin (-1 = none) and its radius.
  thinRow: number
  thinnest: number
  // The row overhanging the one below it the most beyond CLAY.overhang (-1 = none), and by how much.
  overRow: number
  over: number
}

// What's wrong with the way the clay is being handled right now.
export function wheelFaults(b: WheelBody): WheelFaults {
  const f: WheelFaults = {
    slow: b.press !== 0 && b.speed < CLAY.slow,
    fast: b.speed > CLAY.fast,
    thinRow: -1,
    thinnest: CLAY.thin,
    overRow: -1,
    over: 0,
  }
  for (let i = 0; i < CLAY.rows; i++) {
    const r = b.r[i] ?? 0
    if (r < f.thinnest) {
      f.thinnest = r
      f.thinRow = i
    }
    const over = i > 0 ? r - (b.r[i - 1] ?? 0) - CLAY.overhang : 0
    if (over > f.over) {
      f.over = over
      f.overRow = i
    }
  }
  return f
}

// What strains the clay this step (0 = nothing).
function strainOf(b: WheelBody): number {
  const f = wheelFaults(b)
  const press = Math.abs(b.press)
  let s = 0
  if (f.slow) s += Math.round((CLAY.tear * (CLAY.slow - b.speed) * press) / (CLAY.slow * 1000))
  if (f.fast) {
    const over = (b.speed - CLAY.fast) / (1000 - CLAY.fast)
    s += Math.round(over * (CLAY.overspin + (CLAY.spin * press) / 1000))
  }
  if (f.thinRow >= 0)
    s += Math.max(1, Math.round((CLAY.thinRate * (CLAY.thin - f.thinnest)) / CLAY.thin))
  if (f.overRow >= 0) s += Math.max(1, Math.round((CLAY.overhangRate * f.over) / CLAY.overhang))
  return s
}

// One step of the wheel.
export function wheelStep(b: WheelBody, target: readonly number[]): void {
  b.t += CLAY.stepMs
  if (b.done) return
  const dragged = Math.max(0, b.pedal - Math.round((CLAY.drag * Math.abs(b.press)) / 1000))
  b.speed = toward(b.speed, dragged, CLAY.accel)
  b.hand = toward(b.hand, b.aim, CLAY.handRate)
  if (b.downUntil >= 0) {
    if (b.t < b.downUntil) return
    b.downUntil = -1
    b.r = [...CLAY_LUMP]
    b.match = clayMatch(b.r, target)
  }
  // Pressure builds up gently and lets go fast (a change of direction lets go first).
  const goal = b.push * 1000
  b.press =
    goal === 0 || goal * b.press < 0
      ? toward(b.press, 0, CLAY.pressDown)
      : toward(b.press, goal, CLAY.pressUp)
  if (b.press !== 0 && b.speed > 0) {
    const y = handRow(b.hand)
    const lo = Math.max(0, Math.ceil(y - CLAY.reach))
    const hi = Math.min(CLAY.rows - 1, Math.floor(y + CLAY.reach))
    for (let i = lo; i <= hi; i++) {
      const d = Math.round((CLAY.shape * b.press * b.speed * handFalloff(Math.abs(i - y))) / 1e6)
      b.r[i] = clampInt((b.r[i] ?? 0) + d, 0, CLAY.full)
    }
  }
  const s = strainOf(b)
  b.strain = s > 0 ? b.strain + s : Math.max(0, b.strain - CLAY.relax)
  if (b.strain >= 1000) {
    // The piece is gone: the wheel stops, your hands come off, a fresh lump lands after a moment.
    b.wrecks += 1
    b.downUntil = b.t + CLAY.downMs
    b.strain = 0
    b.speed = 0
    b.pedal = 0
    b.push = 0
    b.press = 0
    b.r = [...CLAY_LUMP]
  }
  b.match = clayMatch(b.r, target)
}

// Carries a wheel forward to `until` (round ms), taking the commands (ascending) pressed before each
// step at its start (one pressed before the wheel's time takes at the first step).
export function wheelRun(
  b: WheelBody,
  until: number,
  cmds: readonly ClayCmd[],
  target: readonly number[],
): void {
  let i = 0
  while (b.t + CLAY.stepMs <= until) {
    for (; i < cmds.length && (cmds[i] as ClayCmd).at < b.t + CLAY.stepMs; i++)
      wheelApply(b, cmds[i] as ClayCmd, target)
    wheelStep(b, target)
  }
}

export interface WheelView {
  // Judged wheel at body.t...
  body: WheelBody
  // ...and the commands already pressed after it.
  cmds: ClayCmd[]
  // The last input `seq` the server has taken (0 = none).
  ack: number
}

export interface ClaySpinSnapshot {
  // Index into CLAY_MODELS: the piece everyone is copying (its profile: clayTarget(model)).
  model: number
  boards: Record<string, WheelView>
  // Round time (ms since the round started — GO is at CLAY.startDelayMs) at this snapshot.
  t: number
  remainingMs: number
}

// One wheel command: `ctl` with any of pedal / aim / push, or `fire`. `at` = when it was pressed.
export interface ClaySpinInput {
  kind: 'clay'
  op?: string
  pedal?: number
  aim?: number
  push?: number
  at?: number
  seq?: number
}
