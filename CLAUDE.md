# CLAUDE.md — Pixel Party

## What this project is

Pixel Party: a browser-based multiplayer collection of mini-games, *Mario Party* style. Players connect
to a room from their own device, play a series of short mini-games back to back, and accumulate points
for a session-wide ranking. See [`README.md`](README.md).

**Deployment target: a local LAN party with friends** — one process, on one local network, no accounts.
This is the reason the project is permanently stateless/anonymous/single-instance by design (no DB, no
social/public-matchmaking phase, no multi-instance scaling — see `docs/implementation-decisions.md`
D15–D17). Don't propose features that assume an internet-facing, multi-tenant, or persistent deployment.

## Current phase

**Phases 0 & 1 complete** (development started 2026-07-20; closed out 2026-07-23). The stack is
scaffolded and the game is playable end-to-end. Develop with `bun run dev`; play with `bun run start` (party mode: one optimized process on :3000 serving the client build + /api + /ws; see `README.md`). Live now:
rooms + lobby (ready/host), host game selector + round count, server-authoritative session engine (intro
countdown → play → per-round result → cumulative scoreboard → final), scoring/scoreboard/final ranking,
**Phases 0–5 complete** (2026-08-21). **69 mini-games** — 61 FFA
(`button-masher`, `reaction-duel`, `color-trap`, `trivia`, `weird-trivia`, `balloon-chicken`, `number-rush`,
`quick-math`, `odd-one-out`, `higher-lower`, `bug-smash`, `stop-clock`, `memory-flash`, `simon`,
`pixel-hoops`, `pixel-weight`, `pixel-split`, `fruit-catch`, `pixel-rain`, `pixel-dash`, `snake-arena`,
`sumo-push`, `match-pairs`, `pixel-roulette`, `sudoku-race`, `pixel-beat`, `maze-sprint`,
`line-clear-sprint`, `quick-tetris`, `bubble-pop`, and the 2026-09-28 sports wave `dash-100m`,
`hurdles-110m`, `long-jump`, `javelin-throw`, `micro-race` — D20, and the 2026-10-02 roadmap wave
`glass-bridge`, `freeze-doll`, `room-rush`, `sumo-ice`, `pang`, `star-blaster`, `asteroids`, `bomber-express`, `brawl`, `rally-stage`, `speed-circuit`, `honeycomb-cut`, `jump-rope` — D22, `weird-trivia` — D24, `neon-trails` — D41, `wing-it` — D42, `sharpshooter` — D45, `spook-snatch` — D46, `hit-pull-twist` — D47, `road-hop` — D48, `brick-buster` — D49, `munch-maze` — D50, `sky-joust` — D51, `bar-rush` — D52, `pixel-putt` — D57, `burrito-rush` — D58, and `clay-spin` — D61) + 3 team (`tug-of-war`,
`bomb-relay`, `fleet-battle`) + 5 duel (`sink-the-fleet`, `pixel-pong`, `quick-draw`, `marbles-duel`, `rock-paper-scissors` — D43) — with **seeded line-ups**
(each game once per pass; sessions of up to 99 rounds start the line-up over, never the same game
twice in a row; also avoids repeating a game's primary skill axis back-to-back when possible — D40),
**mid-session reconnect/rejoin** + **host transfer (auto-on-disconnect + manual) /
kick / idle-room reaper**, **observability** (structured JSON logs + `GET /api/metrics`),
**teams** (2 fixed teams, balanced seeded assignment + host move/shuffle, team scoring distribution),
**duels** (seeded simultaneous 1v1 pairing + win/loss aggregation),
**audio** (background music + synthesized 8-bit SFX + volume sliders),
**i18n (EN/ES)** (Transloco, runtime toggle, all UI + Phaser scenes translated),
**post-match analysis** (Phase 4: 7 skill axes tagged on the catalog → per-player skill radar +
session summary on the final screen, from `sessionAnalysis`),
**handicap** (Phase 3, **complete**: bounded scoring catch-up lever from `handicap` with a host lobby
toggle + on-results transparency, **off by default**; mechanical per-game hooks were considered and
dropped, not built — scoring lever is the whole feature, see D14),
**real-time action games** (Phase 5: client snapshot interpolation `game/netcode/SnapshotInterpolator`
+ 6 games — `fruit-catch`, `pixel-rain`, `pixel-dash`, `snake-arena`, `pixel-pong`, `sumo-push`),
**GitHub Actions CI**, the self-hosted pixel font + per-breakpoint responsive tuning, and the
**retro arcade look & feel** (palette theme, arcade frame, pixel-art avatars, high-score tables).
A **polish pass (2026-09-26, D19)** added the shared scene base/HUD/juice kit, split the room shell
into a store + view components, fixed the never-loading pixel font and closed the open playtest bugs.
**Phase 5 is the last numbered phase.** The project is **permanently stateless and anonymous by
design** — no database, no accounts, no "Phase 6" (dropped, not deferred; see D15) — and there's no
further social/polish phase either: no "Phase 7" (chat/emotes/avatar customization/public matchmaking,
dropped; see D16 — audio and i18n already shipped in Phase 0). All ~35 candidates from
`minigame-ideas.md` are now built — growing the catalog further means adding brand-new ideas, not
picking up existing backlog rows (the sports wave, D20, was the first such batch; the 2026-10-02/03
roadmap wave, D22, built every remaining game idea; Weird Trivia (D24), Neon Trails (D41), Wing It (D42), Rock Paper Scissors (D43), Sharpshooter (D45), Spook Snatch (D46), Hit, Pull, Twist (D47) and the arcade-classics wave — Road Hop (D48), Brick Buster (D49), Munch Maze (D50), Sky Joust (D51) and Bar Rush (D52) — and Pixel Putt (D57), Burrito Rush (D58) and Clay Spin (D61) followed — 49 of the 69 games are tagged mobile-friendly; D40 retuned ~26 games' difficulty onto the shared non-linear curves in `@pp/shared/difficulty`). Design decisions
from the clear-out pass live in `docs/implementation-decisions.md`. See `docs/backlog.md` → *Current status* for the authoritative
checklist.

Documentation lives in `docs/`:
- `PRD.md` — product requirements.
- `minigame-catalog.md` — mini-game catalog (grows over time).
- `minigame-ideas.md` — ~30 mini-game ideas ranked by priority.
- `scoring-system.md` — scoring, ranking, handicap.
- `technical-architecture.md` — stack & architecture (mirrors `../utopia-offline`).
- `art-direction.md` — retro classic-arcade pixel-art visual identity (§6.1: the player character spec).
- `visual-audit.md` — how every mini-game draws the players (inventory + migration to the avatar set).
- `backlog.md` — phased roadmap (MVP first, then incremental epics); tracks implementation status and
  the *Next iterations* TODO list.
- `player-fit-audit.md` — per-game player range + the balance/correctness audit of all 55 games (D27).
- `pc-launch-audit.md` — the PC performance & gameplay audit of all 55 games and its fixes (D30).
- `implementation-decisions.md` — KISS decision log (what was built/deferred and why; revertable).
- `docker.md` — running the Docker image (the port, every env var; also the Docker Hub page) and
  `release.md` — how a green push to `develop` becomes a version + image (D36).
- `security-audit.md` — the pre-release audit: findings, fixes and what's left to the owner (D37).

## Code layout (implemented)

- `apps/server` — hexagonal: `domain/` (entities `Room`/`Player`, `minigames/` pluggable contract +
  `buttonMasher`/`reactionDuel`/`colorTrap`/`trivia`/`weirdTrivia`/`balloonChicken`/`numberRush`/`quickMath`/`oddOneOut`/`higherLower`/`bugSmash`/`stopClock`/`memoryFlash`/`simon`/`pixelHoops`/`pixelWeight`/`pixelSplit`/`tugOfWar`/`sinkTheFleet`/`bombRelay`/`fruitCatch`/`pixelRain`/`pixelDash`/`snakeArena`/`pong`/`sumo`/`matchPairs`/`quickDraw`/`roulette`/`sudokuRace`/`pixelBeat`/`fleetBattle`/`mazeSprint`/`lineClearSprint`/`quickTetris`/`bubblePop`/`trackRace`/`fieldEvent`/`microRace`/`glassBridge`/`freezeDoll`/`roomRush`/`sumoIce`/`pang`/`starBlaster`/`asteroids`/`bomberExpress`/`brawl`/`courseRace`/`honeycombCut`/`jumpRope`/`marblesDuel`/`neonTrails`/`wingIt`/`rockPaperScissors`/`sharpshooter`/`spookSnatch`/`hitPullTwist`/`roadHop`/`brickBuster`/`munchMaze`/`skyJoust`/`barRush`/`pixelPutt`/`burritoRush`/`claySpin`
  (`tetrisCore` holds the shared engine behind `lineClearSprint`/`quickTetris`; `athleticsCore` the
  sprint model behind `trackRace` (`Dash100m`, `Hurdles110m`) and `fieldEvent` (`LongJump`,
  `JavelinThrow`); `raceCore` the car engine behind `microRace` and `courseRace` (`RallyStage`,
  `SpeedCircuit`); `quizCore` the shared quiz rules and bilingual bank format behind `trivia` and
  `weirdTrivia`, whose banks are `triviaBank` / `weirdTriviaBank`)
  + `registry`, `services/{scoring,teamAssignment,pairing,duelRanking,idleDemotion,lineup,sessionAnalysis,handicap,finalRanking}`,
  `ports/Random`), `application/`
  (`session/SessionEngine`+`SessionManager`, `use-cases/`, `ports/`), `infrastructure/`
  (`driving/ws/GameSocket`+`validate`+`simulationLoop`, `driving/http`, `driven/{time,random,id}`,
  `live/{LiveRooms,roomSweeper}`, `observability/{logger,metrics}`), `composition-root.ts`, `config.ts`,
  `index.ts`.
- `packages/shared` — `protocol.ts` (wire unions + `PROTOCOL_VERSION`), `catalog/minigames`, `theme.ts`
  (palette + `TEAMS`), `games/` (per-game wire snapshot/input types; `pixelObjects` holds the shared
  pixel-art set for weight/split; `tetrisSprint` is shared by `line-clear-sprint`/`quick-tetris`;
  `athletics` by the four track & field events; `microRace` also holds the circuit layouts; `pixelPutt`
  the mini-golf holes and the deterministic ball physics both sides roll; `claySpin` the potter's
  wheel and its models).
- `apps/client` — Angular 22 shell; `features/join` (the entry screen: a random look + name, create
  room, the live list of the server's rooms — D59); `features/room` = `RoomStore` (per-room state,
  ServerMsg handling, intents, Phaser bridge) + `RoomComponent` shell + one view component per phase
  (`lobby/`, `intro/`, `result/`, `final/`, `live-board/`); `core/net/game-socket.service`; `game/`
  (Phaser, framework-agnostic): `GameClient`, `serverMsgRouter`, `RoundState` (snapshot + roster
  names/colors/avatars), `hud` (standard HUD strip), `fx` (juice kit, incl. the `eliminate` moment and NPC
  `speechBubble`s), `quips` (seeded banter-line pools, the same jab on every screen — D25),
  `Sfx` (synthesized SFX incl. a noise voice) + `chipMusic`/`musicMoods` (synthesized in-round music by
  mood — the `AudioService` director plays the mp3 theme in lobby/final, D32),
  `pixelStyle` (pixel-art textures/text), `avatarSprites` (the Phaser-free 16×16 avatar set: front/side/
  back views, expressions, stride frames) + `avatars` (`ensureAvatarTexture`, `AvatarSprite`,
  `avatarPx`) + `playerMarks` (YOU marker, name tags, shadows) — every scene draws players as their
  lobby avatar (`docs/visual-audit.md`),
  `scenes/MiniGameScene` (common base: own-snapshot guard, HUD, crash guard, relayout),
  `scenes/index` (`SCENES` id → scene map),
  `scenes/{ButtonMasherScene,ReactionScene,ColorTrapScene,TriviaScene,WeirdTriviaScene,BalloonChickenScene,NumberRushScene,QuickMathScene,OddOneOutScene,HigherLowerScene,BugSmashScene,StopClockScene,MemoryFlashScene,SimonScene,PixelHoopsScene,PixelWeightScene,PixelSplitScene,TugOfWarScene,SinkTheFleetScene,BombRelayScene,FruitCatchScene,PixelRainScene,PixelDashScene,SnakeArenaScene,PongScene,SumoScene,MatchPairsScene,QuickDrawScene,RouletteScene,SudokuRaceScene,PixelBeatScene,FleetBattleScene,MazeSprintScene,LineClearSprintScene,QuickTetrisScene,BubblePopScene,Dash100mScene,Hurdles110mScene,LongJumpScene,JavelinThrowScene,MicroRaceScene,GlassBridgeScene,FreezeDollScene,RoomRushScene,SumoIceScene,PangScene,StarBlasterScene,AsteroidsScene,BomberExpressScene,BrawlScene,RallyStageScene,SpeedCircuitScene,HoneycombCutScene,JumpRopeScene,MarblesDuelScene,NeonTrailsScene,WingItScene,RockPaperScissorsScene,SharpshooterScene,SpookSnatchScene,HitPullTwistScene,RoadHopScene,BrickBusterScene,MunchMazeScene,SkyJoustScene,BarRushScene,PixelPuttScene,BurritoRushScene,ClaySpinScene}`
  (`TetrisSprintSceneBase` is the shared base behind the two Tetris-style scenes; `QuizSceneBase` the
  quiz-show board behind the two quiz scenes; `TrackRaceSceneBase`
  / `FieldEventSceneBase` + `athleticsKit` behind the athletics scenes; `microRaceArt` paints the
  racer's tracks and cars; `CourseRaceSceneBase` + `courseArt` (chase camera, minimap, course painter)
  behind the rally and circuit scenes)
  + `netcode/SnapshotInterpolator` (client-side interpolation for physics-driven real-time scenes) and
  `netcode/ServerClock` (server-clock extrapolation for items whose position is a pure function of time);
  the lobby's visual `game-picker` (+ `game-sheet`, `shared/game-thumb` over `public/thumbs/<id>.webp`)
  and `profile-editor` (rename in the room, `SET_PROFILE`) — D40;
  `scenes/duelWatch` lets a duel's bye, a finished duellist or a late joiner watch a live duel;
  `dirPad` is the on-screen four-way pad of the one-press grid games (Road Hop, Munch Maze);
  `scenes/raceNet` + `raceKit` are the racers' prediction/dead-reckoning and pooled race HUD.
  Rules the client predicts live in `@pp/shared` (the Tetris engine in `games/tetrisSprint`, the car
  integrator, `snakeStep`, `sumoStep`, `bomberStepDir`, `asteroidsFly`, …; D30).

### Adding a mini-game
One domain module (`domain/minigames/<id>.ts` implementing `MiniGame`) + registry entry + shared wire
types in `packages/shared/src/games/` + one Phaser scene extending `MiniGameScene` (key === mini-game
id) registered in `game/scenes/index.ts` + a `MINIGAMES` catalog entry (incl. the required
`mobileFriendly` call and the `players` fit — hard min/max + recommended range, D27) +
`catalog.minigame.<id>` name/blurb in both `en.json` and `es.json` + a lobby thumbnail
(`public/thumbs/<id>.webp`, shot with the playtest skill's `thumbs.ts` — D40). The session engine and wire contract don't change.
`inputFuzz.test.ts` picks every catalog game up on its own: `onInput` must ignore any malformed object (D37).

### Project skills (`.claude/skills/`)
`verify-all` (full quality gate; bootstraps Bun if missing), `playtest-screenshots` (bots + headless
Chrome screenshot a whole session), `minigame-scene` (build/polish a scene on the shared base — the
quality bar lives there), `add-i18n-keys` (locked EN+ES merge helper), `promo-video` (update/re-render
`docs/promo/`). Use them instead of ad-hoc scripts.

## Project conventions

- **All documentation is written in English** (this is a shared GitHub repository). This overrides the
  global default of writing functional docs in Spanish — for this project everything is English.
- All documents we create go under `docs/`.
- Code, comments, commits, and technical names: English.

## Tech stack (decided)

Mirrors the reference project **`../utopia-offline`** — same architecture and conventions. Full
blueprint in `docs/technical-architecture.md`.

- **Bun** workspaces monorepo, **TypeScript** (`strict`, `noEmit`).
- **Hexagonal** server (domain / application / infrastructure); server-authoritative + deterministic
  (seeded `Random`, `Clock` ports; the domain never calls `Math.random`/`Date.now`).
- **Bun-native WebSockets** (topic pub/sub); wire contracts in `@pp/shared` as discriminated unions with
  a **hand-written** shape validator (**no Zod**).
- **Angular 22** shell (all DOM/UI) + **Phaser 4** (mini-game canvas only), kept decoupled. TypeScript
  6.0 (Angular 22 caps it below 6.1).
- **i18n**: **Transloco** (`@jsverse/transloco`), EN/ES (the Spanish is Spain Spanish, colloquial and
  playful — never neutral, D26), mirroring `../utopia-offline` — static bundled
  loader (`assets/i18n/{en,es}.json`), `LanguageService` (signal + localStorage `pp_lang`, default EN),
  `CatalogI18nService` for mini-game names/blurbs (English fallback to `@pp/shared` meta), runtime
  EN|ES toggle — inside the settings cog (sound + language, D56), usable on the join screen and in the lobby only, never mid-session (D44). Phaser scenes receive a `Translate` fn injected via `GameClient` (framework-agnostic).
- **No database, permanently** — rooms, sessions, players and scores are in-memory/ephemeral; nothing is
  persisted when a room closes. Players are anonymous (unique color + preset pixel avatar + name). This
  is a durable product decision, not an MVP simplification — there is no future phase that adds
  `bun:sqlite`, accounts, or history (see `docs/implementation-decisions.md` D15).
- **Retro classic-arcade pixel-art** visual identity across web, HUD and mini-games (see
  `docs/art-direction.md`); self-hosted assets, CSP-safe.
- **Biome 2** (100 cols, single quotes, semicolons as-needed); `bun test` + Vitest for client (Angular's
  unit-test builder, jsdom).
- Mini-games are **pluggable modules** (common contract); the session engine stays game-agnostic.

## Key constraints (from the PRD)

- Real-time, low latency; server-authoritative state.
- Mini-games as pluggable modules (common contract); the engine stays game-agnostic.
- No install, no mandatory sign-up; entry via room code/link.
- **PC-first** (keyboard/mouse on a big screen, D21). Every scene still has touch controls and must not
  break at phone sizes, but only games flagged `mobileFriendly` in the catalog promise a good phone
  experience (lobby badge + "Mobile" filter, "Best on PC" on the round intro). Those hints only show
  while someone in the room joined from a phone (D34); an all-PC party never sees them.
- **Rooms of up to 12 players** (usually 4–8). Every mini-game declares the headcounts it supports
  (`MINIGAMES[].players`, D27): the lobby only lets the host pick games that fit the connected players
  and the engine skips the rest. Per-game ranges and the balance audit: `docs/player-fit-audit.md`.
