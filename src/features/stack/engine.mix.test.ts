// Americano mixes the whole line (the user, 2027-01-02, after a real session: 8 players on one court "only played within
// their group of 4"; "once they have all partnered with each other, even though they don't have any rest, they can still
// play in the next game, just so they can mix with the other group"). SPEC §4 "Americano": fewest turns first; among
// players level on turns, the fewest repeat partners (opponents in singles), then line order.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, nextGame, recordScore, skipGame } from './engine'
import type { Format, Game, Play, Session } from './types'

const playersOf = (g: Game) => [...g.teamA, ...g.teamB]
const key = (a: string, b: string) => [a, b].sort().join('|')

function start(players: number, courts = 1, play: Play = 'doubles', format: Format = 'americano'): Session {
  const names = Array.from({ length: players }, (_, i) => `P${i + 1}`)
  return fillCourts(createSession({ format, play, courts, names }))
}

/** Plays `games` games, always ending the one on court longest; every third is skipped when `skips`. */
function play(s: Session, games: number, skips = false): Session {
  for (let i = 0; i < games; i++) {
    const g = s.games.find((x) => x.status === 'playing')!
    s = fillCourts(skips && i % 3 === 2 ? skipGame(s, g.id) : recordScore(s, g.id, i % 2 ? 11 : 4, i % 2 ? 7 : 11))
  }
  return s
}

const done = (s: Session) => s.games.filter((g) => g.status !== 'playing')

/** For each player: who they partnered and who they met at all, their games, and the most they sat out or played in a row. */
function tally(s: Session) {
  const games = done(s)
  const times = new Map<string, number>()
  for (const g of games) for (const t of [g.teamA, g.teamB]) if (t.length === 2) times.set(key(t[0], t[1]), (times.get(key(t[0], t[1])) ?? 0) + 1)
  const rows = s.players.map(({ id }) => {
    const partners = new Set<string>()
    const met = new Set<string>()
    const row = { games: 0, mostWaited: 0, mostInARow: 0 }
    let [waited, inARow] = [0, 0]
    for (const g of games) {
      if (!playersOf(g).includes(id)) {
        row.mostWaited = Math.max(row.mostWaited, ++waited)
        inARow = 0
        continue
      }
      row.games++
      waited = 0
      row.mostInARow = Math.max(row.mostInARow, ++inARow)
      for (const other of playersOf(g)) if (other !== id) met.add(other)
      for (const t of [g.teamA, g.teamB]) if (t.includes(id)) for (const other of t) if (other !== id) partners.add(other)
    }
    return { ...row, partners: partners.size, met: met.size }
  })
  const all = (pick: (r: (typeof rows)[number]) => number) => rows.map(pick)
  return { rows, all, mostTogether: Math.max(0, ...times.values()) }
}

describe('8 players on one court (the session the user ran)', () => {
  it('the two groups of four play on their own while everyone still has a new partner, then they mix', () => {
    const s = play(start(8), 7)
    const groups = s.games.map((g) => playersOf(g).sort().join(' '))
    const [first, second] = ['p1 p2 p3 p4', 'p5 p6 p7 p8']
    expect(groups.slice(0, 6), 'nobody plays twice in a row before it’s needed').toEqual([first, second, first, second, first, second])
    for (const group of groups.slice(6, 8)) {
      expect([first, second]).not.toContain(group)
      expect(group.split(' ').filter((id) => first.includes(id)), 'two from each group').toHaveLength(2)
    }
  })

  it('in 14 games everyone partners all 7 others once, and everyone plays 7', () => {
    const { all, mostTogether } = tally(play(start(8), 14))
    expect(all((r) => r.partners)).toEqual(Array(8).fill(7))
    expect(all((r) => r.games)).toEqual(Array(8).fill(7))
    expect(mostTogether).toBe(1)
  })

  it('nobody plays three in a row, sits out three in a row, or gets a game ahead', () => {
    for (let games = 1; games <= 28; games++) {
      const { all } = tally(play(start(8), games))
      expect(Math.max(...all((r) => r.mostInARow)), `${games} games`).toBeLessThanOrEqual(2)
      expect(Math.max(...all((r) => r.mostWaited)), `${games} games`).toBeLessThanOrEqual(2)
      expect(Math.max(...all((r) => r.games)) - Math.min(...all((r) => r.games)), `${games} games`).toBeLessThanOrEqual(1)
    }
  })

  it('skipped games count as played together, so they mix the same way', () => {
    const { all } = tally(play(start(8), 14, true))
    expect(all((r) => r.partners)).toEqual(Array(8).fill(7))
  })

  it('the board still knows the next game, with players who stay on for it', () => {
    const s = play(start(8), 5)
    const next = nextGame(s)!
    const on = playersOf(s.games.find((g) => g.status === 'playing')!)
    expect([...next.teamA, ...next.teamB].filter((id) => on.includes(id))).toHaveLength(2)
    const after = play(s, 1)
    const started = after.games.find((g) => g.status === 'playing')!
    expect([started.teamA, started.teamB]).toEqual([next.teamA, next.teamB])
  })
})

