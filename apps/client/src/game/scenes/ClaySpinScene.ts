import {
  CLAY,
  CLAY_MODELS,
  type ClayCmd,
  type ClaySpinSnapshot,
  clayTarget,
  handRow,
  PALETTE,
  type WheelBody,
  type WheelView,
  wheelClone,
  wheelFaults,
  wheelRun,
} from '@pp/shared'
import Phaser from 'phaser'
import { AvatarSprite, avatarPx } from '../avatars'
import { addBanner, burst, floatText, punch, ring, shake, showBanner } from '../fx'
import { ServerClock } from '../netcode/ServerClock'
import {
  bodyStyle,
  ensureBevelPanel,
  ensurePixelGrid,
  fitFontSize,
  fitText,
  headlineStyle,
  hexToCss,
  shade,
} from '../pixelStyle'
import { MiniGameScene, type SceneDeps } from './MiniGameScene'

// A command the server hasn't taken within this long is taken as lost.
const PENDING_TTL_MS = 2000
// Q / E move the pedal this much, again every NUDGE_MS while held (after NUDGE_DELAY_MS).
const NUDGE = 50
const NUDGE_DELAY_MS = 260
const NUDGE_MS = 90
// A dragged rail / pedal sends at most this often.
const DRAG_SEND_MS = 60
// FIRE asks twice: the second press within this long fires.
const ARM_MS = 2500
// A ghost dot turns green when the clay is this close to it (radius units).
const ON_MODEL = 300
const MILESTONES = [500, 700, 850, 950]
// Your hands squelch (and fling a drop of slip) this often while they press.
const SQUISH_MS = 240
// Rivals' collapses and firings sound at most this often.
const RIVAL_SFX_MS = 500
const SLUMP_MS = 650
const DROP_MS = 300

interface PotStyle {
  mid: number
  light: number
  dark: number
  edge: number
}
const CLAY_STYLE: PotStyle = { mid: 0xb8693e, light: 0xdc905c, dark: 0x8a4628, edge: 0x4e2414 }
const WET = 0xf0b27e
const MUD = 0x6e3a22
const PORCELAIN: PotStyle = { mid: 0x5b8cff, light: 0xc8dcff, dark: 0x3556b8, edge: 0x1c2c66 }
const STEEL = 0x8a90a0
const STEEL_DARK = 0x3c404c
const STUDIO = 0x1d1a22

const glaze = (color: number): PotStyle => ({
  mid: color,
  light: shade(color, 0.5),
  dark: shade(color, -0.35),
  edge: shade(color, -0.65),
})

// The hand, side on, fingers to the left (pressing in); flipped, it pulls out from inside.
const GLOVE_ROWS = [
  '___ooooooo__',
  '_ooGGGGGGGoo',
  'oGGHHGGGGGCC',
  'oGGGGGGGGGCC',
  'oGGGGGGGGGCC',
  '_ooGGGGGGGCC',
  '___ooGGGGGCC',
  '_____ooooooo',
]

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const inside = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h

// A profile's radius (fraction of the reach) at height u (0 = foot, 1 = rim), between row centres.
function sample(r: readonly number[], u: number): number {
  const x = u * CLAY.rows - 0.5
  const i = Math.max(0, Math.min(CLAY.rows - 2, Math.floor(x)))
  const f = Math.max(0, Math.min(1, x - i))
  return ((r[i] ?? 0) * (1 - f) + (r[i + 1] ?? 0) * f) / CLAY.full
}

// Paints a pot standing on `base` (bands of `px`, shaded like a turned cylinder: a highlight on the
// left, the shadow on the right, a dark mouth at the rim). `radius(u)` is a fraction of `reach`.
function paintPot(
  g: Phaser.GameObjects.Graphics,
  radius: (u: number) => number,
  cx: number,
  base: number,
  h: number,
  reach: number,
  px: number,
  style: PotStyle,
  rings = false,
): void {
  const n = Math.max(1, Math.round(h / px))
  let topW = 0
  let topY = 0
  for (let k = 0; k < n; k++) {
    const w = Math.round((radius((k + 0.5) / n) * reach) / px) * px
    if (w < px) continue
    const y = base - (k + 1) * px
    g.fillStyle(rings && k % 6 === 3 ? shade(style.mid, -0.12) : style.mid, 1)
    g.fillRect(cx - w, y, w * 2, px)
    const hl = cx - Math.round((w * 0.62) / px) * px
    g.fillStyle(style.light, 1)
    g.fillRect(hl, y, Math.max(px, Math.round((w * 0.3) / px) * px), px)
    const dk = cx + Math.round((w * 0.42) / px) * px
    g.fillStyle(style.dark, 1)
    g.fillRect(dk, y, cx + w - dk, px)
    g.fillStyle(style.edge, 1)
    g.fillRect(cx - w, y, px, px)
    g.fillRect(cx + w - px, y, px, px)
    topW = w
    topY = y
  }
  if (topW >= px * 3) {
    const mouth = Math.round((topW * 0.72) / px) * px
    g.fillStyle(style.edge, 1)
    g.fillRect(cx - mouth, topY, mouth * 2, px)
  }
}

interface PendingCmd extends ClayCmd {
  seq: number
  sentAt: number
}

interface ShelfCell {
  id: string
  g: Phaser.GameObjects.Graphics
  label: Phaser.GameObjects.Text
  cx: number
  cellW: number
  base: number
  potH: number
  key: string
  wrecks: number
  done: boolean
}

interface Button {
  rect: Rect
  image: Phaser.GameObjects.Image
  text: Phaser.GameObjects.Text
  idle: string
  lit: string
}

// Clay Spin canvas (D61). Your wheel fills the middle: the piece turning on the wheel head (shaded
// bands, specks running round as it spins, the model's outline as dots that turn green where you match
// it), your glove at the hand's height — outside pressing in, or inside pulling out. Left of it the
// wheel's speed gauge (the band to work in is green; drag it or Q / E / 0-9), right of it the hand
// rail (drag it, or the piece itself, or ↑ ↓); under it the wobble meter. The model card shows what
// to copy and how close you are; IN / OUT / FIRE are buttons too. The wheel is predicted with the
// shared rules from the last judged state and the commands you've sent, so the clay moves on the
// frame you press. Everyone's piece stands on the shelf at the bottom.
export class ClaySpinScene extends MiniGameScene<ClaySpinSnapshot> {
  private compact = false
  private readonly clock = new ServerClock()
  private base?: ClaySpinSnapshot
  private pending: PendingCmd[] = []
  private seq = 0
  private lastTick = -1
  private started = false
  private phase: 'ready' | 'go' = 'ready'
  // The wheel as last drawn (judged + predicted), and the one before it (for moments).
  private current?: WheelBody
  private prev?: WheelBody
  private target: readonly number[] = clayTarget(0)
  // Layout.
  private px = 2
  private cx = 0
  private potBase = 0
  private potH = 0
  private reach = 0
  private stage: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private gauge: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private rail: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private meter: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private card: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private shelf: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private shelfRows = 2
  private portrait = false
  // The model card as a row (silhouette left, words right): portrait, or too short for a column.
  private cardRow = false
  // Drawing.
  private potG?: Phaser.GameObjects.Graphics
  private ghostG?: Phaser.GameObjects.Graphics
  private wheelG?: Phaser.GameObjects.Graphics
  private gaugeG?: Phaser.GameObjects.Graphics
  private railG?: Phaser.GameObjects.Graphics
  private meterG?: Phaser.GameObjects.Graphics
  private cardG?: Phaser.GameObjects.Graphics
  private glove?: Phaser.GameObjects.Image
  private arrow?: Phaser.GameObjects.Text
  private rpm?: Phaser.GameObjects.Text
  private gaugeWarn?: Phaser.GameObjects.Text
  private potWarn?: Phaser.GameObjects.Text
  private modelName?: Phaser.GameObjects.Text
  private matchText?: Phaser.GameObjects.Text
  private wrecksText?: Phaser.GameObjects.Text
  private potter?: AvatarSprite
  private banner?: Phaser.GameObjects.Text
  private subline?: Phaser.GameObjects.Text
  private btnIn?: Button
  private btnOut?: Button
  private btnFire?: Button
  private cells: ShelfCell[] = []
  // Controls.
  private keyIn = false
  private keyOut = false
  private vKeys = new Set<'up' | 'down'>()
  private pedalDir = 0
  private pedalNext = 0
  private pushPointers = new Map<number, number>()
  private railPointer = -1
  private pedalPointer = -1
  private dragAim = -1
  private dragPedal = -1
  private lastAimSend = 0
  private lastPedalSend = 0
  private sentPush = 0
  private armedUntil = 0
  // Moments.
  private angle = 0
  private bestMatch = 0
  private shownMatch = -1
  private shownWrecks = -1
  private squishAt = 0
  private crackAt = 0
  private rivalSfxAt = 0
  private slump?: { r: number[]; at: number }
  private landAt = -1
  private shineFrom = -1
  private shownRpm = -1
  private firedShown = false

