# Backlog — Pixel Party

- **Version**: 0.9 (draft)
- **Date**: 2026-08-21

Phased product backlog. The philosophy is **start with a minimal MVP and grow incrementally** — build
the smallest thing that is fun end-to-end, then add features (more mini-games, handicap, post-match
analysis…) phase by phase. Nothing is built "just in case".

## Current status (2026-10-03)

**Phases 0–5 are complete, and that's the whole roadmap.** The game is playable end-to-end (`bun run dev`
→ server :3000 + client :4200, LAN-accessible; see [`../README.md`](../README.md)) with **69
mini-games** — the full `minigame-ideas.md` backlog is built, plus a sports wave (track & field +
Micro Race, 2026-09-28, D20), the roadmap wave (elimination rounds, arcade classics, racers,
2026-10-02/03, D22), Weird Trivia (2026-10-03, D24), Neon Trails, Wing It, Rock Paper Scissors and Sharpshooter (2026-11-21, D41–D45), the counter-intuitive pair Spook Snatch and Hit, Pull, Twist (D46–D47), and the arcade-classics wave: Road Hop, Brick Buster, Munch Maze, Sky Joust and Bar Rush (D48–D52), then the mini golf Pixel Putt (D57) the cooking rush Burrito Rush (D58) and the potter's wheel Clay Spin (D61). The deployment target is a **local LAN
party with friends** — one process, on one local network, no accounts — which is why the project is
permanently **stateless, anonymous, and single-instance by design**: no database (D15), no further
social/polish phase (D16), no multi-instance scaling (D17). What remains open-ended is growing the
mini-game catalog with brand-new ideas. Design decisions from the clear-out pass are logged in
[`implementation-decisions.md`](implementation-decisions.md) (D1–D32). The game is **PC-first**; 49
of the 69 games are tagged `mobileFriendly` (lobby badge + filter, D21, shown only while a phone is in
the room, D34). Rooms hold up to **12
players** (usually 4–8) and every game declares the headcounts it supports (D27); the per-game
player-fit & balance audit ([`player-fit-audit.md`](player-fit-audit.md)) and its fixes (D28, D29)
are tracked in **[Next iterations](#next-iterations--player-fit--balance-audit-2026-10-03--done)**
below.

### Foundation & platform
- Bun workspaces monorepo, hexagonal server, `@pp/shared` wire contracts, Biome + TS strict +
  determinism gate + **GitHub Actions CI**. Test suite: **683 server/shared + 37 client (Vitest)**, green.
- Server-authoritative, deterministic core (seeded `Random` + `Clock` ports; the domain never touches
  `Math.random`/`Date.now`). Bun-native WS with a hand-written shape validator (no Zod).
- Angular 22 shell + Phaser 4 (decoupled); **i18n EN/ES** (Transloco) across the UI + every scene;
  **audio** (music + synthesized 8-bit SFX + volume sliders); **retro arcade** look & feel (palette
  theme, arcade frame, self-hosted pixel font + avatars, high-score tables, CRT overlay).

### Rooms, session & scoring
- Rooms (create/join over `/api` + WS), lobby (ready/host, game selector, round count), session engine
  (intro → play → per-round result → cumulative scoreboard → final).
- **Robustness**: no-repeat seeded line-ups, mid-session reconnect/rejoin, host transfer
  (auto-on-disconnect + manual) + kick, idle-room reaper, observability (JSON logs + `/api/metrics`).
- Scoring: position→points table with tie-averaging; **final-ranking tiebreakers** (most 1st places →
  best average position, `domain/services/finalRanking`).
- **PC launch bar (D30)**: party mode (`bun run start` — one optimized process serving the client
  build + `/api` + `/ws`); every game audited for performance and PC gameplay
  ([`pc-launch-audit.md`](pc-launch-audit.md)) — client-side prediction of your own input, full
  keyboard controls named on the intro card, 1080p layouts, no per-frame churn, snapshots ≤ ~4 KB.
- **Player fit (D27)**: rooms of up to 12; each game's hard min/max + recommended range on the lobby
  card, unfit games greyed out and skipped by the engine, a "Best for N" filter, START refused when no
  picked game fits.

### Mini-games — 69 (pluggable domain module + Phaser scene each)
- **61 FFA**: `reaction-duel`, `button-masher`, `color-trap`, `trivia`, `weird-trivia`,
  `balloon-chicken`, `number-rush`, `quick-math`, `odd-one-out`, `higher-lower`, `bug-smash`,
  `stop-clock`, `memory-flash`, `simon`, `pixel-hoops`, `pixel-weight`, `pixel-split`, `fruit-catch`,
  `pixel-rain`, `pixel-dash`, `snake-arena`, `sumo-push`, `match-pairs`, `pixel-roulette`,
  `sudoku-race`, `pixel-beat`, `maze-sprint`, `line-clear-sprint`, `quick-tetris`, `bubble-pop`,
  `micro-race`, `dash-100m`, `hurdles-110m`, `long-jump`, `javelin-throw`, `glass-bridge`,
  `freeze-doll`, `room-rush`, `sumo-ice`, `pang`, `star-blaster`, `asteroids`, `bomber-express`,
  `brawl`, `rally-stage`, `speed-circuit`, `honeycomb-cut`, `jump-rope`, `neon-trails`, `wing-it`, `sharpshooter`, `spook-snatch`, `hit-pull-twist`, `road-hop`, `brick-buster`, `munch-maze`, `sky-joust`, `bar-rush`, `pixel-putt`, `burrito-rush`, `clay-spin`.
- **3 team**: `tug-of-war`, `bomb-relay`, `fleet-battle`. **5 duel**: `sink-the-fleet`, `pixel-pong`,
  `quick-draw`, `marbles-duel`, `rock-paper-scissors`.

### Epics
- **Phase 0/1** — MVP + individual-game catalog + robustness/observability. **Complete.**
- **Phase 2** — teams + duels (assignment, pairing, team/duel scoring). **Complete.**
- **Phase 3** — handicap: bounded scoring catch-up lever with a host lobby toggle + on-results
  transparency, off by default. **Complete** — mechanical per-game hooks dropped, not deferred (D14).
- **Phase 4** — post-match analysis: 7 skill axes → per-player radar + session summary. **Complete.**
- **Phase 5** — real-time action games: client snapshot interpolation + 6 games. **Complete.**

**Phase 5 is the last numbered phase.** There is no Phase 6 (DB/accounts — dropped, D15) and no Phase 7
(the remaining polish & social items — avatars/customization, emotes, in-room chat, public matchmaking —
dropped, D16; audio and i18n already shipped in Phase 0). Every candidate in `minigame-ideas.md` (35 of
35) is now built; growing the catalog further means proposing new ideas, not clearing the existing list.

## Next iterations — player-fit & balance audit (2026-10-03) — DONE

Found by the one-by-one audit of all 55 games ([`player-fit-audit.md`](player-fit-audit.md), D27).
Ordered by payoff, with the cross-cutting fixes first because each one helps many games.

**All fixed the same day.** The cross-cutting items were fixed in the engine and shared services
(D28) and the per-game ones game by game (D29). Where the approach differs from the item's
suggestion, D29 says why. For example, the "private state off the wire" items became per-player
seeded variants of the same content, because snapshots are broadcast to the whole room.

### P1 — Cross-cutting correctness
- [x] **Disconnected seats.** The engine hands `init` every seat, connected or not. Hand it only the
      connected players and rank dropped seats last. That fixes:
  - rounds held to their full timer (the "all done" early finish in maze, tetris, bubble-pop,
    honeycomb, weird-trivia, freeze-doll, higher-lower, stop-clock…);
  - free duel wins, and two dropped players "drawing" like winners;
  - the Tug of War average and the bomb parked on a dropped Bomb Relay holder;
  - free KOs or kills on idle ships and fighters (brawl, asteroids), and Star Blaster's auto-fire
    scoring for AFK seats.
- [x] **Never-acted ranks last among equals.** The idle-wins-tiebreak bug is in memory-flash, simon,
      pixel-weight, pixel-split and match-pairs. Related cases:
  - freeze-doll: a runner who never moved ranks above eliminated ones;
  - fruit-catch: an idle basket still scores.
- [x] **Duel scoring in 3 tiers** (win, then draw or bye, then loss), ranked inside each tier by a
      per-game margin: Quick Draw ms, Pong point difference, Sink hits, marble count. Also rotate byes
      across rounds, and give the bye player a live duel to watch instead of 20–50 s of waiting.
- [x] **Teams.**
  - Pick with the seed which team gets the odd member and which team starts (Fleet Battle: red
    always fires first and wins 53–60 %).
  - Refuse START when a team game would run with an empty team, and warn on a size gap greater
    than 1.
- [x] **Durations.** Make the catalog `durationSec` match what each module was tuned for:
  - Simon: 45–60 s.
  - Sink the Fleet: 60 s, or "a hit shoots again" (73–99 % of duels end on the timer today).
  - Pixel Pong: 45 s, or a golden point at the timer.

### P2 — Balance: real issues
- [x] `balloon-chicken`: one shared seeded burst sequence instead of luck-of-the-draw thresholds;
      pumping at the buzzer busts (or scores half); consider hiding rivals' counts until they cash out.
- [x] `higher-lower`: a miss should cost something (end the run, or add a BANK choice); per-player
      seeded decks, or send only rivals' streaks.
- [x] `sudoku-race`: generate only unique puzzles (a tiny 4×4 solver), or accept any valid completion.
- [x] `honeycomb-cut`: rank unfinished players by progress with a crack penalty, not as a separate
      lower group.
- [x] `simon`: at the same level, dying sooner must not rank higher. Tiebreak on completed levels, then
      position, then last-clear time.
- [x] `pixel-weight`: procedural object variants and a bigger pool so counts can't be memorised.
- [x] `pixel-rain`: spawn across the full width (or clamp the avatar to the spawn band), cap avatar
      speed on the server, and ramp up the spawn rate.
- [x] `pixel-dash`: a jump outside any window should cost something (airtime cooldown or a lost
      clear); break ties on timing accuracy.
- [x] `sumo-push`: a shrinking ring or a dash impulse, so a centre-holder can be pushed out (2-player
      rounds always draw).
- [x] `hurdles-110m`: no drag while airborne, plus a test that a clean run beats knocking every hurdle
      at 10 and 15 taps/s.
- [x] `glass-bridge`: credit players still queued at timeout, rank by blind rows survived, and cut the
      decide time at 10+ players, then raise max to 12.
- [x] `bomber-express`: add 2 spawn cells, (5,3) and (11,9), and shuffle spawns with the seed, then
      raise max to 12.

### P3 — Correctness bugs
- [x] `color-trap`: a tap in the last ~150 ms of a prompt shows +1 but the server drops it. Add a grace
      window for the previous prompt, or stop accepting taps at 0.
- [x] `stop-clock`: the result stat must use the penalised error (an idle player shows "0.00 off").
- [x] `sumo-ice`: the rescue spot uses `b.id.length` (always 36), so every rescue lands on the same
      point and bodies stack there. Derive it from the player index or the seed.
- [x] `snake-arena`: a 2-deep turn queue (two quick turns in one step drop one).
- [x] `line-clear-sprint` / `quick-tetris`: end the round when no board can advance; a topped-out
      player counts as finished.
- [x] `bubble-pop`: fix the jammed-board softlock (treat it as finished, or scroll the stack); shots
      should stop at the first filled cell; fix the "fastest clear" blurb.
- [x] `dash-100m` / `hurdles-110m`: the track overflows the HUD on landscape phones from 6–10 runners
      (lane floor of 16 px). The dash is mobile-friendly.
- [x] `quick-draw`: no tap is a loss.
- [x] `room-rush`: with 2 left, lock the room on the first player to reach N (or tiebreak by time
      inside); call bigger numbers at 10+ alive.
- [x] `trivia`: give a verdict for an answer that lands in the last snapshot interval; reveal the right
      answer and close a question early once everyone has answered (as Weird Trivia does).

### P4 — 12-player layout
- [x] Show every player, or the top N **plus yourself**, instead of a silent cap:
  - `MAX_CHIPS` 6 in `QuizSceneBase`, Number Rush, Quick Math, Odd One Out and Higher/Lower;
  - `MAX_LANES` 6 in Button Masher;
  - `MAX_ROWS` 8 in Reaction;
  - `MAX_RIVALS` 9 in the Tetris base and 8 in Simon;
  - 8 rows in Roulette.
- [x] `PlayerStrip` at 9+ players: slice names or use 2 rows. Affects memory-flash, pixel-hoops,
      pixel-weight and pixel-split, and on phones pixel-rain, honeycomb-cut and the field events.
- [x] Crowded visuals:
  - pang and star-blaster: rival thumbnail labels overlap;
  - balloon-chicken: tokens need 2 rows;
  - jump-rope: avatar size should follow N;
  - long-jump and javelin: spread the flag labels;
  - rally: spread the start slots;
  - maze-sprint: rival corner slots stack.

### P5 — Minor balance & polish
- [x] `quick-math`: put the right answer at a random sorted position (it's a middle value 86 % of the
      time).
- [x] Free misses:
  - odd-one-out and color-trap: a wrong-tap cooldown or penalty;
  - bug-smash: bombs should cost something at 0;
  - button-masher: a server-side cap on presses per second.
- [x] `pixel-split`: partial credit. `pixel-roulette`: drop its radar axis (luck isn't nerve).
- [x] Fairness:
  - `match-pairs`: a per-player permutation of the pairs;
  - `maze-sprint`: hide rival positions and add a server-side step limit (key-repeat rates
    differ between machines);
  - `micro-race`: slipstream or a reverse grid by standings;
  - `asteroids`: scale the rock supply with N;
  - `brawl`: seeded spawn shuffle and assist credit;
  - `fruit-catch`: a tiebreak;
  - `tug-of-war`: show the per-member average on the plates.
- [x] Private state off the wire: send per-player views for higher-lower, simon, match-pairs and sudoku
      (devtools-only today).
- [x] Latency-judged timing in reaction-duel, pixel-dash and pixel-beat: client-side timing bounded by
      the server, or a calibration tap.
- [x] Playtest tooling: the rally and circuit bots stay parked when `PP_REPO` is unset. Default it to
      the git root.

## Skill radar review (2026-10-04) — DONE

- [x] **Make the post-match skill radar read as a shape that means something** (requested after the
      PC audit: "it looks more like spikes than a geometric area"). Validated with a simulation:
      200 sessions per row, 8 players with hidden per-axis skills, random line-ups. D31 has the
      details.
  - **What was wrong**:
    - Axes not played yet were drawn as 0, so their vertices fell to the centre: 52 % of vertices
      after 3 rounds, 27 % after 6.
    - Each round was scored as points ÷ the winner's points. On the steep award table that made
      single rounds swing an axis to the rim or the centre.
  - **Now**:
    - Each round is measured by the player's place in it as a 0..1 share of the field.
    - The per-axis average is shrunk toward the middle of the room (0.5), so it takes a few rounds to
      stand out.
    - Unmeasured axes sit at the neutral middle with a dimmed label.
    - A value of 0 still keeps a minimum radius.
    - A dashed ring marks the middle of the room, explained in a one-line caption.
  - **Result**: 0 % of vertices at the centre at any session length, and the drawn values track the
    hidden skills slightly better (r 0.62 → 0.76 vs 0.58 → 0.72 over 3 → 20 rounds).

## Audio review (2026-10-04) — DONE

- [x] **More and better sound effects** (D32): a noise voice and 18 new or reworked SFX (hits,
      crashes, explosions, shots, jumps, landings, whooshes, splashes, steps, piece locks, line clears,
      power-ups, damage, crowd, fuse, flips, bounces). Every game's events are remapped to fitting
      sounds instead of generic beeps.
- [x] **More music** (D32):
  - the theme for the join screen, lobby and final;
  - chiptune loops by mood during rounds (2 action, 2 think, 1 tension) plus a results loop, rotating
    between rounds;
  - silence in the three games whose sound is the game.
- [ ] *Optional*: more produced tracks (like the Suno theme) per mood. The Suno prompts are ready
      in [`music-prompts.md`](music-prompts.md); the director would need a per-mood mp3 list next to
      the chip songs.

## Launch requests (2026-10-04)

- [x] **Show the app version**: `APP_VERSION` (1.0.0, the public beta) in the SND panel, on the join
      screen, in `/api/health` and in the server's startup banner.
- [x] **The host can skip a round** that misbehaves (D33): a two-click **SKIP GAME** button in the
      header during the intro and the round. No points; the next round starts at once.
- [x] **Docker image + automatic releases** (D36): one image with the whole game (server bundled
      into one file, web client, one port), pushed to Docker Hub for amd64 and arm64 by every green
      push to `develop`, which also bumps the version (minor; major for breaking changes).
      [`docker.md`](docker.md) documents every variable and the port.
  - [ ] Add the `DOCKERHUB_TOKEN` secret in GitHub
        ([`release.md`](release.md)). Until then CI skips the release step.
- [x] **Pre-release audit** (D37, [`security-audit.md`](security-audit.md)): two one-message
      server crashes, a seat takeover and the debug error page fixed; inputs, names and rooms
      bounded; CSP; CI hardened; license notices in the image. Fuzz and socket tests keep it so.
  - [ ] *Owner*: check the music's Suno license (credit it or replace it), pick one spelling of the
        author's name, and optionally delete the local `refs/original` backup.
- [x] **`BASE_PATH`** (D38): the image can be served below a path (`https://host/pixel-party/`)
      behind a proxy that keeps or strips the prefix.
- [x] **Playtest fixes** (D39): "Team Red" / "Team Blue" names, rivals pinned to the lane edge in the
      sprints, a shorter and harder Pixel Split, Street Brawl weapons swung in hand plus a baseball
      bat and an explosive fuel can.
- [x] **PC first, also on screen** (D34): the mobile-friendly badges, the **Mobile** filter and the
      intro's device badge only show while someone in the room joined from a phone.

## Owner requests (2026-11-21) — DONE

- [x] **Rename in the room** (D40): a pencil on your own lobby row changes your name, avatar and color
      (`SET_PROFILE`, lobby only, unique names).
- [x] **More than 20 rounds** (D40): up to 99; AUTO (one per picked game, up to 20), presets 10/20/30/50,
      an ≈ minutes estimate; past the line-up size games come round again (never back-to-back).
- [x] **A visual game picker** (D40): screenshot cards, a game sheet, search, format / picked filters,
      Surprise me; thumbnails regenerated with the playtest skill's `thumbs.ts`.
- [x] **Difficulty that ramps** (D40): ~26 games moved from linear / flat pacing to the shared
      non-linear curves (`@pp/shared/difficulty`).
- [x] **Rally drifts, racers get a turbo** (D40): a drift model + handbrake in Rally Stage, a turbo in
      Micro Race and Speed Circuit.
- [x] **A light-trail game** (D41): Neon Trails.
- [x] **A tap-to-flap game** (D42): Wing It — the genre, with its own name and look.
- [x] **Rock paper scissors** (D43): a 1v1 duel, first to 3.
- [x] **Language only in the lobby** (D44): the EN|ES toggle left the room footer; it sits in the
      lobby's title bar (and on the join screen) — never during a session.
- [x] **A Western shooting gallery with a breathing crosshair** (D45): Sharpshooter.
- [x] **Counter-intuitive games** (D46–D47): Spook Snatch (exact-or-absent object race) and Hit,
      Pull, Twist (called-out moves with colour tricks, upside-down stretches and FREEZE). A
      "press when two symbols match" game was weighed and dropped: on screen it repeats Reaction Duel
      / Quick Draw, and its best part (grabbing the totem) doesn't translate.
- [x] **More arcade classics** (D48–D52): the genres the catalog still lacked, each with its own name
      and look — Road Hop (a road-and-river crossing race), Brick Buster (a brick breaker), Munch Maze
      (a maze chase), Sky Joust (a flap-and-joust arena), Bar Rush (a bar-serving rush). Weighed and
      dropped: more shoot-'em-ups (Star Blaster covers them), falling-block puzzlers (Tetris, Bubble
      Pop), a light-gun duck hunt (Sharpshooter), tank arenas (a fourth arena brawl), a missile-defence
      game (mouse-only, like Sharpshooter's aiming), a lunar lander and a barrel-dodging climber (solo
      races), a 1v1 fighter (Street Brawl; costly to make feel right) and pinball (heavy physics, little
      party).

## Maintenance — dependencies (reviewed 2026-10-04) — DONE

Everything was upgraded before the public beta, so the launch is tested on the stack it ships with
(D35).
- [x] Bun 1.4.2 is the latest release; CI installs `latest`, and the README asked for 1.3+. Since
      2026-12-23 the image is built and run on **Bun 1.5.0** (the `Dockerfile` pin and `@types/bun`;
      1.4.5 before that), and working on the repo needs Bun 1.5+ (`bun check`, D62).
- [x] **Angular 20 → 22.2** (one major at a time, with the official migrations), **TypeScript 6.0**
      and **zone.js 0.16**. Angular 22.3 since 2026-12-23, for its patched Vite (D62).
- [x] **Phaser 3.90 → 4.2**: masks became Mask filters, render textures need `render()`, the
      hit-flash tint uses the new tint modes. All 55 games swept at 1920x1080 with 12 players.
- [x] **Biome 1.9 → 2.5**: config migrated (keeping the recommended rules), imports sorted, and the
      new rules' findings fixed (unused imports, `forEach` callbacks returning values, optional
      chains).
