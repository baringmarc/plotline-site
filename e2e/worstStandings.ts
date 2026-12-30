// The standings at their worst (TASKS.md T12.2, L7): 24-character names, "10–12", "100%" and "+105" together.
import { createSession, addPlayers } from '../src/features/stack/engine.ts'
import type { Game, Session } from '../src/features/stack/types.ts'

const WIDE = ['Maximo Wenceslao Mañalac', 'Maria Clara de los Santos', 'Ma. Concepción Peña-Gómez', 'Bartholomew Mendoza Wong']

/**
 * `n` players (6 or more, an even number leaves nobody without a game), singles. The third has won all ten of their
 * games, "10–0", "100%" and "+105", and still stands under everyone with 12 wins; the others have "12–10" and "10–12",
 * but the fourth, who only lost.
 */
export function worstStandings(n: number, scoring?: 'winner'): Session {
  const names = Array.from({ length: n }, (_, i) => `${WIDE[i % WIDE.length].slice(0, 23 - String(i + 1).length)} ${i + 1}`)
  const s = addPlayers(createSession({ format: 'fair', play: 'singles', courts: 1, title: 'Sunday Open Play (ALL LEVELS)', scoring }), names)
  const games: Game[] = []
  const play = (a: number, b: number, loser: number) =>
    games.push({
      id: `g${games.length + 1}`,
      court: 1,
      teamA: [s.players[a].id],
      teamB: [s.players[b].id],
      status: 'scored',
      ...(scoring ? { winner: 'A' as const } : { scoreA: 11, scoreB: loser }),
    })
  for (let i = 0; i < 10; i++) play(2, 3, i === 0 ? 5 : 0)
  for (const a of [0, ...Array.from({ length: n }, (_, i) => i).filter((i) => i >= 4 && i % 2 === 0)]) {
    if (a + 1 >= n) continue
    for (let i = 0; i < 12; i++) play(a, a + 1, 9)
    for (let i = 0; i < 10; i++) play(a + 1, a, 7)
  }
  return { ...s, games }
}