  constructor(...deps: SceneDeps) {
    super('clay-spin', ...deps)
  }

  override create(): void {
    super.create()
    this.clock.reset()
    this.base = undefined
    this.pending = []
    this.seq = 0
    this.lastTick = -1
    this.started = false
    this.phase = 'ready'
    this.current = undefined
    this.prev = undefined
    this.cells = []
    this.keyIn = false
    this.keyOut = false
    this.vKeys = new Set()
    this.pedalDir = 0
    this.pushPointers = new Map()
    this.railPointer = -1
    this.pedalPointer = -1
    this.dragAim = -1
    this.dragPedal = -1
    this.sentPush = 0
    this.armedUntil = 0
    this.angle = 0
    this.bestMatch = 0
    this.shownMatch = -1
    this.shownWrecks = -1
    this.squishAt = 0
    this.crackAt = 0
    this.rivalSfxAt = 0
    this.slump = undefined
    this.landAt = -1
    this.shineFrom = -1
    this.shownRpm = -1
    this.firedShown = false

    const { width, height } = this.scale
    this.compact = Math.min(width, height) < 520
    this.portrait = height > width
    const pad = this.compact ? 8 : 16
    const gap = this.compact ? 6 : 12
    const hintH = this.compact ? 20 : 26
    this.shelfRows = this.portrait ? 3 : 2
    const shelfH = (this.compact ? 40 : 58) * this.shelfRows
    const top = this.top + pad / 2
    const bottom = height - hintH - shelfH - pad / 2
    this.shelf = { x: pad, y: bottom + pad / 2, w: width - pad * 2, h: shelfH }

    const fireH = this.compact ? 44 : 56
    const btnH = this.compact ? 56 : 72
    let play: Rect
    let rects: { in: Rect; out: Rect; fire: Rect }
    if (this.portrait) {
      const cardH = this.compact ? 84 : 120
      this.card = { x: pad, y: top, w: width - pad * 2, h: cardH }
      const fire = { x: pad, y: bottom - fireH, w: width - pad * 2, h: fireH }
      const half = Math.floor((width - pad * 2 - gap) / 2)
      const by = fire.y - gap - btnH
      rects = {
        in: { x: pad, y: by, w: half, h: btnH },
        out: { x: width - pad - half, y: by, w: half, h: btnH },
        fire,
      }
      play = { x: pad, y: top + cardH + gap, w: width - pad * 2, h: by - gap - (top + cardH + gap) }
    } else {
      const panelW = Math.round(Math.min(380, width * 0.28))
      const px0 = width - pad - panelW
      const fire = { x: px0, y: bottom - fireH, w: panelW, h: fireH }
      const half = Math.floor((panelW - gap) / 2)
      const by = fire.y - gap - btnH
      rects = {
        in: { x: px0, y: by, w: half, h: btnH },
        out: { x: px0 + panelW - half, y: by, w: half, h: btnH },
        fire,
      }
      this.card = { x: px0, y: top, w: panelW, h: by - gap - top }
      play = { x: pad, y: top, w: px0 - gap - pad, h: bottom - top }
    }
    this.cardRow = this.portrait || this.card.h < 160
    this.layoutPlay(play, gap)
    this.buildCard()
    this.btnIn = this.makeButton(rects.in, this.t('game.claySpin.in'), 0x2f6a8a)
    this.btnOut = this.makeButton(rects.out, this.t('game.claySpin.out'), 0x8a5a2f)
    this.btnFire = this.makeButton(rects.fire, this.t('game.claySpin.fire'), 0xb0402a)

    const hint = this.add
      .text(
        width / 2,
        height - hintH / 2,
        this.t(this.compact ? 'game.claySpin.hintShort' : 'game.claySpin.hint'),
        bodyStyle(this.compact ? 11 : 14, PALETTE.dim),
      )
      .setOrigin(0.5)
      .setDepth(60)
    fitText(hint, width - 16, this.compact ? 11 : 14)
    this.banner = addBanner(this)
    this.banner.setPosition(this.cx, this.potBase - this.potH * 0.62)
    this.subline = this.add
      .text(
        this.cx,
        this.potBase - this.potH * 0.62 + (this.compact ? 30 : 40),
        '',
        headlineStyle(this.compact ? 8 : 16, PALETTE.text, {
          stroke: '#10121c',
          strokeThickness: 4,
          align: 'center',
        }),
      )
      .setOrigin(0.5)
      .setDepth(950)
      .setVisible(false)
    this.bindInput()
  }

  // --- Layout ----------------------------------------------------------------------------------------

