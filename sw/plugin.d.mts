import type { Plugin } from 'vite';

/** Writes the service worker, with the list of files to cache, to dist/sw.js. */
export function serviceWorker(): Plugin;
