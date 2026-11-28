import {
  PALETTE,
  type PixelPuttSnapshot,
  PUTT,
  type PuttBallView,
  type PuttCourse,
  type PuttRoll,
  type PuttShot,
  puttClamp,
  puttCourse,
  puttInPoly,
  puttInSand,
  puttInWater,
  puttRoll,
  puttScore,
} from '@pp/shared'
import Phaser from 'phaser'
import { AvatarSprite, avatarPx } from '../avatars'
import { addBanner, burst, floatText, punch, ring, shake, showBanner } from '../fx'
import { ServerClock } from '../netcode/ServerClock'
import {
  bodyStyle,
  ensurePixelGrid,
  ensurePixelOrb,
  fitText,
  headlineStyle,
  hexToCss,
  shade,
} from '../pixelStyle'
import { YouMarker } from '../playerMarks'
import { PlayerStrip } from '../playerStrip'
import { MiniGameScene, type SceneDeps } from './MiniGameScene'

const ROUGH = 0x173a24
const ROUGH_TUFT = 0x1f4a2e
const GREEN = 0x3f9e4c
const GREEN_LIT = 0x49ad57
const SLOPE = 0x338640
const SLOPE_MARK = 0x86d886
const SAND = 0xe3c98b
const SAND_DOT = 0xc9a96a
const WATER = 0x2b6ed9
const WATER_LIT = 0x79aef5
const WALL = 0x8a5a2e
const WALL_LIT = 0xd09a5c
const CUP = 0x07080c
const CUP_RIM = 0x2c6b36
const BALL = 0xf4f4f8
// World cell (units) the course is painted on: chunky, pixel-art edges.
const CELL = 2
// A putt the server hasn't taken within this long is taken as lost.
const PENDING_TTL_MS = 2500
// Keyboard aim: slow for the first moments of a hold (fine taps), then faster.
const TURN_SLOW = 0.35
const TURN_FAST = 2
const POWER_SLOW = 0.45
const POWER_FAST = 1
const RAMP_MS = 400
const MIN_POWER = PUTT.minSpeed / PUTT.maxSpeed
// Rivals' bumps, splashes and drops play at most this often.
const RIVAL_SFX_MS = 140

