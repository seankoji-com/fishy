/*
 * Google Analytics 4, for page views only. The game reports no events of its
 * own and works the same when Google is blocked or the player is offline.
 */

/** Public: every visitor's browser sees it. */
export const MEASUREMENT_ID = 'G-CPGFRHX5XH';

/** The only site that reports. Previews, local builds and tests send nothing. */
const HOSTNAME = 'fishy.seankoji.com';

export interface AnalyticsHost {
  location: { hostname: string };
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
}

export interface AnalyticsDocument {
  createElement(tag: 'script'): { async: boolean; src: string };
  head: { append(node: never): void };
}

/** Queue the page view and add Google's tag, once, on the live site. */
export function startAnalytics(host: AnalyticsHost, doc: AnalyticsDocument): void {
  if (host.location.hostname !== HOSTNAME || host.gtag) return;
  try {
    const layer = (host.dataLayer ??= []);
    host.gtag = function gtag() {
      // gtag.js only reads an `arguments` object. It silently skips an array,
      // so a rest parameter here would send nothing.
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    // Before anything is sent: no Google signals and no ad personalisation.
    host.gtag('set', {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    host.gtag('js', new Date());
    host.gtag('config', MEASUREMENT_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = doc.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    doc.head.append(script as never);
  } catch {
    // Analytics must never break the game.
  }
}