- [x] **Karma/Jasmine → Vitest** through Angular's unit-test builder (jsdom, no browser). CI runs
      the client specs plus a production build.
- [x] rxjs 7.8.2, tslib 2.8.1, Transloco 8.4.0, GitHub Actions `checkout@v7`. `bun audit`: **0**
      advisories; `braces` left with Karma.
- [ ] *Blocked*: **TypeScript 7** (the native compiler) waits until Angular supports it; Angular 22.2
      requires `>=6.0 <6.1`. Only the Angular build is held back: `bun run typecheck` already uses
      7.1 through `bun check` (D62).

## How this backlog works

- **Phases** are ordered by priority. Phase 0 is the MVP; later phases are independent epics that can be
  re-prioritized.
- Each item has a status: `[ ]` todo · `[~]` in progress · `[x]` done.
- **Dependencies** are noted where a phase needs an earlier one.
- The **mini-game catalog grows over time** (see `minigame-catalog.md`): the MVP ships **3 games**; more
  are designed and added later — we do not build the whole catalog up front.

---

## Phase 0 — MVP (minimum playable session)

Goal: a group of 4–10 players can play a full session of **3 individual mini-games** and see a final
ranking. Latency-tolerant games only; no teams/duels/handicap yet.

### Foundation
- [x] Bun workspaces monorepo skeleton (`apps/*`, `packages/*`), `bunfig.toml`, `tsconfig.base.json`.
- [x] Biome + TS strict + `bun test` + determinism script + CI (see `technical-architecture.md` §8).
      *`scripts/check-determinism.sh` + `scripts/test-server.sh` + `.github/workflows/ci.yml` (server/shared
      + headless-Chrome client jobs).*
