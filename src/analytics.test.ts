import { describe, expect, it, vi } from 'vitest';
import worker from '../sw/service-worker.js?raw';
import { MEASUREMENT_ID, startAnalytics, type AnalyticsHost } from './analytics';

function fakePage(hostname: string) {
  const host: AnalyticsHost = { location: { hostname } };
  const scripts: { async: boolean; src: string }[] = [];
  const doc = {
    createElement: () => ({ async: false, src: '' }),
    head: { append: (node: { async: boolean; src: string }) => void scripts.push(node) },
  };
  return { host, doc, scripts };
}

describe('analytics', () => {
  it('queues arguments objects, which gtag.js reads, and adds the tag', () => {
    const { host, doc, scripts } = fakePage('fishy.seankoji.com');
    startAnalytics(host, doc);
    const layer = host.dataLayer as IArguments[];
    expect(layer.map((entry) => Object.prototype.toString.call(entry))).toEqual([
      '[object Arguments]',
      '[object Arguments]',
      '[object Arguments]',
    ]);
    const off = { allow_google_signals: false, allow_ad_personalization_signals: false };
    expect(Array.from(layer[0]!)).toEqual(['set', off]);
    expect(Array.from(layer[1]!)).toEqual(['js', expect.any(Date)]);
    expect(Array.from(layer[2]!)).toEqual(['config', MEASUREMENT_ID, off]);
    expect(scripts).toEqual([
      { async: true, src: `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}` },
    ]);
  });

  it('reports to the GA4 property for this site', () => {
    expect(MEASUREMENT_ID).toBe('G-CPGFRHX5XH');
  });

  it('adds the tag only once', () => {
    const { host, doc, scripts } = fakePage('fishy.seankoji.com');
    startAnalytics(host, doc);
    startAnalytics(host, doc);
    expect(scripts).toHaveLength(1);
    expect(host.dataLayer).toHaveLength(3);
  });

  it.each(['localhost', '127.0.0.1', 'preview.fishy.seankoji.com', 'fishy.seankoji.com.evil.test'])(
    'loads nothing on %s',
    (hostname) => {
      const { host, doc, scripts } = fakePage(hostname);
      startAnalytics(host, doc);
      expect(scripts).toEqual([]);
      expect(host.dataLayer).toBeUndefined();
      expect(host.gtag).toBeUndefined();
    },
  );

  it('does not throw when the tag cannot be added', () => {
    const { host, doc } = fakePage('fishy.seankoji.com');
    doc.head.append = () => {
      throw new Error('blocked');
    };
    expect(() => startAnalytics(host, doc)).not.toThrow();
  });
});

describe('service worker', () => {
  it('leaves Google requests to the browser', () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const self = {
      location: { origin: 'https://fishy.seankoji.com' },
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener;
      },
    };
    new Function('self', worker)(self);
    for (const url of [
      `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`,
      'https://www.google-analytics.com/g/collect?v=2',
      'https://www.google.com/g/collect?v=2',
    ]) {
      const respondWith = vi.fn();
      for (const method of ['GET', 'POST']) {
        listeners.fetch!({ request: { method, mode: 'no-cors', url }, respondWith });
      }
      expect(respondWith).not.toHaveBeenCalled();
    }
    // The handler is live: it does answer for the game's own files.
    vi.stubGlobal('caches', { match: () => Promise.resolve(new Response()) });
    const respondWith = vi.fn();
    const url = `${self.location.origin}/favicon.svg`;
    listeners.fetch!({ request: { method: 'GET', mode: 'no-cors', url }, respondWith });
    expect(respondWith).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
