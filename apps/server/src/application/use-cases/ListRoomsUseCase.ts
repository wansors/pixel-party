import type { RoomSummaryDto } from '@pp/shared'
import type { LiveRoomRegistry } from '../ports/LiveRoomRegistry'

// The entry screen's room list (D59): every room someone is connected to, with its host, headcount
// and the members' looks — open lobbies first (the fullest first), then the rooms mid-session. Rooms
// nobody is in (just created, or emptied and waiting for the sweeper) are left out.
export class ListRoomsUseCase {
  constructor(private readonly rooms: LiveRoomRegistry) {}

  execute(): RoomSummaryDto[] {
    const out: RoomSummaryDto[] = []
    for (const room of this.rooms.list()) {
      const members = room.list().filter((p) => p.connected)
      if (members.length === 0) continue
      const host = room.hostId ? room.get(room.hostId) : undefined
      members.sort((a, b) => Number(b.id === room.hostId) - Number(a.id === room.hostId))
      out.push({
        code: room.code,
        phase: room.phase,
        host: host?.name ?? '',
        players: members.length,
        max: room.capacity,
        members: members.map((p) => ({ avatar: p.avatar, color: p.color })),
      })
    }
    const open = (r: RoomSummaryDto): number => (r.phase === 'lobby' && r.players < r.max ? 1 : 0)
    return out.sort(
      (a, b) => open(b) - open(a) || b.players - a.players || a.code.localeCompare(b.code),
    )
  }
}
