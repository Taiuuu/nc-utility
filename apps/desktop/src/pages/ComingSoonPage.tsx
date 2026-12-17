import { Badge, GlassPanel } from '@nc/ui';
import type { NavigationSection } from '../config/navigation';
import styles from './ComingSoonPage.module.css';

export type ComingSoonPageProps = {
  section: NavigationSection;
};

export function ComingSoonPage({ section }: ComingSoonPageProps) {
  const Icon = section.icon;

  return (
    <GlassPanel as="section" className={styles.page} padding="lg" variant="elevated">
      <Icon aria-hidden="true" className={styles.icon} focusable="false" size={32} />
      <Badge tone="info">Próximamente</Badge>
      <h1>{section.label}</h1>
      <p>{section.description}</p>
    </GlassPanel>
  );
}