- [x] `@pp/shared` protocol skeleton (`PROTOCOL_VERSION`, `ClientMsg`, `ServerMsg`, core DTOs).
- [x] Server hexagonal skeleton + `composition-root.ts` + `config.ts` + `index.ts`.
- [x] `LiveRooms` in-memory authoritative store; `Clock`, `Random`, `IdGenerator` ports + adapters.

### Rooms & session
- [x] Create room (code) + join by code/link (HTTP `/api` + WS upgrade with server-resolved identity).
- [x] Lobby: player list, ready state, host role, host starts session.
- [x] WS transport (`Bun.serve`) + intent dispatch + hand-written shape validator (`validate.ts`).
- [x] Session engine (`SessionEngine`/`SessionManager` + `simulationLoop`): sequence N rounds, cycle
      intro → play → results. *Host-configurable line-up + rounds already in (ahead of the Phase 1 plan).*
- [x] Basic reconnection (rejoin ongoing session, restore scoreboard). *REJOIN intent reclaims a seat
      (id persisted in sessionStorage → survives reload); disconnected seats stay in the roster so scores
      survive; `SessionEngine.resumeMessages()` replays the current state to the reconnecting socket.*

### Mini-games (individual, latency-tolerant) — all 5 P0-tier games shipped
- [x] Quick reaction ("Go!") — A1 (`reaction-duel`, seeded green-light delay via the Random port).
- [x] Button masher — A2 (`button-masher`, real-time tick).
- [x] Color Trap (Stroop) — E1 (`color-trap`, seeded word/ink sequence; tap the ink color).
- [x] Lightning Quiz (Trivia) — A3 (`trivia`, seeded question subset; correct + speed bonus). *fast-follow shipped.*
- [x] Balloon Chicken (Nerve) — D1 (`balloon-chicken`, hidden seeded burst threshold; pump vs. cash out). *fast-follow shipped.*

