import { Badge } from '@nc/ui';
import { NavLink } from 'react-router';
import type { NavigationSection } from '../../config/navigation';
import styles from './NavItem.module.css';

export type NavItemProps = {
  section: NavigationSection;
};

export function NavItem({ section }: NavItemProps) {
  const Icon = section.icon;

  return (
    <NavLink
      className={({ isActive }) =>
        [styles.item, isActive ? styles.active : undefined].filter(Boolean).join(' ')
      }
      to={section.path}
      end={section.id === 'home'}
    >
      <Icon aria-hidden="true" className={styles.icon} focusable="false" size={18} />
      <span className={styles.label}>{section.label}</span>
      {section.status === 'soon' && (
        <Badge className={styles.badge} tone="info">
          Pronto
        </Badge>
      )}
    </NavLink>
  );
}
