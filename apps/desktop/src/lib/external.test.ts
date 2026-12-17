import { beforeEach, describe, expect, it, vi } from 'vitest';
import { socialLinks } from '../config/links';

vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: vi.fn(),
}));

import { openUrl } from '@tauri-apps/plugin-opener';
import { openExternal } from './external';

const mockedOpenUrl = vi.mocked(openUrl);

describe('openExternal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens each enabled social URL through the Tauri plugin', async () => {
    for (const link of socialLinks.filter((entry) => entry.enabled)) {
      await openExternal(link.url);
      expect(mockedOpenUrl).toHaveBeenLastCalledWith(link.url);
    }

    expect(mockedOpenUrl).toHaveBeenCalledTimes(2);
  });

  it.each([
    'http://www.tiktok.com/@nicooptimizaciones',
    'https://example.com/',
    'https://www.youtube.com/@nicooptimizaciones',
    'https://www.tiktok.com/@nicooptimizaciones/',
    ' https://www.tiktok.com/@nicooptimizaciones ',
    'javascript:alert(1)',
    'not a URL',
  ])('rejects a URL that is not an enabled exact HTTPS URL: %s', async (url) => {
    await expect(openExternal(url)).rejects.toThrow();
    expect(mockedOpenUrl).not.toHaveBeenCalled();
  });
});
