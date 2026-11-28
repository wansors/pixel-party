import {
  AVATARS,
  BURRITO,
  type BurritoOrder,
  type BurritoRushSnapshot,
  grillState,
  type KitchenBody,
  type KitchenCmd,
  type KitchenOp,
  type KitchenView,
  kitchenClone,
  kitchenRun,
  ORDER_MISSED,
  ORDER_OPEN,
  ORDER_SERVED,
  orderDeadline,
  PALETTE,
} from '@pp/shared'
import type Phaser from 'phaser'
import { AvatarSprite, avatarPx, ensureAvatarTexture } from '../avatars'
import { addBanner, burst, floatText, punch, ring, showBanner } from '../fx'
import { ServerClock } from '../netcode/ServerClock'
import {
  bodyStyle,
  ensureBevelPanel,
  ensurePixelGrid,
  fitFontSize,
  fitText,
  headlineStyle,
  shade,
} from '../pixelStyle'
import { YouMarker } from '../playerMarks'
import { PlayerStrip } from '../playerStrip'
import { MiniGameScene, type SceneDeps } from './MiniGameScene'

const PENDING_TTL_MS = 2000
const WALL = 0x3b2a22
const TILE = 0x4a372c
const STEEL = 0x5a606e
const STEEL_DARK = 0x2a2e38
const PAPER = 0xf4ecd8
const WOOD = 0xa8743e
const BIN_PANEL = 0x6a4a34
// Customers wear muted colours, so they never pass for a player.
const CROWD_COLORS = [0x9a8f7a, 0x7a8a9a, 0x8a7a9a, 0x7a9a86]
// Sizzle puffs per griddle slot at most this often.
const PUFF_MS = 320

// Fillings: chicken, beef, veggies — one shape each, painted raw, cooked and burnt.
const FILLING_ROWS = [
  [
    '___oooo_____',
    '__oCCCCo____',
    '_oCCHHCCo___',
    '_oCCHCCCCo__',
    '_oCCCCCCCo__',
    '__oCCCCCCo__',
    '___ooCCCo___',
    '_____oBBo___',
    '____oBBBBo__',
    '_____o__o___',
  ],
  [
    '____oooooo__',
    '__ooMMMMMMo_',
    '_oMMWMMMMMMo',
    'oMMMMMMMWMMo',
    'oMWMMMMMMMMo',
    'oMMMMMMWMMo_',
    '_oMMMMMMMo__',
    '__ooooooo___',
  ],
  [
    '___S________',
    '__oSo__ooo__',
    '_oGGGooRRRo_',
    'oGHGGGoRrRRo',
    'oGGGGGoRRRRo',
    'oGGGGGoRRRo_',
    '_oGGGo_oRRo_',
    '__ooo___oo__',
  ],
]
const FILLING_LEGENDS: Record<'raw' | 'cooked' | 'burnt', Record<string, number>[]> = {
  raw: [
    { o: 0xb05a5a, C: 0xf0a8a0, H: 0xffd4cc, B: 0xf4f0e6 },
    { o: 0x8a1a24, M: 0xd8404a, W: 0xf6c8c8 },
    { o: 0x2a5a1a, S: 0x4a7a2a, G: 0x5fc24a, H: 0xa8ee88, R: 0xe04a3a, r: 0xff9a80 },
  ],
  cooked: [
    { o: 0x6a3410, C: 0xd98c3a, H: 0xf2c070, B: 0xf4f0e6 },
    { o: 0x3a1a0a, M: 0x7a3e22, W: 0xc8945a },
    { o: 0x1e3a12, S: 0x3a5a1a, G: 0x3f8a2e, H: 0x6fb44a, R: 0xb0342a, r: 0xd8664a },
  ],
  burnt: [
    { o: 0x0e0a08, C: 0x3a302a, H: 0x5a4a40, B: 0x8a8070 },
    { o: 0x0e0a08, M: 0x2e2420, W: 0x4a3a30 },
    { o: 0x0e0a08, S: 0x2a2620, G: 0x302a24, H: 0x4a4038, R: 0x3a2a24, r: 0x4a3a30 },
  ],
}

// Toppings: rice, beans, cheese, salsa.
const BOWL = { o: 0x2a3a5a, B: 0x4a6a9a }
const TOPPING_ROWS = [
  ['__wwwwww__', '_wwWwwwWw_', 'wwwwwWwwww', 'oBBBBBBBBo', '_oBBBBBBo_', '__oooooo__'],
  ['__bbdbbb__', '_bdbbbdbb_', 'bbbbdbbbdb', 'oBBBBBBBBo', '_oBBBBBBo_', '__oooooo__'],
  [
    '______oo__',
    '____ooYYo_',
    '__ooYYYYYo',
    'ooYYhYYYYo',
    'oYYYYYYhYo',
    'oYhYYYYYYo',
    'oooooooooo',
  ],
  ['__rrgrrr__', '_rrrrrrgr_', 'rgrrrrrrrr', 'oBBBBBBBBo', '_oBBBBBBo_', '__oooooo__'],
]
const TOPPING_LEGENDS: Record<string, number>[] = [
  { ...BOWL, w: 0xf4f2e8, W: 0xc8c4b4 },
  { ...BOWL, b: 0x6a2e1e, d: 0xa8583a },
  { o: 0x9a7420, Y: 0xffcf4b, h: 0xd8a830 },
  { ...BOWL, r: 0xe0402a, g: 0x5fc24a },
]
// A wrapped burrito (SERVE, and the one flying to its ticket) and the bin.
const WRAP_ROWS = [
  '___oooooooo___',
  '_ooTTTTTTTToo_',
  'oTTTtTTTTtTTFo',
  'oTTTTTTtTTTTFo',
  'oTtTTTTTTTTTFo',
  '_ooTTTTTTTToo_',
  '___oooooooo___',
]
const BIN_ROWS = [
  '___oooo___',
  '_oooooooo_',
  'oLLLLLLLLo',
  '_oooooooo_',
  '_oCcCcCco_',
  '_oCcCcCco_',
  '_oCcCcCco_',
  '_oCcCcCco_',
  '_oCcCcCco_',
  '__oooooo__',
]
const FILLING_KEYS = ['ONE', 'TWO', 'THREE'] as const
const FILLING_LABELS = ['1', '2', '3']
const SLOT_KEYS = ['Q', 'W', 'E'] as const
const TOPPING_KEYS = ['A', 'S', 'D', 'F'] as const
const FILLING_NAMES = ['chicken', 'beef', 'veggie'] as const
const TOPPING_NAMES = ['rice', 'beans', 'cheese', 'salsa'] as const

