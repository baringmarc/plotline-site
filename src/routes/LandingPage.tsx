import {
  AtAGlance,
  Costs,
  Faq,
  ShortVersion,
} from '../features/landing/sections'
import { HomeBar } from '../components/HomeBar'
import { AdminTour } from '../features/landing/AdminTour'
import { BookingPreview } from '../features/landing/BookingPreview'
import { ClosingBand } from '../features/landing/ClosingBand'
import { DayBoard } from '../features/landing/DayBoard'
import { Hero } from '../features/landing/Hero'
import { HowItWorks } from '../features/landing/HowItWorks'
import { VenueDraftProvider } from '../features/landing/VenueDraftProvider'
import { VenuesSection } from '../features/venues/VenuesSection'
import { ReviewsSection } from '../features/reviews/ReviewsSection'

/** The sections in the SPEC §3.1 order. Plain, tinted and dark backgrounds take turns. */
export function LandingPage() {
  return (
    <VenueDraftProvider>
      <Hero />
      <HowItWorks />
      <BookingPreview />
      <ShortVersion />
      <DayBoard />
      <AdminTour />
      <Costs />
      <AtAGlance />
      <VenuesSection />
      <ReviewsSection />
      <Faq />
      <ClosingBand />
      <HomeBar />
    </VenueDraftProvider>
  )
}