### Scoring
- [x] Position → points table (`DEFAULT_AWARD_TABLE`) with tie-averaging, cumulative scoreboard per round.
- [x] Final ranking + tiebreakers. *Dense ranks + averaged ties; **richer tiebreakers landed 2026-07-23**
      (`domain/services/finalRanking`): equal totals break by most 1st places, then best average
      position (scoring §5.1–5.2). The §5.3 sudden-death tiebreaker mini-game is still future (D12).*

### Client
- [x] Angular 20 shell: join, lobby, round intro, results, final ranking (single `RoomComponent`).
- [x] Phaser scenes for the mini-games; `GameSocketService` + `ServerMsgRouter`; `runOutsideAngular`.
      *All 5 scenes done; GameClient switches scene by `minigameId`.*
- [x] Responsive mobile (portrait) + desktop. *`Scale.RESIZE` + rem-based scaling tuned per breakpoint
      (900/600/380 root-font steps + a landscape/short-height rule); lobby roster wraps its host controls
      on narrow widths; body never scrolls horizontally; the round canvas claims the vertical space on
      landscape phones.*

### Extras done this phase (beyond the original plan)
- [x] Host **game selector** + round-count config in the lobby (`HOST_CONFIG`).
- [x] **Countdown (3-2-1)** before each round (intro phase).
- [x] `bun run dev` one-command launcher (`scripts/dev.sh`); dev commands pre-approved in `.claude/settings.json`.

### Look & feel (retro arcade — see `art-direction.md`)
- [x] Establish the shared theme: palette (`@pp/shared` `theme.ts` + mirrored CSS vars), arcade window
      frame + chunky buttons, optional CRT scanline overlay (reduced-motion aware). *Self-hosted pixel
      font live: `press-start-2p.woff2` (OFL, CSP-safe) is bundled at `public/fonts/` and wired via
      `@font-face` + `--font-pixel` (Courier New monospace fallback while it loads).*
- [x] Anonymous player identity: unique color + preset pixel avatar ("monigote") + name (typed/auto).
      *Join screen picks avatar + color + name; avatars are self-hosted SVG pixel sprites (`PixelAvatarComponent`).*
- [x] Scoreboard & final ranking as a classic arcade high-score table. *Avatar + color + name rows,
      blinking leader, "NEW HIGH SCORE" flourish.*
- [x] **No database** — everything in-memory; nothing persisted when a room closes.

---

## Phase 1 — More individual games & robustness

- [x] Grow the individual-game catalog — **full P1 wave shipped 2026-07-21**: Number Rush (E4), Quick
      Math (E2), Odd One Out (E3), Higher or Lower (E5), Bug Smash (A6), Stop the Clock (A10), Memory
      Flash (E8), Simon (A4), Pixel Hoops (A5); plus the P1 fast-follows Pixel Weight (E12) and Pixel
      Split (E11) on 2026-07-22. **16 mini-games total.**
- [x] Host config: number of rounds, no-repeat within a session. *Done 2026-07-23: the session engine
      builds each line-up by seeded-shuffling the distinct pool and capping rounds at the number of
      distinct games (a game never plays twice in a session). `HOST_CONFIG` dedupes + clamps rounds to
      the game count so the lobby shows the real number; the rounds input `max` follows the selection.*
- [x] Reconnection hardening, host transfer on disconnect, kick player, room inactivity timeout.
      *Done 2026-07-23: host auto-transfers to the first still-connected member when the host drops
      mid-session (`Room.reassignHostIfDisconnected`); new host-only `TRANSFER_HOST` / `KICK_PLAYER`
      intents + lobby roster controls (kicked clients get a `KICKED` msg → bounce to the entry screen);
      idle-room reaper (`roomSweeper` off a 60 s interval) drops abandoned/never-joined rooms after
      `ROOM_IDLE_TIMEOUT_SEC` (default 15 min), which was previously a wired-but-dead config knob.*
