// T10.2 Undo: the number of steps (TASKS.md Milestone 10, T10.2: "20 steps"). Plan name: `UNDO_STEPS`, exported from
// `src/features/stack/undo.ts`. How undo behaves is tested through the page in StackPage.t102.test.tsx.
import { describe, expect, it } from 'vitest'
import { UNDO_STEPS } from './undo'

describe('UNDO_STEPS (T10.2)', () => {
  it('is 20', () => {
    expect(UNDO_STEPS).toBe(20)
  })
})
