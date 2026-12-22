export type SocialIconKey = 'github' | 'forgejo' | 'linkedin' | 'huggingface';

export interface NavLink {
  readonly name: string;
  readonly href: string;
  readonly exact?: boolean;
}

export interface SocialLink {
  readonly name: string;
  readonly href: string;
  readonly icon: SocialIconKey;
}

export const SITE = {
  url: 'https://sophic.dev',
  title: 'sophic00',
  description: 'My small place on the internet.',
  author: 'Vaibhav Sijaria',
  language: 'en',
  favicon: '/favicon.svg',
  ogImage: '/og-image.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  recentPostsLimit: 5,
} as const;

export const NAV_LINKS: readonly NavLink[] = [
  { name: '/home', href: '/', exact: true },
  { name: '/posts', href: '/posts/' },
  { name: '/roll', href: '/roll/' },
  { name: '/keys', href: '/public.asc', exact: true },
];

export const SOCIAL_LINKS: readonly SocialLink[] = [
  { name: 'GitHub', href: 'https://github.com/sophic00', icon: 'github' },
  { name: 'Forgejo', href: 'https://git.sophic.dev/sophic', icon: 'forgejo' },
  { name: 'LinkedIn', href: 'https://www.linkedin.com/in/vaibhav-sijaria', icon: 'linkedin' },
  { name: 'Hugging Face', href: 'https://huggingface.co/sophic00', icon: 'huggingface' },
];

export const BLOGROLL_CONFIG = {
  feedsFile: 'feeds.txt',
  dataFile: 'src/data/blogroll.json',
  maxPosts: 30,
  maxPostsPerFeed: 3,
} as const;