  // The speed gauge, the wheel with its piece, the hand rail and the wobble meter.
  private layoutPlay(play: Rect, gap: number): void {
    const gaugeW = this.compact ? 34 : 60
    const railW = this.compact ? 34 : 52
    const meterH = this.compact ? 14 : 20
    const wheelH = this.compact ? 22 : 36
    const labelH = this.compact ? 14 : 22
    const stageW = play.w - gaugeW - railW - gap * 2
    const gloveRoom = this.compact ? 26 : 44
    const availH = play.h - meterH - wheelH - labelH - gap
    let h = Math.min(availH, stageW - gloveRoom * 2, this.compact ? 460 : 680)
    this.px = Math.max(2, Math.round(h / 110))
    h = Math.floor(h / (this.px * 2)) * this.px * 2
    this.potH = h
    this.reach = h / 2
    this.cx = Math.round(play.x + gaugeW + gap + stageW / 2)
    const used = h + wheelH + meterH + gap + labelH
    const top = play.y + Math.max(0, Math.floor((play.h - used) / 2)) + labelH
    this.potBase = top + h
    this.stage = { x: this.cx - stageW / 2, y: top, w: stageW, h: h + wheelH }
    this.gauge = { x: play.x, y: top + labelH, w: gaugeW, h: h - labelH * 2 }
    this.rail = { x: play.x + play.w - railW, y: top, w: railW, h }
    this.meter = {
      x: this.cx - this.reach,
      y: this.potBase + wheelH + gap / 2,
      w: this.reach * 2,
      h: meterH,
    }

    const backdrop = this.add.graphics().setDepth(1)
    backdrop.fillStyle(STUDIO, 0.85)
    backdrop.fillRect(play.x - 4, top - labelH - 4, play.w + 8, used + 8)
    this.paintWheel(wheelH)
    this.wheelG = this.add.graphics().setDepth(6)
    this.potG = this.add.graphics().setDepth(8)
    this.ghostG = this.add.graphics().setDepth(9)
    this.gaugeG = this.add.graphics().setDepth(8)
    this.railG = this.add.graphics().setDepth(8)
    this.meterG = this.add.graphics().setDepth(8)

    const small = this.compact ? 8 : 12
    const label = (x: number, y: number, key: string, w: number): void => {
      const t = this.add
        .text(x, y, this.t(key), headlineStyle(small, PALETTE.dim))
        .setOrigin(0.5)
        .setDepth(10)
      fitText(t, w + 16, small)
    }
    label(this.gauge.x + gaugeW / 2, this.gauge.y - labelH / 2, 'game.claySpin.wheel', gaugeW)
    label(this.rail.x + railW / 2, this.rail.y - labelH / 2, 'game.claySpin.hand', railW)
    this.rpm = this.add
      .text(
        this.gauge.x,
        this.gauge.y + this.gauge.h + labelH / 2,
        '',
        headlineStyle(small, PALETTE.text),
      )
      .setOrigin(0, 0.5)
      .setDepth(10)
    const meterLabel = this.add
      .text(
        this.meter.x + this.meter.w / 2,
        this.meter.y + meterH / 2,
        this.t('game.claySpin.wobble'),
        headlineStyle(this.compact ? 8 : 12, PALETTE.text, {
          stroke: '#10121c',
          strokeThickness: 3,
        }),
      )
      .setOrigin(0.5)
      .setDepth(11)
    fitText(meterLabel, this.meter.w - 8, this.compact ? 8 : 12)

    const warnSize = this.compact ? 8 : 16
    const warnStyle = headlineStyle(warnSize, PALETTE.red, {
      stroke: '#10121c',
      strokeThickness: 4,
    })
    this.gaugeWarn = this.add
      .text(this.gauge.x, this.gauge.y - labelH * 1.6, '', warnStyle)
      .setOrigin(0, 0.5)
      .setDepth(40)
      .setVisible(false)
    this.potWarn = this.add
      .text(0, 0, '', warnStyle)
      .setOrigin(1, 0.5)
      .setDepth(40)
      .setVisible(false)

    const gloveKey = ensurePixelGrid(this, {
      key: `clay-glove-${this.state.colorOf(this.selfId, PALETTE.cyan).toString(16)}-${this.px}`,
      rows: GLOVE_ROWS,
      legend: {
        o: 0x10121c,
        G: this.state.colorOf(this.selfId, PALETTE.cyan),
        H: shade(this.state.colorOf(this.selfId, PALETTE.cyan), 0.5),
        C: shade(this.state.colorOf(this.selfId, PALETTE.cyan), -0.45),
      },
      pixelSize: this.px,
    })
    this.glove = this.add.image(0, 0, gloveKey).setDepth(20).setVisible(false)
    this.arrow = this.add
      .text(
        0,
        0,
        '',
        headlineStyle(this.compact ? 12 : 16, PALETTE.amber, {
          stroke: '#10121c',
          strokeThickness: 4,
        }),
      )
      .setOrigin(0.5)
      .setDepth(21)
      .setVisible(false)
    const size = avatarPx(this.compact ? 32 : 64)
    this.potter = new AvatarSprite(
      this,
      this.state.avatarOf(this.selfId),
      this.state.colorOf(this.selfId, PALETTE.cyan),
      size,
      'side',
    )
    this.potter.image
      .setPosition(this.stage.x + size / 2, this.potBase + wheelH - size / 2)
      .setDepth(7)
  }

  // The wheel head, its splash pan and the stand (static); the spinning marks are drawn per frame.
  private paintWheel(wheelH: number): void {
    const g = this.add.graphics().setDepth(5)
    const p = this.px
    const headW = Math.round((this.reach * 1.12) / p) * p
    const panW = Math.round((this.reach * 1.36) / p) * p
    const y = this.potBase
    g.fillStyle(STEEL_DARK, 1)
    g.fillRect(this.cx - panW, y + p, panW * 2, p * 3)
    g.fillStyle(shade(STEEL_DARK, -0.3), 1)
    g.fillRect(this.cx - panW + p, y + p * 4, panW * 2 - p * 2, p)
    g.fillStyle(STEEL, 1)
    g.fillRect(this.cx - headW, y, headW * 2, p * 2)
    g.fillStyle(shade(STEEL, 0.35), 1)
    g.fillRect(this.cx - headW, y, headW * 2, p)
    const standW = Math.round((this.reach * 0.5) / p) * p
    const legTop = y + p * 5
    g.fillStyle(0x2a2d38, 1)
    g.fillRect(this.cx - standW, legTop, standW * 2, Math.max(p, wheelH - p * 5))
    g.fillStyle(0x3a3e4c, 1)
    g.fillRect(this.cx - standW, legTop, p, Math.max(p, wheelH - p * 5))
  }

  // The model card: its name, its silhouette in porcelain, and your match.
  private buildCard(): void {
    const c = this.card
    const key = ensureBevelPanel(this, c.w, c.h, PALETTE.panel, this.compact ? 3 : 4, true)
    this.add.image(c.x, c.y, key).setOrigin(0, 0).setDepth(2)
    this.cardG = this.add.graphics().setDepth(4)
    const small = this.compact ? 8 : 12
    const pad = this.compact ? 6 : 12
    if (this.cardRow) {
      const tx = c.x + c.h + pad
      const tw = c.w - c.h - pad * 2
      const head = this.add
        .text(tx, c.y + pad, this.t('game.claySpin.model'), headlineStyle(small, PALETTE.dim))
        .setDepth(5)
      fitText(head, tw, small)
      this.modelName = this.add
        .text(tx, c.y + pad + small + 4, '', headlineStyle(this.compact ? 12 : 16, PALETTE.amber))
        .setDepth(5)
      this.matchText = this.add
        .text(tx, c.y + c.h - pad, '', headlineStyle(this.compact ? 16 : 24, PALETTE.text))
        .setOrigin(0, 1)
        .setDepth(5)
      this.wrecksText = this.add
        .text(c.x + c.w - pad, c.y + c.h - pad, '', headlineStyle(small, PALETTE.red))
        .setOrigin(1, 1)
        .setDepth(5)
    } else {
      const head = this.add
        .text(
          c.x + c.w / 2,
          c.y + pad + small / 2,
          this.t('game.claySpin.model'),
          headlineStyle(small, PALETTE.dim),
        )
        .setOrigin(0.5)
        .setDepth(5)
      fitText(head, c.w - pad * 2, small)
      this.modelName = this.add
        .text(c.x + c.w / 2, c.y + pad * 2 + small + 8, '', headlineStyle(16, PALETTE.amber))
        .setOrigin(0.5)
        .setDepth(5)
      this.matchText = this.add
        .text(c.x + c.w / 2, c.y + c.h - pad - 40, '', headlineStyle(32, PALETTE.text))
        .setOrigin(0.5)
        .setDepth(5)
      this.wrecksText = this.add
        .text(c.x + c.w / 2, c.y + c.h - pad, '', headlineStyle(small, PALETTE.red))
        .setOrigin(0.5, 1)
        .setDepth(5)
    }
  }

