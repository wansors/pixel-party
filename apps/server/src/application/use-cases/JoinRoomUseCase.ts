import { AVATARS, cleanName, type JoinRejectReason, PLAYER_COLORS } from '@pp/shared'
import { Player } from '../../domain/entities/Player'
import type { IdGenerator } from '../ports/IdGenerator'
import type { LiveRoomRegistry } from '../ports/LiveRoomRegistry'

export interface JoinRoomInput {
  code: string
  name: string
  color: string
  avatar: string
  touch?: boolean
}

export type JoinRoomResult =
  | { ok: true; playerId: string; isHost: boolean; rejoinToken: string }
  | { ok: false; reason: JoinRejectReason }

// The color a joiner gets: the one asked for if nobody in the room wears it, else the first free one
// (the entry screen picks one at random, so two players can ask for the same — D59). A full set of
// colors taken (it can't be, at 12 seats) keeps the asked one.
export function freeColor(asked: string, taken: ReadonlySet<string>): string {
  const wanted = PLAYER_COLORS.includes(asked) ? asked : undefined
  if (wanted && !taken.has(wanted)) return wanted
  return PLAYER_COLORS.find((c) => !taken.has(c)) ?? wanted ?? (PLAYER_COLORS[0] as string)
}

export class JoinRoomUseCase {
  constructor(
    private readonly rooms: LiveRoomRegistry,
    private readonly ids: IdGenerator,
  ) {}

  execute(input: JoinRoomInput): JoinRoomResult {
    const room = this.rooms.get(input.code)
    if (!room) return { ok: false, reason: 'room_not_found' }
    if (room.phase !== 'lobby') return { ok: false, reason: 'session_in_progress' }
    if (room.isFull) return { ok: false, reason: 'room_full' }
    // Identity is shown on every screen in the room: clean the name like the join form does, keep the
    // avatar to the offered set (an unknown one falls back to the first) and the color unique in the
    // room.
    const name = cleanName(input.name)
    if (!name) return { ok: false, reason: 'invalid_name' }
    if (room.hasName(name)) return { ok: false, reason: 'name_taken' }

    const player = Player.create({
      id: this.ids.playerId(),
      name,
      color: freeColor(input.color, new Set(room.list().map((p) => p.color))),
      avatar: (AVATARS as readonly string[]).includes(input.avatar) ? input.avatar : AVATARS[0],
      touch: input.touch,
      rejoinToken: this.ids.secret(),
    })
    room.add(player)
    return {
      ok: true,
      playerId: player.id,
      isHost: room.isHost(player.id),
      rejoinToken: player.rejoinToken,
    }
  }
}