interface PendingCmd extends KitchenCmd {
  seq: number
  sentAt: number
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface TicketView {
  index: number
  x: number
  panel: Phaser.GameObjects.Image
  face: Phaser.GameObjects.Image
  filling: Phaser.GameObjects.Image
  toppings: Phaser.GameObjects.Image[]
  angry: boolean
}

interface SlotView {
  rect: Rect
  item: Phaser.GameObjects.Image
  key: Phaser.GameObjects.Text | undefined
  puffAt: number
}

// Burrito Rush canvas (D58). Your kitchen: the ticket rail at the top (each customer's face, the
// filling and toppings they want, a patience bar running down), the griddle in the middle (three
// slots, each with a cook bar: raw, then the green "done" window, then burnt), and below it the
// fillings and toppings to grab, the board with your tortilla, SERVE and the bin. Your avatar runs the
// griddle. Everything is predicted with the shared kitchen rules from the last judged state and the
// commands you've sent, so a filling hits the griddle on the frame you press it. Keyboard rows match the
// screen rows: 1 2 3 grill, Q W E take off, A S D F toppings, SPACE serve, X bin; or click / tap.
// Rivals' scores run along a strip at the bottom.
export class BurritoRushScene extends MiniGameScene<BurritoRushSnapshot> {
  private compact = false
  private readonly clock = new ServerClock()
  private base?: BurritoRushSnapshot
  private pending: PendingCmd[] = []
  private seq = 0
  private lastTick = -1
  private started = false
  private phase: 'ready' | 'go' = 'ready'
  private rail: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private ticketW = 0
  private px = 2
  private slots: SlotView[] = []
  private bars?: Phaser.GameObjects.Graphics
  private patience?: Phaser.GameObjects.Graphics
  private tickets = new Map<number, TicketView>()
  private board: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private boardFilling?: Phaser.GameObjects.Image
  private boardToppings: Phaser.GameObjects.Image[] = []
  private serveBtn?: Phaser.GameObjects.Image
  private chef?: AvatarSprite
  private you?: YouMarker
  private strip?: PlayerStrip
  private banner?: Phaser.GameObjects.Text
  private subline?: Phaser.GameObjects.Text
  private prev?: KitchenBody
  private shownScore = -1
  private moodUntil = 0
  private puffs: Phaser.GameObjects.Image[] = []

  constructor(...deps: SceneDeps) {
    super('burrito-rush', ...deps)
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
    this.slots = []
    this.tickets = new Map()
    this.boardToppings = []
    this.prev = undefined
    this.shownScore = -1
    this.moodUntil = 0
    this.puffs = []

    const { width, height } = this.scale
    this.compact = Math.min(width, height) < 520
    const portrait = height > width
    const pad = this.compact ? 8 : 16
    const hintH = this.compact ? 20 : 26
    const stripSize = this.compact ? 11 : 13
    const stripH = PlayerStrip.rowH(stripSize) * (portrait ? 3 : 2) + pad / 2
    const top = this.top + pad / 2
    const availH = height - top - hintH - stripH - pad
    const cw = Math.round(Math.min(width - pad * 2, portrait ? width : availH * 1.9))
    const area: Rect = { x: Math.round((width - cw) / 2), y: top, w: cw, h: availH }
    this.px = Math.max(2, Math.round(Math.min(cw, availH * 1.6) / 260))

    this.paintKitchen(area)
    const gap = this.compact ? 6 : 10
    let y = area.y
    const take = (frac: number): Rect => {
      const r = { x: area.x, y, w: area.w, h: Math.round(area.h * frac) - gap }
      y += Math.round(area.h * frac)
      return r
    }
    this.rail = take(portrait ? 0.21 : 0.26)
    this.ticketW = Math.floor(Math.min((this.rail.w - gap * 3) / BURRITO.rail, this.rail.h * 1.3))
    const griddle = take(portrait ? 0.25 : 0.33)
    this.buildGriddle(griddle)
    if (portrait) {
      const fills = take(0.15)
      const tops = take(0.15)
      const bottom = take(0.24)
      this.buildBins(fills, tops)
      this.buildBoard(bottom)
    } else {
      const controls = take(0.41)
      const left = { ...controls, w: Math.round(controls.w * 0.6) }
      const half = Math.round(left.h / 2)
      this.buildBins(
        { ...left, h: half - gap / 2 },
        { ...left, y: left.y + half + gap / 2, h: half - gap / 2 },
      )
      this.buildBoard({
        x: left.x + left.w + gap * 2,
        y: controls.y,
        w: controls.w - left.w - gap * 2,
        h: controls.h,
      })
    }
    this.bars = this.add.graphics().setDepth(8)
    this.patience = this.add.graphics().setDepth(22)

    this.strip = new PlayerStrip(
      this,
      width / 2,
      area.y + area.h + pad / 2 + PlayerStrip.rowH(stripSize) / 2,
      width - pad * 2,
      stripSize,
      portrait ? 3 : 2,
    )
    const hint = this.add
      .text(
        width / 2,
        height - hintH / 2,
        this.t(this.compact ? 'game.burritoRush.hintShort' : 'game.burritoRush.hint'),
        bodyStyle(this.compact ? 11 : 14, PALETTE.dim),
      )
      .setOrigin(0.5)
      .setDepth(60)
    fitText(hint, width - 16, this.compact ? 11 : 14)
    const midY = griddle.y + griddle.h / 2
    this.banner = addBanner(this)
    this.banner.setPosition(width / 2, midY - (this.compact ? 14 : 20))
    this.subline = this.add
      .text(
        width / 2,
        midY + (this.compact ? 18 : 26),
        '',
        headlineStyle(this.compact ? 8 : 16, PALETTE.text, {
          stroke: '#10121c',
          strokeThickness: 4,
        }),
      )
      .setOrigin(0.5)
      .setDepth(950)
      .setVisible(false)
    this.bindKeys()
  }

