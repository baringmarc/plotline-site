import {
  AdminTour,
  AtAGlance,
  Costs,
  Faq,
  Highlights,
  PlayerSide,
  ShortVersion,
  Steps,
} from '../features/landing/sections'
import { HomeBar } from '../components/HomeBar'
import { ClosingBand } from '../features/landing/ClosingBand'
import { Hero } from '../features/landing/Hero'
import { VenueDraftProvider } from '../features/landing/VenueDraftProvider'
import { VenuesSection } from '../features/venues/VenuesSection'
import { ReviewsSection } from '../features/reviews/ReviewsSection'

/** The sections in the SPEC §3.1 order. Plain, tinted and dark backgrounds take turns. */
export function LandingPage() {
  return (
    <VenueDraftProvider>
      <Hero />
      <ShortVersion />
      <PlayerSide />
      <AdminTour />
      <Highlights />
      <Costs />
      <AtAGlance />
      <VenuesSection />
      <ReviewsSection />
      <Steps />
      <Faq />
      <ClosingBand />
      <HomeBar />
    </VenueDraftProvider>
  )
}
