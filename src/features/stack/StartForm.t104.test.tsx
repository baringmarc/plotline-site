// T10.4 Shorter setup (TASKS.md Milestone 10, T10.4; SPEC §6 rows of 2026-12-23). Do: "once names are in, they show as
// chips with 'Edit the list' to reopen the text box; tapping a chip sets a level and a partner (no menus on every row).
// A pair is one chip. … Courts is a stepper. The Start button … says what it starts ('Start with 14 players on 2
// courts'). The optional game title stays. Empty page: the text box first". Acceptance: "pasting, editing the list and
// keeping levels and pairs, pairing and unpairing from a chip, rotations hidden by the play choice, too few players,
// the button's text, and the title; the hidden cards of the sideways row are reachable by keyboard".
//
// Plan names (copy under `paddleStack.start`, exact words in config/paddleStack.t104.test.ts):
// - the box `namesLabel` with `namesDone` once a name is in. Pasting two or more names into an empty box, or Done, shows
//   the chips; typing doesn't. Starting works from either;
// - the chips: h2 `playersCount(n)`, `edit`, a button per player or pair, then `chipsHint` (`chipsHintLevel` where pairs
//   aren't offered). A chip is named by what it shows: "Ana", "Ana Advanced", "Ana Advanced & Dante";
// - its dialog, named by the names alone: a radio group `levelFor(name)` per player, applied at once; `pair`, then
//   `pairWho` and a button per free name; or `unlock`. Focus goes back to the chip;
// - `formatCount(n)`; the group `courtsLabel` with `fewerCourts`, `moreCourts` and the number in a status; the error
//   (`alert`) and the submit button `submitWith(players, courts)`, or `submit` with no names, in the Start bar.
// The sideways scrolling, the Start bar on screen and axe are checked in the browser (e2e/paddle-stack.spec.ts).
// More of the start screen is in StartForm.test.tsx (formats, levels and pairs reaching the session).
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { StackPage } from './StackPage'
import { StartForm } from './StartForm'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { start, formats, guide, faq, venueCta } = paddleStack
const [beginner, intermediate, advanced] = start.levels.map((l) => l.label)

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

const SIX = 'Ana\nBen\nCy\nDante\nEli\nFay'
/** `n` different names: "Player 1" to "Player n". */
const many = (n: number) => Array.from({ length: n }, (_, i) => `Player ${i + 1}`)

function renderForm() {
  const onStart = vi.fn<(s: Session) => void>()
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <StartForm onStart={onStart} />
    </MemoryRouter>,
  )
  return { onStart, user }
}

const button = (name: string) => screen.getByRole('button', { name })
const noButton = (name: string) => expect(screen.queryByRole('button', { name }), name).toBeNull()
const box = () => screen.queryByRole('textbox', { name: start.namesLabel }) as HTMLTextAreaElement | null
const titleBox = () => screen.getByRole('textbox', { name: start.titleLabel })
const radio = (group: string, name: string) => within(screen.getByRole('group', { name: group })).getByRole('radio', { name })
const play = (id: 'singles' | 'doubles') => radio(start.playLabel, start.plays.find((p) => p.id === id)!.label)
const format = (id: string) => screen.queryByRole('radio', { name: formats.find((f) => f.id === id)!.label })
const courts = () => within(screen.getByRole('group', { name: start.courtsLabel }))
const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

async function paste(user: User, text: string) {
  await user.click(box()!)
  await user.paste(text)
}
/** Changes the whole list in one go, as an edit in the open box. */
const rewrite = (text: string) => fireEvent.change(box()!, { target: { value: text } })

/** The box shows, not the chips. */
function expectBox() {
  expect(box()).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /^\d+ players?$/ })).toBeNull()
  noButton(start.edit)
}
/** The chips show, not the box: the count, then exactly these chips in this order, then the hint. */
function expectChips(count: number, names: string[], hint = start.chipsHint) {
  expect(box()).toBeNull()
  noButton(start.namesDone)
  const heading = screen.getByRole('heading', { level: 2, name: start.playersCount(count) })
  const under = screen.getByText(hint)
  const edit = button(start.edit)
  const chips = screen.getAllByRole('button').filter((b) => b !== edit && follows(heading, b) && follows(b, under))
  expect(chips.map((c) => c.textContent)).toHaveLength(names.length)
  names.forEach((name, i) => expect(chips[i], `chip ${i + 1}`).toHaveAccessibleName(name))
}

