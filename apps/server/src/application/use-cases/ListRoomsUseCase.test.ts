import { describe, expect, test } from 'bun:test'
import { PLAYER_COLORS } from '@pp/shared'
import { Player } from '../../domain/entities/Player'
import { CryptoIdGenerator } from '../../infrastructure/driven/id/CryptoIdGenerator'
import { LiveRooms } from '../../infrastructure/live/LiveRooms'
import { freeColor } from './JoinRoomUseCase'
import { ListRoomsUseCase } from './ListRoomsUseCase'

const clock = { now: () => 0 }
const seat = (id: string, color = '#ff3e7f'): Player =>
  Player.create({ id, name: id, color, avatar: 'cat' })

describe('ListRoomsUseCase (D59)', () => {
  test('open lobbies first (the fullest first), then full ones and sessions; empty rooms left out', () => {
    const rooms = new LiveRooms(new CryptoIdGenerator(), 4, 2, clock)
    const quiet = rooms.create()
    const small = rooms.create()
    small.add(seat('a'))
    const full = rooms.create()
    full.add(seat('b'))
    full.add(seat('c'))
    const playing = rooms.create()
    playing.add(seat('d'))
    playing.add(seat('e'))
    playing.setPhase('round')
    const gone = rooms.create()
    const ghost = seat('f')
    gone.add(ghost)
    ghost.setConnected(false)
    const list = new ListRoomsUseCase(rooms).execute()
    const codes = list.map((r) => r.code)
    expect(codes).not.toContain(quiet.code)
    expect(codes).not.toContain(gone.code)
    expect(codes[0]).toBe(small.code)
    expect(codes.slice(1).sort()).toEqual([full.code, playing.code].sort())
    expect(list.find((r) => r.code === playing.code)).toMatchObject({ phase: 'round', players: 2 })
  })

  test('the host leads the members, whoever joined first', () => {
    const rooms = new LiveRooms(new CryptoIdGenerator(), 4, 6, clock)
    const room = rooms.create()
    room.add(seat('first', PLAYER_COLORS[0] as string))
    room.add(seat('second', PLAYER_COLORS[1] as string))
    room.transferHost('second')
    const [summary] = new ListRoomsUseCase(rooms).execute()
    expect(summary?.host).toBe('second')
    expect(summary?.members.map((m) => m.color)).toEqual([PLAYER_COLORS[1], PLAYER_COLORS[0]])
  })
})

describe('freeColor (D59)', () => {
  test('the asked color if free, else the first free one', () => {
    const [a, b, c] = PLAYER_COLORS as [string, string, string]
    expect(freeColor(b, new Set([a]))).toBe(b)
    expect(freeColor(b, new Set([a, b]))).toBe(c)
    expect(freeColor('url(x)', new Set([a]))).toBe(b)
    expect(freeColor(b, new Set(PLAYER_COLORS))).toBe(b)
  })
})
