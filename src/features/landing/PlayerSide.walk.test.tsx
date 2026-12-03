import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { playerSide } from '../../config/site'
import { PlayerSide } from './sections'

describe('PlayerSide swipe row (court-booking-system T41.5, axe)', () => {
  it('lets keyboard users focus the sideways-scrolling row', () => {
    const { getByRole } = render(<PlayerSide />)
    const row = getByRole('list', { name: playerSide.label })
    expect(row).toHaveClass('walk')
    expect(row).toHaveAttribute('tabindex', '0')
  })
})
