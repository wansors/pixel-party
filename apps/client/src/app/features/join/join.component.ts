import { HttpClient, HttpErrorResponse } from '@angular/common/http'
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { ActivatedRoute, Router } from '@angular/router'
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco'
import {
  APP_VERSION,
  AVATARS,
  type AvatarId,
  MINIGAMES,
  PLAYER_COLORS,
  type RoomSummaryDto,
} from '@pp/shared'
import { firstValueFrom } from 'rxjs'
import { toAvatarId } from '../../../game/avatarSprites'
import { AudioService } from '../../core/audio/audio.service'
import { appUrl } from '../../core/net/app-url'
import { PixelAvatarComponent } from '../../shared/pixel-avatar.component'
import { SettingsMenuComponent } from '../../shared/settings-menu.component'

// How often the room list refreshes while the page is in view.
const POLL_MS = 3000
// Little avatars per room row before "+N".
const FACES = 6

const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T

// Entry point (D59): a random look (avatar + color, changed in the lobby if you like) and a name, then
// create a room — or join one from the live list of the rooms on this server, or by its code. Identity
// travels to the room via query params; the server keeps colors unique within a room.
@Component({
  selector: 'app-join',
  imports: [FormsModule, PixelAvatarComponent, SettingsMenuComponent, TranslocoPipe],
  template: `
    <main class="join">
      <div class="sound"><app-settings-menu /></div>
      <h1 class="logo" aria-label="Pixel Party">
        @for (ch of logo; track $index) {
          <span [style.color]="ch.color" [style.animationDelay.ms]="$index * 90">{{ ch.char }}</span>
        }
      </h1>
      <p class="tagline">{{ 'join.tagline' | transloco: { n: gameCount } }}</p>

      <div class="cards">
        <section class="arcade-window">
          <div class="arcade-titlebar">{{ 'join.player' | transloco }}</div>
          <div class="body">
            <div class="me">
              <app-pixel-avatar [avatar]="avatar" [color]="color" [size]="64" [blinks]="true" />
              <input
                class="name"
                [(ngModel)]="name"
                [placeholder]="'join.yourName' | transloco"
                [attr.aria-label]="'join.yourName' | transloco"
                maxlength="16"
                (focus)="onNameFocus()"
              />
            </div>
            <p class="note">{{ 'join.lookNote' | transloco }}</p>
            <button type="button" class="arcade-btn primary" (click)="createRoom()">
              ▶ {{ 'join.createRoom' | transloco }}
            </button>
          </div>
        </section>

        <section class="arcade-window">
          <div class="arcade-titlebar bar">
            <span>{{ 'join.rooms' | transloco }}</span>
            <span class="live" [class.off]="offline()"><i></i>{{ 'join.live' | transloco }}</span>
          </div>
          <div class="body">
            @if (offline()) {
              <p class="empty">{{ 'join.cantReach' | transloco }}</p>
            } @else if (rooms() === null) {
              <p class="empty">{{ 'join.searching' | transloco }}<span class="cursor"></span></p>
            } @else if (rooms()?.length === 0) {
              <p class="empty">{{ 'join.noRooms' | transloco }}<span class="cursor"></span></p>
            } @else {
              <ul class="list">
                @for (r of rooms(); track r.code) {
                  <li class="room" [class.closed]="!isOpen(r)">
                    <span class="code">{{ r.code }}</span>
                    <span class="info">
                      <span class="top">
                        <span class="host">{{ 'join.hostRoom' | transloco: { name: r.host } }}</span>
                        <span class="count">{{ r.players }}/{{ r.max }}</span>
                      </span>
                      <span class="faces">
                        @for (m of r.members.slice(0, faces); track $index) {
                          <app-pixel-avatar [avatar]="look(m.avatar)" [color]="m.color" [size]="16" />
                        }
                        @if (r.members.length > faces) {
                          <span class="more">+{{ r.members.length - faces }}</span>
                        }
                      </span>
                    </span>
                    @if (isOpen(r)) {
                      <button type="button" class="arcade-btn go" (click)="enter(r.code)">
                        {{ 'join.join' | transloco }}
                      </button>
                    } @else {
                      <span class="tag">
                        {{ (r.phase === 'lobby' ? 'join.full' : 'join.playing') | transloco }}
                      </span>
                    }
                  </li>
                }
              </ul>
            }
            <div class="enter">
              <input
                [(ngModel)]="code"
                [placeholder]="'join.roomCode' | transloco"
                [attr.aria-label]="'join.roomCode' | transloco"
                maxlength="6"
                (keyup.enter)="joinRoom()"
              />
              <button type="button" class="arcade-btn" (click)="joinRoom()">
                {{ 'join.join' | transloco }}
              </button>
            </div>
            @if (message()) {
              <p class="msg">{{ message() }}</p>
            }
          </div>
        </section>
      </div>
      <footer>
        <span class="version">v{{ version }}</span>
      </footer>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    .join { display: grid; justify-items: center; align-content: safe center; height: 100dvh;
      overflow-y: auto; padding: 3.5rem 1rem; gap: 0.75rem; }
    .logo { margin: 0; text-align: center; font-size: var(--fs-xl); font-weight: normal;
      letter-spacing: 0.08em; line-height: 1.2; text-shadow: 0 5px 0 rgba(0,0,0,0.45); }
    .logo span { display: inline-block; animation: hop 2.4s steps(2, end) infinite; }
    @keyframes hop { 0%, 90%, 100% { transform: none; } 95% { transform: translateY(-6px); } }
    .tagline { margin: 0 0 0.75rem; text-align: center; color: var(--c-dim); font-size: var(--fs-xs);
      letter-spacing: 0.08em; line-height: 1.6; text-transform: uppercase; text-wrap: balance; }
    @media (max-width: 420px) { .logo { font-size: var(--fs-lg); } }
    .sound { position: fixed; top: 0.75rem; right: 0.75rem; z-index: 10; }
    footer { position: fixed; bottom: 0.75rem; left: 0; right: 0; display: flex;
      justify-content: center; z-index: 10; }
    .version { position: absolute; right: 0.9rem; bottom: 0.35rem; color: var(--c-dim);
      font-size: var(--fs-xs); letter-spacing: 0.08em; }

    .cards { display: grid; gap: 1.75rem; align-items: start; width: min(calc(100vw - 2rem), 860px);
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); }
    .body > * { min-width: 0; }
    .body { display: grid; gap: 0.9rem; padding: 1.1rem; }
    .me { display: flex; align-items: center; gap: 0.9rem; }
    .me app-pixel-avatar { flex: none; filter: drop-shadow(0 4px 0 rgba(0,0,0,0.35)); }
    .note { margin: 0; color: var(--c-dim); font-size: var(--fs-xs); line-height: 1.6;
      text-transform: uppercase; letter-spacing: 0.06em; }
    input { text-align: center; padding: 0.6rem; font-family: var(--font-pixel); font-size: var(--fs-sm);
      background: var(--c-bg); color: var(--c-text); border: 3px solid var(--c-frame);
      border-radius: 2px; min-width: 0; }
    input:focus { outline: none; border-color: var(--c-frame-lit); }
    input::placeholder { color: var(--c-dim); }
    .name { flex: 1; }

    .bar { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .live { display: inline-flex; align-items: center; gap: 0.4rem; color: var(--c-lime);
      font-size: var(--fs-xs); }
    .live i { width: 8px; height: 8px; background: currentColor; animation: blink 1.2s steps(1) infinite; }
    .live.off { color: var(--c-red); }
    .live.off i { animation: none; }
    @keyframes blink { 50% { opacity: 0; } }
    .empty { margin: 0.4rem 0; color: var(--c-dim); font-size: var(--fs-xs); line-height: 1.8;
      text-transform: uppercase; text-align: center; }
    .cursor { display: inline-block; width: 0.7em; height: 1em; margin-left: 0.3em;
      vertical-align: text-bottom; background: var(--c-amber); animation: blink 1s steps(1) infinite; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; max-height: 19rem;
      overflow-y: auto; }
    .room { display: grid; grid-template-columns: auto 1fr auto; align-items: center;
      gap: 0.6rem; padding: 0.45rem 0.5rem 0.45rem 0.7rem; background: var(--c-bg);
      border: 3px solid var(--c-frame); border-radius: 2px; }
    .room.closed { opacity: 0.6; }
    .code { color: var(--c-amber); font-size: var(--fs-md); letter-spacing: 0.1em; }
    .info { display: grid; gap: 0.35rem; min-width: 0; }
    .top { display: flex; align-items: baseline; gap: 0.5rem; min-width: 0; }
    .host { flex: 1 1 auto; min-width: 0; font-size: var(--fs-xs); color: var(--c-text);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .faces { display: flex; align-items: center; gap: 2px; line-height: 0; overflow: hidden; }
    .more { font-size: var(--fs-xs); color: var(--c-dim); line-height: 1; margin-left: 0.2rem; }
    .count { flex: none; font-size: var(--fs-xs); color: var(--c-dim); }
    .tag { font-size: var(--fs-xs); color: var(--c-orange); text-transform: uppercase; }
    .go { padding: 0.5rem 0.7rem; font-size: var(--fs-xs); }
    .enter { display: flex; gap: 0.5rem; }
    .enter input { flex: 1; text-transform: uppercase; }
    .msg { margin: 0; color: var(--c-red); font-size: var(--fs-sm); text-align: center; }
    @media (prefers-reduced-motion: reduce) {
      .logo span, .live i, .cursor { animation: none; }
    }
  `,
})
export class JoinComponent {
  readonly version = APP_VERSION
  private readonly http = inject(HttpClient)
  private readonly router = inject(Router)
  private readonly transloco = inject(TranslocoService)
  private readonly route = inject(ActivatedRoute)

