export type SocialIconKey = 'github' | 'forgejo' | 'linkedin' | 'huggingface';

export interface NavLink {
  readonly name: string;
  readonly href: string;
}

export interface HomeLink {
  readonly name: string;
  readonly href: string;
  readonly external?: boolean;
}

/** Which stretch of the river a page ends at. */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SocialLink {
  readonly name: string;
  readonly href: string;
  readonly icon: SocialIconKey;
}

export const SITE = {
  url: 'https://sophic.dev',
  title: 'sophic00',
  name: 'Vaibhav',
  description: 'My small place on the internet.',
  author: 'Vaibhav Sijaria',
  language: 'en',
  favicon: '/favicon.svg',
  ogImage: '/og-image.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
} as const;

export const NAV_LINKS: readonly NavLink[] = [
  { name: 'About', href: '/about/' },
  { name: 'Posts', href: '/posts/' },
  { name: 'Roll', href: '/roll/' },
];

export const HOME_LINKS: readonly HomeLink[] = [
  { name: 'GitHub', href: 'https://github.com/sophic00', external: true },
  { name: 'LinkedIn', href: 'https://www.linkedin.com/in/vaibhav-sijaria', external: true },
  { name: 'Resume', href: '/resume.pdf' },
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
