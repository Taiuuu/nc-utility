import { useNavigate } from 'react-router';
import { Badge, GlassPanel } from '@nc/ui';
import { comingSoonSections } from '../config/navigation';
import styles from './HomePage.module.css';

export function HomePage() {
  const navigate = useNavigate();

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>NC UTILITY · NICO OPTI</p>
        <h1>Bienvenido a NC Utility</h1>
        <p className={styles.subtitle}>Hacé que tu PC rinda al máximo.</p>
        <div className={styles.slogans} aria-label="Más FPS, menos input lag, Windows">
          <span>+ FPS</span>
          <span>- Input Lag</span>
          <span>Windows</span>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="sections-heading">
        <div className={styles.sectionHeading}>
          <h2 id="sections-heading">Explorá NC Utility</h2>
          <p>Elegí una sección para conocer lo que se viene.</p>
        </div>
        <div className={styles.grid}>
          {comingSoonSections.map((section) => {
            const Icon = section.icon;

            return (
              <GlassPanel
                key={section.id}
                as="article"
                className={styles.card}
                onClick={() => navigate(section.path)}
                padding="md"
                variant="interactive"
              >
                <div className={styles.cardHeading}>
                  <Icon aria-hidden="true" focusable="false" size={20} />
                  <h3>{section.label}</h3>
                </div>
                <p>{section.description}</p>
                <Badge tone="info">Pronto</Badge>
              </GlassPanel>
            );
          })}
        </div>
      </section>
    </div>
  );
}
