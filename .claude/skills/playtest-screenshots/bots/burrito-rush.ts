// Burrito Rush bot: carries its own kitchen to "now" with the shared rules (from $PP_REPO) and takes
// one action at a time, at a human pace (each bot its own, 0.5–0.8 s apart): scrape burnt fillings,
// serve a burrito that matches an open order (topping it first), take off a done filling an order needs
// (the one closest to burning), grill what the open orders still need, or top the tortilla ahead for the
// oldest order. Slower bots burn things and lose customers, as people do.
const shared = await import(`${process.env.PP_REPO}/packages/shared/src/games/burritoRush.ts`)
const { BURRITO, grillState, kitchenClone, kitchenRun, orderOpen } = shared

interface Item {
  filling: number
  at: number
  burnt: boolean
}
interface Order {
  filling: number
  toppings: number
}
interface Body {
  t: number
  griddle: (Item | null)[]
  filling: number
  toppings: number
}
interface Snap {
  orders: Order[]
  boards: Record<string, { body: Body; cmds: unknown[] }>
  t: number
}

const lastAt = new Map<string, number>()

function decide(k: Body, orders: Order[], t: number): { op: string; arg?: number } | null {
  const burnt = k.griddle.findIndex((g) => g && grillState(g, t) === 'burnt')
  if (burnt >= 0) return { op: 'take', arg: burnt }
  const open = orders.map((o, i) => ({ o, i })).filter(({ o, i }) => orderOpen(k, o, i, t))
  if (k.filling >= 0) {
    const target = open.find(({ o }) => o.filling === k.filling && (k.toppings & ~o.toppings) === 0)
    if (!target) return { op: 'trash' }
    if (target.o.toppings === k.toppings) return { op: 'serve' }
    for (let b = 0; b < BURRITO.toppings; b++)
      if (target.o.toppings & (1 << b) && !(k.toppings & (1 << b))) return { op: 'top', arg: b }
  }
  if (k.filling < 0) {
    let best = -1
    let bestLeft = Number.POSITIVE_INFINITY
    k.griddle.forEach((g, s) => {
      if (!g || grillState(g, t) !== 'cooked') return
      if (!open.some(({ o }) => o.filling === g.filling)) return
      const left = g.at + BURRITO.burnMs[g.filling] - t
      if (left < bestLeft) {
        bestLeft = left
        best = s
      }
    })
    if (best >= 0) return { op: 'take', arg: best }
  }
  const need = [0, 0, 0]
  for (const { o } of open) need[o.filling] = (need[o.filling] ?? 0) + 1
  if (k.filling >= 0) need[k.filling] = (need[k.filling] ?? 0) - 1
  for (const g of k.griddle) if (g && !g.burnt) need[g.filling] = (need[g.filling] ?? 0) - 1
  if (k.griddle.includes(null))
    for (const { o } of open) if ((need[o.filling] ?? 0) > 0) return { op: 'grill', arg: o.filling }
  const first = open[0]?.o
  if (k.filling < 0 && first && (k.toppings & ~first.toppings) === 0)
    for (let b = 0; b < BURRITO.toppings; b++)
      if (first.toppings & (1 << b) && !(k.toppings & (1 << b))) return { op: 'top', arg: b }
  return null
}

export default function play(snapshot: unknown, me: string): unknown {
  const s = snapshot as Snap
  const v = s?.boards?.[me]
  if (!v) return null
  const now = s.t + 30
  if (now < BURRITO.startDelayMs) return null
  let h = 0
  for (const ch of me) h = (h * 31 + ch.charCodeAt(0)) | 0
  const pace = 500 + (Math.abs(h) % 4) * 100
  if (now - (lastAt.get(me) ?? -1e9) < pace) return null
  const k = kitchenClone(v.body) as Body
  kitchenRun(k, now, v.cmds, s.orders)
  const c = decide(k, s.orders, now)
  if (!c) return null
  lastAt.set(me, now)
  return { kind: 'cook', ...c, at: now }
}
