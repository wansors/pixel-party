import type { MiniGameId } from '@pp/shared'
import { Asteroids } from './asteroids'
import { BalloonChicken } from './balloonChicken'
import { BarRush } from './barRush'
import { BomberExpress } from './bomberExpress'
import { BombRelay } from './bombRelay'
import { Brawl } from './brawl'
import { BrickBuster } from './brickBuster'
import { BubblePop } from './bubblePop'
import { BugSmash } from './bugSmash'
import { BurritoRush } from './burritoRush'
import { ButtonMasher } from './buttonMasher'
import { ClaySpin } from './claySpin'
import { ColorTrap } from './colorTrap'
import { RallyStage, SpeedCircuit } from './courseRace'
import { JavelinThrow, LongJump } from './fieldEvent'
import { FleetBattle } from './fleetBattle'
import { FreezeDoll } from './freezeDoll'
import { FruitCatch } from './fruitCatch'
import { GlassBridge } from './glassBridge'
import { HigherLower } from './higherLower'
import { HitPullTwist } from './hitPullTwist'
import { HoneycombCut } from './honeycombCut'
import { JumpRope } from './jumpRope'
import { LineClearSprint } from './lineClearSprint'
import type { MiniGame } from './MiniGame'
import { MarblesDuel } from './marblesDuel'
import { MatchPairs } from './matchPairs'
import { MazeSprint } from './mazeSprint'
import { MemoryFlash } from './memoryFlash'
import { MicroRace } from './microRace'
import { MunchMaze } from './munchMaze'
import { NeonTrails } from './neonTrails'
import { NumberRush } from './numberRush'
import { OddOneOut } from './oddOneOut'
import { Pang } from './pang'
import { PixelBeat } from './pixelBeat'
import { PixelDash } from './pixelDash'
import { PixelHoops } from './pixelHoops'
import { PixelPutt } from './pixelPutt'
import { PixelRain } from './pixelRain'
import { PixelSplit } from './pixelSplit'
import { PixelWeight } from './pixelWeight'
import { Pong } from './pong'
import { QuickDraw } from './quickDraw'
import { QuickMath } from './quickMath'
import { QuickTetris } from './quickTetris'
import { ReactionDuel } from './reactionDuel'
import { RoadHop } from './roadHop'
import { RockPaperScissors } from './rockPaperScissors'
import { RoomRush } from './roomRush'
import { Roulette } from './roulette'
import { Sharpshooter } from './sharpshooter'
import { Simon } from './simon'
import { SinkTheFleet } from './sinkTheFleet'
import { SkyJoust } from './skyJoust'
import { SnakeArena } from './snakeArena'
import { SpookSnatch } from './spookSnatch'
import { StarBlaster } from './starBlaster'
import { StopClock } from './stopClock'
import { SudokuRace } from './sudokuRace'
import { Sumo } from './sumo'
import { SumoIce } from './sumoIce'
import { Dash100m, Hurdles110m } from './trackRace'
import { Trivia } from './trivia'
import { TugOfWar } from './tugOfWar'
import { WeirdTrivia } from './weirdTrivia'
import { WingIt } from './wingIt'