  // Paints the model's silhouette on the card (once the round's model is known).
  private paintModel(): void {
    const g = this.cardG
    if (!g) return
    g.clear()
    const c = this.card
    const pad = this.compact ? 6 : 12
    let h: number
    let cx: number
    let base: number
    if (this.cardRow) {
      h = c.h - pad * 2
      cx = c.x + pad + h / 2
      base = c.y + c.h - pad
    } else {
      const small = this.compact ? 8 : 12
      const top = c.y + pad * 3 + small + 24
      const bottom = c.y + c.h - pad - 84
      h = Math.max(24, Math.min(bottom - top, c.w - pad * 4))
      cx = c.x + c.w / 2
      base = top + h + Math.max(0, (bottom - top - h) / 2)
    }
    const px = Math.max(2, Math.round(h / 60))
    h = Math.floor(h / px) * px
    paintPot(g, (u) => sample(this.target, u), cx, base, h, h / 2, px, PORCELAIN)
    const name = this.t(`game.claySpin.models.${CLAY_MODELS[this.base?.model ?? 0]?.id ?? 'vase'}`)
    this.modelName?.setText(name)
    if (this.modelName) {
      const w = this.cardRow ? c.w - c.h - pad * 2 : c.w - pad * 2
      fitText(this.modelName, w, this.compact ? 12 : 16)
    }
  }

  private makeButton(rect: Rect, label: string, color: number): Button {
    const idle = ensureBevelPanel(this, rect.w, rect.h, color, this.compact ? 3 : 4, true)
    const lit = ensureBevelPanel(
      this,
      rect.w,
      rect.h,
      shade(color, 0.3),
      this.compact ? 3 : 4,
      true,
    )
    const image = this.add.image(rect.x, rect.y, idle).setOrigin(0, 0).setDepth(30)
    const text = this.add
      .text(
        rect.x + rect.w / 2,
        rect.y + rect.h / 2,
        label,
        headlineStyle(this.compact ? 12 : 16, PALETTE.text),
      )
      .setOrigin(0.5)
      .setDepth(31)
    fitText(text, rect.w - 12, this.compact ? 12 : 16)
    return { rect, image, text, idle, lit }
  }

  // --- Input -----------------------------------------------------------------------------------------