- [x] Observability: structured logging of room events + error metrics. *Done 2026-07-23: JSON logger
      (`observability/logger`) emits one line per lifecycle event (room/session created, join/rejoin,
      left/disconnected, host_transferred, kicked, reaped); in-memory counters (`observability/metrics`)
      + live gauges exposed at `GET /api/metrics` (rooms_created, players_joined, rejoins, disconnects,
      kicks, host_transfers, sessions_started, messages, errors, rooms_reaped, active_rooms,
      running_sessions).*
- [x] **Per-round result screen ("round MVP")**. *Done 2026-07-21: the engine's post-round phase is now
      two dwell steps — `round-result` (highlights who won THIS mini-game: winner banner + per-round
      points, from `ROUND_RESULT`) then `scoreboard` (cumulative) — each with its own duration
      (`SessionConfig.roundResultMs` / `scoreboardMs`, default 4 s + 4 s). New client `round-result` view;
      reconnect (`resumeMessages`) handles both sub-phases. Replaces the old single `resultMs` where
      `ROUND_RESULT` folded straight into the cumulative board and the round winner was never shown.
      Extended 2026-07-22: the round-result rows now also show a per-player, game-specific performance
      detail (reaction ms, correct answers, taps, streak, level, banked points…) via an optional
      `stats: Record<playerId, string>` on `NormalizedResult` → `RoundResultDto`. Purely presentational;
      it never feeds scoring.*

*Depends on: Phase 0.*

---

## Phase 2 — Formats: teams & duels

**Complete** (2026-07-23) — teams (Tug of War, Bomb Relay) and duels (Sink the Fleet) all shipped
end-to-end + playable.

- [x] Team assignment service (random / host-set) + team scoring distribution. *Done 2026-07-23: two
      fixed teams (`red`/`blue`, `@pp/shared` `TEAMS`). `balancedTeams` (domain service) does a seeded
      round-robin split (sizes differ by ≤1); teams are auto-assigned when the line-up gains a team game
      and cleared when it drops back to FFA. Host controls: `SET_TEAM` (move a player) + `SHUFFLE_TEAMS`
      (re-roll); a late joiner slots into the smaller team. `awardTeamPoints` (scoring §2.2) ranks the
      teams via the position table and gives every member their team's points, undiluted by team size
      (tie = averaged team positions). Team membership is snapshotted per round and fed to the game via
      `MiniGameInitCtx.teams`; `RoundResultDto.teams` + `LOBBY_STATE.usesTeams` + `PlayerDto.team` carry
      it on the wire; lobby shows team badges + a "TEAM RED WINS" round banner.*
- [x] Duel pairing service; map results → placements. *Done 2026-07-23: `pairPlayers` (domain service)
      does a seeded simultaneous 1v1 pairing (odd roster → one bye = free win); wins/losses aggregate
      into a round ranking (winners share rank 0, losers rank 1) that feeds the standard position table.
      Chose simultaneous 1v1 over a single-elimination bracket — it keeps everyone playing every round
      (party model) and maps to one round with no idle eliminated players.*
- [x] Team games: Tug of War (C1), Bomb Relay (C2). *Tug of War (`tug-of-war`): real-time team mash,
      progress is average pulls-per-member (fair for uneven teams), win by a decisive per-capita lead or
      by leading at the timer. Bomb Relay (`bomb-relay`, 2026-07-23): hot-potato relay — each team shares
      one bomb held by one member at a time; the holder mashes to fill their leg (12 taps) and pass it on
      (+1 relay), racing a hidden seeded fuse; if it blows first the team takes an explosion and the bomb
      rotates. Most relays wins (fewer explosions breaks ties). Both reuse the team format + scoring.*
- [x] Duel games (turn-based, low latency): Sink the Fleet (B2). *Done 2026-07-23 (`sink-the-fleet`):
      simultaneous 1v1 Battleship on a 5×5 board (fleet [3,2,2]); fleets are auto-placed and never sent
      on the wire (only shot hit/miss results are, so nothing exploitable leaks — no per-player channel
      needed); turn-based firing with a 5 s per-turn timeout so a staller can't freeze their opponent;
      a duel ends on a full sink, else it's decided on hits at the 60 s cap (tie = draw).*

*Depends on: Phase 0 (scoring normalization §2.2 of `scoring-system.md`).*

---

## Phase 3 — Handicap / catch-up

**Complete** (2026-08-21) — the bounded **scoring** lever ships with a host toggle + on-results
transparency (off by default). The mechanical per-game hooks are **dropped, not deferred** — the scoring
lever is the whole feature. See `implementation-decisions.md` D8 / D8-UPDATE / D14.

- [x] Handicap engine: compute per-player factor from current standings (bounded, capped). *Done —
      `domain/services/handicap.ts` `applyScoringHandicap`: trailer bonus scales linearly with distance
      behind, capped at `maxBonusPct`; leader gets 0; never reorders a round. Fully unit-tested.*
- [x] ~~Mechanical handicap hooks in mini-games (leader nerf / trailer boost / team weighting)~~ —
      **dropped (D14)**: would touch all 28 games for a marginal gain over the scoring lever alone.
- [x] Scoring handicap (bounded multiplier), shown transparently on results. *Done — wired in
      `SessionEngine.endRound`; the per-player catch-up bonus rides `RoundResultDto.handicap` and shows
      as a "+N catch-up" badge on the round-result screen.*
- [x] Session config toggles (default off). *Done — host lobby checkbox (`HOST_CONFIG.handicap` →
      `LOBBY_STATE.handicap`), room flag is the source of truth; `HANDICAP_ENABLED` env seeds the default
      for new rooms, `HANDICAP_MAX_BONUS_PCT` sets the cap.*

*Depends on: Phase 0; benefits from Phase 2. See `scoring-system.md` §3.1. The per-game hooks in
`minigame-catalog.md` §H are historical context for a path not taken (D14).*

---

## Phase 4 — Post-match analysis & player profile

**Complete** (2026-07-23). The end-of-session summary evolved from a flat ranking into a richer profile.
See `implementation-decisions.md` D3–D7 for the choices taken.

- [x] **Skill-axis tagging**: *Done — `SkillAxis` (7 axes: reflexes/speed/knowledge/memory/precision/
      nerve/focus) + `SKILL_AXES` in `@pp/shared`; `MiniGameMeta.axes` tags all 19 games (each ≥1 axis).*
- [x] **Player radar / pentagon** (Brain Training / Nintendo DS style): *Done — `app-skill-radar` (dumb
      OnPush inline-SVG, no chart lib) renders the viewing player's normalized per-axis profile on the
      final screen. The wire carries a radar per player (`PlayerRadarDto`), so showing all is a
      client-only follow-up (decision D6).*
- [x] Session summary: per-round breakdown, biggest comeback, MVP moments (banter surface). *Done —
      `SessionSummaryDto` (per-round winners, most round wins, biggest standings comeback), computed in
      the domain service `sessionAnalysis` and shown under the final ranking.*
- [x] Persist enough per-session data to render the analysis. *Done in-memory: the engine accumulates a
      per-round `RoundAnalysis` and computes the radar+summary at session end — no DB, and none is
      planned (D15). Normalization is points-relative (decision D4).*

> Delivery notes: analysis rides on the existing `FINAL_RANKING` message (optional `radars`/`summary`
> fields; `PROTOCOL_VERSION` unchanged — decision D5) and replays on reconnect. Additive only; scoring
> and line-up are untouched.

