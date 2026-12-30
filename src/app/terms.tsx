import { LegalPage } from '@/components/legal-page';
import { TERMS, TERMS_INTRO } from '@/lib/legal';

export default function Terms() {
  return <LegalPage intro={TERMS_INTRO} points={TERMS} next={{ icon: 'lock-closed-outline', title: 'Privacy and your data', to: '/privacy' }} />;
}
