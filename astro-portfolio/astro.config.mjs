// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

const SITE_URL = 'https://jonathanesteban.dev';
const BLOG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'src/content/blog');

/**
 * Lee `updatedDate || pubDate` del frontmatter de cada post publicado en `src/content/blog/`.
 * @returns {Map<string, string>} Mapa `slug -> YYYY-MM-DDT00:00:00.000Z`
 */
function loadBlogLastmodMap() {
  /** @type {Map<string, string>} */
  const map = new Map();
  if (!fs.existsSync(BLOG_DIR)) return map;

  for (const entry of fs.readdirSync(BLOG_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.mdx')) continue;
    const raw = fs.readFileSync(path.join(BLOG_DIR, entry.name), 'utf8');
    const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm) continue;
    const block = fm[1];
    if (/^\s*draft\s*:\s*true\b/m.test(block)) continue;
    const updated = block.match(/^\s*updatedDate\s*:\s*['"]?(\d{4}-\d{2}-\d{2})['"]?/m)?.[1];
    const pub = block.match(/^\s*pubDate\s*:\s*['"]?(\d{4}-\d{2}-\d{2})['"]?/m)?.[1];
    const dateStr = updated || pub;
    if (!dateStr) continue;
    const slug = entry.name.replace(/\.mdx$/, '');
    map.set(slug, new Date(`${dateStr}T00:00:00.000Z`).toISOString());
  }
  return map;
}

const blogLastmodMap = loadBlogLastmodMap();
const LEGAL_PATHS = new Set(['/privacy-policy/', '/terms-of-service/', '/data-deletion/']);
const CORE_PATHS = new Set(['/homelab/', '/bitacora/', '/stack/', '/sobre-mi/', '/contacto/', '/faq/']);

// https://astro.build/config
export default defineConfig({
  site: SITE_URL,
  output: 'static',
  trailingSlash: 'always',

  vite: {
    plugins: [tailwindcss()]
  },

  integrations: [
    mdx(),
    sitemap({
      // Páginas sin valor SEO (gracias, OAuth callbacks)
      filter: (page) => !/\/(gracias|auth)\//.test(page),
      serialize(item) {
        const pathname = new URL(item.url).pathname;

        if (pathname === '/') {
          return { ...item, changefreq: /** @type {any} */ ('weekly'), priority: 1.0 };
        }
        if (pathname === '/servicios/') {
          return { ...item, changefreq: /** @type {any} */ ('weekly'), priority: 0.9 };
        }
        if (pathname.startsWith('/servicios/')) {
          return { ...item, changefreq: /** @type {any} */ ('monthly'), priority: 0.8 };
        }
        if (pathname === '/blog/') {
          return { ...item, changefreq: /** @type {any} */ ('weekly'), priority: 0.9 };
        }
        if (pathname.startsWith('/blog/')) {
          const slug = pathname.replace(/^\/blog\//, '').replace(/\/$/, '');
          const lastmod = blogLastmodMap.get(slug);
          return {
            ...item,
            changefreq: /** @type {any} */ ('monthly'),
            priority: 0.7,
            ...(lastmod ? { lastmod } : {}),
          };
        }
        if (CORE_PATHS.has(pathname)) {
          return { ...item, changefreq: /** @type {any} */ ('monthly'), priority: 0.8 };
        }
        if (pathname.startsWith('/legal/') || LEGAL_PATHS.has(pathname)) {
          return { ...item, changefreq: /** @type {any} */ ('yearly'), priority: 0.3 };
        }
        return { ...item, changefreq: /** @type {any} */ ('monthly'), priority: 0.7 };
      },
    }),
  ]
});