describe('other sizes', () => {
  it.each([
    [12, 1, 21],
    [16, 1, 28],
    [12, 2, 21],
    [16, 2, 28],
  ])('%i players on %i court(s): 7 games each, 7 different partners', (players, courts, games) => {
    const { all } = tally(play(start(players, courts), games))
    expect(Math.min(...all((r) => r.partners))).toBe(7)
    expect(all((r) => r.games)).toEqual(Array(players).fill(7))
  })

  it.each([
    [4, 6],
    [6, 15],
    [8, 28],
  ])('singles, %i players on one court: everyone meets everyone in %i games or soon after', (players, games) => {
    const { all } = tally(play(start(players, 1, 'singles'), games + players))
    expect(all((r) => r.met)).toEqual(Array(players).fill(players - 1))
  })

  it('courts filled at the same moment mix too, once the players at the front have all met (singles, 8 on 2 courts)', () => {
    let s = start(8, 2, 'singles')
    const met = () => new Set(done(s).map((g) => key(g.teamA[0], g.teamB[0])))
    // Both games end before the courts are filled again.
    const endBoth = () => {
      for (const g of s.games.filter((x) => x.status === 'playing')) s = recordScore(s, g.id, 11, 7)
    }
    for (let round = 1; round <= 5; round++) {
      endBoth()
      s = fillCourts(s)
    }
    endBoth()
    const before = met()
    const front = s.line.slice(0, 4)
    // Everyone has played three games, and the four at the front have all met: any games between them are repeats.
    expect(s.players.map((p) => done(s).filter((g) => playersOf(g).includes(p.id)).length)).toEqual(Array(8).fill(3))
    for (const a of front) for (const b of front) if (a !== b) expect(before).toContain(key(a, b))
    const started = fillCourts(s).games.slice(s.games.length)
    expect(started.map((g) => g.court)).toEqual([1, 2])
    for (const g of started) expect(before, 'a new opponent').not.toContain(key(g.teamA[0], g.teamB[0]))
  })

  it('with nobody waiting there is nobody to mix with: 4 players on one court keep playing', () => {
    const { all } = tally(play(start(4), 6))
    expect(all((r) => r.games)).toEqual(Array(4).fill(6))
  })

  it('a long line stays quick: 60 waiting, the next game worked out on 12 courts', () => {
    const s = play(start(108, 12), 60)
    const from = performance.now()
    nextGame(s)
    expect(performance.now() - from).toBeLessThan(1000)
  })
})

describe('the other formats are unchanged', () => {
  it.each(['fair', 'mexicano', 'skill-groups'] as const)('%s keeps its line order', (format) => {
    const s = play(start(8, 1, 'doubles', format), 7)
    expect(new Set(s.games.map((g) => playersOf(g).sort().join(' '))).size).toBe(2)
  })
})
