import { Link } from 'react-router-dom'
import { Slider } from '../../components/Slider'
import { reviews as t } from '../../config/site'
import type { PublicReview } from './api'
import { useApprovedReviews } from './hooks'

/** Approved reviews, under the venues. Nothing at all until there is one: no error, no empty promise. */
export function Reviews() {
  const reviews = useApprovedReviews()
  if (!reviews.data?.length) return null
  return (
    <div className="hp-reviews" id="reviews">
      <div className="hp-reviews-head">
        <h3>{t.title}</h3>
        <Link to={t.link.href}>{t.link.label}</Link>
      </div>
      <Slider label={t.sliderLabel}>
        {reviews.data.map((r) => (
          <ReviewCard key={r.id} review={r} />
        ))}
      </Slider>
    </div>
  )
}

function ReviewCard({ review }: { review: PublicReview }) {
  return (
    <figure className="card review">
      <span className="stars" role="img" aria-label={t.stars(review.rating)}>
        {'★'.repeat(review.rating)}
        {'☆'.repeat(5 - review.rating)}
      </span>
      <blockquote>“{review.quote}”</blockquote>
      <figcaption>
        <b>{review.name}</b> · {t.roles[review.role]}
        {review.venue && <>, {review.venue}</>}
      </figcaption>
    </figure>
  )
}