  readonly gameCount = MINIGAMES.length
  readonly faces = FACES
  // "PIXEL PARTY" with each letter in a player color (spaces stay uncolored).
  readonly logo = [...'PIXEL PARTY'].map((char, i) => ({
    // A plain space inside an inline-block span collapses to nothing — keep the gap with an nbsp.
    char: char === ' ' ? ' ' : char,
    color: PLAYER_COLORS[i % PLAYER_COLORS.length] ?? '#ffcf4b',
  }))
  private readonly nicknameAdjectives = [
    'Pixel',
    'Turbo',
    'Retro',
    'Neon',
    'Rapid',
    'Mega',
    'Super',
    'Cosmic',
  ]

  // A random look, so a room never fills with identical players; the lobby's profile editor changes it.
  readonly avatar: AvatarId = pick(AVATARS)
  readonly color: string = pick(PLAYER_COLORS)
  // Prefilled with a fun random name so a player can jump straight in; the first click into the field
  // clears it to make room for typing a real one (see onNameFocus()).
  name = this.randomName()
  private nameIsDefault = true
  // Invite links (/?code=XXXX) land here with the room pre-filled.
  code = this.route.snapshot.queryParamMap.get('code')?.toUpperCase() ?? ''
  readonly message = signal('')
  // The live room list (null until the first answer) and whether the server stopped answering.
  readonly rooms = signal<RoomSummaryDto[] | null>(null)
  readonly offline = signal(false)

