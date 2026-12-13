import { useAuth } from '@/lib/auth';
import { CarerHome } from '@/components/home-carer';
import { FamilyHome } from '@/components/home-family';

export default function Home() {
  const { profile } = useAuth();
  return profile?.mode === 'carer' ? <CarerHome /> : <FamilyHome />;
}