/** Opens the chip that reads `chip`: its dialog is named by the names alone. */
async function open(user: User, chip: string, names = chip) {
  await user.click(button(chip))
  return within(screen.getByRole('dialog', { name: names }))
}
const noDialog = () => expect(screen.queryByRole('dialog')).toBeNull()
async function close(user: User) {
  await user.keyboard('{Escape}')
  noDialog()
}
const levelsOf = (dialog: ReturnType<typeof within>, name: string) =>
  within(dialog.queryByRole('radiogroup', { name: start.levelFor(name) }) ?? dialog.getByRole('group', { name: start.levelFor(name) }))
async function setLevel(user: User, chip: string, name: string, level: string, names = chip) {
  await user.click(levelsOf(await open(user, chip, names), name).getByRole('radio', { name: level }))
  await close(user)
}
async function pair(user: User, chip: string, partner: string, name = chip) {
  const dialog = await open(user, chip, name)
  await user.click(dialog.getByRole('button', { name: start.pair }))
  await user.click(dialog.getByRole('button', { name: partner }))
}

const started = (onStart: ReturnType<typeof renderForm>['onStart']) => {
  expect(onStart).toHaveBeenCalledTimes(1)
  return onStart.mock.calls[0][0]
}
const player = (s: Session, name: string) => s.players.find((p) => p.name === name)!
const partnerName = (s: Session, name: string) => s.players.find((p) => p.id === player(s, name).partner)?.name

// ---------- the empty page ----------

describe('the empty page (T10.4)', () => {
  it('the text box is the first control, under the title and the lead; the guide, FAQ and venue pitch are below', () => {
    render(
      <MemoryRouter initialEntries={['/paddle-stack']}>
        <StackPage />
      </MemoryRouter>,
    )
    expectBox()
    const form = document.querySelector('form.stack-start')!
    expect(form.querySelector('input, textarea, select, button')).toBe(box())
    expect(follows(screen.getByRole('heading', { level: 1, name: paddleStack.title }), box()!)).toBe(true)
    expect(follows(screen.getByText(paddleStack.lead), box()!)).toBe(true)
    for (const name of [guide.title, faq.title, venueCta.title]) {
      expect(follows(button(start.submit), screen.getByRole('heading', { name })), name).toBe(true)
    }
  })

  it('the box has its hint and nothing to be done with yet: no Done, no chips', () => {
    renderForm()
    expect(box()).toHaveValue('')
    expect(box()).toHaveAccessibleDescription(start.namesHint)
    noButton(start.namesDone)
    expectBox()
  })
})

// ---------- pasting and typing ----------

describe('pasting the players (T10.4)', () => {
  it('a sign-up list pasted into the empty box shows as chips: the count, one per name, and no menus', async () => {
    const { user, onStart } = renderForm()
    await paste(user, '1. Ana\n2. Ben\n3. Cy\n\n4. ana\n5. Dante, Eli')
    expectChips(5, ['Ana', 'Ben', 'Cy', 'Dante', 'Eli'])
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    expect(onStart).not.toHaveBeenCalled()
  })

  it.each([14, 40])('%i players: a chip each, and all of them start', async (n) => {
    const { user, onStart } = renderForm()
    await paste(user, many(n).map((name, i) => `${i + 1}. ${name}`).join('\n'))
    expectChips(n, many(n))
    await user.click(button(start.submitWith(n, 2)))
    expect(started(onStart).players.map((p) => p.name)).toEqual(many(n))
  })

  it('two names are enough to show the chips', async () => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen')
    expectChips(2, ['Ana', 'Ben'])
  })

  it('one name stays in the box (repeats don’t count), with Done', async () => {
    const { user } = renderForm()
    await paste(user, '1. Ana\n2. ana')
    expectBox()
    expect(box()).toHaveValue('1. Ana\n2. ana')
    await user.click(button(start.namesDone))
    expectChips(1, ['Ana'])
  })

  it('names pasted after others stay in the box until Done', async () => {
    const { user } = renderForm()
    await user.type(box()!, 'Ana, ')
    await user.paste('Ben\nCy')
    expectBox()
    expect(box()).toHaveValue('Ana, Ben\nCy')
    await user.click(button(start.namesDone))
    expectChips(3, ['Ana', 'Ben', 'Cy'])
  })
})

