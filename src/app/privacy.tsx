import { LegalPage } from '@/components/legal-page';
import { PRIVACY, PRIVACY_INTRO } from '@/lib/legal';

export default function Privacy() {
  return <LegalPage intro={PRIVACY_INTRO} points={PRIVACY} next={{ icon: 'document-text-outline', title: 'Terms of use', to: '/terms' }} />;
}
