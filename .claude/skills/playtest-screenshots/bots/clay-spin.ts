// Clay Spin bot: carries its own wheel to "now" with the shared rules (from $PP_REPO) and works like a
// steady potter: the pedal in the green band (each bot its own, 600–750), the hand on the row furthest
// from the model, pressing in or pulling out until that row is close, then the next. It fires once
// every row is within its tolerance (each bot its own, 300–600) — a sloppier bot fires sooner.
const shared = await import(`${process.env.PP_REPO}/packages/shared/src/games/claySpin.ts`)
const { CLAY, clayTarget, wheelClone, wheelRun } = shared

interface Body {
  t: number
  r: number[]
  pedal: number
  hand: number
  aim: number
  push: number
  speed: number
  downUntil: number
  done: boolean
}
interface Snap {
  model: number
  boards: Record<string, { body: Body; cmds: unknown[] }>
  t: number
}

const focus = new Map<string, number>()

export default function play(snapshot: unknown, me: string): unknown {
  const s = snapshot as Snap
  const v = s?.boards?.[me]
  if (!v || v.body.done) return null
  const now = s.t + 30
  if (now < CLAY.startDelayMs) return null
  let h = 0
  for (const ch of me) h = (h * 31 + ch.charCodeAt(0)) | 0
  const pedal = 600 + (Math.abs(h) % 4) * 50
  const tol = 300 + (Math.abs(h >> 3) % 4) * 100
  const target: number[] = clayTarget(s.model)
  const b = wheelClone(v.body) as Body
  wheelRun(b, now, v.cmds, target)
  if (b.downUntil >= 0) {
    focus.delete(me)
    return b.pedal === pedal ? null : { kind: 'clay', op: 'ctl', pedal, at: now }
  }
  const err = (i: number): number => (target[i] ?? 0) - (b.r[i] ?? 0)
  let f = focus.get(me) ?? -1
  if (f < 0 || Math.abs(err(f)) < tol / 2) {
    f = -1
    let worst = tol
    for (let i = 0; i < CLAY.rows; i++)
      if (Math.abs(err(i)) > worst) {
        worst = Math.abs(err(i))
        f = i
      }
    focus.set(me, f)
  }
  if (f < 0) return { kind: 'clay', op: 'fire', at: now }
  const aim = Math.round((f * 1000) / (CLAY.rows - 1))
  const there = Math.abs(b.hand - aim) <= 25 && b.speed >= CLAY.slow
  const push = there ? Math.sign(err(f)) : 0
  if (b.pedal === pedal && b.aim === aim && b.push === push) return null
  return { kind: 'clay', op: 'ctl', pedal, aim, push, at: now }
}
