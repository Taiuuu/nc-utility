import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@nc/ui';
import { socialLinks } from '../../config/links';
import { openExternal } from '../../lib/external';
import styles from './SocialLinks.module.css';

export function SocialLinks() {
  const [error, setError] = useState<string | null>(null);

  async function handleOpen(url: string) {
    try {
      await openExternal(url);
      setError(null);
    } catch {
      setError('No se pudo abrir el enlace. Probá de nuevo más tarde.');
    }
  }

  return (
    <div className={styles.social}>
      <p className={styles.heading}>Seguime en mis redes</p>
      <div className={styles.list}>
        {socialLinks.map((link) => (
          <Button
            key={link.id}
            aria-disabled={link.enabled ? undefined : 'true'}
            className={styles.socialButton}
            disabled={!link.enabled}
            onClick={link.enabled ? () => void handleOpen(link.url) : undefined}
            size="sm"
            trailingIcon={
              link.enabled ? (
                <ExternalLink aria-hidden="true" focusable="false" size={14} />
              ) : undefined
            }
            variant="ghost"
          >
            <span className={styles.copy}>
              <span className={styles.label}>{link.label}</span>
              <span className={styles.details}>
                <span>{link.handle}</span>
                {!link.enabled && <span>Próximamente</span>}
              </span>
            </span>
          </Button>
        ))}
      </div>
      {error && (
        <p className={styles.error} role="status">
          {error}
        </p>
      )}
    </div>
  );
}