// Mini-game registry: id -> factory. The session engine is agnostic — it looks up a factory by id and
// runs the round. Adding a game = one domain module + one entry here (+ its client scene + catalog meta).
const FACTORIES: Record<MiniGameId, () => MiniGame<unknown, unknown>> = {
  'button-masher': () => new ButtonMasher() as unknown as MiniGame<unknown, unknown>,
  'reaction-duel': () => new ReactionDuel() as unknown as MiniGame<unknown, unknown>,
  'color-trap': () => new ColorTrap() as unknown as MiniGame<unknown, unknown>,
  trivia: () => new Trivia() as unknown as MiniGame<unknown, unknown>,
  'weird-trivia': () => new WeirdTrivia() as unknown as MiniGame<unknown, unknown>,
  'balloon-chicken': () => new BalloonChicken() as unknown as MiniGame<unknown, unknown>,
  'fruit-catch': () => new FruitCatch() as unknown as MiniGame<unknown, unknown>,
  'pixel-rain': () => new PixelRain() as unknown as MiniGame<unknown, unknown>,
  'pixel-dash': () => new PixelDash() as unknown as MiniGame<unknown, unknown>,
  'snake-arena': () => new SnakeArena() as unknown as MiniGame<unknown, unknown>,
  'pixel-pong': () => new Pong() as unknown as MiniGame<unknown, unknown>,
  'sumo-push': () => new Sumo() as unknown as MiniGame<unknown, unknown>,
  'number-rush': () => new NumberRush() as unknown as MiniGame<unknown, unknown>,
  'quick-math': () => new QuickMath() as unknown as MiniGame<unknown, unknown>,
  'odd-one-out': () => new OddOneOut() as unknown as MiniGame<unknown, unknown>,
  'higher-lower': () => new HigherLower() as unknown as MiniGame<unknown, unknown>,
  'bug-smash': () => new BugSmash() as unknown as MiniGame<unknown, unknown>,
  'stop-clock': () => new StopClock() as unknown as MiniGame<unknown, unknown>,
  'memory-flash': () => new MemoryFlash() as unknown as MiniGame<unknown, unknown>,
  simon: () => new Simon() as unknown as MiniGame<unknown, unknown>,
  'pixel-hoops': () => new PixelHoops() as unknown as MiniGame<unknown, unknown>,
  'pixel-weight': () => new PixelWeight() as unknown as MiniGame<unknown, unknown>,
  'pixel-split': () => new PixelSplit() as unknown as MiniGame<unknown, unknown>,
  'tug-of-war': () => new TugOfWar() as unknown as MiniGame<unknown, unknown>,
  'sink-the-fleet': () => new SinkTheFleet() as unknown as MiniGame<unknown, unknown>,
  'bomb-relay': () => new BombRelay() as unknown as MiniGame<unknown, unknown>,
  'match-pairs': () => new MatchPairs() as unknown as MiniGame<unknown, unknown>,
  'quick-draw': () => new QuickDraw() as unknown as MiniGame<unknown, unknown>,
  'pixel-roulette': () => new Roulette() as unknown as MiniGame<unknown, unknown>,
  'sudoku-race': () => new SudokuRace() as unknown as MiniGame<unknown, unknown>,
  'pixel-beat': () => new PixelBeat() as unknown as MiniGame<unknown, unknown>,
  'fleet-battle': () => new FleetBattle() as unknown as MiniGame<unknown, unknown>,
  'maze-sprint': () => new MazeSprint() as unknown as MiniGame<unknown, unknown>,
  'line-clear-sprint': () => new LineClearSprint() as unknown as MiniGame<unknown, unknown>,
  'quick-tetris': () => new QuickTetris() as unknown as MiniGame<unknown, unknown>,
  'bubble-pop': () => new BubblePop() as unknown as MiniGame<unknown, unknown>,
  'micro-race': () => new MicroRace() as unknown as MiniGame<unknown, unknown>,
  'dash-100m': () => new Dash100m() as unknown as MiniGame<unknown, unknown>,
  'hurdles-110m': () => new Hurdles110m() as unknown as MiniGame<unknown, unknown>,
  'long-jump': () => new LongJump() as unknown as MiniGame<unknown, unknown>,
  'javelin-throw': () => new JavelinThrow() as unknown as MiniGame<unknown, unknown>,
  'glass-bridge': () => new GlassBridge() as unknown as MiniGame<unknown, unknown>,
  'freeze-doll': () => new FreezeDoll() as unknown as MiniGame<unknown, unknown>,
  'room-rush': () => new RoomRush() as unknown as MiniGame<unknown, unknown>,
  'sumo-ice': () => new SumoIce() as unknown as MiniGame<unknown, unknown>,
  pang: () => new Pang() as unknown as MiniGame<unknown, unknown>,
  'star-blaster': () => new StarBlaster() as unknown as MiniGame<unknown, unknown>,
  asteroids: () => new Asteroids() as unknown as MiniGame<unknown, unknown>,
  'bomber-express': () => new BomberExpress() as unknown as MiniGame<unknown, unknown>,
  brawl: () => new Brawl() as unknown as MiniGame<unknown, unknown>,
  'rally-stage': () => new RallyStage() as unknown as MiniGame<unknown, unknown>,
  'speed-circuit': () => new SpeedCircuit() as unknown as MiniGame<unknown, unknown>,
  'honeycomb-cut': () => new HoneycombCut() as unknown as MiniGame<unknown, unknown>,
  'jump-rope': () => new JumpRope() as unknown as MiniGame<unknown, unknown>,
  'marbles-duel': () => new MarblesDuel() as unknown as MiniGame<unknown, unknown>,
  'neon-trails': () => new NeonTrails() as unknown as MiniGame<unknown, unknown>,
  'wing-it': () => new WingIt() as unknown as MiniGame<unknown, unknown>,
  'rock-paper-scissors': () => new RockPaperScissors() as unknown as MiniGame<unknown, unknown>,
  sharpshooter: () => new Sharpshooter() as unknown as MiniGame<unknown, unknown>,
  'spook-snatch': () => new SpookSnatch() as unknown as MiniGame<unknown, unknown>,
  'hit-pull-twist': () => new HitPullTwist() as unknown as MiniGame<unknown, unknown>,
  'road-hop': () => new RoadHop() as unknown as MiniGame<unknown, unknown>,
  'brick-buster': () => new BrickBuster() as unknown as MiniGame<unknown, unknown>,
  'munch-maze': () => new MunchMaze() as unknown as MiniGame<unknown, unknown>,
  'sky-joust': () => new SkyJoust() as unknown as MiniGame<unknown, unknown>,
  'bar-rush': () => new BarRush() as unknown as MiniGame<unknown, unknown>,
  'pixel-putt': () => new PixelPutt() as unknown as MiniGame<unknown, unknown>,
  'burrito-rush': () => new BurritoRush() as unknown as MiniGame<unknown, unknown>,
  'clay-spin': () => new ClaySpin() as unknown as MiniGame<unknown, unknown>,
}

export const MINIGAME_IDS: readonly MiniGameId[] = Object.keys(FACTORIES)

export function createMiniGame(id: MiniGameId): MiniGame<unknown, unknown> | undefined {
  return FACTORIES[id]?.()
}
