/**
 * A Vite plugin that writes sw/service-worker.js to dist/sw.js with the
 * build's version and the list of every file the game needs, so it can
 * install and play offline. Plain JavaScript, as the config's TypeScript has
 * no Node types; sw/plugin.d.mts gives its type.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { sep } from 'node:path';

/** Files in public/ that a player never needs offline. */
const NOT_CACHED = new Set(['404.html', 'robots.txt', 'sitemap.xml', 'social.png']);
const PLACEHOLDER = "const BUILD = { version: 'dev', files: ['/'] };";

export function serviceWorker() {
  return {
    name: 'fishy-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle)
        .filter((file) => !file.endsWith('.map') && file !== 'index.html')
        .sort();
      // Paths under public/, with forward slashes, that are files.
      const extra = readdirSync('public', { recursive: true, encoding: 'utf8' })
        .map((file) => file.split(sep).join('/'))
        .filter((file) => statSync(`public/${file}`).isFile() && !NOT_CACHED.has(file))
        .sort();
      const files = ['/', ...[...built, ...extra].sort().map((file) => `/${file}`)];
      const hash = createHash('sha256');
      for (const file of built) {
        const chunk = bundle[file];
        hash.update(file);
        hash.update(chunk.type === 'chunk' ? chunk.code : chunk.source);
      }
      for (const file of extra) hash.update(readFileSync(`public/${file}`));
      // index.html changes with every hashed file it names, so it is covered.
      const version = hash.digest('hex').slice(0, 12);
      const source = readFileSync('sw/service-worker.js', 'utf8');
      if (!source.includes(PLACEHOLDER)) throw new Error('sw/service-worker.js has no BUILD line');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace(PLACEHOLDER, `const BUILD = ${JSON.stringify({ version, files })};`),
      });
    },
  };
}