  // --- Layout ----------------------------------------------------------------------------------------

  // The back wall: dark tiles behind everything.
  private paintKitchen(area: Rect): void {
    const g = this.add.graphics().setDepth(0)
    g.fillStyle(WALL, 1).fillRect(area.x - 8, area.y - 4, area.w + 16, area.h + 8)
    const tile = Math.max(16, this.px * 12)
    g.fillStyle(TILE, 1)
    for (let j = 0; area.y + j * tile < area.y + area.h; j++) {
      for (let i = 0; area.x - 8 + i * tile < area.x + area.w + 8; i++) {
        if ((i + j) % 2) continue
        const tx = area.x - 8 + i * tile
        const ty = area.y + j * tile
        g.fillRect(
          tx,
          ty,
          Math.min(tile - 2, area.x + area.w + 8 - tx),
          Math.min(tile - 2, area.y + area.h - ty),
        )
      }
    }
  }

  private fillingKey(filling: number, state: 'raw' | 'cooked' | 'burnt'): string {
    return ensurePixelGrid(this, {
      key: `burrito-f${filling}-${state}`,
      rows: FILLING_ROWS[filling] as string[],
      legend: FILLING_LEGENDS[state][filling] as Record<string, number>,
      pixelSize: 1,
    })
  }

  private wrapKey(): string {
    return ensurePixelGrid(this, {
      key: 'burrito-wrap',
      rows: WRAP_ROWS,
      legend: { o: 0xa8884a, T: 0xf0d9a0, t: 0xd8b878, F: 0xd98c3a },
      pixelSize: 1,
    })
  }

  private toppingKey(topping: number): string {
    return ensurePixelGrid(this, {
      key: `burrito-t${topping}`,
      rows: TOPPING_ROWS[topping] as string[],
      legend: TOPPING_LEGENDS[topping] as Record<string, number>,
      pixelSize: 1,
    })
  }

  // A crisp, whole-pixel scale for a 12-wide sprite to fill `w` pixels.
  private spriteScale(w: number, cells = 12): number {
    return Math.max(1, Math.floor(w / cells))
  }

  // The griddle: a steel plate with three slots; your avatar runs it from the left.
  private buildGriddle(r: Rect): void {
    const chefSize = avatarPx(Math.min(r.h * 0.75, r.w * 0.14))
    const plateW = Math.round(Math.min(r.w - chefSize * 2.4, r.h * 3.6))
    const plate: Rect = { x: Math.round(r.x + (r.w - plateW) / 2), y: r.y, w: plateW, h: r.h }
    const g = this.add.graphics().setDepth(2)
    const px = this.px
    g.fillStyle(STEEL_DARK, 1).fillRect(plate.x - px * 2, plate.y, plate.w + px * 4, plate.h)
    g.fillStyle(STEEL, 1).fillRect(plate.x, plate.y + px * 2, plate.w, plate.h - px * 4)
    g.fillStyle(shade(STEEL, 0.25), 1).fillRect(plate.x, plate.y + px * 2, plate.w, px)
    const gap = px * 3
    const sw = Math.floor((plate.w - gap * (BURRITO.slots + 1)) / BURRITO.slots)
    const barH = Math.max(6, px * 3)
    for (let s = 0; s < BURRITO.slots; s++) {
      const rect: Rect = {
        x: plate.x + gap + s * (sw + gap),
        y: plate.y + px * 4 + barH + px * 2,
        w: sw,
        h: plate.h - px * 8 - barH - px * 2,
      }
      g.fillStyle(0x1c1e24, 1).fillRect(rect.x, rect.y, rect.w, rect.h)
      g.fillStyle(0x34363e, 1)
      for (let ly = rect.y + px * 3; ly < rect.y + rect.h - px; ly += px * 4)
        g.fillRect(rect.x + px * 2, ly, rect.w - px * 4, px)
      const scale = this.spriteScale(Math.min(rect.w * 0.6, rect.h * 0.8 * 1.2))
      const item = this.add
        .image(rect.x + rect.w / 2, rect.y + rect.h / 2, this.fillingKey(0, 'raw'))
        .setScale(scale)
        .setDepth(5)
        .setVisible(false)
      const key = this.compact
        ? undefined
        : this.add
            .text(
              rect.x + px * 2,
              rect.y + rect.h - px * 2,
              SLOT_KEYS[s] as string,
              headlineStyle(8, PALETTE.dim),
            )
            .setOrigin(0, 1)
            .setDepth(6)
      const zone = this.add
        .zone(rect.x + rect.w / 2, rect.y + rect.h / 2 - barH, rect.w, rect.h + barH * 2)
        .setInteractive({ useHandCursor: true })
      zone.on('pointerdown', () => this.command('take', s))
      this.slots.push({ rect, item, key, puffAt: 0 })
    }
    this.chef = new AvatarSprite(
      this,
      this.state.avatarOf(this.selfId),
      this.state.colorOf(this.selfId, PALETTE.lime),
      chefSize,
      'side',
    )
    this.chef.image.setDepth(10).setPosition(plate.x - chefSize * 0.7, plate.y + plate.h * 0.55)
    this.you = new YouMarker(this, this.compact ? 8 : 12, 820)
  }

