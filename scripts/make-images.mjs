/**
 * Draws the app icons and the picture shared on social media.
 *
 *   pnpm build && node scripts/make-images.mjs
 *
 * The icons are the favicon's Buttonfish on paper: public/icons/icon-192.png,
 * icon-512.png, icon-maskable-512.png (with room round it for the round and
 * squircle masks phones cut) and apple-touch-icon.png. public/social.png is
 * the game itself at 1200 by 630, the size link previews use. Commit the
 * results; the build copies them into dist/.
 */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const PAPER = '#FCFCFA';
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const favicon = await readFile(join(root, 'public/favicon.svg'), 'utf8');
await mkdir(join(root, 'public/icons'), { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.FISHY_CHROMIUM || undefined,
});

/** The fish on paper, `fill` of the square across. */
async function icon(file, size, fill) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const inner = Math.round(size * fill);
  await page.setContent(
    `<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${PAPER}">` +
      `<div style="width:${inner}px;height:${inner}px">${favicon.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`,
  );
  await page.screenshot({ path: join(root, 'public/icons', file) });
  await page.close();
}

await icon('icon-192.png', 192, 0.8);
await icon('icon-512.png', 512, 0.8);
await icon('icon-maskable-512.png', 512, 0.6);
await icon('apple-touch-icon.png', 180, 0.72);

// The social picture: the game as a player first sees it, out on the dock.
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
  const file = normalize(join(dist, path === '/' ? 'index.html' : path));
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist');
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port } = server.address();
const context = await browser.newContext({
  viewport: { width: 1200, height: 630 },
  serviceWorkers: 'block',
});
const page = await context.newPage();
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForSelector('#farm[open]');
// Walk down the path to the pier.
await page.click('#path');
await page.waitForSelector('#farm', { state: 'hidden', timeout: 15000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(root, 'public/social.png') });
await browser.close();
server.close();
console.log('Wrote public/icons/*.png and public/social.png');
