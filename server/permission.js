export function status(review, now = new Date()) {
  if (!review) return 'existing';
  if (review.decision === 'withdrawn') return 'withdrawn';
  if (!['guardian', 'adult'].includes(review.decision) || !review.reviewDue) return 'pending';
  return review.reviewDue <= now ? 'overdue' : review.decision;
}
export const permitted = (value) => ['guardian', 'adult', 'existing'].includes(value);
