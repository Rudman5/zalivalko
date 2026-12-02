// What the website offers the browser it runs in (ADR 0003). Pure: the browser's own report
// comes in, so it is tested without one.

/** What a browser reports about itself. */
export type BrowserReport = {
  /** navigator.userAgent */
  userAgent: string;
  /** navigator.maxTouchPoints: iPadOS Safari reports itself as a Mac, but with touch. */
  maxTouchPoints: number;
  /** Opened from the Home Screen (or installed), without the browser's address bar. */
  standalone: boolean;
  /** The browser has the Push API, which iOS gives Home Screen apps from 16.4. */
  webPush: boolean;
};

/**
 * - `install guide`: iPhone or iPad Safari outside the Home Screen. It would never get Reminders,
 *   and its sign-in doesn't carry over to the Home Screen, so it only shows how to add Zalivalko.
 * - `reminders`: normal use, with Reminders (the Home Screen app on iOS 16.4 or later).
 * - `reminders need iOS update`: normal use, with a note that Reminders need iOS 16.4 or later.
 * - `no reminders`: normal use without Reminders (desktop browsers and Android browsers, whose
 *   Members use the native app).
 */
export type BrowserOffer = 'install guide' | 'reminders' | 'reminders need iOS update' | 'no reminders';

export function whatThisBrowserGets(report: BrowserReport): BrowserOffer {
  if (!isIPhoneOrIPad(report)) return 'no reminders';
  if (!report.standalone) return 'install guide';
  return report.webPush ? 'reminders' : 'reminders need iOS update';
}

function isIPhoneOrIPad({ userAgent, maxTouchPoints }: BrowserReport): boolean {
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent)) return true;
  // No Mac has a touch screen, so a "Mac" with touch is an iPad.
  return /\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1;
}
