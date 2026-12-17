import { openUrl } from '@tauri-apps/plugin-opener';
import { socialLinks } from '../config/links';

export async function openExternal(url: string): Promise<void> {
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('La URL externa no es válida.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Solo se permiten enlaces HTTPS.');
  }

  const isAllowed = socialLinks.some(
    (link) => link.enabled && link.url === url && link.url === parsedUrl.href,
  );
  if (!isAllowed) {
    throw new Error('La URL no está habilitada para abrirse desde la app.');
  }

  await openUrl(parsedUrl.href);
}