// The flag in the cup, two frames of a lazy wave.
const FLAG = [
  ['pRRRR___', 'pRRRRRR_', 'pRRRRRRR', 'pRRRRR__', 'pRR_____', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
  ['pRRRRR__', 'pRRRRRRR', 'pRRRRRR_', 'pRRRR___', 'pR______', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
]

interface Aim {
  angle: number
  power: number
}

// One of your putts the screen played out at once (and may still be waiting for the server).
interface Mine {
  n: number
  fromX: number
  fromY: number
  roll: PuttRoll
  power: number
  startedAt: number
  fired: number
}

// A putt replayed on the server's clock (rivals', or yours after a relayout).
interface Replay {
  n: number
  roll: PuttRoll
  fired: number
}

interface Predicted {
  x: number
  y: number
  strokes: number
  putts: number
  sunk: boolean
  out: boolean
}

// Pixel Putt canvas (D57): one hole of mini golf, seen from above — painted once into a texture (green
// with mowing stripes, wooden rails, slopes with downhill chevrons, mounds as contour rings, sand,
// water, red bumpers, the cup and its flag); turned upright on a portrait phone. Your ball is the white
// one with your avatar beside it; rivals play the same hole as ghost balls in their colours. Aim by
// dragging back anywhere and letting go (the farther, the harder), or ← → / A D to turn, ↑ ↓ / W S for
// power and SPACE / ENTER to putt; a dotted line shows the direction and power (not the bounces). The
// physics is shared and deterministic: your putt rolls the moment you strike it, rivals' putts replay
// from the snapshot on the server's clock, and every bump, splash and drop gets its sound and moment.
export class PixelPuttScene extends MiniGameScene<PixelPuttSnapshot> {
  private compact = false
  private rot = false
  private s = 1
  private ox = 0
  private oy = 0
  private viewW = 0
  private viewH = 0
  private course?: PuttCourse
  private readonly clock = new ServerClock()
  private base?: PixelPuttSnapshot
  private lastTick = -1
  private ballPx = 8
  private bumpers: Phaser.GameObjects.Image[] = []
  private flag?: Phaser.GameObjects.Image
  private flagKeys: [string, string] = ['', '']
  private balls = new Map<string, Phaser.GameObjects.Image>()
  private golfer?: AvatarSprite
  private golferAt = { x: 0, y: 0 }
  private moodUntil = 0
  private you?: YouMarker
  private aimGfx?: Phaser.GameObjects.Graphics
  private powerText?: Phaser.GameObjects.Text
  private strip?: PlayerStrip
  private stripKey = ''
  private banner?: Phaser.GameObjects.Text
  private subline?: Phaser.GameObjects.Text
  private bannerUntil = 0
  private pending: Mine[] = []
  private mine?: Mine
  private replays = new Map<string, Replay>()
  private aim: Aim = { angle: 0, power: 0.5 }
  private drag?: { x: number; y: number; aim: Aim | null }
  private held = new Map<string, number>()
  private aimKey = ''
  private shownStrokes = -1
  private ended = false
  private rivalSfxAt = 0
  private wallSfxAt = 0
  private dt = 16

  constructor(...deps: SceneDeps) {
    super('pixel-putt', ...deps)
  }

  override create(): void {
    super.create()
    this.clock.reset()
    this.base = undefined
    this.lastTick = -1
    this.course = undefined
    this.bumpers = []
    this.flag = undefined
    this.balls = new Map()
    this.golfer = undefined
    this.moodUntil = 0
    this.pending = []
    this.mine = undefined
    this.replays = new Map()
    this.aim = { angle: 0, power: 0.5 }
    this.drag = undefined
    this.held = new Map()
    this.aimKey = ''
    this.shownStrokes = -1
    this.stripKey = ''
    this.ended = false
    this.bannerUntil = 0
    this.rivalSfxAt = 0
    this.wallSfxAt = 0

    const { width, height } = this.scale
    this.compact = Math.min(width, height) < 520
    const portrait = height > width
    this.rot = portrait
    const pad = this.compact ? 8 : 16
    const hintH = this.compact ? 20 : 26
    const font = this.compact ? 11 : 13
    const rows = portrait ? 3 : this.compact ? 1 : 2
    const stripH = PlayerStrip.rowH(font) * rows
    const top = this.top + pad / 2
    const availW = width - pad * 2
    const availH = height - top - hintH - stripH - pad
    const cw = this.rot ? PUTT.h : PUTT.w
    const ch = this.rot ? PUTT.w : PUTT.h
    this.s = Math.min(availW / cw, availH / ch)
    this.viewW = Math.round(cw * this.s)
    this.viewH = Math.round(ch * this.s)
    this.ox = Math.round((width - this.viewW) / 2)
    this.oy = Math.round(top)
    this.ballPx = Math.max(6, Math.round(PUTT.ballR * 2 * this.s))

    const hint = this.add
      .text(
        width / 2,
        height - hintH / 2,
        this.t(this.compact ? 'game.pixelPutt.hintShort' : 'game.pixelPutt.hint'),
        bodyStyle(this.compact ? 11 : 14, PALETTE.dim),
      )
      .setOrigin(0.5)
    fitText(hint, width - 16, this.compact ? 11 : 14)
    this.strip = new PlayerStrip(
      this,
      width / 2,
      this.oy + this.viewH + pad / 2 + PlayerStrip.rowH(font) / 2,
      width - pad * 2,
      font,
      rows,
    )
    const midY = this.oy + this.viewH * 0.42
    this.banner = addBanner(this)
    this.banner.setPosition(width / 2, midY)
    this.subline = this.add
      .text(
        width / 2,
        midY + (this.compact ? 30 : 42),
        '',
        headlineStyle(this.compact ? 8 : 16, PALETTE.text, {
          stroke: '#10121c',
          strokeThickness: 4,
        }),
      )
      .setOrigin(0.5)
      .setDepth(950)
      .setVisible(false)
    this.aimGfx = this.add.graphics().setDepth(8)
    this.powerText = this.add
      .text(
        0,
        0,
        '',
        headlineStyle(this.compact ? 8 : 12, PALETTE.text, {
          stroke: '#10121c',
          strokeThickness: 3,
        }),
      )
      .setOrigin(0.5)
      .setDepth(12)
      .setVisible(false)
    this.you = new YouMarker(this, this.compact ? 10 : 12)
    this.bindInput()
  }

  // --- Coordinates -----------------------------------------------------------------------------------

  // World → screen (upright on a phone: the course's length runs down the screen).
  private sx(x: number, y: number): number {
    return this.ox + (this.rot ? (PUTT.h - y) * this.s : x * this.s)
  }

  private sy(x: number, y: number): number {
    return this.oy + (this.rot ? x * this.s : y * this.s)
  }

  // A world direction on screen, and a screen drag back into the world.
  private toScreenDir(dx: number, dy: number): [number, number] {
    return this.rot ? [-dy, dx] : [dx, dy]
  }

  private toWorldDir(dx: number, dy: number): [number, number] {
    return this.rot ? [dy, -dx] : [dx, dy]
  }

  // --- Input -----------------------------------------------------------------------------------------

  private bindInput(): void {
    this.input.mouse?.disableContextMenu()
    // Drag back anywhere and let go: the shot goes the other way, harder the farther you pulled.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.rightButtonDown()) {
        this.drag = undefined
        return
      }
      if (!this.canPutt()) return
      this.drag = { x: p.x, y: p.y, aim: null }
    })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const drag = this.drag
      if (!drag) return
      const dx = drag.x - p.x
      const dy = drag.y - p.y
      const len = Math.sqrt(dx * dx + dy * dy)
      if (len < 8) {
        drag.aim = null
        return
      }
      const [wx, wy] = this.toWorldDir(dx, dy)
      const reach = Math.min(this.scale.width, this.scale.height) * (this.compact ? 0.4 : 0.32)
      drag.aim = { angle: Math.atan2(wy, wx), power: Math.min(1, len / reach) }
    })
    const release = (): void => {
      const aim = this.drag?.aim
      this.drag = undefined
      if (!aim || aim.power < MIN_POWER) return
      this.aim = aim
      this.putt()
    }
    this.input.on('pointerup', release)
    this.input.on('pointerupoutside', release)
    const bind = (keys: string[], dir: string): void => {
      for (const k of keys) {
        this.input.keyboard?.on(`keydown-${k}`, () => {
          if (!this.held.has(dir)) this.held.set(dir, this.time.now)
        })
        this.input.keyboard?.on(`keyup-${k}`, () => this.held.delete(dir))
      }
    }
    bind(['LEFT', 'A'], 'left')
    bind(['RIGHT', 'D'], 'right')
    bind(['UP', 'W'], 'up')
    bind(['DOWN', 'S'], 'down')
    this.input.keyboard?.addKeys('LEFT,RIGHT,UP,DOWN,A,D,W,S')
    this.onKey('SPACE', () => this.putt())
    this.onKey('ENTER', () => this.putt())
    this.onKey('ESC', () => {
      this.drag = undefined
    })
    const blur = (): void => {
      this.held.clear()
      this.drag = undefined
    }
    this.game.events.on(Phaser.Core.Events.BLUR, blur)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.game.events.off(Phaser.Core.Events.BLUR, blur),
    )
  }

  // Held keys turn the aim and change the power: slowly for a tap, faster on a long hold.
  private steer(delta: number): void {
    const now = this.time.now
    const rate = (dir: string, slow: number, fast: number): number => {
      const since = this.held.get(dir)
      if (since === undefined) return 0
      return (now - since < RAMP_MS ? slow : fast) * (delta / 1000)
    }
    const turn = rate('right', TURN_SLOW, TURN_FAST) - rate('left', TURN_SLOW, TURN_FAST)
    const more = rate('up', POWER_SLOW, POWER_FAST) - rate('down', POWER_SLOW, POWER_FAST)
    if (turn === 0 && more === 0) return
    this.aim = {
      angle: this.aim.angle + turn,
      power: Math.min(1, Math.max(MIN_POWER, this.aim.power + more)),
    }
  }

  private canPutt(): boolean {
    const base = this.base
    const course = this.course
    if (!base || !course || this.state.final || base.remainingMs <= 0) return false
    const view = base.balls[this.selfId]
    if (!view) return false
    const st = this.predict(view, course)
    return !st.sunk && !st.out && !this.ownRoll(view, this.time.now)
  }

  // Strike the ball: played out at once with the shared physics, and sent to the server.
  private putt(): void {
    const course = this.course
    const view = this.base?.balls[this.selfId]
    if (!course || !view || !this.canPutt()) return
    const { angle, power } = this.drag?.aim ?? this.aim
    this.drag = undefined
    const v = puttClamp(
      Math.cos(angle) * power * PUTT.maxSpeed,
      Math.sin(angle) * power * PUTT.maxSpeed,
    )
    if (!v) return
    const st = this.predict(view, course)
    const n = st.putts + 1
    const shot: Mine = {
      n,
      fromX: st.x,
      fromY: st.y,
      roll: puttRoll(course, st.x, st.y, v[0], v[1], { record: true }),
      power,
      startedAt: this.time.now,
      fired: 0,
    }
    this.pending.push(shot)
    this.mine = shot
    this.sendInput({ kind: 'putt', n, vx: v[0], vy: v[1] })
    this.sfx.putt(power)
    if (this.golfer) punch(this, this.golfer.image, 0.1, 70)
  }

  // --- Snapshots and prediction ----------------------------------------------------------------------

  protected frame(snap: PixelPuttSnapshot | null, _time: number, delta: number): void {
    if (!snap) return
    if (this.state.tick !== this.lastTick) {
      this.lastTick = this.state.tick
      this.onSnapshot(snap)
    }
    this.dt = delta
    this.steer(delta)
    this.render(this.time.now)
  }

  private onSnapshot(snap: PixelPuttSnapshot): void {
    this.clock.sync(snap.remainingMs, this.time.now)
    const first = !this.base
    this.base = snap
    if (first) this.start(snap)
    const view = snap.balls[this.selfId]
    if (view) {
      const now = this.time.now
      this.pending = this.pending.filter(
        (m) => m.n > view.putts && now - m.startedAt < PENDING_TTL_MS,
      )
      if (this.mine && this.mine.n > view.putts && !this.pending.includes(this.mine)) {
        // Never taken: back to where the server has the ball.
        this.mine = undefined
      }
    }
  }

  // The first snapshot: paint the hole, place everyone, say which hole it is.
  private start(snap: PixelPuttSnapshot): void {
    const course = puttCourse(snap.course)
    this.course = course
    this.paintCourse(course)
    const [tx, ty] = course.tee
    const [hx, hy] = course.hole
    this.aim = { angle: Math.atan2(hy - ty, hx - tx), power: 0.5 }
    const ids = Object.keys(snap.balls)
    this.warmAvatars(
      ids.filter((id) => id === this.selfId),
      [
        ['side', 'idle', 0],
        ['side', 'idle', 1],
        ['front', 'happy', 0],
        ['front', 'hurt', 0],
        ['front', 'ko', 0],
      ],
    )
    for (const id of ids) {
      const mine = id === this.selfId
      const color = mine ? BALL : this.state.colorOf(id, PALETTE.lime)
      const cellPx = Math.max(1, Math.round(this.ballPx / 6))
      const key = ensurePixelOrb(
        this,
        `pp-putt-ball-${color.toString(16)}-${cellPx}`,
        6,
        color,
        cellPx,
      )
      this.balls.set(
        id,
        this.add
          .image(this.sx(tx, ty), this.sy(tx, ty), key)
          .setDisplaySize(this.ballPx, this.ballPx)
          .setDepth(mine ? 9 : 7)
          .setAlpha(mine ? 1 : 0.8),
      )
    }
    if (snap.balls[this.selfId]) {
      const size = avatarPx(Math.max(16, this.ballPx * 2.4))
      this.golfer = new AvatarSprite(
        this,
        this.state.avatarOf(this.selfId),
        this.state.colorOf(this.selfId, PALETTE.lime),
        size,
        'side',
      )
      this.golfer.image.setDepth(10)
      this.golferAt = { x: this.sx(tx, ty), y: this.sy(tx, ty) }
    }
    const name = this.t(`game.pixelPutt.course.${course.id}`)
    this.hud?.setCenter(
      this.compact
        ? this.t('game.pixelPutt.par', { par: course.par })
        : this.t('game.pixelPutt.hole', { name, par: course.par }),
    )
    if (snap.t < 2500 && !this.state.final) {
      this.showLine(name, PALETTE.amber, this.t('game.pixelPutt.intro', { par: course.par }), 2200)
    }
  }

  // Your ball as the screen knows it: the server's word plus the putts it hasn't taken yet.
  private predict(view: PuttBallView, course: PuttCourse): Predicted {
    let st: Predicted = {
      x: view.x,
      y: view.y,
      strokes: view.strokes,
      putts: view.putts,
      sunk: view.sunk,
      out: view.out,
    }
    for (const m of this.pending) {
      if (m.n !== st.putts + 1) continue
      st = { ...puttScore(course, st.strokes, [st.x, st.y], m.roll), putts: m.n }
    }
    return st
  }

  // Round ms on the server's clock (frozen once the round is over).
  private roundNow(now: number): number {
    const base = this.base
    if (!base) return 0
    return base.t + (this.state.final ? 0 : this.clock.since(base.remainingMs, now))
  }

  // A replay of a putt (cached per player and putt), skipping moments already past.
  private replay(id: string, shot: PuttShot, el: number): Replay {
    const course = this.course as PuttCourse
    let r = this.replays.get(id)
    if (!r || r.n !== shot.n) {
      const roll = puttRoll(course, shot.fromX, shot.fromY, shot.vx, shot.vy, { record: true })
      const events = roll.events ?? []
      let fired = 0
      while (fired < events.length && (events[fired]?.step ?? 0) * PUTT.dtMs <= el) fired++
      r = { n: shot.n, roll, fired }
      this.replays.set(id, r)
    }
    return r
  }

  // Your ball rolling right now: your own putt on the screen's clock, else the server's.
  private ownRoll(
    view: PuttBallView,
    now: number,
  ): { roll: PuttRoll; el: number; mine?: Mine } | null {
    const mine = this.mine
    if (mine && !this.state.final) {
      const el = now - mine.startedAt
      if (el < mine.roll.steps * PUTT.dtMs) return { roll: mine.roll, el, mine }
      if (mine.n >= view.putts) return null
    }
    const shot = view.shot
    if (!shot || (mine && mine.n === shot.n && !this.state.final)) return null
    const el = this.roundNow(now) - shot.at
    if (el >= shot.ms) return null
    return { roll: this.replay(this.selfId, shot, el).roll, el }
  }

  // --- Frame -----------------------------------------------------------------------------------------

  private render(now: number): void {
    const base = this.base
    const course = this.course
    if (!base || !course) return
    const rt = this.roundNow(now)
    const view = base.balls[this.selfId]
    let mineDone = true
    if (view) mineDone = this.renderMine(view, course, now)
    for (const [id, img] of this.balls) {
      if (id === this.selfId) continue
      const v = base.balls[id]
      if (v) this.renderRival(id, v, img, rt)
    }
    this.updateStrip(base, rt, now)
    if (this.bannerUntil && now > this.bannerUntil && !this.ended) {
      this.bannerUntil = 0
      this.banner?.setVisible(false)
      this.subline?.setVisible(false)
    }
    if (!mineDone || !view) return
    this.endOwn(this.predict(view, course), course)
  }

  // Your ball, your golfer and your aim. Returns whether your round is over (sunk or out, at rest).
  private renderMine(view: PuttBallView, course: PuttCourse, now: number): boolean {
    const img = this.balls.get(this.selfId)
    const st = this.predict(view, course)
    const rolling = this.ownRoll(view, now)
    let bx: number
    let by: number
    if (rolling) {
      const k = Math.min(rolling.roll.steps, Math.floor(rolling.el / PUTT.dtMs))
      const path = rolling.roll.path as Float64Array
      bx = path[k * 2] as number
      by = path[k * 2 + 1] as number
      const mine = rolling.mine
      if (mine) mine.fired = this.fire(mine.roll, mine.fired, rolling.el, true, this.selfId)
      else {
        const r = this.replays.get(this.selfId)
        if (r) r.fired = this.fire(r.roll, r.fired, rolling.el, true, this.selfId)
      }
    } else {
      // Settle any moments the last frames skipped (a hidden tab), then rest.
      const mine = this.mine
      if (mine && !this.state.final)
        mine.fired = this.fire(mine.roll, mine.fired, Number.POSITIVE_INFINITY, true, this.selfId)
      bx = st.x
      by = st.y
    }
    const px = this.sx(bx, by)
    const py = this.sy(bx, by)
    const holed = st.sunk && !rolling
    img?.setPosition(px, py).setVisible(!holed)
    // The splash's extra stroke shows when the ball splashes, not when it's struck.
    const strokes = st.strokes - (rolling?.roll.end === 'water' ? 1 : 0)
    if (strokes !== this.shownStrokes) {
      this.shownStrokes = strokes
      this.hud?.setScore(this.t('game.pixelPutt.score', { n: strokes }))
    }
    const can =
      !rolling && !st.sunk && !st.out && !this.state.final && (this.base?.remainingMs ?? 0) > 0
    this.drawAim(can ? px : null, py)
    if (can || (rolling && !holed)) this.you?.place(px, py - this.ballPx / 2 - 2, now)
    else this.you?.hide()
    this.moveGolfer(px, py, rolling !== null, st, now)
    return !rolling && (st.sunk || st.out)
  }

  // Plays a roll's moments up to `el` ms in; returns the next one to play.
  private fire(roll: PuttRoll, from: number, el: number, own: boolean, id: string): number {
    const events = roll.events ?? []
    let i = from
    const now = this.time.now
    while (i < events.length) {
      const e = events[i]
      if (!e || e.step * PUTT.dtMs > el) break
      i++
      if (!id) continue
      const x = this.sx(e.x, e.y)
      const y = this.sy(e.x, e.y)
      if (own) this.ownMoment(e.kind, e.power, x, y, now)
      else this.rivalMoment(e.kind, x, y, now, id)
    }
    return i
  }

  private ownMoment(kind: string, power: number, x: number, y: number, now: number): void {
    switch (kind) {
      case 'wall':
        if (now - this.wallSfxAt > 50) this.sfx.bounce(0.1 + power * 0.7)
        this.wallSfxAt = now
        break
      case 'bumper':
        this.sfx.bounce(0.95)
        this.bumpBumper(x, y)
        burst(this, x, y, PALETTE.amber, 6, 120)
        break
      case 'sand':
        this.sfx.skid(true)
        burst(this, x, y, SAND, 6, 80)
        break
      case 'lip':
        this.sfx.tick()
        floatText(
          this,
          x,
          y - this.ballPx,
          this.quip('game.pixelPutt.lipped', `${this.selfId}:${now}`),
          PALETTE.amber,
          this.compact ? 10 : 14,
        )
        break
      case 'water':
        this.sfx.splash()
        ring(this, x, y, WATER_LIT, this.ballPx * 2.5)
        burst(this, x, y, WATER_LIT, 10, 140)
        floatText(
          this,
          x,
          y - this.ballPx,
          this.t('game.pixelPutt.splash'),
          PALETTE.red,
          this.compact ? 12 : 16,
        )
        this.golfer?.setPose('front').setExpression('hurt')
        this.moodUntil = now + 900
        break
      case 'sunk':
        this.sfx.cup()
        ring(this, x, y, PALETTE.amber, this.ballPx * 3)
        if (this.flag) punch(this, this.flag, 0.15, 100)
        break
    }
  }

  private rivalMoment(kind: string, x: number, y: number, now: number, id: string): void {
    if (kind === 'bumper') this.bumpBumper(x, y)
    if (kind === 'sunk') {
      const strokes = this.base?.balls[id]?.strokes ?? 0
      floatText(
        this,
        x,
        y - this.ballPx * 1.5,
        `${this.state.nameOf(id)} ★${strokes}`,
        this.state.colorOf(id, PALETTE.lime),
        this.compact ? 10 : 13,
      )
    }
    if (kind === 'water') burst(this, x, y, WATER_LIT, 5, 90)
    if (now - this.rivalSfxAt < RIVAL_SFX_MS) return
    if (kind === 'sunk') this.sfx.quiet(() => this.sfx.cup(), 0.35)
    else if (kind === 'water') this.sfx.quiet(() => this.sfx.splash(), 0.3)
    else if (kind === 'bumper') this.sfx.quiet(() => this.sfx.bounce(0.95), 0.25)
    else return
    this.rivalSfxAt = now
  }

  // The bumper nearest a bump gives a little punch.
  private bumpBumper(x: number, y: number): void {
    let best: Phaser.GameObjects.Image | undefined
    let bestD = Number.POSITIVE_INFINITY
    for (const b of this.bumpers) {
      const d = (b.x - x) ** 2 + (b.y - y) ** 2
      if (d < bestD) {
        bestD = d
        best = b
      }
    }
    if (best) punch(this, best, 0.18, 80)
  }

  private renderRival(
    id: string,
    v: PuttBallView,
    img: Phaser.GameObjects.Image,
    rt: number,
  ): void {
    const shot = v.shot
    let x = v.x
    let y = v.y
    let holed = v.sunk
    if (shot) {
      const el = rt - shot.at
      if (el < shot.ms) {
        const r = this.replay(id, shot, el)
        const k = Math.max(0, Math.min(r.roll.steps, Math.floor(el / PUTT.dtMs)))
        const path = r.roll.path as Float64Array
        x = path[k * 2] as number
        y = path[k * 2 + 1] as number
        holed = false
        r.fired = this.fire(r.roll, r.fired, el, false, id)
      } else {
        const r = this.replays.get(id)
        if (r && r.n === shot.n) r.fired = this.fire(r.roll, r.fired, el, false, id)
      }
    }
    img.setPosition(this.sx(x, y), this.sy(x, y)).setVisible(!holed)
  }

  // Your avatar lines the putt up from behind your ball (facing the aim), watches it roll, then walks
  // over to it.
  private moveGolfer(px: number, py: number, rolling: boolean, st: Predicted, now: number): void {
    const golfer = this.golfer
    if (!golfer) return
    const size = golfer.image.displayHeight
    const aim = this.drag?.aim ?? this.aim
    const [dx, dy] = this.toScreenDir(Math.cos(aim.angle), Math.sin(aim.angle))
    if (!rolling && !st.sunk) {
      // Behind the ball; beside it when behind would leave the course.
      const off = this.ballPx / 2 + size * 0.5
      const inView = (x: number, y: number): boolean =>
        x > this.ox && x < this.ox + this.viewW && y > this.oy && y < this.oy + this.viewH
      let gx = px - dx * off
      let gy = py - dy * off
      if (!inView(gx, gy)) {
        const side = inView(px - dy * off, py + dx * off) ? 1 : -1
        gx = px - dy * off * side
        gy = py + dx * off * side
      }
      const mx = gx - this.golferAt.x
      const my = gy - this.golferAt.y
      const dist = Math.sqrt(mx * mx + my * my)
      const step = (this.dt / 1000) * Math.max(240, dist * 4)
      if (dist > size * 0.75 && dist > step) {
        // A walk over to the ball; small moves (turning the aim) just shuffle round it.
        this.golferAt = {
          x: this.golferAt.x + (mx / dist) * step,
          y: this.golferAt.y + (my / dist) * step,
        }
        golfer.faceMotion(mx, my, 0.1).walk(true, now)
      } else {
        this.golferAt = { x: gx, y: gy }
        golfer.walk(false, now)
        if (now > this.moodUntil && !st.out) golfer.faceMotion(dx, dy, 0.1).setExpression('idle')
      }
    } else if (rolling) {
      golfer.walk(false, now)
      if (now > this.moodUntil) golfer.faceMotion(px - this.golferAt.x, py - this.golferAt.y, 4)
    }
    golfer.image.setPosition(Math.round(this.golferAt.x), Math.round(this.golferAt.y))
    golfer.tick(now)
  }

  // The dotted aim line: the direction, and the power in its length and colour.
  private drawAim(px: number | null, py: number): void {
    const g = this.aimGfx
    const label = this.powerText
    if (!g || !label) return
    const aim = this.drag ? this.drag.aim : this.aim
    const key =
      px === null || !aim ? '' : `${px}|${py}|${aim.angle.toFixed(3)}|${aim.power.toFixed(3)}`
    if (key === this.aimKey) return
    this.aimKey = key
    g.clear()
    if (px === null || !aim) {
      label.setVisible(false)
      return
    }
    const [dx, dy] = this.toScreenDir(Math.cos(aim.angle), Math.sin(aim.angle))
    const dots = 3 + Math.round(aim.power * 11)
    const gap = Math.max(7, this.ballPx * 0.85)
    const dot = Math.max(3, Math.round(this.ballPx * 0.32))
    const color = aim.power < 0.45 ? PALETTE.lime : aim.power < 0.8 ? PALETTE.amber : PALETTE.red
    for (let i = 1; i <= dots; i++) {
      const x = px + dx * gap * (i + 0.4)
      const y = py + dy * gap * (i + 0.4)
      // The line stays on the course (never over the HUD).
      if (x < this.ox || x > this.ox + this.viewW || y < this.oy || y > this.oy + this.viewH) break
      g.fillStyle(0x10121c, 0.6).fillRect(
        Math.round(x - dot / 2) + 1,
        Math.round(y - dot / 2) + 1,
        dot,
        dot,
      )
      g.fillStyle(color, 1 - (i / dots) * 0.45).fillRect(
        Math.round(x - dot / 2),
        Math.round(y - dot / 2),
        dot,
        dot,
      )
    }
    const end = gap * (dots + 1.6)
    label
      .setText(this.t('game.pixelPutt.power', { n: Math.round(aim.power * 100) }))
      .setColor(hexToCss(color))
      .setPosition(
        Phaser.Math.Clamp(px + dx * end, this.ox + 20, this.ox + this.viewW - 20),
        Phaser.Math.Clamp(py + dy * end, this.oy + 8, this.oy + this.viewH - 8),
      )
      .setVisible(true)
  }

  // Your hole is over (once): the score's name against par, or out of strokes.
  private endOwn(st: Predicted, course: PuttCourse): void {
    if (this.ended || this.state.final) return
    this.ended = true
    this.you?.hide()
    if (!st.sunk) {
      this.sfx.wrong()
      this.golfer?.setPose('front').setExpression('ko')
      this.moodUntil = Number.POSITIVE_INFINITY
      this.showLine(
        this.t('game.pixelPutt.outOfStrokes'),
        PALETTE.red,
        this.quip('game.pixelPutt.jabs', `${this.selfId}:out`),
      )
      return
    }
    this.golfer?.setPose('front').setExpression('happy')
    this.moodUntil = Number.POSITIVE_INFINITY
    const diff = st.strokes - course.par
    const [hx, hy] = course.hole
    const cx = this.sx(hx, hy)
    const cy = this.sy(hx, hy)
    let title: string
    let color: number = PALETTE.lime
    if (st.strokes === 1) {
      title = this.t('game.pixelPutt.holeInOne')
      this.sfx.fanfare()
      shake(this, 0.01, 260)
      for (const c of [PALETTE.amber, PALETTE.magenta, PALETTE.cyan, PALETTE.lime])
        burst(this, cx, cy, c, 14, 260)
    } else if (diff <= -2) {
      title = this.t('game.pixelPutt.eagle')
      this.sfx.fanfare()
      burst(this, cx, cy, PALETTE.amber, 16, 220)
    } else if (diff === -1) {
      title = this.t('game.pixelPutt.birdie')
      this.sfx.win()
      burst(this, cx, cy, PALETTE.cyan, 12, 200)
    } else if (diff === 0) {
      title = this.t('game.pixelPutt.parScore')
      this.sfx.correct()
      color = PALETTE.amber
    } else {
      title =
        diff === 1
          ? this.t('game.pixelPutt.bogey')
          : diff === 2
            ? this.t('game.pixelPutt.doubleBogey')
            : this.t('game.pixelPutt.over', { n: diff })
      color = PALETTE.orange
    }
    const sub =
      diff >= 2
        ? this.quip('game.pixelPutt.jabs', `${this.selfId}:${st.strokes}`)
        : this.t('game.pixelPutt.strokes', { n: st.strokes })
    this.showLine(title, color, sub)
    this.time.delayedCall(2600, () => {
      if (!this.state.final && this.subline) {
        this.banner?.setVisible(false)
        this.subline.setText(this.t('game.common.waiting')).setVisible(true)
        fitText(this.subline, this.scale.width * 0.9, this.compact ? 8 : 16)
      }
    })
  }

  private showLine(title: string, color: number, sub: string, holdMs = 0): void {
    const banner = this.banner
    if (!banner) return
    showBanner(this, banner, title, color)
    this.subline?.setText(sub).setVisible(sub !== '')
    if (this.subline) fitText(this.subline, this.scale.width * 0.9, this.compact ? 8 : 16)
    this.bannerUntil = holdMs ? this.time.now + holdMs : 0
  }

  // Everyone's strokes: holed (★) by strokes first, then still playing, then out (×).
  private updateStrip(base: PixelPuttSnapshot, rt: number, now: number): void {
    const course = this.course as PuttCourse
    const rows = Object.entries(base.balls).map(([id, v]) => {
      let strokes = v.strokes
      let sunk = v.sunk
      let out = v.out
      if (id === this.selfId) {
        const st = this.predict(v, course)
        const rolling = this.ownRoll(v, now)
        strokes = st.strokes - (rolling?.roll.end === 'water' ? 1 : 0)
        sunk = st.sunk && !rolling
        out = st.out && !rolling
      } else if (v.shot && rt - v.shot.at < v.shot.ms) {
        strokes -= v.shot.end === 'water' ? 1 : 0
        sunk = false
        out = false
      }
      return { id, strokes, sunk, out }
    })
    const rank = (r: { sunk: boolean; out: boolean }): number => (r.sunk ? 0 : r.out ? 2 : 1)
    rows.sort((a, b) => rank(a) - rank(b) || a.strokes - b.strokes)
    const key = rows.map((r) => `${r.id}:${r.strokes}:${rank(r)}`).join(',')
    if (key === this.stripKey) return
    this.stripKey = key
    this.strip?.set(
      rows.map((r) => ({
        text: `${this.label(r.id)} ${r.strokes}${r.sunk ? '★' : r.out ? '×' : ''}`,
        color: this.state.colorOf(r.id, PALETTE.lime),
        avatar: this.state.avatarOf(r.id),
        dim: r.out,
      })),
    )
  }

  // --- The hole, painted once ------------------------------------------------------------------------

  // Course point → texture pixel (the texture's top-left sits at the view's origin).
  private tx(x: number, y: number): number {
    return this.sx(x, y) - this.ox
  }

  private ty(x: number, y: number): number {
    return this.sy(x, y) - this.oy
  }

  private fillWorldRect(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const x1 = Math.round(this.tx(x, y))
    const y1 = Math.round(this.ty(x, y))
    const x2 = Math.round(this.tx(x + w, y + h))
    const y2 = Math.round(this.ty(x + w, y + h))
    g.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
  }

  // Fills the CELL-grid cells whose centre passes `test`, merged into runs along each row.
  private fillCells(
    g: Phaser.GameObjects.Graphics,
    test: (x: number, y: number, i: number, j: number) => boolean,
    color: number,
    alpha = 1,
  ): void {
    g.fillStyle(color, alpha)
    const cols = PUTT.w / CELL
    const rows = PUTT.h / CELL
    for (let j = 0; j < rows; j++) {
      let start = -1
      for (let i = 0; i <= cols; i++) {
        const on = i < cols && test((i + 0.5) * CELL, (j + 0.5) * CELL, i, j)
        if (on && start < 0) start = i
        if (!on && start >= 0) {
          this.fillWorldRect(g, start * CELL, j * CELL, (i - start) * CELL, CELL)
          start = -1
        }
      }
    }
  }

  private poly(points: readonly number[]): Phaser.Math.Vector2[] {
    const out: { x: number; y: number }[] = []
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i] as number
      const y = points[i + 1] as number
      out.push({ x: this.tx(x, y), y: this.ty(x, y) })
    }
    return out as Phaser.Math.Vector2[]
  }

  private paintCourse(course: PuttCourse): void {
    const key = `pp-putt-${course.id}-${this.viewW}x${this.viewH}-${this.rot ? 'r' : 'l'}`
    if (!this.textures.exists(key)) this.paintTexture(course, key)
    this.add.image(this.ox, this.oy, key).setOrigin(0, 0).setDepth(1)
    const bumperPx = (r: number): number => Math.max(1, Math.round((r * 2 * this.s) / 12))
    for (const b of course.bumpers) {
      const px = bumperPx(b.r)
      this.bumpers.push(
        this.add
          .image(this.sx(b.x, b.y), this.sy(b.x, b.y), this.bumperKey(px))
          .setDisplaySize(b.r * 2 * this.s, b.r * 2 * this.s)
          .setDepth(3),
      )
    }
    const fpx = Math.max(2, Math.round(this.s * 0.9))
    this.flagKeys = [0, 1].map((f) =>
      ensurePixelGrid(this, {
        key: `pp-putt-flag-${f}-${fpx}`,
        rows: FLAG[f] as string[],
        legend: { p: 0xe8e8ee, R: PALETTE.red },
        pixelSize: fpx,
      }),
    ) as [string, string]
    const [hx, hy] = course.hole
    this.flag = this.add
      .image(this.sx(hx, hy) - fpx / 2, this.sy(hx, hy), this.flagKeys[0])
      .setOrigin(0, 1)
      .setDepth(6)
    this.time.addEvent({
      delay: 420,
      loop: true,
      callback: () => {
        const flag = this.flag
        if (flag) flag.setTexture(this.flagKeys[flag.texture.key === this.flagKeys[0] ? 1 : 0])
      },
    })
  }

  private paintTexture(course: PuttCourse, key: string): void {
    const g = this.make.graphics({ x: 0, y: 0 }, false)
    const s = this.s
    const inBlock = (x: number, y: number): boolean =>
      course.blocks.some((b) => puttInPoly(b, x, y))
    const inGreen = (x: number, y: number): boolean =>
      puttInPoly(course.outline, x, y) && !inBlock(x, y)
    // A cell wholly on the green (stripes keep off the angled walls).
    const cellIn = (x: number, y: number): boolean => {
      const h = CELL / 2
      return (
        inGreen(x - h, y - h) &&
        inGreen(x + h, y - h) &&
        inGreen(x - h, y + h) &&
        inGreen(x + h, y + h)
      )
    }
    const hash = (i: number, j: number): number => ((i * 73856093) ^ (j * 19349663)) >>> 0
    // The rough, with tufts.
    g.fillStyle(ROUGH, 1).fillRect(0, 0, this.viewW, this.viewH)
    this.fillCells(g, (_x, _y, i, j) => hash(i, j) % 23 === 0, ROUGH_TUFT)
    // Rails round the outside, then the green over their inner half.
    const rail = Math.max(4, Math.round(s * 2.4))
    const outline = this.poly(course.outline)
    g.lineStyle(rail * 2, WALL, 1).strokePoints(outline, true, true)
    g.fillStyle(WALL, 1)
    for (const p of outline) g.fillRect(p.x - rail, p.y - rail, rail * 2, rail * 2)
    g.fillStyle(GREEN, 1).fillPoints(outline, true)
    this.fillCells(g, (x, y) => Math.floor(x / 16) % 2 === 0 && cellIn(x, y), GREEN_LIT)
    // Slopes: a darker band with chevrons pointing downhill.
    for (const sl of course.slopes) {
      const [rx, ry, rw, rh] = sl.rect
      const inside = (x: number, y: number): boolean =>
        x >= rx && x <= rx + rw && y >= ry && y <= ry + rh && cellIn(x, y)
      this.fillCells(g, inside, SLOPE)
      const len = Math.sqrt(sl.ax * sl.ax + sl.ay * sl.ay) || 1
      const ux = sl.ax / len
      const uy = sl.ay / len
      const q = Math.max(3, Math.round(s * 1.3))
      g.fillStyle(SLOPE_MARK, 0.85)
      for (let cy = ry + 10; cy < ry + rh - 6; cy += 20) {
        for (let cx = rx + 10; cx < rx + rw - 6; cx += 20) {
          if (!cellIn(cx, cy)) continue
          const tipX = cx + ux * 4
          const tipY = cy + uy * 4
          const pts: [number, number][] = [[tipX, tipY]]
          for (let k = 1; k <= 3; k++) {
            const b = k * 1.8
            pts.push([tipX - ux * b - uy * b, tipY - uy * b + ux * b])
            pts.push([tipX - ux * b + uy * b, tipY - uy * b - ux * b])
          }
          for (const [wx, wy] of pts)
            g.fillRect(
              Math.round(this.tx(wx, wy) - q / 2),
              Math.round(this.ty(wx, wy) - q / 2),
              q,
              q,
            )
        }
      }
    }
    // Mounds (lighter rings toward the top) and bowls (darker toward the bottom).
    for (const m of course.mounds) {
      for (let ring = 0; ring < 4; ring++) {
        const r = m.r * (1 - ring / 4)
        const tone = (m.k > 0 ? 1 : -1) * (0.05 + ring * 0.05)
        const c = shade(ring % 2 === 0 ? GREEN : GREEN_LIT, tone)
        this.fillCells(g, (x, y) => (x - m.x) ** 2 + (y - m.y) ** 2 < r * r && cellIn(x, y), c)
      }
    }
    // Sand, speckled.
    this.fillCells(g, (x, y) => puttInSand(course, x, y) && inGreen(x, y), SAND)
    this.fillCells(
      g,
      (x, y, i, j) => puttInSand(course, x, y) && inGreen(x, y) && hash(i, j) % 5 === 0,
      SAND_DOT,
    )
    // Water, with a lighter edge and a few wave marks.
    const wet = (x: number, y: number): boolean => puttInWater(course, x, y) && inGreen(x, y)
    this.fillCells(g, wet, WATER)
    this.fillCells(
      g,
      (x, y, i, j) =>
        wet(x, y) &&
        (!wet(x - CELL, y) ||
          !wet(x + CELL, y) ||
          !wet(x, y - CELL) ||
          !wet(x, y + CELL) ||
          ((i + j * 3) % 9 === 0 && hash(i, j) % 3 === 0)),
      WATER_LIT,
      0.8,
    )
    // Blocks, and a lit edge on every wall.
    const edge = Math.max(1, Math.round(s * 0.6))
    for (const b of course.blocks) g.fillStyle(WALL, 1).fillPoints(this.poly(b), true)
    g.lineStyle(edge, WALL_LIT, 1)
    g.strokePoints(outline, true, true)
    for (const b of course.blocks) g.strokePoints(this.poly(b), true, true)
    // The tee mat and the cup.
    const [tx, ty] = course.tee
    g.fillStyle(shade(GREEN_LIT, 0.12), 1)
    this.fillWorldRect(g, tx - 5, ty - 5, 10, 10)
    g.fillStyle(BALL, 1)
    for (const [mx, my] of [
      [tx - 4, ty - 4],
      [tx + 4, ty + 4],
    ] as const)
      g.fillRect(Math.round(this.tx(mx, my) - 2), Math.round(this.ty(mx, my) - 2), 4, 4)
    const [hx, hy] = course.hole
    g.fillStyle(CUP_RIM, 1).fillCircle(this.tx(hx, hy), this.ty(hx, hy), PUTT.cupR * s + 2)
    g.fillStyle(CUP, 1).fillCircle(this.tx(hx, hy), this.ty(hx, hy), PUTT.cupR * s)
    g.generateTexture(key, this.viewW, this.viewH)
    g.destroy()
  }

  // A pinball bumper: dark rim, red body, a white ring, a lit centre.
  private bumperKey(px: number): string {
    const key = `pp-putt-bumper-${px}`
    if (this.textures.exists(key)) return key
    const n = 12
    const r = n / 2
    const g = this.make.graphics({ x: 0, y: 0 }, false)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x + 0.5 - r
        const dy = y + 0.5 - r
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > r) continue
        const color =
          d > r - 1.1
            ? 0x5a0f1c
            : d > r - 2.4
              ? 0xe0304a
              : d > r - 3.5
                ? 0xf4f4f8
                : dx < -0.5 && dy < -0.5 && d < 1.8
                  ? 0xffb3bd
                  : 0xff5a6e
        g.fillStyle(color, 1).fillRect(x * px, y * px, px, px)
      }
    }
    g.generateTexture(key, n * px, n * px)
    g.destroy()
    return key
  }
}