  private bindInput(): void {
    const kb = this.input.keyboard
    const hold = (keys: readonly string[], down: () => void, up: () => void): void => {
      for (const k of keys) {
        kb?.on(`keydown-${k}`, (e: KeyboardEvent) => {
          if (!e.repeat) down()
        })
        kb?.on(`keyup-${k}`, up)
      }
    }
    hold(
      ['UP', 'W'],
      () => this.vertical('up', true),
      () => this.vertical('up', false),
    )
    hold(
      ['DOWN', 'S'],
      () => this.vertical('down', true),
      () => this.vertical('down', false),
    )
    hold(
      ['LEFT', 'A'],
      () => this.setKeyPush('in', true),
      () => this.setKeyPush('in', false),
    )
    hold(
      ['RIGHT', 'D'],
      () => this.setKeyPush('out', true),
      () => this.setKeyPush('out', false),
    )
    hold(
      ['E', 'PAGE_UP'],
      () => this.pedalKey(1),
      () => this.pedalKey(0, 1),
    )
    hold(
      ['Q', 'PAGE_DOWN'],
      () => this.pedalKey(-1),
      () => this.pedalKey(0, -1),
    )
    const digits = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE']
    digits.forEach((d, n) => {
      this.onKey(d, () => this.setPedal(n * 100))
      this.onKey(`NUMPAD_${d}`, () => this.setPedal(n * 100))
    })
    this.onKey('ENTER', () => this.fire())

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.pointerDown(p))
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.pointerMove(p))
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.pointerUp(p))
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.pointerUp(p))
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (dy === 0) return
      if (inside(this.gauge, p.x, p.y)) this.nudgePedal(dy < 0 ? 1 : -1)
      else if (inside(this.stage, p.x, p.y) || inside(this.rail, p.x, p.y)) {
        const b = this.current
        if (b) this.sendCtl({ aim: Math.max(0, Math.min(1000, b.aim + (dy < 0 ? 50 : -50))) })
      }
    })
    const blur = (): void => {
      this.keyIn = false
      this.keyOut = false
      this.pushPointers.clear()
      this.pedalDir = 0
      this.railPointer = -1
      this.pedalPointer = -1
      if (this.vKeys.size) {
        this.vKeys.clear()
        if (this.current) this.sendCtl({ aim: this.current.hand })
      }
      this.updatePush()
    }
    this.game.events.on(Phaser.Core.Events.BLUR, blur)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.game.events.off(Phaser.Core.Events.BLUR, blur),
    )
  }

  private vertical(dir: 'up' | 'down', down: boolean): void {
    if (down) {
      this.vKeys.add(dir)
      this.sendCtl({ aim: dir === 'up' ? 1000 : 0 })
      return
    }
    if (!this.vKeys.delete(dir)) return
    const other = [...this.vKeys][0]
    if (other) this.sendCtl({ aim: other === 'up' ? 1000 : 0 })
    else if (this.current) this.sendCtl({ aim: this.current.hand })
  }

  private setKeyPush(which: 'in' | 'out', down: boolean): void {
    if (which === 'in') this.keyIn = down
    else this.keyOut = down
    this.updatePush()
  }

  // In, out or nothing, from the keys and the buttons held; sent when it changes.
  private updatePush(): void {
    let pin = this.keyIn
    let pout = this.keyOut
    for (const v of this.pushPointers.values()) {
      if (v < 0) pin = true
      else pout = true
    }
    const push = pin === pout ? 0 : pin ? -1 : 1
    this.btnIn?.image.setTexture(pin ? this.btnIn.lit : this.btnIn.idle)
    this.btnOut?.image.setTexture(pout ? this.btnOut.lit : this.btnOut.idle)
    if (push !== this.sentPush && this.sendCtl({ push })) this.sentPush = push
  }

  private pedalKey(dir: number, released?: number): void {
    if (released !== undefined) {
      if (this.pedalDir === released) this.pedalDir = 0
      return
    }
    this.pedalDir = dir
    this.pedalNext = this.time.now + NUDGE_DELAY_MS
    this.nudgePedal(dir)
  }

  private nudgePedal(dir: number): void {
    const b = this.current
    if (!b) return
    const v = Math.round(b.pedal / NUDGE) * NUDGE + dir * NUDGE
    this.setPedal(Math.max(0, Math.min(1000, v)))
  }

  private setPedal(v: number): void {
    const b = this.current
    if (b && b.pedal === v) return
    if (this.sendCtl({ pedal: v })) this.sfx.tick()
  }

  private pointerDown(p: Phaser.Input.Pointer): void {
    if (this.btnIn && inside(this.btnIn.rect, p.x, p.y)) {
      this.pushPointers.set(p.id, -1)
      this.updatePush()
    } else if (this.btnOut && inside(this.btnOut.rect, p.x, p.y)) {
      this.pushPointers.set(p.id, 1)
      this.updatePush()
    } else if (this.btnFire && inside(this.btnFire.rect, p.x, p.y)) this.fire()
    else if (inside(this.gauge, p.x, p.y)) {
      this.pedalPointer = p.id
      this.dragPedal = this.pedalAt(p.y)
    } else if (inside(this.rail, p.x, p.y) || inside(this.stage, p.x, p.y)) {
      this.railPointer = p.id
      this.dragAim = this.aimAt(p.y)
    }
  }

  private pointerMove(p: Phaser.Input.Pointer): void {
    if (p.id === this.railPointer) this.dragAim = this.aimAt(p.y)
    else if (p.id === this.pedalPointer) this.dragPedal = this.pedalAt(p.y)
  }

  private pointerUp(p: Phaser.Input.Pointer): void {
    if (this.pushPointers.delete(p.id)) this.updatePush()
    if (p.id === this.railPointer) this.railPointer = -1
    if (p.id === this.pedalPointer) this.pedalPointer = -1
  }

  // The hand height (0..1000) under screen y: a row's centre maps to that row.
  private aimAt(y: number): number {
    const rowH = this.potH / CLAY.rows
    const a = ((this.potBase - rowH / 2 - y) / ((CLAY.rows - 1) * rowH)) * 1000
    return Math.round(Math.max(0, Math.min(1000, a)))
  }

  private pedalAt(y: number): number {
    const v = ((this.gauge.y + this.gauge.h - y) / this.gauge.h) * 1000
    return Math.round(Math.max(0, Math.min(1000, v)) / 10) * 10
  }

  private fire(): void {
    const b = this.current
    if (!b || b.done || this.state.final) return
    const now = this.time.now
    if (b.downUntil >= 0) {
      this.sfx.tick()
      return
    }
    if (now < this.armedUntil) {
      this.armedUntil = 0
      this.send1({ op: 'fire' })
      return
    }
    this.armedUntil = now + ARM_MS
    this.sfx.click()
    if (this.btnFire) {
      this.btnFire.text.setText(this.t('game.claySpin.sure'))
      fitText(this.btnFire.text, this.btnFire.rect.w - 12, this.compact ? 12 : 16)
      punch(this, this.btnFire.text)
    }
  }

  // --- Commands and prediction -----------------------------------------------------------------------

  private roundNow(now: number): number {
    const base = this.base
    if (!base) return 0
    return base.t + (this.state.final ? 0 : this.clock.since(base.remainingMs, now))
  }

  private sendCtl(fields: { pedal?: number; aim?: number; push?: number }): boolean {
    return this.send1({ op: 'ctl', ...fields })
  }

  // One wheel command, sent with the moment it was pressed. False when nothing can be sent (before GO,
  // after the bell, once your piece is fired).
  private send1(cmd: Omit<ClayCmd, 'at'>): boolean {
    const base = this.base
    if (!base?.boards[this.selfId] || this.state.final) return false
    const now = this.time.now
    const rt = this.roundNow(now)
    if (rt < CLAY.startDelayMs || this.current?.done) return false
    const at = Math.round(rt)
    const seq = ++this.seq
    const full: ClayCmd = { ...cmd, at }
    this.pending.push({ ...full, seq, sentAt: now })
    this.sendInput({ kind: 'clay', ...full, seq })
    return true
  }

  private myCmds(view: WheelView): ClayCmd[] {
    const mine = this.pending
      .filter((p) => p.seq > view.ack)
      .map(({ seq: _s, sentAt: _a, ...cmd }) => cmd)
    return mine.length ? [...view.cmds, ...mine].sort((a, b) => a.at - b.at) : view.cmds
  }

  // Your wheel at round ms `t` (the step it's in and the next one, to ease between them).
  private predict(t: number): { b0: WheelBody; b1: WheelBody; f: number } | null {
    const base = this.base
    const view = base?.boards[this.selfId]
    if (!base || !view) return null
    const cmds = this.myCmds(view)
    const b0 = wheelClone(view.body)
    wheelRun(b0, t, cmds, this.target)
    // The next step takes only what b0 hasn't (b0 took everything pressed before it, unless it didn't
    // move at all).
    const b1 = wheelClone(b0)
    const rest = b0.t === view.body.t ? cmds : cmds.filter((c) => c.at >= b0.t)
    wheelRun(b1, b0.t + CLAY.stepMs, rest, this.target)
    const f = Math.max(0, Math.min(1, (t - b0.t) / CLAY.stepMs))
    return { b0, b1, f }
  }

  // --- Frame -----------------------------------------------------------------------------------------

  protected frame(snap: ClaySpinSnapshot | null, time: number, delta: number): void {
    if (!snap) return
    if (this.state.tick !== this.lastTick) {
      this.lastTick = this.state.tick
      this.onSnapshot(snap)
    }
    this.render(this.time.now, time, delta)
  }

  private onSnapshot(snap: ClaySpinSnapshot): void {
    const first = !this.started
    this.clock.sync(snap.remainingMs, this.time.now)
    this.started = true
    this.base = snap
    if (first) {
      this.target = clayTarget(snap.model)
      this.paintModel()
      this.layoutShelf(Object.keys(snap.boards))
      this.warmAvatars(
        [this.selfId],
        [
          ['side', 'idle', 0],
          ['side', 'happy', 0],
          ['side', 'hurt', 0],
        ],
      )
    }
    const me = snap.boards[this.selfId]
    if (me) {
      const now = this.time.now
      this.pending = this.pending.filter((p) => p.seq > me.ack && now - p.sentAt < PENDING_TTL_MS)
      if (first) this.seq = Math.max(this.seq, me.ack)
    }
    this.drawShelf(snap, first)
  }

  private render(now: number, time: number, delta: number): void {
    const rt = this.roundNow(now)
    this.updatePhase(rt)
    this.flushDrags(now)
    const pred = this.predict(rt)
    if (!pred) return
    const { b0, b1, f } = pred
    this.current = b0
    if (this.pedalDir !== 0 && now >= this.pedalNext) {
      this.pedalNext = now + NUDGE_MS
      this.nudgePedal(this.pedalDir)
    }
    if (this.armedUntil > 0 && now >= this.armedUntil) {
      this.armedUntil = 0
      this.btnFire?.text.setText(this.t('game.claySpin.fire'))
      if (this.btnFire) fitText(this.btnFire.text, this.btnFire.rect.w - 12, this.compact ? 12 : 16)
    }
    this.moments(b0, now)
    const speed = b0.speed + (b1.speed - b0.speed) * f
    // Full speed (240 RPM) turns the wheel four times a second.
    this.angle += (speed / 1000) * 25 * (Math.min(delta, 100) / 1000)
    this.drawWheel(b0.done ? 0 : speed)
    this.drawPot(b0, b1, f, now, time)
    this.drawGauge(b0, speed, time)
    this.drawRail(b0, b1, f)
    this.drawMeter(b0, time)
    this.drawWarnings(b0, rt, time)
    this.drawCard(b0)
    this.drawPotter(b0, time)
    this.prev = b0
  }

  // Dragged rail / pedal values go out at most every DRAG_SEND_MS.
  private flushDrags(now: number): void {
    const b = this.current
    if (this.dragAim >= 0 && now - this.lastAimSend >= DRAG_SEND_MS) {
      if (!b || b.aim !== this.dragAim) this.sendCtl({ aim: this.dragAim })
      this.lastAimSend = now
      if (this.railPointer < 0) this.dragAim = -1
    }
    if (this.dragPedal >= 0 && now - this.lastPedalSend >= DRAG_SEND_MS) {
      if (!b || b.pedal !== this.dragPedal) this.sendCtl({ pedal: this.dragPedal })
      this.lastPedalSend = now
      if (this.pedalPointer < 0) this.dragPedal = -1
    }
  }

  // Sounds and pops from what changed since the last frame.
  private moments(b: WheelBody, now: number): void {
    const prev = this.prev
    if (!prev) {
      this.bestMatch = b.match
      return
    }
    const size = this.compact ? 12 : 20
    if (b.wrecks > prev.wrecks) {
      this.slump = { r: [...prev.r], at: now }
      this.sfx.splat()
      shake(this, 0.008, 220)
      burst(this, this.cx, this.potBase - this.px * 4, CLAY_STYLE.mid, 22, 260)
      floatText(
        this,
        this.cx,
        this.potBase - this.potH * 0.45,
        this.quip('game.claySpin.collapsed', `${this.selfId}:${b.wrecks}`),
        PALETTE.red,
        size,
      )
      this.sentPush = 0
    }
    if (prev.downUntil >= 0 && b.downUntil < 0) {
      this.landAt = now
      this.sfx.land()
    }
    if (!prev.done && b.done) this.onFired(b)
    if (!b.done && b.downUntil < 0) {
      for (const m of MILESTONES) {
        if (b.match >= m && this.bestMatch < m) {
          this.sfx.coin()
          floatText(
            this,
            this.card.x + this.card.w / 2,
            this.matchText?.y ?? this.card.y,
            `${Math.floor(m / 10)}%!`,
            PALETTE.lime,
            size,
          )
        }
      }
      this.bestMatch = Math.max(this.bestMatch, b.match)
    }
    if (b.strain >= 450 && prev.strain < 450) this.sfx.crack()
    if (b.strain >= 750 && now >= this.crackAt) {
      this.crackAt = now + 380
      this.sfx.crack()
    }
    if (b.speed > CLAY.fast && prev.speed <= CLAY.fast) this.sfx.urgent()
    const press = Math.abs(b.press)
    if (press > 250 && b.speed > 0 && b.downUntil < 0 && now >= this.squishAt) {
      this.squishAt = now + SQUISH_MS
      this.sfx.squish(press / 1000)
      const g = this.glovePos(b)
      if (g) burst(this, g.x, g.y, WET, 2, 90)
    }
  }

  private onFired(b: WheelBody): void {
    this.sfx.whoosh()
    this.sfx.fanfare()
    ring(this, this.cx, this.potBase - this.potH / 2, PALETTE.amber, this.reach)
    burst(this, this.cx, this.potBase - this.potH / 2, this.state.colorOf(this.selfId), 24, 240)
    this.showFired(b.match)
  }

  private showFired(match: number): void {
    if (this.firedShown || !this.banner) return
    this.firedShown = true
    const text = this.t('game.claySpin.fired', { n: Math.floor(match / 10) })
    this.banner.setFontSize(fitFontSize(text, this.scale.width * 0.9, this.compact ? 24 : 32))
    showBanner(this, this.banner, text, PALETTE.amber)
    if (!this.state.final) {
      this.subline?.setText(this.t('game.common.waiting')).setVisible(true)
      if (this.subline) fitText(this.subline, this.scale.width * 0.9, this.compact ? 8 : 16)
    }
  }

  // Where the glove sits for the hand's height (null while no piece is on the wheel).
  private glovePos(b: WheelBody): { x: number; y: number; r: number } | null {
    if (b.downUntil >= 0) return null
    const u = (handRow(b.hand) + 0.5) / CLAY.rows
    const r = sample(b.r, u) * this.reach
    return { x: this.cx + r, y: this.potBase - u * this.potH, r }
  }

  private drawWheel(speed: number): void {
    const g = this.wheelG
    if (!g) return
    g.clear()
    const p = this.px
    const headW = Math.round((this.reach * 1.12) / p) * p
    // Marks round the wheel head's rim, running past as it spins.
    for (let k = 0; k < 6; k++) {
      const a = this.angle + (k * Math.PI) / 3
      if (Math.cos(a) <= 0) continue
      const x = Math.round((this.cx + Math.sin(a) * headW * 0.94) / p) * p
      g.fillStyle(speed > CLAY.fast ? PALETTE.red : STEEL_DARK, 1)
      g.fillRect(x - p / 2, this.potBase + p, p, p)
    }
  }

  private drawPot(b0: WheelBody, b1: WheelBody, f: number, now: number, time: number): void {
    const g = this.potG
    const ghost = this.ghostG
    if (!g || !ghost) return
    g.clear()
    ghost.clear()
    const p = this.px
    const slump = this.slump
    if (slump && now - slump.at < SLUMP_MS) {
      const k = (now - slump.at) / SLUMP_MS
      const h = Math.max(p * 2, Math.round((this.potH * (1 - 0.82 * k)) / p) * p)
      const spread = 1 + 0.8 * k
      paintPot(
        g,
        (u) => Math.min(1.25, sample(slump.r, u) * spread),
        this.cx,
        this.potBase,
        h,
        this.reach,
        p,
        { ...CLAY_STYLE, mid: shade(CLAY_STYLE.mid, -0.25 * k) },
      )
    } else if (b0.downUntil >= 0) {
      // A smear of mud on the wheel head until the next lump lands.
      g.fillStyle(MUD, 1)
      const w = Math.round((this.reach * 0.9) / p) * p
      g.fillRect(this.cx - w, this.potBase - p, w * 2, p)
    } else {
      const drop = this.landAt >= 0 ? Math.min(1, (now - this.landAt) / DROP_MS) : 1
      const lift = Math.round(((1 - drop) * (1 - drop) * this.potH * 0.5) / p) * p
      const wobble =
        b0.done || b0.strain < 150
          ? 0
          : Math.round((Math.sin(time * 0.03) * (b0.strain / 1000) * this.reach * 0.07) / p) * p
      const cx = this.cx + wobble
      const base = this.potBase - lift
      const radius = (u: number): number => sample(b0.r, u) * (1 - f) + sample(b1.r, u) * f
      const style = b0.done ? glaze(this.state.colorOf(this.selfId, PALETTE.cyan)) : CLAY_STYLE
      paintPot(g, radius, cx, base, this.potH, this.reach, p, style, !b0.done)
      if (!b0.done) this.paintSurface(g, b0, radius, cx, base, time)
      else if (now - this.glazeShine(b0) < 900) this.paintShine(g, radius, cx, base, now)
    }
    // The model: dots up both sides, green where your clay is on it.
    const n = Math.round(this.potH / p)
    for (let k = 0; k < n; k += 2) {
      const u = (k + 0.5) / n
      const t = sample(this.target, u)
      const w = Math.round((t * this.reach) / p) * p
      const on = b0.downUntil < 0 && Math.abs(sample(b0.r, u) - t) * CLAY.full <= ON_MODEL
      ghost.fillStyle(on ? PALETTE.lime : PALETTE.cyan, on ? 0.95 : 0.8)
      const y = this.potBase - (k + 1) * p
      ghost.fillRect(this.cx - w - p, y, p, p)
      ghost.fillRect(this.cx + w, y, p, p)
    }
  }

  // Client time the piece was fired (for the glaze's shine), remembered once.
  private glazeShine(b: WheelBody): number {
    if (this.shineFrom < 0 && b.done) this.shineFrom = this.time.now
    return this.shineFrom
  }

  // A white glint sweeping up the fresh glaze.
  private paintShine(
    g: Phaser.GameObjects.Graphics,
    radius: (u: number) => number,
    cx: number,
    base: number,
    now: number,
  ): void {
    const p = this.px
    const n = Math.round(this.potH / p)
    const k0 = Math.floor(((now - this.shineFrom) / 900) * n)
    g.fillStyle(0xffffff, 0.75)
    for (let k = Math.max(0, k0 - 3); k <= Math.min(n - 1, k0); k++) {
      const w = Math.round((radius((k + 0.5) / n) * this.reach) / p) * p
      if (w >= p * 2) g.fillRect(cx - w + p, base - (k + 1) * p, w * 2 - p * 2, p)
    }
  }

  // Specks running round the turning clay, the wet band under your hand, and red where it's failing.
  private paintSurface(
    g: Phaser.GameObjects.Graphics,
    b: WheelBody,
    radius: (u: number) => number,
    cx: number,
    base: number,
    time: number,
  ): void {
    const p = this.px
    g.fillStyle(CLAY_STYLE.dark, 1)
    for (let i = 0; i < 16; i++) {
      const u = ((i * 0.137 + 0.04) % 0.94) + 0.02
      const a = this.angle + i * 2.4
      if (Math.cos(a) < 0.15) continue
      const w = radius(u) * this.reach
      const x = Math.round((cx + Math.sin(a) * (w - p)) / p) * p
      g.fillRect(x - p / 2, Math.round((base - u * this.potH) / p) * p, p, p)
    }
    const n = Math.round(this.potH / p)
    const edge = (u0: number, u1: number, color: number): void => {
      g.fillStyle(color, 1)
      for (let k = Math.max(0, Math.floor(u0 * n)); k < Math.min(n, Math.ceil(u1 * n)); k++) {
        const w = Math.round((radius((k + 0.5) / n) * this.reach) / p) * p
        if (w < p) continue
        const y = base - (k + 1) * p
        g.fillRect(cx - w, y, p, p)
        g.fillRect(cx + w - p, y, p, p)
      }
    }
    if (b.press !== 0) {
      const row = handRow(b.hand)
      edge((row - 1.2) / CLAY.rows, (row + 2.2) / CLAY.rows, WET)
    }
    const faults = wheelFaults(b)
    const blink = Math.floor(time / 160) % 2 === 0
    if (blink && faults.thinRow >= 0)
      edge((faults.thinRow - 0.5) / CLAY.rows, (faults.thinRow + 1.5) / CLAY.rows, PALETTE.red)
    if (blink && faults.overRow >= 0)
      edge((faults.overRow - 0.5) / CLAY.rows, (faults.overRow + 1.5) / CLAY.rows, PALETTE.red)
    if (b.strain >= 600) {
      // Cracks open as it's about to go.
      g.fillStyle(CLAY_STYLE.edge, 1)
      const count = Math.round((b.strain - 550) / 60)
      for (let i = 0; i < count; i++) {
        const u = ((i * 0.311 + 0.13) % 0.86) + 0.07
        const w = radius(u) * this.reach
        const x = Math.round((cx - w * 0.6 + ((i * 0.47) % 1) * w * 1.2) / p) * p
        const y = Math.round((base - u * this.potH) / p) * p
        g.fillRect(x, y, p, p * 3)
        g.fillRect(x + p, y + p * 2, p, p * 2)
      }
    }
  }

  private drawGauge(b: WheelBody, speed: number, time: number): void {
    const g = this.gaugeG
    if (!g) return
    g.clear()
    const r = this.gauge
    const yOf = (v: number): number => r.y + r.h - (v / 1000) * r.h
    g.fillStyle(0x0c0d14, 1)
    g.fillRect(r.x, r.y, r.w, r.h)
    g.fillStyle(0x4a1c26, 1)
    g.fillRect(r.x + 2, yOf(CLAY.slow), r.w - 4, r.y + r.h - yOf(CLAY.slow))
    g.fillRect(r.x + 2, r.y, r.w - 4, yOf(CLAY.fast) - r.y)
    g.fillStyle(0x1e4a26, 1)
    g.fillRect(r.x + 2, yOf(CLAY.fast), r.w - 4, yOf(CLAY.slow) - yOf(CLAY.fast))
    const good = speed >= CLAY.slow && speed <= CLAY.fast
    const flash = !good && b.speed > 0 && Math.floor(time / 150) % 2 === 0
    g.fillStyle(good ? PALETTE.lime : flash ? PALETTE.text : PALETTE.red, 1)
    const barW = Math.round(r.w * 0.44)
    const sy = yOf(Math.max(0, Math.min(1000, speed)))
    g.fillRect(r.x + (r.w - barW) / 2, sy, barW, r.y + r.h - sy)
    // The pedal: where the wheel is heading.
    const py = Math.round(yOf(b.pedal))
    g.fillStyle(PALETTE.text, 1)
    g.fillRect(r.x, py - 2, r.w, 4)
    g.fillRect(r.x + r.w, py - 6, 4, 12)
    const rpm = Math.round(speed * 0.24)
    if (this.rpm && rpm !== this.shownRpm) {
      this.shownRpm = rpm
      this.rpm.setText(this.t('game.claySpin.rpm', { n: rpm }))
      fitText(this.rpm, r.w + 32, this.compact ? 8 : 12)
    }
  }

  private drawRail(b0: WheelBody, b1: WheelBody, f: number): void {
    const g = this.railG
    if (!g) return
    g.clear()
    const r = this.rail
    const rowH = this.potH / CLAY.rows
    const yOf = (a: number): number => this.potBase - rowH / 2 - (a / 1000) * (CLAY.rows - 1) * rowH
    const x = r.x + r.w / 2
    g.fillStyle(0x0c0d14, 1)
    g.fillRect(x - 5, r.y, 10, r.h)
    g.fillStyle(PALETTE.frame, 1)
    for (let i = 0; i <= 4; i++) g.fillRect(x - 10, Math.round(yOf(i * 250)) - 1, 20, 2)
    const color = this.state.colorOf(this.selfId, PALETTE.cyan)
    const aimY = Math.round(yOf(b0.aim))
    g.lineStyle(2, PALETTE.text, 1)
    g.strokeRect(x - r.w / 2 + 4, aimY - 6, r.w - 8, 12)
    const hand = b0.hand + (b1.hand - b0.hand) * f
    const hy = Math.round(yOf(hand))
    g.fillStyle(color, 1)
    g.fillRect(x - r.w / 2 + 8, hy - 4, r.w - 16, 8)
    // The glove on the piece.
    const glove = this.glove
    const arrow = this.arrow
    if (!glove || !arrow) return
    const pos = this.glovePos({ ...b0, hand })
    if (!pos || b0.done) {
      glove.setVisible(false)
      arrow.setVisible(false)
      return
    }
    const p = this.px
    const gw = glove.width
    const press = b0.press
    const outward = press > 0
    glove.setVisible(true).setFlipX(outward)
    const touch = Math.abs(press) > 0 ? 0 : p * 3
    glove.setPosition(
      outward ? this.cx + pos.r - gw / 2 - p : this.cx + pos.r + gw / 2 - p + touch,
      pos.y,
    )
    glove.setAlpha(outward ? 0.9 : 1)
    if (press === 0) arrow.setVisible(false)
    else {
      arrow
        .setVisible(true)
        .setText(outward ? '▶' : '◀')
        .setColor(hexToCss(Math.abs(press) > 700 ? PALETTE.orange : PALETTE.amber))
        .setPosition(this.cx + pos.r + gw + p * 4, pos.y)
    }
  }

  private drawMeter(b: WheelBody, time: number): void {
    const g = this.meterG
    if (!g) return
    g.clear()
    const r = this.meter
    g.fillStyle(0x0c0d14, 1)
    g.fillRect(r.x, r.y, r.w, r.h)
    const s = b.downUntil >= 0 ? 0 : b.strain
    if (s <= 0) return
    const color = s < 400 ? PALETTE.lime : s < 700 ? PALETTE.amber : PALETTE.red
    if (s >= 700 && Math.floor(time / 120) % 2 === 0) return
    g.fillStyle(color, 1)
    g.fillRect(r.x + 2, r.y + 2, Math.round(((r.w - 4) * Math.min(1000, s)) / 1000), r.h - 4)
  }

  // What's going wrong, said next to where it's going wrong (and the first thing to do at GO).
  private drawWarnings(b: WheelBody, rt: number, time: number): void {
    const gw = this.gaugeWarn
    const pw = this.potWarn
    if (!gw || !pw) return
    const on = Math.floor(time / 260) % 2 === 0
    let gaugeText = ''
    let potText = ''
    let potRow = -1
    let start = false
    if (!b.done && b.downUntil < 0 && rt >= CLAY.startDelayMs && !this.state.final) {
      const f = wheelFaults(b)
      start = b.pedal === 0 && b.speed === 0
      if (start)
        gaugeText = this.t(
          this.compact ? 'game.claySpin.startWheelShort' : 'game.claySpin.startWheel',
        )
      else if (f.slow) gaugeText = this.t('game.claySpin.tooSlow')
      else if (f.fast) gaugeText = this.t('game.claySpin.tooFast')
      if (f.thinRow >= 0) {
        potText = this.t('game.claySpin.thin')
        potRow = f.thinRow
      } else if (f.overRow >= 0) {
        potText = this.t('game.claySpin.overhang')
        potRow = f.overRow
      }
    }
    // The first thing to do stays up over the piece; a fault blinks by the gauge.
    gw.setVisible(gaugeText !== '' && (on || start))
    if (gaugeText && gw.text !== gaugeText) {
      gw.setText(gaugeText)
      gw.setColor(hexToCss(start ? PALETTE.amber : PALETTE.red))
      if (start) {
        gw.setOrigin(0.5).setPosition(this.cx, this.potBase - this.potH * 0.82)
        fitText(gw, this.stage.w - 8, this.compact ? 12 : 16)
      } else {
        gw.setOrigin(0, 0.5).setPosition(this.gauge.x, this.gauge.y - (this.compact ? 22 : 35))
        fitText(gw, this.reach + this.gauge.w, this.compact ? 8 : 16)
      }
    }
    pw.setVisible(potText !== '' && on)
    if (potText) {
      if (pw.text !== potText) pw.setText(potText)
      const u = (potRow + 0.5) / CLAY.rows
      const w = sample(b.r, u) * this.reach
      pw.setPosition(this.cx - w - this.px * 3, this.potBase - u * this.potH)
      pw.setX(Math.max(pw.width + 4, pw.x))
    }
  }

  private drawCard(b: WheelBody): void {
    const pct = Math.floor(b.match / 10)
    if (pct !== this.shownMatch) {
      this.shownMatch = pct
      const color =
        pct >= 90
          ? PALETTE.cyan
          : pct >= 75
            ? PALETTE.lime
            : pct >= 50
              ? PALETTE.amber
              : PALETTE.text
      this.matchText?.setText(this.t('game.claySpin.match', { n: pct })).setColor(hexToCss(color))
      if (this.matchText) {
        const w = this.cardRow ? this.card.w - this.card.h - 24 : this.card.w - 16
        fitText(this.matchText, w, this.cardRow ? (this.compact ? 16 : 24) : 32)
      }
      this.hud?.setScore(this.t('game.claySpin.score', { n: pct }))
    }
    if (b.wrecks !== this.shownWrecks) {
      this.shownWrecks = b.wrecks
      this.wrecksText?.setText(b.wrecks > 0 ? this.t('game.claySpin.wrecks', { n: b.wrecks }) : '')
    }
    // Also after a relayout restart, once the piece is fired.
    if ((b.done || this.state.final) && !this.firedShown) this.showFired(b.match)
  }

  private drawPotter(b: WheelBody, time: number): void {
    const potter = this.potter
    if (!potter) return
    const mood =
      b.downUntil >= 0 || b.strain >= 600 ? 'hurt' : b.done || b.match >= 800 ? 'happy' : 'idle'
    potter.setExpression(mood).tick(time)
  }

  // --- The shelf: everyone's piece ---------------------------------------------------------------------

  private layoutShelf(ids: readonly string[]): void {
    const s = this.shelf
    const n = Math.max(1, ids.length)
    const minW = this.compact ? 58 : 100
    const cols = Math.min(n, Math.max(Math.ceil(n / this.shelfRows), Math.floor(s.w / minW)))
    const rows = Math.ceil(n / cols)
    const cellW = s.w / cols
    const cellH = Math.min(s.h / rows, (this.compact ? 40 : 58) * 1.4)
    const top = s.y + (s.h - cellH * rows) / 2
    const labelH = this.compact ? 12 : 16
    const shelfG = this.add.graphics().setDepth(2)
    this.cells = ids.map((id, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      // Center a short last row.
      const inRow = row === rows - 1 ? n - row * cols : cols
      const x0 = s.x + (s.w - inRow * cellW) / 2 + col * cellW
      const y0 = top + row * cellH
      const potH = Math.max(12, Math.floor((cellH - labelH - 6) / 4) * 4)
      const base = y0 + 2 + potH
      shelfG.fillStyle(0x3a2a1e, 1)
      shelfG.fillRect(x0 + 4, base, cellW - 8, 3)
      const g = this.add.graphics().setDepth(3)
      const label = this.add
        .text(
          x0 + cellW / 2,
          base + 4 + labelH / 2,
          '',
          bodyStyle(this.compact ? 10 : 13, this.state.colorOf(id)),
        )
        .setOrigin(0.5)
        .setDepth(3)
      return {
        id,
        g,
        label,
        cx: x0 + cellW / 2,
        base,
        potH,
        key: '',
        wrecks: -1,
        done: false,
        cellW,
      }
    })
  }

  private drawShelf(snap: ClaySpinSnapshot, first: boolean): void {
    const now = this.time.now
    for (const cell of this.cells) {
      const body = snap.boards[cell.id]?.body
      if (!body) continue
      const down = body.downUntil >= 0
      const key = `${body.done}|${down}|${body.match}|${body.r.join(',')}`
      if (key !== cell.key) {
        cell.key = key
        const g = cell.g
        g.clear()
        const px = 2
        if (down) {
          g.fillStyle(MUD, 1)
          const w = Math.round((cell.potH * 0.45) / px) * px
          g.fillRect(cell.cx - w, cell.base - px * 2, w * 2, px * 2)
        } else {
          const style = body.done ? glaze(this.state.colorOf(cell.id)) : CLAY_STYLE
          paintPot(
            g,
            (u) => sample(body.r, u),
            cell.cx,
            cell.base,
            cell.potH,
            cell.potH / 2,
            px,
            style,
          )
        }
        const pct = Math.floor(body.match / 10)
        cell.label.setText(`${body.done ? '★' : ''}${this.label(cell.id)} ${pct}%`)
        fitText(cell.label, cell.cellW - 6, this.compact ? 10 : 13)
      }
      if (!first && cell.id !== this.selfId) {
        if (cell.wrecks >= 0 && body.wrecks > cell.wrecks && now >= this.rivalSfxAt) {
          this.rivalSfxAt = now + RIVAL_SFX_MS
          this.sfx.quiet(() => this.sfx.crash(), 0.35)
          burst(this, cell.cx, cell.base - 6, CLAY_STYLE.mid, 8, 120)
        }
        if (!cell.done && body.done && now >= this.rivalSfxAt) {
          this.rivalSfxAt = now + RIVAL_SFX_MS
          this.sfx.quiet(() => this.sfx.pop(), 0.4)
          ring(this, cell.cx, cell.base - cell.potH / 2, this.state.colorOf(cell.id), 20)
        }
      }
      cell.wrecks = body.wrecks
      cell.done = body.done
    }
  }

  private updatePhase(rt: number): void {
    if (this.phase !== 'ready') return
    const banner = this.banner
    if (rt < CLAY.startDelayMs && !this.state.final) {
      if (banner && !banner.visible) {
        const text = this.t('game.claySpin.ready')
        banner.setFontSize(fitFontSize(text, this.scale.width * 0.9, this.compact ? 24 : 32))
        showBanner(this, banner, text, PALETTE.amber)
        this.subline?.setText(this.t('game.claySpin.readySub')).setVisible(true)
        if (this.subline) fitText(this.subline, this.scale.width * 0.9, this.compact ? 8 : 16)
      }
      return
    }
    this.phase = 'go'
    banner?.setVisible(false)
    this.subline?.setVisible(false)
    if (rt < CLAY.startDelayMs + 300) this.sfx.go()
  }
}