  // A beveled button with an icon, its key and its name; `onPress` on click / tap.
  private button(
    r: Rect,
    color: number,
    icon: string | null,
    cells: number,
    keyLabel: string,
    name: string,
    onPress: () => void,
  ): Phaser.GameObjects.Image {
    const panel = this.add
      .image(
        r.x + r.w / 2,
        r.y + r.h / 2,
        ensureBevelPanel(this, r.w, r.h, color, this.px * 2, true),
      )
      .setDepth(12)
      .setInteractive({ useHandCursor: true })
    panel.on('pointerdown', () => {
      punch(this, panel, 0.08, 70)
      onPress()
    })
    const nameSize = this.compact ? 8 : r.h > 90 ? 12 : 8
    const label = this.add
      .text(r.x + r.w / 2, r.y + r.h - this.px * 2, name, headlineStyle(nameSize, PALETTE.text))
      .setOrigin(0.5, 1)
      .setDepth(14)
    fitText(label, r.w - this.px * 4, nameSize)
    if (icon) {
      const room = Math.min(r.w * 0.7, (r.h - nameSize - this.px * 6) * 1.3)
      this.add
        .image(r.x + r.w / 2, r.y + (r.h - nameSize - this.px * 2) / 2, icon)
        .setScale(this.spriteScale(room, cells))
        .setDepth(13)
    }
    if (!this.compact && keyLabel)
      this.add
        .text(r.x + this.px * 2, r.y + this.px * 2, keyLabel, headlineStyle(8, PALETTE.amber))
        .setDepth(14)
    return panel
  }

  // The fillings to grill (top row) and the toppings to add (bottom row).
  private buildBins(fills: Rect, tops: Rect): void {
    const row = (r: Rect, n: number, i: number): Rect => {
      const gap = this.px * 3
      const w = Math.floor(Math.min((r.w - gap * (n - 1)) / n, r.h * 1.6))
      const x0 = r.x + Math.round((r.w - (w * n + gap * (n - 1))) / 2)
      return { x: x0 + i * (w + gap), y: r.y, w, h: r.h }
    }
    for (let f = 0; f < BURRITO.fillings; f++)
      this.button(
        row(fills, BURRITO.fillings, f),
        BIN_PANEL,
        this.fillingKey(f, 'raw'),
        12,
        FILLING_LABELS[f] as string,
        this.t(`game.burritoRush.filling.${FILLING_NAMES[f]}`),
        () => this.command('grill', f),
      )
    for (let t = 0; t < BURRITO.toppings; t++)
      this.button(
        row(tops, BURRITO.toppings, t),
        shade(BIN_PANEL, -0.15),
        this.toppingKey(t),
        10,
        TOPPING_KEYS[t] as string,
        this.t(`game.burritoRush.topping.${TOPPING_NAMES[t]}`),
        () => this.command('top', t),
      )
  }