### Proposed skill axes (for the radar)
| Axis | Fed by (catalog) |
|------|------------------|
| Reflexes / reaction | A1, A6, B1 |
| Speed / endurance | A2, A9, C1 |
| Knowledge / thinking | A3 |
| Memory | A4, A11 |
| Precision / timing | A5, A10, B2 |
| Nerve / luck | D1, D3 |

> Each mini-game contributes its normalized result to its axis; the radar plots the player's average per
> axis. This is a **presentation/analytics** feature — it does not change scoring or ranking.

*Depends on: Phase 0; richer with a broad catalog (Phases 1–2).*

---

## Phase 5 — Real-time action mini-games

**Complete** (2026-07-23). Netcode hardening landed as a client snapshot interpolator and all six action
games shipped end-to-end. See `implementation-decisions.md` D10.

- [x] Netcode hardening: client interpolation (~100 ms). *Done — `game/netcode/SnapshotInterpolator`
      buffers the two latest snapshots and renders ~100 ms behind, lerping entities by stable id; scenes
      opt in. Input prediction not needed — each scene renders its own avatar locally (immediate) while
      the server stays authoritative for scoring/collision (D10).*
- [x] Pixel Pong (B1), Sumo Push (B3), Pixel Dash (A9), Snake Arena (A8), Pixel rain (A7), Fruit Catch
      (D2). *All shipped as pluggable domain modules + Phaser scenes, each with domain tests. `fruit-catch`
      is the reference (seeded falling stream, item y is a pure function of time). `pixel-pong` is a 1v1
      duel (seeded pairing, server-owned ball, interpolated); `sumo-push` is an FFA shove arena (physics,
      survival ranking); `snake-arena` is grid-stepped; `pixel-rain`/`pixel-dash` are seeded
      dodge/timing FFA. Brought the catalog to 25 (now **28** with Match, Quick Draw, Roulette).*

*Depends on: Phase 0 (tick loop), Phase 2 (duel pairing for Pong).*

---

> Phase numbering keeps its gaps: there is no Phase 6 and no Phase 7. Phase 6 was accounts/history/DB,
> permanently dropped (D15). Phase 7 was "polish & social" — audio and i18n (the two items with real
> value) already shipped, pulled forward into Phase 0; the rest (avatars/customization, emotes, in-room
> chat, public matchmaking) is permanently dropped too, not deferred (D16). The project stops at Phase 5
> plus on-demand catalog growth.

---

## Mini-game catalog growth

The catalog (`minigame-catalog.md`) is a living list; the **prioritized ranking** lives in
`minigame-ideas.md` (~30 games scored on fun, healthy competition, effort, latency). Shipping order
follows the priority tiers there:

| Wave | Tier | Mini-games (id) | Phase |
|------|------|-----------------|-------|
| MVP | P0 | Quick reaction (A1 ✅), Button masher (A2 ✅), Color Trap (E1 ✅), Trivia (A3 ✅), Balloon Chicken (D1 ✅) — all 5 shipped | 0 |
| +1 | P1 | Number Rush (E4 ✅), Quick Math (E2 ✅), Odd One Out (E3 ✅), Higher/Lower (E5 ✅), Bug smash (A6 ✅), Timing (A10 ✅), Memory Flash (E8 ✅), Simon (A4 ✅), Pixel Hoops (A5 ✅), Pixel Weight (E12 ✅), Pixel Split (E11 ✅) — **P1 wave + fast-follows complete** | 1 |
| +2 | P2 | Tug of War (C1 ✅), Sink the Fleet (B2 ✅), Bomb Relay (C2 ✅), Match (A11), Quick Draw Duel (E7), Pixel Beat (E6), Fruit Catch (D2), Fleet Battle (C3) | 2 |
| +action | P3/P5 | Pong (B1 ✅), Sumo (B3 ✅), Pixel Dash (A9 ✅), Snake (A8 ✅), Pixel rain (A7 ✅), Fruit Catch (D2 ✅ — from P2 list); still open: Maze Sprint (E9), Line Clear (E10), Roulette (D3) | 5 |

> P0 group is 5 games ranked; the MVP ships the top 3 (A1, A2, E1) with D1/A3 as fast-follows. See
> `minigame-ideas.md` for the full ranked table and rationale.

**Sports wave (2026-09-28, D20)** — brand-new ideas beyond the ranked list: the Konami-style track &
field events 100 m Dash (`dash-100m`), 110 m Hurdles (`hurdles-110m`), Long Jump (`long-jump`) and
Javelin (`javelin-throw`) on one shared sprint engine, plus Micro Race (`micro-race`) from the racing
cluster below. Catalog section F.

---

## Icebox / ideas (unscheduled)

- [x] **Pixel Split ("cut in half")** — E11 (`pixel-split`, shipped 2026-07-22): drag a vertical cut so
      both halves of a seeded pixel object hold the same number of filled pixels; scored against the best
      achievable split. Server owns the per-column counts.
- [x] **Pixel Weight ("guess the weight")** — E12 (`pixel-weight`, shipped 2026-07-22): a pixel object
      flashes, then guess its filled-pixel count on a slider; points scale with closeness. Server owns
      the counts. *Balance variant not built.*
- [x] **Quick Tetris** — E13 (`quick-tetris`, shipped 2026-08-22; ticked 2026-10-03): short, fast
      Tetris sprint (compact variant of E10 Line Clear Sprint);
      identical seeded piece sequence, clear the most lines in a short window. *P3, rides the action wave.*
- [x] **Sudoku Race** — E14 (`sudoku-race`, shipped 2026-08-21): everyone races the same seeded 4×4
      sudoku (2×2 boxes, 8 of 16 cells blank); tap a blank to cycle it 0→1→2→3→4→0. Winner is
      first-to-solve, else most correct cells placed. The solved grid is drawn from a canonical valid
      sudoku via seeded digit relabeling + row/col/band/stack permutations (no backtracking solver
      needed) and never sent on the wire — only fills + a correctness count.
- [x] **Bubble Pop ("Bust-a-Move")** — E15 (`bubble-pop`, shipped 2026-08-22; ticked 2026-10-03):
      bubble-shooter puzzle — aim and shoot coloured bubbles
      upward at a hanging cluster; 3+ touching same-colour bubbles pop and unattached bubbles drop for a
      bonus. Same seeded starting board + shot-colour queue for everyone; server owns the grid and
      validates each shot. Ranked by bubbles cleared (finishers by fastest board-clear). *P3 — latency-
      tolerant (self-paced, common seed) but high build effort (aim physics + hex-grid snap + cluster
      flood-fill); rides the puzzle/action wave.*
- [x] **Racing cluster** (top-down pixel racers; real-time, high latency sensitivity → ride the Phase 5
      action wave once netcode interpolation/prediction is proven). All seeded so every player gets the
      same track/AI; server-authoritative positions.
  - [x] **Micro Race** (`micro-race`, Micro Machines style) — chaotic top-down sprint on a tabletop-scale
        track; laps around a short circuit, bumping/hazards, first across the line wins (placements →
        position points). FFA, short. *Shipped 2026-09-28 (catalog F5, D20): 3 seeded tabletop circuits,
        3 laps, arcade drift/bump physics, anti-shortcut rescue.*
  - [x] **Rally Stage** (`rally-stage`) — *Shipped 2026-10-03 (catalog F6, D22).* Point-to-point
        time-trial against the clock on a twisty stage
        (no direct contact); rank by finish time. Handles/grip + checkpoints; FFA scored by time.
  - [x] **Speed Circuit** (`speed-circuit`) — *Shipped 2026-10-03 (catalog F7, D22).* Multi-lap
        wheel-to-wheel race on a proper circuit; racing
        line + slipstream/boost pickups; final lap order → placements. FFA (duel/team variants later).
