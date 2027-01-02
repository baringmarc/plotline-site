// T13.1 The share card full screen: a sheet over a sheet (TASKS.md Milestone 13; SPEC §6 row 2027-01-02). "Escape and
// Close go back to the studio, not out of it, with focus on what opened the view." The board's `Sheet` listens for its
// keys on `window`, so with two open both would take them: only the one on top may.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { Sheet } from './Sheet'

const CLOSE = paddleStack.board.score.close
const closed = vi.fn<(title: string) => void>()

interface Props {
  /** Where the second sheet is in the page's code: among the first one's children, or after it. */
  place: 'inside' | 'beside'
  /** How a closing is drawn. */
  draw?: (change: () => void) => void
}

/** A sheet, Under, and another opened from it, Over, as the studio opens the card. */
function Sheets({ place, draw = (change) => change(), onClose }: Props & { onClose: () => void }) {
  const [over, setOver] = useState(false)
  const [gone, setGone] = useState(false)
  const second = over && (
    <Sheet
      title="Over"
      onClose={() =>
        draw(() => {
          closed('Over')
          setOver(false)
        })
      }
    >
      <button type="button">Over, last</button>
    </Sheet>
  )
  return (
    <>
      {!gone && (
        <Sheet title="Under" onClose={onClose}>
          <button type="button" onClick={() => setOver(true)}>
            More
          </button>
          <button type="button" onClick={() => setGone(true)}>
            Under, last
          </button>
          {place === 'inside' && second}
        </Sheet>
      )}
      {place === 'beside' && second}
    </>
  )
}

/** The page they're on. Like the board's pages it gives a new `onClose` each time it renders: a board that changed. */
function Page(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <Sheets
          {...props}
          onClose={() => {
            closed('Under')
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

const sheet = (title: string) => screen.queryByRole('dialog', { name: title, hidden: true })
const button = (name: string) => screen.getByRole('button', { name, hidden: true })
const closeOf = (title: string) => within(sheet(title)!).getByRole('button', { name: CLOSE })

/** The page with both sheets open. */
async function openBoth(props: Props) {
  const user = userEvent.setup()
  const { rerender } = render(<Page {...props} />)
  await user.click(button('Open'))
  await user.click(button('More'))
  expect(sheet('Under')).toBeInTheDocument()
  expect(sheet('Over')).toBeInTheDocument()
  return { user, boardChanges: () => rerender(<Page {...props} />) }
}

beforeEach(() => {
  closed.mockClear()
})

describe.each<Props['place']>(['inside', 'beside'])('two sheets open, the second one %s the first (T13.1)', (place) => {
  it('Escape closes the one on top, then the one under it, each giving the focus back to what opened it', async () => {
    const { user } = await openBoth({ place })
    await user.keyboard('{Escape}')
    expect(closed.mock.calls).toEqual([['Over']])
    expect(sheet('Over')).toBeNull()
    expect(sheet('Under')).toBeInTheDocument()
    expect(button('More')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(closed.mock.calls).toEqual([['Over'], ['Under']])
    expect(sheet('Under')).toBeNull()
    expect(button('Open')).toHaveFocus()
  })

  it('a board that changes behind them doesn’t put the first one on top', async () => {
    const { user, boardChanges } = await openBoth({ place })
    for (let i = 0; i < 3; i++) boardChanges()
    await user.keyboard('{Escape}')
    expect(closed.mock.calls).toEqual([['Over']])
    expect(sheet('Under')).toBeInTheDocument()
  })

  it('one press closes one sheet, even when the top one is gone before the press is over', async () => {
    // A browser lets React draw between two listeners of the same key press. `flushSync` does the same here, where a
    // test's own key press would otherwise be drawn after both.
    const { user, boardChanges } = await openBoth({ place, draw: (change) => flushSync(change) })
    boardChanges()
    await user.keyboard('{Escape}')
    expect(closed.mock.calls).toEqual([['Over']])
    expect(sheet('Over')).toBeNull()
    expect(sheet('Under')).toBeInTheDocument()
  })

  it('Tab goes round inside the one on top, and the one under it doesn’t take it', async () => {
    const { user } = await openBoth({ place })
    button('Over, last').focus()
    await user.tab()
    expect(closeOf('Over')).toHaveFocus()
    await user.tab({ shift: true })
    expect(button('Over, last')).toHaveFocus()
    // Focus left on the last control underneath isn't sent round in there.
    button('Under, last').focus()
    await user.tab()
    expect(closeOf('Under')).not.toHaveFocus()
    expect(sheet('Over')).toContainElement(document.activeElement as HTMLElement)
  })

  it('once the top one is closed, the one under it takes Tab again', async () => {
    const { user } = await openBoth({ place })
    await user.click(closeOf('Over'))
    expect(closed.mock.calls).toEqual([['Over']])
    button('Under, last').focus()
    await user.tab()
    expect(closeOf('Under')).toHaveFocus()
    await user.tab({ shift: true })
    expect(button('Under, last')).toHaveFocus()
  })
})

it('the one on top still takes Escape when the one under it goes first (T13.1)', async () => {
  const { user } = await openBoth({ place: 'beside' })
  await user.click(button('Under, last'))
  expect(sheet('Under')).toBeNull()
  await user.keyboard('{Escape}')
  expect(closed.mock.calls).toEqual([['Over']])
  expect(screen.queryByRole('dialog')).toBeNull()
})
