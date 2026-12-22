import { ReviewerHome } from '@/components/home-reviewer';
import { ReviewersOnly } from '@/components/reviewers-only';

/** The review page outside the tabs, for alerts that link to /admin. */
export default function AdminHome() {
  return (
    <ReviewersOnly>
      <ReviewerHome />
    </ReviewersOnly>
  );
}