- [x] **Pixel Split — reset the cut to the far left each object** — *Done 2026-07-23: the `pixel-split`
      cut selector now initialises at the leftmost boundary on every object (was centred), so symmetric
      figures are no longer trivially solved by the default cut. Client selector-init change; server
      still owns the per-column counts. See `implementation-decisions.md` D1.*
- [x] **Simon per-pad tones** — *Done 2026-07-23: each Simon (`simon`) pad now plays a distinct pitch
      on tap and during sequence playback, via a new `Sfx.pad()` on the existing WebAudio 8-bit synth
      (no assets, respects the SFX volume). See `implementation-decisions.md` D2.*
- [x] **New mini-game ideas (requested 2026-09-28)** — arcade classics reworked as FFA party rounds; all
      real-time and keyboard-first (PC) unless noted. Each needs a catalog card + the usual module/scene.
  - [x] **Bomber Express** (`bomber-express`, Bomberman style) — *Shipped 2026-10-03 (catalog I5,
        D22).* Grid arena with destructible crates;
        everyone starts fully powered up (**fire range 5+, 5 bombs, speed boost by default**) so it's
        chaos from second one, with extra power-ups dropping from crates. Last one standing, then most
        knock-outs. Seeded crate layout; server owns the grid, bombs and chain reactions.
  - [x] **Vertical shooter** (`star-blaster`, bullet-hell shmup) — *Shipped 2026-10-03 as Star
        Blaster (catalog I3, D22).* A vertically scrolling ship: dodge bullet patterns and
        destroy targets. Same seeded waves for everyone (own lane/viewport each, so it's a fair race);
        ranked by score, hits taken cost points/lives.
  - [x] **Pang** (`pang`, Buster Bros style) — *Shipped 2026-10-02 (catalog I2, D22; own arena per
        player, same seeded waves).* Fire a harpoon straight up to split bouncing balloons into
        smaller ones until they vanish; touching a balloon costs a life. Seeded balloon sets; ranked
        by balloons popped (shared arena variant: steal each other's pops).
  - [x] **Competitive Asteroids** (`asteroids`) — *Shipped 2026-10-03 as Asteroids Arena (catalog I4,
        D22).* Shared wrap-around arena: rotate, thrust and shoot; points for
        asteroids and more for shooting rivals, short respawn after a hit. Ranked by score.
  - [x] **Brawl** (`brawl`, Streets of Rage-style competitive beat 'em up) — *Shipped 2026-10-03 as
        Street Brawl (catalog I6, D22).* Everyone in one side-view street,
        punch/kick/grab combos, weapons and items that drop and can be picked up (pipes, bottles,
        food to heal). Last one standing, then most KOs.
  - [x] **Sumo ICE battle royale** (`sumo-ice`) — *Shipped 2026-10-02 (catalog I1, D22; PC-first + a
        lifebuoy second life).* Sumo Push on an ice floe that melts and shrinks over
        time (low-friction, slippery physics; cracking edge tiles). Last one standing. Can reuse the
        `sumo` physics with lower friction + a shrinking, seeded melt pattern. Likely mobile-friendly.
- [x] **Squid Game-style elimination cluster (requested 2026-09-29, designs refined 2026-10-02)** —
      short, tense, laugh-out-loud FFA rounds where the fun is watching friends get zapped. Shared
      design rules:
      - Ranked by elimination order (survivors share 1st); 30–45 s rounds that end early when only
        one player is left.
      - **Nobody is out in the first seconds**: each game delays or softens the first elimination (a
        heart, a warm-up phase), so being out early never means 40 s of boredom.
      - Eliminated players stay on screen, dimmed, as spectators. Their exit is a big dramatic
        moment: an ELIMINATED stamp, a pixel-burst and a sound sting, so being out is part of the joke.
      - One shared **elimination kit**, built once and reused by all three games: the stamp/burst/sting
        in `fx`, a "7/10 LEFT" survivors counter in the `hud`, and spectator dimming.
      - Server-authoritative with a seeded setup. Original names and art (no show branding).
      - **Players look like their lobby avatar:** each player is drawn with their chosen avatar and
        identity color, using the shared character spec/sprite set from the *Visual consistency audit*
        below, not a per-scene figure. If the audit hasn't landed yet, build these games on the lobby
        avatar sprites directly, so they never need migrating.
  - [x] **Freeze Doll** (`freeze-doll`, "Red Light, Green Light" — the laser one) — *Shipped
        2026-10-02 (catalog G2, D22).* Race down your own lane toward a giant pixel doll. One lane per player (up to 12), so there are no collisions and
        it stays readable on the big screen.
        - **Movement with momentum (the core skill):** hold WALK to move. Releasing does not stop you
          dead: you glide for ~150 ms. An optional **RUN** key (Shift, or a second touch button) is
          ~1.6× faster but slides for ~400 ms. RUN is the risk/reward call: gain ground, but stop late.
        - **Doll cycle:** while she faces away (GREEN), a chant plays at a seeded, varying tempo; she
          turns when it ends. Tells: the last note plus a head twitch. Seeded fake-outs (a half-turn
          that snaps back) punish players who stop too nervously by costing them time.
        - **The laser:** on RED, her eyes **sweep a laser beam across the lanes** (~0.5 s, direction
          seeded and alternating each turn for fairness). Each lane is judged at the instant the beam
          crosses it: still moving (server-side speed > 0) = hit. The sweep *is* the latency grace
          window (≥150 ms before the first lane is judged), and you can see it coming.
        - **Two hearts:** the first hit stuns you for 1 s, knocks you back ~15 % of the field and
          cracks a heart. The second hit gets you lasered: ELIMINATED.
        - **Escalation:** GREEN phases get shorter and fake-outs more frequent as the clock runs down.
        - **Result:** finish order first, then distance covered when the clock ends, then elimination
          time.
        - Input is hold-state (`walk | run | stop`), so it works with keys or two big touch buttons →
          **mobile-friendly**. Axes: reflexes + nerve.
  - [x] **Glass Bridge** (`glass-bridge`) — *Shipped 2026-10-02 (catalog G1, D22).* A bridge of N
        rows, each with a left and a right glass panel; one panel per row is tempered, the other
        shatters.
        - **Order (the first one starts):** players line up on the start platform in a seeded order
          (vest numbers), and #1 steps out first while the rest wait on the platform. When the runner
          falls, the next vest auto-walks to the frontier and picks up from there.
        - **Known rows auto-walk:** nobody re-jumps a row already solved, so the round never drags.
        - **Jump timer:** ~4 s per unknown row; hesitating too long forces a random jump. An overall
          bridge clock ends the round: anyone still on the bridge or in the queue falls.
        - **Glint (skill in a luck game):** a seeded lightning flash lights the bridge for ~150 ms every
          few seconds, and the tempered panel reflects slightly differently. Sharp-eyed players can
          read it (the subtlety is a tuning knob).
        - **Heckle arrows (social twist):** waiting players can point LEFT/RIGHT at the jumper's next
          row. The arrows show in their colors, and the jumper decides whether to trust friends who
          gain from their fall.
        - **Tuning math:** every unknown row costs one fall half the time, so expected falls ≈ rows ÷ 2.
          With rows ≈ players + 2, about 30–40 % survive (8 players → 10 rows → ~3 survive, ~15 jumps,
          ~35 s).
        - **Result:** rows reached; survivors share 1st.
        - **Possible variant:** the current leader goes first, as comic catch-up. Not the default,
          because the mini-game init ctx has no standings today, so this needs a contract change.
        - Turn-based taps → **mobile-friendly** and latency-tolerant. Axes: nerve + focus.
  - [x] **Room Rush** (`room-rush`, "Mingle" — the rooms one) — *Shipped 2026-10-02 (catalog G3,
        D22).* A top-down arena: a slowly rotating
        round carousel in the middle (riders drift with it) and small rooms with doors around the
        edge. Each round has 3–4 calls, and each call runs in two phases:
        - **MUSIC** (~5 s): everyone rides the carousel and the doors stay shut.
        - **CALL:** a giant number ("3!") appears and the doors open for ~6 s. Each room shows a live
          counter ("2/3"). A room **locks** once it has held exactly N players for ~0.5 s: the door
          slams, the counter turns green and those inside are safe. That half-second is the sabotage
          window to barge in and spoil it.
        - **Elimination:** at the buzzer, a room still open with the wrong count eliminates everyone
          inside, and anyone left outside is out too.
        - **Number math:** N is seeded in 1–4 (and N ≤ survivors − 1); rooms = ⌊(survivors − 1) ÷ N⌋,
          so total capacity is always below the survivor count and at least one player goes out per
          call.
        - **Final two:** N = 1 with a single room, a pure race-and-shove duel.
        - **Shoving:** reuse the `sumo` body physics (bouncy collisions) plus a short **dash** (Space,
          ~1 s cooldown) to bump someone out of a doorway. This is what makes it a party game.
        - Real-time movement → **PC-first** (WASD/arrows + Space). Touch gets drag-to-move + a dash
          button (playable, not promised). Axes: speed + nerve.
  - [x] *Suggested extras in the same spirit (not requested — kept, built one by one)*: **Honeycomb Cut**
        (*shipped 2026-10-03, catalog G4*)
        (carve a shape out of a candy by tracing its outline; press too hard or leave the line and it
        cracks → mouse/touch precision), **Jump Rope** (*shipped 2026-10-03, catalog G5*; a giant rope swings faster and faster; tap to
        jump in rhythm or get swept off), **Marbles Duel** (*shipped 2026-10-03, catalog G6*; 1v1 guess odd/even of the marbles your
        rival hides — quick bluffing duel).
- [x] **Visual consistency audit across all mini-games** — *Done 2026-10-03 (D23,
      [`visual-audit.md`](visual-audit.md)):* a new 16×16 avatar set (front/side/back, expressions,
      stride frames, computed outline + shading) used by the lobby and by all 54 scenes; the bespoke
      figures (runner, rikishi, pullers, gunslingers, slime, athletes) are gone; one YOU marker, name
      tags, shadows and avatar strips everywhere; spec in `art-direction.md` §6.1.
      *Original request:* review every scene side by side and make
      them read as one game. Today each scene draws its own player figure (Pixel Dash's capped runner,
      Sumo's top-down rikishi, the track & field rig athlete, Micro Race's cars…) with different sizes,
      proportions, outlines and palettes, and none of them resembles the lobby's pixel avatar
      ("monigote"). Deliverables: (1) an inventory of every character/player sprite and how each game
      shows identity (color, avatar, name); (2) a shared character spec in `art-direction.md` (grid
      size, outline, shading, how the identity color and the chosen avatar show up in-game); (3) ideally
      a designer-made avatar set (front/side/top-down variants + a few poses) that every scene reuses,
      so a player looks like "their" avatar in every game; (4) migrate the scenes to it (one shared
      sprite module instead of per-scene ASCII grids). *Requested 2026-09-28; needs design input.*
- [x] **Weird Trivia (`weird-trivia`)** — *Done 2026-10-03 (D24, catalog J1):* 63 strange-but-true
      facts written natively in EN and ES; a 6 s answer window that closes early once everybody has
      locked in; a 4 s reveal with the right tile, everybody's avatar on their pick, the fun fact and a
      crowd quip. Lightning Quiz and Weird Trivia now share `quizCore` (server) and `QuizSceneBase`
      (client). *Original request:* a *fast* trivia round where the questions are **not** general
      knowledge but very strange, absurd, hard-to-believe facts: bizarre animal biology, odd laws, weird
      world records, "which of these is real?". The laugh is the "no way that's true!" moment when the
      answer reveals. *Requested 2026-10-03.*
        - Reuse the Trivia engine and scene (A3) with its own seeded question bank and a shorter answer
          window (fast rounds). Ship it as its own catalog entry so line-ups can pick it on its own.
        - Every answer must be a **real, verifiable fact** (no invented trivia); the distractors are
          plausible-but-absurd. Each question gets a one-line "fun fact" shown on the reveal.
        - Bank written natively in EN and ES (localized jokes, not literal translations).
        - Mobile-friendly (four big answer buttons). Axes: knowledge + reflexes.
- [x] **Lightning Quiz in Spanish** — *Done 2026-10-03 (D24):* the bank moved to Weird Trivia's
      bilingual server-side format and grew from 12 English-only questions to 53 in EN and ES.
      *Original:* its 12-question bank (`trivia.ts`) was English-only, even with the UI in Spanish.
- [x] **Dark / acid humor pass** — *Done 2026-10-03 (D25):* bigger and sharper round-result callouts
      (the same line on every screen), a wooden spoon for last place on the final ranking, an
      elimination-stamp pool, spectator jabs, talking NPCs (the doll gloats, the bridge queue and the
      rope turners heckle, Quick Draw's undertaker, Balloon Chicken's verdict on your greed) and 22
      round-intro taglines — all written separately in EN and ES; no host toggle.
      *Original request:* review the games and give some of them a touch of black, acid humor:
      elimination stamps, round-result taglines, game-over and waiting quips, NPC reactions (the Freeze
      Doll, the Glass Bridge crowd, the rope turners, the Quick Draw undertaker…), loading/intro blurbs.
      *Requested 2026-10-03.*
        - Aim at the situation and at the loser's pride (friendly banter for a LAN party of friends),
          never at real people or groups.
        - Written per language (EN and ES each get their own jokes), through the i18n keys.
        - Start with an inventory of the existing flavor lines (e.g. the round-result taglines "Nailed
          it!" / "Loser!!") and pick the games where it fits. Open question: a host toggle for the
          spicier lines.
- [ ] Manual mini-game selection/editor by the host.
- [ ] Spectator mode.
- [ ] Custom trivia packs.
- [ ] Cosmetic pixel themes / seasonal skins.
- [x] ~~Multi-instance scaling with a Redis pub/sub backplane~~ — **dropped, not planned** (D17): the
      target deployment is a single-instance LAN party, which never needs more than one process.
