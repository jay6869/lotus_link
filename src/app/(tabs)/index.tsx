import { useAuth } from '@/lib/auth';
import { CarerHome } from '@/components/home-carer';
import { FamilyHome } from '@/components/home-family';
import { ReviewerHome } from '@/components/home-reviewer';

export default function Home() {
  const { profile } = useAuth();
  if (profile?.mode === 'reviewer') return <ReviewerHome tab />;
  return profile?.mode === 'carer' ? <CarerHome /> : <FamilyHome />;
}
