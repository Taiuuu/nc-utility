export type SocialLinkId = 'tiktok' | 'instagram' | 'youtube';

export type SocialLink = {
  id: SocialLinkId;
  label: string;
  handle: string;
  url: string;
  enabled: boolean;
};

// Las URLs son presets de @nicooptimizaciones y deben confirmarse; YouTube se activa cuando exista el canal.
export const socialLinks = [
  {
    id: 'tiktok',
    label: 'TikTok',
    handle: '@nicooptimizaciones',
    url: 'https://www.tiktok.com/@nicooptimizaciones',
    enabled: true,
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@nicooptimizaciones',
    url: 'https://www.instagram.com/nicooptimizaciones/',
    enabled: true,
  },
  {
    id: 'youtube',
    label: 'YouTube',
    handle: '@nicooptimizaciones',
    url: 'https://www.youtube.com/@nicooptimizaciones',
    enabled: false,
  },
] as const satisfies readonly SocialLink[];
