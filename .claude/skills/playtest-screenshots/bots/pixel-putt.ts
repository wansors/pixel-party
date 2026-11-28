// Pixel Putt bot: rolls candidate putts with the shared physics (from $PP_REPO) — a coarse grid of
// angles × powers — and takes the one that ends nearest the cup around the walls (a drop beats all, a
// splash costs). Each bot aims a little off (its own seeded wobble), "thinks" a moment once its ball
// stops, and sends the same putt until the server takes it (the server drops repeats by number).
const shared = await import(`${process.env.PP_REPO}/packages/shared/src/games/pixelPutt.ts`)
const { PUTT, puttCourse, puttDistance, puttRoll } = shared

interface Ball {
  x: number
  y: number
  putts: number
  sunk: boolean
  out: boolean
  shot: { at: number; ms: number } | null
}
interface Snap {
  course: string
  balls: Record<string, Ball>
  t: number
}

const chosen = new Map<string, { vx: number; vy: number }>()

export default function play(snapshot: unknown, me: string): unknown {
  const s = snapshot as Snap
  const ball = s?.balls?.[me]
  if (!ball || ball.sunk || ball.out) return null
  let h = 0
  for (const ch of me) h = (h * 31 + ch.charCodeAt(0)) | 0
  const think = 900 + (Math.abs(h) % 5) * 250
  const restsAt = ball.shot ? ball.shot.at + ball.shot.ms : 0
  if (s.t < restsAt + think) return null
  const n = ball.putts + 1
  const key = `${me}:${n}`
  let v = chosen.get(key)
  if (!v) {
    const course = puttCourse(s.course)
    let best = Number.POSITIVE_INFINITY
    let pick = { vx: 0, vy: 0 }
    for (let a = 0; a < 360; a += 5) {
      for (let p = 0.08; p <= 1.001; p += 0.08) {
        const ang = (a * Math.PI) / 180
        const vx = Math.cos(ang) * p * PUTT.maxSpeed
        const vy = Math.sin(ang) * p * PUTT.maxSpeed
        const r = puttRoll(course, ball.x, ball.y, vx, vy)
        const d =
          r.end === 'sunk'
            ? -1
            : r.end === 'water'
              ? puttDistance(course, ball.x, ball.y) + 60
              : puttDistance(course, r.x, r.y)
        if (d < best) {
          best = d
          pick = { vx, vy }
        }
      }
    }
    // A seeded wobble per bot and putt: a few degrees and a few percent off.
    const w = Math.sin(h * 0.37 + n * 1.91)
    const turn = w * 0.05
    const k = 1 + Math.cos(h * 0.53 + n * 2.3) * 0.06
    v = {
      vx: (pick.vx * Math.cos(turn) - pick.vy * Math.sin(turn)) * k,
      vy: (pick.vx * Math.sin(turn) + pick.vy * Math.cos(turn)) * k,
    }
    chosen.set(key, v)
  }
  return { kind: 'putt', n, vx: v.vx, vy: v.vy }
}