  constructor() {
    inject(AudioService).ensureMusic()
    // Bounced back here by the host removing our seat: explain why we landed on the entry screen.
    if (this.route.snapshot.queryParamMap.get('kicked'))
      this.message.set(this.transloco.translate('join.kicked'))
    // Poll the room list while the page is in view (a LAN server: a handful of rooms, a tiny answer).
    void this.refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.refresh()
    }, POLL_MS)
    const onShow = (): void => {
      if (document.visibilityState === 'visible') void this.refresh()
    }
    document.addEventListener('visibilitychange', onShow)
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    })
  }

  private randomName(): string {
    const noun = pick(AVATARS) as string
    const suffix = Math.floor(Math.random() * 90 + 10)
    return `${pick(this.nicknameAdjectives)}${noun.charAt(0).toUpperCase()}${noun.slice(1)}${suffix}`
  }

  private async refresh(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ rooms: RoomSummaryDto[] }>(appUrl('api/rooms')),
      )
      this.rooms.set(res.rooms)
      this.offline.set(false)
    } catch {
      this.offline.set(true)
    }
  }

  isOpen(r: RoomSummaryDto): boolean {
    return r.phase === 'lobby' && r.players < r.max
  }

  look(avatar: string): AvatarId {
    return toAvatarId(avatar)
  }

  onNameFocus(): void {
    if (!this.nameIsDefault) return
    this.name = ''
    this.nameIsDefault = false
  }

  async createRoom(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.post<{ code: string }>(appUrl('api/rooms'), {}))
      this.enter(res.code)
    } catch {
      this.message.set(this.transloco.translate('join.cantReach'))
    }
  }

  async joinRoom(): Promise<void> {
    const code = this.code.trim().toUpperCase()
    if (!code) return
    try {
      const res = await firstValueFrom(
        this.http.get<{ exists: boolean }>(appUrl(`api/rooms/${encodeURIComponent(code)}`)),
      )
      if (!res.exists) {
        this.message.set(this.transloco.translate('join.roomNotFound', { code }))
        return
      }
      this.enter(code)
    } catch (err) {
      // The probe answers 404 for a code that isn't a room: that's not the server being down.
      const missing = err instanceof HttpErrorResponse && err.status === 404
      this.message.set(
        missing
          ? this.transloco.translate('join.roomNotFound', { code })
          : this.transloco.translate('join.cantReach'),
      )
    }
  }

  enter(code: string): void {
    const name = this.name.trim()
    this.router.navigate(['/room', code], {
      queryParams: { avatar: this.avatar, color: this.color, ...(name ? { name } : {}) },
    })
  }
}
