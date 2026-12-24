// The sums under "Try your own rate". A pure function of the fee, so the page follows config/pricing.ts.

export type RateExample = {
  /** What the player sends the venue: court price plus the booking fee. */
  playerPays: number
  /** What the venue keeps once the fee is passed on to us: its full court price. */
  venueKeeps: number
}

export function rateExample(ratePerHour: number, hours: number, fee: number): RateExample {
  const courtPrice = ratePerHour * hours
  return { playerPays: courtPrice + fee, venueKeeps: courtPrice }
}
