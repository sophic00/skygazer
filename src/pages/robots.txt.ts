import type { APIRoute } from 'astro';
import { SITE } from '../site.config';

export const GET: APIRoute = () => {
  const sitemapUrl = new URL('/sitemap.xml', SITE.url).href;
  const body = `User-agent: *\nDisallow:\nAllow: /\nSitemap: ${sitemapUrl}\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
