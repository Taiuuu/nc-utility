import { Outlet } from 'react-router';
import { AppBackground } from '@nc/ui';
import { Sidebar } from './Sidebar';
import styles from './AppShell.module.css';

export function AppShell() {
  return (
    <AppBackground className={styles.shell}>
      <Sidebar />
      <main className={styles.main} id="main-content">
        <div className={styles.content}>
          <Outlet />
        </div>
      </main>
    </AppBackground>
  );
}
