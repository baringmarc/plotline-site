import { HomeBar } from '../components/HomeBar'
import { AdminTour } from '../features/landing/AdminTour'
import { BookingPreview } from '../features/landing/BookingPreview'
import { ClosingBand } from '../features/landing/ClosingBand'
import { DayBoard } from '../features/landing/DayBoard'
import { Faq } from '../features/landing/Faq'
import { Hero } from '../features/landing/Hero'
import { HowItWorks } from '../features/landing/HowItWorks'
import { Pricing } from '../features/landing/Pricing'
import { VenueDraftProvider } from '../features/landing/VenueDraftProvider'
import { VenuesSection } from '../features/venues/VenuesSection'

/** The sections in the SPEC §3.1 order. Plain, tinted and dark backgrounds take turns. */
export function LandingPage() {
  return (
    <VenueDraftProvider>
      <Hero />
      <HowItWorks />
      <BookingPreview />
      <DayBoard />
      <AdminTour />
      <VenuesSection />
      <Pricing />
      <Faq />
      <ClosingBand />
      <HomeBar />
    </VenueDraftProvider>
  )
}