describe('typing the players (T10.4)', () => {
  it('typing never swaps the box away; Done shows the chips and takes focus to Edit the list', async () => {
    const { user, onStart } = renderForm()
    await user.type(box()!, 'Ana, Ben{Enter}Cy{Enter}Dante')
    expectBox()
    expect(box()).toHaveFocus()
    await user.click(button(start.namesDone))
    expectChips(4, ['Ana', 'Ben', 'Cy', 'Dante'])
    expect(button(start.edit)).toHaveFocus()
    expect(onStart).not.toHaveBeenCalled()
  })

  it('Done comes with the first name and goes with the last', async () => {
    const { user } = renderForm()
    await user.type(box()!, '1. ')
    noButton(start.namesDone)
    await user.type(box()!, 'A')
    expect(button(start.namesDone)).toBeInTheDocument()
    await user.clear(box()!)
    noButton(start.namesDone)
  })

  it('starts straight from the box, with no Done', async () => {
    const { user, onStart } = renderForm()
    await user.type(box()!, 'Ana, Ben, Cy, Dante')
    await user.click(button(start.submitWith(4, 2)))
    expect(started(onStart).players.map((p) => p.name)).toEqual(['Ana', 'Ben', 'Cy', 'Dante'])
  })
})

// ---------- editing the list ----------

describe('editing the list (T10.4)', () => {
  it('Edit the list reopens the box with the text as it was pasted, and focus in it', async () => {
    const { user } = renderForm()
    const text = '1. Ana\n2. Ben\n3. ana\n4. Cy, Dante'
    await paste(user, text)
    await user.click(button(start.edit))
    expectBox()
    expect(box()).toHaveValue(text)
    expect(box()).toHaveFocus()
    expect(button(start.namesDone)).toBeInTheDocument()
  })

  it('levels and pairs stay when a name is added', async () => {
    const { user, onStart } = renderForm()
    await paste(user, 'Ana\nBen\nCy\nDante\nEli')
    await setLevel(user, 'Ana', 'Ana', advanced)
    await pair(user, 'Ben', 'Dante')
    await setLevel(user, 'Ben & Dante', 'Dante', beginner)
    await user.click(button(start.edit))
    await user.type(box()!, '{Enter}Fay')
    await user.click(button(start.namesDone))
    expectChips(6, [`Ana ${advanced}`, `Ben & Dante ${beginner}`, 'Cy', 'Eli', 'Fay'])
    await user.click(button(start.submitWith(6, 2)))
    const s = started(onStart)
    expect(player(s, 'Ana').level).toBe(3)
    expect(player(s, 'Dante').level).toBe(1)
    expect(partnerName(s, 'Ben')).toBe('Dante')
    expect(partnerName(s, 'Dante')).toBe('Ben')
  })

  it('a name taken out leaves its pair: the partner stays, alone, with their level', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await pair(user, 'Ben', 'Dante')
    await setLevel(user, 'Ben & Dante', 'Dante', intermediate)
    await pair(user, 'Ana', 'Cy')
    await user.click(button(start.edit))
    rewrite('Ana\nCy\nDante\nEli\nFay')
    await user.click(button(start.namesDone))
    expectChips(5, ['Ana & Cy', `Dante ${intermediate}`, 'Eli', 'Fay'])
    await user.click(button(start.submitWith(5, 2)))
    const s = started(onStart)
    expect(player(s, 'Dante').partner).toBeUndefined()
    expect(player(s, 'Dante').level).toBe(2)
    expect(partnerName(s, 'Ana')).toBe('Cy')
  })

  it('starting while the list is open keeps levels and pairs', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await setLevel(user, 'Eli', 'Eli', intermediate)
    await pair(user, 'Ana', 'Fay')
    await user.click(button(start.edit))
    await user.click(button(start.submitWith(6, 2)))
    const s = started(onStart)
    expect(player(s, 'Eli').level).toBe(2)
    expect(partnerName(s, 'Ana')).toBe('Fay')
  })

  it('with every name taken out, the box shows with no Done, and a new list pasted there shows as chips', async () => {
    const { user } = renderForm()
    await paste(user, SIX)
    await user.click(button(start.edit))
    await user.clear(box()!)
    expectBox()
    noButton(start.namesDone)
    expect(button(start.submit)).toBeInTheDocument()
    await paste(user, 'Gus\nHal\nIda')
    expectChips(3, ['Gus', 'Hal', 'Ida'])
  })
})