  // The board with your tortilla, and SERVE / BIN beside it.
  private buildBoard(r: Rect): void {
    const gap = this.px * 3
    const btnW = Math.round(Math.min(r.w * 0.38, r.h * 1.4))
    const boardW = Math.min(r.w - btnW - gap, r.h * 1.5)
    const board: Rect = {
      x: Math.round(r.x + (r.w - btnW - gap - boardW) / 2),
      y: r.y,
      w: Math.round(boardW),
      h: r.h,
    }
    this.board = board
    this.add
      .image(
        board.x + board.w / 2,
        board.y + board.h / 2,
        ensureBevelPanel(this, board.w, board.h, WOOD, this.px * 2, true),
      )
      .setDepth(12)
    // The tortilla: a speckled pixel disc.
    const cells = 16
    const tpx = Math.max(1, Math.floor((Math.min(board.w, board.h) * 0.86) / cells))
    const key = `burrito-tortilla-${tpx}`
    if (!this.textures.exists(key)) {
      const g = this.make.graphics({ x: 0, y: 0 }, false)
      const rad = cells / 2
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          const d = Math.sqrt((x + 0.5 - rad) ** 2 + (y + 0.5 - rad) ** 2)
          if (d > rad) continue
          const spot = (x * 7 + y * 13) % 11 === 0
          g.fillStyle(d > rad - 1 ? 0xc8a868 : spot ? 0xc89858 : 0xf0d9a0, 1)
          g.fillRect(x * tpx, y * tpx, tpx, tpx)
        }
      }
      g.generateTexture(key, cells * tpx, cells * tpx)
      g.destroy()
    }
    const cx = board.x + board.w / 2
    const cy = board.y + board.h / 2
    this.add.image(cx, cy, key).setDepth(13)
    const disc = cells * tpx
    this.boardFilling = this.add
      .image(cx, cy, this.fillingKey(0, 'cooked'))
      .setScale(this.spriteScale(disc * 0.5))
      .setDepth(15)
      .setVisible(false)
    const spots = [
      [-0.27, -0.2],
      [0.27, -0.2],
      [-0.27, 0.22],
      [0.27, 0.22],
    ]
    for (let t = 0; t < BURRITO.toppings; t++) {
      const [ox, oy] = spots[t] as [number, number]
      this.boardToppings.push(
        this.add
          .image(cx + ox * disc, cy + oy * disc, this.toppingKey(t))
          .setScale(this.spriteScale(disc * 0.3, 10))
          .setDepth(16)
          .setVisible(false),
      )
    }
    const bx = board.x + board.w + gap
    const bh = Math.floor((r.h - gap) / 2)
    this.serveBtn = this.button(
      { x: bx, y: r.y, w: btnW, h: r.h - bh - gap },
      0x2f8a3e,
      this.wrapKey(),
      14,
      this.compact ? '' : 'SPACE',
      this.t('game.burritoRush.serve'),
      () => this.command('serve'),
    )
    this.button(
      { x: bx, y: r.y + r.h - bh, w: btnW, h: bh },
      0x8a3a34,
      ensurePixelGrid(this, {
        key: 'burrito-bin',
        rows: BIN_ROWS,
        legend: { o: 0x2a2e38, L: 0x9aa0ac, C: 0x7a808c, c: 0x5a606c },
        pixelSize: 1,
      }),
      10,
      this.compact ? '' : 'X',
      this.t('game.burritoRush.bin'),
      () => this.command('trash'),
    )
  }

  private bindKeys(): void {
    FILLING_KEYS.forEach((k, f) => {
      this.onKey(k, () => this.command('grill', f))
    })
    for (const [k, f] of [
      ['NUMPAD_ONE', 0],
      ['NUMPAD_TWO', 1],
      ['NUMPAD_THREE', 2],
    ] as const)
      this.onKey(k, () => this.command('grill', f))
    SLOT_KEYS.forEach((k, s) => {
      this.onKey(k, () => this.command('take', s))
    })
    TOPPING_KEYS.forEach((k, t) => {
      this.onKey(k, () => this.command('top', t))
    })
    for (const k of ['SPACE', 'ENTER']) this.onKey(k, () => this.command('serve'))
    for (const k of ['X', 'BACKSPACE', 'DELETE']) this.onKey(k, () => this.command('trash'))
    this.input.keyboard?.addCapture('BACKSPACE')
  }

  // --- Commands and prediction -----------------------------------------------------------------------

  // Round ms at scene time `now`, on the server's clock (frozen once the round is over).
  private roundNow(now: number): number {
    const base = this.base
    if (!base) return 0
    return base.t + (this.state.final ? 0 : this.clock.since(base.remainingMs, now))
  }

  private myCmds(view: KitchenView): KitchenCmd[] {
    const mine = this.pending
      .filter((p) => p.seq > view.ack)
      .map(({ at, op, arg }) => ({ at, op, ...(arg !== undefined ? { arg } : {}) }))
    return mine.length ? [...view.cmds, ...mine].sort((a, b) => a.at - b.at) : view.cmds
  }

  // Your kitchen at round ms `t`, as predicted from the server's word and your commands.
  private predict(t: number): KitchenBody | null {
    const base = this.base
    const view = base?.boards[this.selfId]
    if (!base || !view) return null
    const k = kitchenClone(view.body)
    kitchenRun(k, Math.max(Math.round(t) + 1, k.t), this.myCmds(view), base.orders)
    return k
  }

  // One kitchen command, sent with the moment it was pressed; it sounds on the frame you press it.
  private command(op: KitchenOp, arg?: number): void {
    const base = this.base
    if (!base?.boards[this.selfId] || this.state.final) return
    const now = this.time.now
    const rt = this.roundNow(now)
    if (rt < BURRITO.startDelayMs) return
    const k = this.predict(rt)
    if (k) this.react(k, op, arg, Math.round(rt))
    const at = Math.round(rt)
    const seq = ++this.seq
    const cmd: KitchenCmd = { at, op, ...(arg !== undefined ? { arg } : {}) }
    this.pending.push({ ...cmd, seq, sentAt: now })
    this.sendInput({ kind: 'cook', ...cmd, seq })
  }

  // What a press does to the kitchen as it stands: a sound, and a word when nothing happens.
  private react(k: KitchenBody, op: KitchenOp, arg: number | undefined, t: number): void {
    const size = this.compact ? 10 : 14
    switch (op) {
      case 'grill': {
        const free = k.griddle.indexOf(null)
        if (free < 0) {
          this.sfx.tick()
          const s = this.slots[1]
          if (s)
            floatText(
              this,
              s.rect.x + s.rect.w / 2,
              s.rect.y,
              this.t('game.burritoRush.full'),
              PALETTE.amber,
              size,
            )
        } else this.sfx.sizzle()
        return
      }
      case 'take': {
        const item = arg === undefined ? null : k.griddle[arg]
        const s = arg === undefined ? undefined : this.slots[arg]
        if (!item || !s) return
        const state = grillState(item, t)
        const x = s.rect.x + s.rect.w / 2
        if (state === 'burnt') {
          this.sfx.whoosh()
          burst(this, x, s.rect.y + s.rect.h / 2, 0x3a3a3a, 8, 120)
        } else if (state === 'raw') {
          this.sfx.tick()
          floatText(this, x, s.rect.y, this.t('game.burritoRush.raw'), PALETTE.orange, size)
        } else if (k.filling >= 0) {
          this.sfx.tick()
          floatText(this, x, s.rect.y, this.t('game.burritoRush.boardBusy'), PALETTE.amber, size)
        } else this.sfx.pop()
        return
      }
      case 'top':
        if (arg !== undefined) this.sfx.pad(arg)
        return
      case 'serve':
        if (k.filling < 0) {
          this.sfx.tick()
          floatText(
            this,
            this.board.x + this.board.w / 2,
            this.board.y,
            this.t('game.burritoRush.noFilling'),
            PALETTE.amber,
            size,
          )
        } else this.sfx.whoosh()
        return
      case 'trash':
        if (k.filling >= 0 || k.toppings) this.sfx.whoosh()
        return
    }
  }

  protected frame(snap: BurritoRushSnapshot | null, time: number): void {
    if (!snap) return
    if (this.state.tick !== this.lastTick) {
      this.lastTick = this.state.tick
      this.onSnapshot(snap)
    }
    this.render(this.time.now, time)
  }

  private onSnapshot(snap: BurritoRushSnapshot): void {
    if (!this.started) {
      this.warmAvatars(
        [this.selfId],
        [
          ['side', 'idle', 0],
          ['side', 'happy', 0],
          ['side', 'hurt', 0],
        ],
      )
    }
    this.clock.sync(snap.remainingMs, this.time.now)
    const first = !this.started
    this.started = true
    this.base = snap
    const me = snap.boards[this.selfId]
    if (me) {
      const now = this.time.now
      this.pending = this.pending.filter((p) => p.seq > me.ack && now - p.sentAt < PENDING_TTL_MS)
      if (first) this.seq = Math.max(this.seq, me.ack)
    }
    this.strip?.set(
      Object.keys(snap.boards)
        .sort((a, b) => (snap.progress[b] ?? 0) - (snap.progress[a] ?? 0))
        .map((id) => ({
          text: `${this.label(id)} ${snap.progress[id] ?? 0}`,
          color: this.state.colorOf(id, PALETTE.lime),
          avatar: this.state.avatarOf(id),
        })),
    )
  }

  // --- Frame -----------------------------------------------------------------------------------------

  private render(now: number, time: number): void {
    const base = this.base
    if (!base) return
    const rt = this.roundNow(now)
    this.updatePhase(rt)
    const k = this.predict(rt)
    if (!k) return
    this.drawGriddle(k, rt, now)
    this.drawBoard(k)
    this.moments(k, base.orders, now)
    this.drawTickets(k, base.orders, rt, time)
    this.drawChef(now, time)
    if (k.score !== this.shownScore) {
      this.shownScore = k.score
      this.hud?.setScore(this.t('game.burritoRush.score', { n: k.score }))
    }
    this.prev = k
  }

  // Each slot: the filling in its state, and a cook bar — raw (amber), done (green), burnt (red).
  private drawGriddle(k: KitchenBody, t: number, now: number): void {
    const g = this.bars
    if (!g) return
    g.clear()
    const barH = Math.max(6, this.px * 3)
    k.griddle.forEach((item, s) => {
      const view = this.slots[s]
      if (!view) return
      const { rect } = view
      if (!item) {
        view.item.setVisible(false)
        return
      }
      const state = grillState(item, t)
      const key = this.fillingKey(item.filling, state)
      if (view.item.texture.key !== key) view.item.setTexture(key)
      const cook = BURRITO.cookMs[item.filling] ?? 1
      const burn = BURRITO.burnMs[item.filling] ?? 1
      const age = t - item.at
      // Close to burning, it shivers.
      const left = item.at + burn - t
      const jitter = state === 'cooked' && left < 700 ? Math.round(Math.sin(now / 30) * this.px) : 0
      view.item.setPosition(rect.x + rect.w / 2 + jitter, rect.y + rect.h / 2).setVisible(true)
      // The bar: [0, cook) raw, [cook, burn) done, then burnt.
      const bx = rect.x + this.px * 2
      const bw = rect.w - this.px * 4
      const by = rect.y - barH - this.px
      const cookX = bx + Math.round((bw * cook) / burn)
      g.fillStyle(0x10121c, 1).fillRect(bx - 1, by - 1, bw + 2, barH + 2)
      g.fillStyle(0x6a4a1a, 1).fillRect(bx, by, cookX - bx, barH)
      g.fillStyle(0x1f5a2a, 1).fillRect(cookX, by, bx + bw - cookX, barH)
      const fill = Math.min(bw, Math.round((bw * Math.min(age, burn)) / burn))
      const color =
        state === 'burnt'
          ? 0x2a2a2a
          : state === 'raw'
            ? PALETTE.amber
            : left < 700 && Math.floor(now / 110) % 2
              ? PALETTE.red
              : PALETTE.lime
      g.fillStyle(color, 1).fillRect(bx, by, fill, barH)
      g.fillStyle(PALETTE.text, 1).fillRect(cookX - 1, by - this.px, 2, barH + this.px * 2)
      // Steam while it cooks, smoke once it's burnt.
      if (now - view.puffAt > (state === 'burnt' ? PUFF_MS / 2 : PUFF_MS)) {
        view.puffAt = now
        this.puff(
          rect.x + rect.w * (0.3 + ((s * 37 + Math.floor(now / 97)) % 5) * 0.1),
          rect.y + rect.h * 0.3,
          state === 'burnt' ? 0x2a2a2a : 0xdddddd,
        )
      }
    })
  }

  // A pooled puff of steam or smoke rising off the griddle.
  private puff(x: number, y: number, color: number): void {
    let img = this.puffs.find((p) => !p.visible)
    if (!img) {
      const key = ensurePixelGrid(this, {
        key: 'burrito-puff',
        rows: ['_ww_', 'wwww', 'wwww', '_ww_'],
        legend: { w: 0xffffff },
        pixelSize: 1,
      })
      img = this.add.image(0, 0, key).setDepth(9).setVisible(false)
      this.puffs.push(img)
    }
    const size = this.px * 4
    img.setPosition(x, y).setDisplaySize(size, size).setTint(color).setAlpha(0.7).setVisible(true)
    this.tweens.add({
      targets: img,
      y: y - size * 4,
      alpha: 0,
      duration: 700,
      ease: 'Quad.easeOut',
      onComplete: () => img?.setVisible(false),
    })
  }

  private drawBoard(k: KitchenBody): void {
    const f = this.boardFilling
    if (f) {
      if (k.filling >= 0) {
        const key = this.fillingKey(k.filling, 'cooked')
        if (f.texture.key !== key) f.setTexture(key)
        f.setVisible(true)
      } else f.setVisible(false)
    }
    this.boardToppings.forEach((img, t) => {
      img.setVisible((k.toppings & (1 << t)) !== 0)
    })
    this.serveBtn?.setAlpha(k.filling >= 0 ? 1 : 0.55)
  }

  private ticketX(slot: number): number {
    const gap = this.compact ? 6 : 10
    const total = this.ticketW * BURRITO.rail + gap * (BURRITO.rail - 1)
    return this.rail.x + Math.round((this.rail.w - total) / 2) + slot * (this.ticketW + gap)
  }

  private faceKey(o: BurritoOrder, angry: boolean): string {
    const n = AVATARS.length
    return ensureAvatarTexture(
      this,
      AVATARS[o.look % n] as (typeof AVATARS)[number],
      CROWD_COLORS[Math.floor(o.look / n) % CROWD_COLORS.length] as number,
      Math.max(1, Math.floor(this.ticketW / 48)),
      'front',
      angry ? 'hurt' : 'idle',
      0,
    )
  }

  // A ticket on the rail: the customer, the filling (as on its button), the toppings; their patience
  // is drawn per frame.
  private makeTicket(index: number, o: BurritoOrder, x: number): TicketView {
    const w = this.ticketW
    const h = this.rail.h
    const y = this.rail.y + h / 2
    const panel = this.add
      .image(x + w / 2, y, ensureBevelPanel(this, w, h, PAPER, this.px, true))
      .setDepth(20)
    const face = this.add.image(0, 0, this.faceKey(o, false)).setDepth(21)
    const filling = this.add
      .image(0, 0, this.fillingKey(o.filling, 'raw'))
      .setScale(this.spriteScale(Math.min(w * 0.62, this.rail.h * 0.42)))
      .setDepth(21)
    const toppings: Phaser.GameObjects.Image[] = []
    for (let t = 0; t < BURRITO.toppings; t++) {
      if (!(o.toppings & (1 << t))) continue
      toppings.push(
        this.add
          .image(0, 0, this.toppingKey(t))
          .setScale(this.spriteScale(w * 0.27, 10))
          .setDepth(21),
      )
    }
    const view: TicketView = { index, x, panel, face, filling, toppings, angry: false }
    this.placeTicket(view, x, y, 1)
    return view
  }

  private placeTicket(v: TicketView, x: number, y: number, alpha: number): void {
    const w = this.ticketW
    const h = this.rail.h
    const top = y - h / 2
    v.x = x
    v.panel.setPosition(x + w / 2, y).setAlpha(alpha)
    const faceSize = v.face.displayHeight
    v.face
      .setPosition(x + this.px * 2 + faceSize / 2, top + this.px * 2 + faceSize / 2)
      .setAlpha(alpha)
    v.filling.setPosition(x + w * 0.62, top + h * 0.34).setAlpha(alpha)
    const n = v.toppings.length
    v.toppings.forEach((img, i) => {
      img.setPosition(x + w * ((i + 1) / (n + 1)), top + h * 0.7).setAlpha(alpha)
    })
  }

  private dropTicket(v: TicketView, served: boolean): void {
    const objs = [v.panel, v.face, v.filling, ...v.toppings]
    const cx = v.x + this.ticketW / 2
    const cy = this.rail.y + this.rail.h / 2
    const mark = this.add
      .text(
        cx,
        cy,
        served ? '✓' : '×',
        headlineStyle(this.compact ? 24 : 40, served ? PALETTE.lime : PALETTE.red, {
          stroke: '#10121c',
          strokeThickness: 6,
        }),
      )
      .setOrigin(0.5)
      .setDepth(25)
    this.tweens.add({
      targets: [...objs, mark],
      y: `${served ? '-' : '+'}=${this.rail.h * 0.5}`,
      alpha: 0,
      delay: 250,
      duration: 450,
      ease: 'Quad.easeIn',
      onComplete: () => {
        for (const o of [...objs, mark]) o.destroy()
      },
    })
  }

  // The rail: open orders oldest first, sliding left as the ones ahead leave; patience bars.
  private drawTickets(
    k: KitchenBody,
    orders: readonly BurritoOrder[],
    t: number,
    time: number,
  ): void {
    const g = this.patience
    if (!g) return
    g.clear()
    const open: number[] = []
    k.orders.forEach((s, i) => {
      if (s === ORDER_OPEN && (k.arrived[i] ?? -1) >= 0) open.push(i)
    })
    open.sort((a, b) => (k.arrived[a] as number) - (k.arrived[b] as number) || a - b)
    for (const [i, v] of this.tickets) {
      if (open.includes(i)) continue
      this.tickets.delete(i)
      this.dropTicket(v, k.orders[i] === ORDER_SERVED)
    }
    const y = this.rail.y + this.rail.h / 2
    const barH = Math.max(4, this.px * 2)
    open.forEach((i, slot) => {
      const o = orders[i]
      if (!o) return
      const target = this.ticketX(slot)
      let v = this.tickets.get(i)
      if (!v) {
        v = this.makeTicket(i, o, this.rail.x + this.rail.w)
        this.tickets.set(i, v)
      }
      const x = Math.abs(target - v.x) < 1 ? target : v.x + (target - v.x) * 0.25
      this.placeTicket(v, x, y, 1)
      const frac = Math.max(0, (orderDeadline(k, o, i) - t) / o.patience)
      const angry = frac < 0.3
      if (angry !== v.angry) {
        v.angry = angry
        v.face.setTexture(this.faceKey(o, angry))
      }
      const bx = x + this.px * 2
      const bw = this.ticketW - this.px * 4
      const by = this.rail.y + this.rail.h - barH - this.px * 2
      const color =
        frac > 0.5
          ? PALETTE.lime
          : frac > 0.25
            ? PALETTE.amber
            : Math.floor(time / 140) % 2
              ? PALETTE.red
              : 0x8a2020
      g.fillStyle(0x10121c, 1).fillRect(bx, by, bw, barH)
      g.fillStyle(color, 1).fillRect(bx, by, Math.round(bw * frac), barH)
    })
  }

  // What changed since the last frame: done fillings, serves, wrong burritos, burns, walk-outs.
  private moments(k: KitchenBody, orders: readonly BurritoOrder[], now: number): void {
    const prev = this.prev
    if (!prev) return
    const size = this.compact ? 12 : 16
    const rt = k.t
    k.griddle.forEach((item, s) => {
      const was = prev.griddle[s]
      const view = this.slots[s]
      if (!item || !view || !was || was.at !== item.at) return
      const x = view.rect.x + view.rect.w / 2
      const y = view.rect.y + view.rect.h / 2
      if (grillState(item, rt) === 'cooked' && grillState(was, prev.t) === 'raw') {
        this.sfx.ding()
        ring(this, x, y, PALETTE.lime, view.rect.w * 0.45)
      }
    })
    if (k.burnt > prev.burnt) {
      this.sfx.crack()
      const s = k.griddle.findIndex((g, i) => g?.burnt && !prev.griddle[i]?.burnt)
      const view = this.slots[Math.max(0, s)]
      if (view) {
        const x = view.rect.x + view.rect.w / 2
        burst(this, x, view.rect.y + view.rect.h / 2, 0x2a2a2a, 14, 160)
        floatText(
          this,
          x,
          view.rect.y,
          `${this.quip('game.burritoRush.burnt', `${this.selfId}:${k.burnt}`)} ${BURRITO.points.burnt}`,
          PALETTE.red,
          this.compact ? 10 : 14,
        )
      }
      this.mood('hurt', now, 800)
    }
    if (k.served > prev.served) {
      this.sfx.coin()
      const v = this.tickets.get(k.lastServed)
      const x = v ? v.x + this.ticketW / 2 : this.rail.x + this.rail.w / 2
      const y = this.rail.y + this.rail.h / 2
      floatText(this, x, this.rail.y + this.rail.h * 0.4, `+${k.lastPoints}`, PALETTE.lime, size)
      // The burrito, wrapped, flies from the board to its ticket.
      const wrap = this.add
        .image(this.board.x + this.board.w / 2, this.board.y + this.board.h / 2, this.wrapKey())
        .setScale(this.spriteScale(this.board.w * 0.5, 14))
        .setDepth(30)
      this.tweens.add({
        targets: wrap,
        x,
        y,
        scale: wrap.scale * 0.5,
        duration: 260,
        ease: 'Quad.easeIn',
        onComplete: () => {
          wrap.destroy()
          burst(this, x, y, PALETTE.amber, 10, 180)
        },
      })
      if (this.serveBtn) punch(this, this.serveBtn, 0.12, 90)
      this.mood('happy', now, 700)
    }
    if (k.wrong > prev.wrong) {
      this.sfx.wrong()
      floatText(
        this,
        this.board.x + this.board.w / 2,
        this.board.y,
        `${this.t('game.burritoRush.wrong')} ${BURRITO.points.wrong}`,
        PALETTE.red,
        this.compact ? 10 : 14,
      )
      this.mood('hurt', now, 800)
    }
    if (k.missed > prev.missed) {
      this.sfx.hurt()
      const gone = k.orders.findIndex(
        (s, i) => s === ORDER_MISSED && prev.orders[i] !== ORDER_MISSED,
      )
      const v = this.tickets.get(gone)
      const o = orders[gone]
      const x = v ? v.x + this.ticketW / 2 : this.rail.x + this.rail.w / 2
      floatText(
        this,
        x,
        this.rail.y + this.rail.h * 0.4,
        `${this.quip('game.burritoRush.walkout', `${gone}:${o?.look ?? 0}`)} ${BURRITO.points.missed}`,
        PALETTE.red,
        this.compact ? 10 : 13,
      )
      this.mood('hurt', now, 800)
    }
  }

  private mood(expr: 'happy' | 'hurt', now: number, ms: number): void {
    this.chef?.setExpression(expr)
    this.moodUntil = now + ms
  }

  private drawChef(now: number, time: number): void {
    const chef = this.chef
    if (!chef) return
    chef.setPose('side').face(1)
    if (now > this.moodUntil) chef.setExpression('idle')
    chef.tick(time)
    this.you?.place(chef.image.x, chef.image.y - chef.image.displayHeight / 2 - 2, time)
  }

  // GET READY until GO.
  private updatePhase(rt: number): void {
    if (this.phase !== 'ready') return
    const banner = this.banner
    if (rt < BURRITO.startDelayMs && !this.state.final) {
      if (banner && !banner.visible) {
        const text = this.t('game.burritoRush.ready')
        banner.setFontSize(fitFontSize(text, this.scale.width * 0.9, this.compact ? 24 : 32))
        showBanner(this, banner, text, PALETTE.amber)
        this.subline?.setText(this.t('game.burritoRush.readySub')).setVisible(true)
        if (this.subline) fitText(this.subline, this.scale.width * 0.9, this.compact ? 8 : 16)
      }
      return
    }
    this.phase = 'go'
    banner?.setVisible(false)
    this.subline?.setVisible(false)
    if (rt < BURRITO.startDelayMs + 300) this.sfx.go()
  }
}
