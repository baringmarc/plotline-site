import { useEffect } from 'react'
import { reviewMeta, siteTitle } from '../config/pageMeta'
import { reviews } from '../config/site'
import { ReviewForm } from '../features/reviews/ReviewForm'

/** `/review`: the review form on its own page, linked from the footer. The Worker writes the same title on a direct visit. */
export function ReviewPage() {
  useEffect(() => {
    document.title = reviewMeta.title
    return () => {
      // Not the title it had before: on a direct visit that is this page's own.
      document.title = siteTitle
    }
  }, [])

  return (
    <div className="page">
      <h1>{reviews.page.title}</h1>
      <p>{reviews.page.lead}</p>
      <ReviewForm />
    </div>
  )
}