// ---------- a chip's dialog ----------

describe('a level, from a chip (T10.4)', () => {
  it('applies at once, shows on the chip, and Any level takes it off', async () => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen')
    const dialog = await open(user, 'Ana')
    const levels = levelsOf(dialog, 'Ana')
    expect(levels.getByRole('radio', { name: start.noLevel })).toBeChecked()
    await user.click(levels.getByRole('radio', { name: advanced }))
    expect(levels.getByRole('radio', { name: advanced })).toBeChecked()
    // The dialog stays open, and the chip behind it has the level already.
    expect(screen.getByRole('dialog', { name: 'Ana' })).toBeInTheDocument()
    expectChips(2, [`Ana ${advanced}`, 'Ben'])
    await close(user)
    expect(button(`Ana ${advanced}`)).toHaveFocus()

    const again = levelsOf(await open(user, `Ana ${advanced}`, 'Ana'), 'Ana')
    expect(again.getByRole('radio', { name: advanced })).toBeChecked()
    await user.click(again.getByRole('radio', { name: start.noLevel }))
    await close(user)
    expectChips(2, ['Ana', 'Ben'])
  })

  it('a pair’s dialog has a level for each partner, and the chip shows each after its name', async () => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen\nCy\nDante')
    await pair(user, 'Ana', 'Dante')
    await setLevel(user, 'Ana & Dante', 'Ana', advanced)
    expectChips(4, [`Ana ${advanced} & Dante`, 'Ben', 'Cy'])
    await setLevel(user, `Ana ${advanced} & Dante`, 'Dante', beginner, 'Ana & Dante')
    expectChips(4, [`Ana ${advanced} & Dante ${beginner}`, 'Ben', 'Cy'])
    const dialog = await open(user, `Ana ${advanced} & Dante ${beginner}`, 'Ana & Dante')
    expect(levelsOf(dialog, 'Ana').getByRole('radio', { name: advanced })).toBeChecked()
    expect(levelsOf(dialog, 'Dante').getByRole('radio', { name: beginner })).toBeChecked()
  })
})

describe('pairing and unpairing from a chip (T10.4)', () => {
  it('Pair with someone asks who with: every free name, not the paired ones; picking one closes the dialog', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await pair(user, 'Ben', 'Eli')
    noDialog()
    const dialog = await open(user, 'Cy')
    expect(dialog.queryByText(start.pairWho)).toBeNull()
    expect(dialog.queryByRole('button', { name: start.unlock })).toBeNull()
    await user.click(dialog.getByRole('button', { name: start.pair }))
    expect(dialog.getByText(start.pairWho)).toBeInTheDocument()
    expect(SIX.split('\n').filter((n) => dialog.queryByRole('button', { name: n }))).toEqual(['Ana', 'Dante', 'Fay'])
    await user.click(dialog.getByRole('button', { name: 'Ana' }))
    noDialog()
    // One chip per pair, where its first partner is listed; the count is of players.
    expectChips(6, ['Ana & Cy', 'Ben & Eli', 'Dante', 'Fay'])
    expect(onStart).not.toHaveBeenCalled()
  })

  it('focus goes to the pair’s chip after pairing', async () => {
    const { user } = renderForm()
    await paste(user, SIX)
    await pair(user, 'Dante', 'Ben')
    expect(button('Ben & Dante')).toHaveFocus()
  })

  it('a level set before pairing stays on the pair, and after unlocking', async () => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen\nCy')
    await setLevel(user, 'Cy', 'Cy', intermediate)
    await pair(user, `Cy ${intermediate}`, 'Ana', 'Cy')
    expectChips(3, [`Ana & Cy ${intermediate}`, 'Ben'])
    await user.click((await open(user, `Ana & Cy ${intermediate}`, 'Ana & Cy')).getByRole('button', { name: start.unlock }))
    expectChips(3, ['Ana', 'Ben', `Cy ${intermediate}`])
  })

  it('Unlock closes the dialog, splits the chip and takes focus to the first partner’s', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await pair(user, 'Ben', 'Eli')
    const dialog = await open(user, 'Ben & Eli')
    expect(dialog.queryByRole('button', { name: start.pair })).toBeNull()
    await user.click(dialog.getByRole('button', { name: start.unlock }))
    noDialog()
    expectChips(6, SIX.split('\n'))
    expect(button('Ben')).toHaveFocus()
    await user.click(button(start.submitWith(6, 2)))
    expect(started(onStart).players.every((p) => p.partner === undefined)).toBe(true)
  })

  it('the last one free has nobody to pair with, so isn’t asked', async () => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen\nCy')
    await pair(user, 'Ana', 'Ben')
    const dialog = await open(user, 'Cy')
    expect(levelsOf(dialog, 'Cy').getAllByRole('radio')).toHaveLength(4)
    expect(dialog.queryByRole('button', { name: start.pair })).toBeNull()
  })

  it.each([
    ['singles', () => play('singles')],
    ['Americano', () => format('americano')!],
    ['Mexicano', () => format('mexicano')!],
  ])('%s has no pairs: a chip each, only levels, and the hint says so', async (_, choice) => {
    const { user } = renderForm()
    await paste(user, 'Ana\nBen\nCy\nDante')
    await pair(user, 'Ana', 'Ben')
    await user.click(choice())
    expectChips(4, ['Ana', 'Ben', 'Cy', 'Dante'], start.chipsHintLevel)
    expect(screen.queryByText(start.chipsHint)).toBeNull()
    const dialog = await open(user, 'Cy')
    expect(levelsOf(dialog, 'Cy').getAllByRole('radio')).toHaveLength(4)
    expect(dialog.queryByRole('button', { name: start.pair })).toBeNull()
    expect(dialog.queryByRole('button', { name: start.unlock })).toBeNull()
  })
})

