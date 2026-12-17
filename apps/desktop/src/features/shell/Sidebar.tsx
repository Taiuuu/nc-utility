import { BrandLogo, GlassPanel } from '@nc/ui';
import { navigationSections } from '../../config/navigation';
import { useAppInfo } from '../../hooks/useAppInfo';
import { NavItem } from './NavItem';
import { SocialLinks } from './SocialLinks';
import styles from './Sidebar.module.css';

export function Sidebar() {
  const appInfo = useAppInfo();

  return (
    <aside className={styles.sidebar} aria-label="Barra lateral">
      <GlassPanel className={styles.panel} variant="elevated" padding="sm">
        <header className={styles.brand}>
          <BrandLogo alt="NC Utility" size="md" />
          <p>Nico Opti</p>
        </header>

        <nav className={styles.navigation} aria-label="Navegación principal">
          {navigationSections.map((section) => (
            <NavItem key={section.id} section={section} />
          ))}
        </nav>

        <footer className={styles.footer}>
          <SocialLinks />
          <div className={styles.version}>
            <span>Versión</span>
            {appInfo.status === 'loading' ? (
              <span role="status">Cargando versión...</span>
            ) : appInfo.status === 'error' ? (
              <span aria-label="Versión no disponible" title={appInfo.message}>
                —
              </span>
            ) : (
              <span>v{appInfo.version}</span>
            )}
          </div>
        </footer>
      </GlassPanel>
    </aside>
  );
}
