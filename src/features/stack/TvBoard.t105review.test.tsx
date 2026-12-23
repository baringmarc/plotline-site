// T10.5, mine: in Americano and Mexicano turns, not the line, pick who plays after the next game, so the TV names no one;
// and what sizes a name when it may take 1 to 4 lines (the reviewer: "Juan dela Cruz" was always set on three).
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/paddleStack'
import { addPlayers, createSession, fillCourts } from './engine'
import { nameWraps } from './tvInfo'
import { TvBoard } from './TvBoard'
import type { Format } from './types'

const { tv } = paddleStack
const NAMES = Array.from({ length: 14 }, (_, i) => `Player ${i + 1}`)

const show = (format: Format) =>
  render(<TvBoard session={fillCourts(addPlayers(createSession({ format, courts: 1 }), NAMES))} nowOn={null} onExit={() => {}} />)

describe('T10.5 who comes after, on the TV', () => {
  it.each(['americano', 'mexicano'] as const)('%s: no "then"', (format) => {
    show(format)
    expect(screen.getByRole('region', { name: tv.upNext })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: tv.then })).toBeNull()
  })

  it.each(['fair', 'winners-split'] as const)('%s: "then" names the next in line', (format) => {
    show(format)
    expect(screen.getByRole('region', { name: tv.then })).toHaveTextContent('Player 9')
  })
})

describe('T10.5 nameWraps: the longest line at 1, 2, 3 and 4 lines', () => {
  it.each([
    ['Ana', [3, 3, 3, 3]],
    // "Juan dela Cruz"; "Juan dela / Cruz"; one word a line.
    ['Juan dela Cruz', [14, 9, 4, 4]],
    ['Ma. Theresa Cruz', [16, 11, 7, 7]],
    // The hyphen ends a line: "Maria Consolacion dela / Cruz-Villanueva".
    ['Cruz-Villanueva', [16, 10, 10, 10]],
    // A word over 12 letters counts as two halves.
    ['Maximilianopolis', [17, 8, 8, 8]],
  ])('%s', (name, wraps) => {
    expect(nameWraps(name)).toEqual(wraps)
  })
})