describe('the chip’s dialog by keyboard (T10.4)', () => {
  it.each(['doubles', 'singles'] as const)('%s: focus goes in, Tab stays in, Escape goes back to the chip', async (id) => {
    const { user, onStart } = renderForm()
    await paste(user, 'Ana\nBen\nCy\nDante')
    await user.click(play(id))
    button('Ben').focus()
    await user.keyboard('{Enter}')
    const el = screen.getByRole('dialog', { name: 'Ben' })
    expect(el).toContainElement(document.activeElement as HTMLElement)
    for (let i = 0; i < 8; i++) {
      await user.tab()
      expect(el, `tab ${i + 1}`).toContainElement(document.activeElement as HTMLElement)
    }
    for (let i = 0; i < 8; i++) {
      await user.tab({ shift: true })
      expect(el, `shift+tab ${i + 1}`).toContainElement(document.activeElement as HTMLElement)
    }
    await close(user)
    expect(button('Ben')).toHaveFocus()
    expect(onStart).not.toHaveBeenCalled()
  })
})

// ---------- rotation ----------

describe('the rotation cards (T10.4)', () => {
  it('says how many there are to choose from: 6, and 5 in singles, where Winners stay is hidden', async () => {
    const { user } = renderForm()
    expect(screen.getByText(start.formatCount(6))).toBeInTheDocument()
    await user.click(play('singles'))
    expect(format('winners-split')).toBeNull()
    expect(screen.getByText(start.formatCount(5))).toBeInTheDocument()
    expect(screen.queryByText(start.formatCount(6))).toBeNull()
    await user.click(play('doubles'))
    expect(format('winners-split')).toBeInTheDocument()
    expect(screen.getByText(start.formatCount(6))).toBeInTheDocument()
  })

  it('every card is reached with the arrow keys, in order, its details showing', async () => {
    const { user } = renderForm()
    await user.click(format('fair')!)
    for (const [i, f] of formats.entries()) {
      if (i > 0) await user.keyboard('{ArrowRight}')
      expect(format(f.id), f.id).toHaveFocus()
      expect(format(f.id), f.id).toBeChecked()
      expect(screen.getByText(f.details), f.id).toBeInTheDocument()
    }
  })
})

// ---------- courts ----------

