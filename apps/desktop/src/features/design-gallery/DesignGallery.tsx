import { useState } from 'react';
import {
  AppBackground,
  Badge,
  BrandLogo,
  Button,
  GlassPanel,
  ProgressBar,
  Spinner,
  Switch,
} from '@nc/ui';
import styles from './DesignGallery.module.css';

const badgeTones = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
const buttonVariants = ['primary', 'secondary', 'ghost', 'danger'] as const;
const logoSizes = ['sm', 'md', 'lg'] as const;

export function DesignGallery() {
  const [switchChecked, setSwitchChecked] = useState(true);

  return (
    <AppBackground className={styles.page}>
      <main className={styles.content}>
        <header className={styles.header}>
          <p className={styles.eyebrow}>NC UTILITY · UI</p>
          <h1>Galería del design system</h1>
          <p>Componentes, estados y tokens visuales de la base glassmorphism.</p>
        </header>

        <section className={styles.logoOnBackground} aria-label="Marca sobre el fondo de la app">
          <h2>Marca · sobre AppBackground</h2>
          <div className={styles.row}>
            {logoSizes.map((size) => (
              <BrandLogo key={size} size={size} />
            ))}
          </div>
        </section>

        <GlassPanel as="section" padding="lg">
          <h2>Marca · sobre vidrio</h2>
          <div className={styles.row}>
            {logoSizes.map((size) => (
              <BrandLogo key={size} size={size} />
            ))}
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Paneles</h2>
          <div className={styles.row}>
            <GlassPanel>Default</GlassPanel>
            <GlassPanel variant="elevated">Elevated</GlassPanel>
            <GlassPanel variant="interactive" onClick={() => undefined}>
              Interactive · foco con Tab
            </GlassPanel>
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Botones</h2>
          <div className={styles.row}>
            {buttonVariants.map((variant) => (
              <Button key={variant} variant={variant}>
                {variant}
              </Button>
            ))}
            <Button disabled>Disabled</Button>
            <Button loading>Loading</Button>
          </div>
          <div className={styles.row}>
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Badges</h2>
          <div className={styles.row}>
            {badgeTones.map((tone) => (
              <Badge key={tone} tone={tone}>
                {tone}
              </Badge>
            ))}
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Switch</h2>
          <div className={styles.row}>
            <Switch
              checked={switchChecked}
              onCheckedChange={setSwitchChecked}
              label={`Opción ${switchChecked ? 'activada' : 'desactivada'}`}
            />
            <Switch checked={false} onCheckedChange={() => undefined} label="Disabled" disabled />
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Progreso</h2>
          <div className={styles.progressList}>
            {[0, 50, 100].map((value) => (
              <ProgressBar key={value} value={value} label={`${value}%`} showValue />
            ))}
            <ProgressBar value={72} tone="success" label="Success" showValue />
            <ProgressBar value={48} tone="warning" label="Warning" showValue />
            <ProgressBar value={26} tone="danger" label="Danger" showValue />
          </div>
        </GlassPanel>

        <GlassPanel as="section" padding="lg">
          <h2>Indicadores</h2>
          <div className={styles.row}>
            <Spinner size="sm" />
            <Spinner size="md" />
            <Spinner size="lg" />
          </div>
        </GlassPanel>
      </main>
    </AppBackground>
  );
}