describe('the Courts stepper (T10.4)', () => {
  it('starts at 2 and stops at 1 and 12', async () => {
    const { user, onStart } = renderForm()
    const now = () => courts().getByRole('status')
    const fewer = courts().getByRole('button', { name: start.fewerCourts })
    const more = courts().getByRole('button', { name: start.moreCourts })
    expect(now()).toHaveTextContent(/^2$/)
    expect(fewer).toBeEnabled()
    await user.click(fewer)
    expect(now()).toHaveTextContent(/^1$/)
    expect(fewer).toBeDisabled()
    expect(more).toBeEnabled()
    for (let n = 2; n <= 12; n++) {
      expect(more, `more at ${n - 1}`).toBeEnabled()
      await user.click(more)
      expect(now()).toHaveTextContent(new RegExp(`^${n}$`))
    }
    expect(more).toBeDisabled()
    expect(fewer).toBeEnabled()
    expect(onStart).not.toHaveBeenCalled()
  })

  it('the number reaches the session', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await user.click(courts().getByRole('button', { name: start.moreCourts }))
    await user.click(button(start.submitWith(6, 3)))
    expect(started(onStart).courts).toBe(3)
  })
})

// ---------- the Start bar ----------

describe('the Start button says what it starts (T10.4)', () => {
  it('follows the names and the courts, in the box and with the chips', async () => {
    const { user } = renderForm()
    expect(button(start.submit)).toHaveAttribute('type', 'submit')
    await user.type(box()!, 'Ana')
    expect(button(start.submitWith(1, 2))).toBeInTheDocument()
    noButton(start.submit)
    await user.type(box()!, ', Ben, ana')
    expect(button(start.submitWith(2, 2))).toBeInTheDocument()
    await user.click(button(start.namesDone))
    await user.click(courts().getByRole('button', { name: start.fewerCourts }))
    expect(button(start.submitWith(2, 1))).toHaveAttribute('type', 'submit')
    // A pair counts as two players.
    await pair(user, 'Ana', 'Ben')
    expect(button(start.submitWith(2, 1))).toBeInTheDocument()
  })

  it('14 players on 2 courts', async () => {
    const { user } = renderForm()
    await paste(user, many(14).join('\n'))
    expect(button('Start with 14 players on 2 courts')).toBeInTheDocument()
  })
})

describe('too few players (T10.4)', () => {
  it.each<[string, 'doubles' | 'singles', string, number, string]>([
    ['doubles with nobody', 'doubles', '', 0, start.needFour],
    ['doubles with 3', 'doubles', 'Ana, Ben, Cy', 3, start.needFour],
    ['singles with nobody', 'singles', '', 0, start.needTwo],
    ['singles with 1', 'singles', 'Ana', 1, start.needTwo],
  ])('%s: says so by the button, under everything else, and starts nothing', async (_, id, names, count, message) => {
    const { user, onStart } = renderForm()
    await user.click(play(id))
    if (names) await user.type(box()!, names)
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(button(count ? start.submitWith(count, 2) : start.submit))
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(follows(titleBox(), screen.getByRole('alert'))).toBe(true)
    expect(onStart).not.toHaveBeenCalled()
  })

  it('from the chips too; adding the fourth name clears it and starts', async () => {
    const { user, onStart } = renderForm()
    await paste(user, 'Ana\nBen\nCy')
    await user.click(button(start.submitWith(3, 2)))
    expect(screen.getByRole('alert')).toHaveTextContent(start.needFour)
    expectChips(3, ['Ana', 'Ben', 'Cy'])
    await user.click(button(start.edit))
    await user.type(box()!, ', Dante')
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(button(start.submitWith(4, 2)))
    expect(started(onStart).players).toHaveLength(4)
  })
})

// ---------- the title ----------

describe('the optional title (T10.4)', () => {
  it('comes after the courts and before the Start button, and reaches the session', async () => {
    const { user, onStart } = renderForm()
    expect(follows(screen.getByRole('group', { name: start.courtsLabel }), titleBox())).toBe(true)
    expect(follows(titleBox(), button(start.submit))).toBe(true)
    await user.type(titleBox(), 'Sunday Open Play')
    await paste(user, SIX)
    // Editing the list leaves the title alone.
    await user.click(button(start.edit))
    await user.click(button(start.namesDone))
    expect(titleBox()).toHaveValue('Sunday Open Play')
    await user.click(button(start.submitWith(6, 2)))
    expect(started(onStart).title).toBe('Sunday Open Play')
  })

  it('left empty, the stack starts with no title', async () => {
    const { user, onStart } = renderForm()
    await paste(user, SIX)
    await user.click(button(start.submitWith(6, 2)))
    expect(started(onStart).title).toBe('')
  })
})
