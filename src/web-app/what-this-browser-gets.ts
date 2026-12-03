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
 * - `open in Safari`: any other browser on an iPhone or iPad (Chrome, Firefox, Edge) or an app's
 *   in-app browser (Instagram, Facebook). Only Safari can add to the Home Screen, so it only
 *   asks for the page to be opened there.
 * - `reminders`: normal use, with Reminders (the Home Screen app on iOS 16.4 or later).
 * - `reminders need iOS update`: normal use, with a note that Reminders need iOS 16.4 or later.
 * - `no reminders`: normal use without Reminders (desktop browsers and Android browsers, whose
 *   Members use the native app).
 */
export type BrowserOffer = 'install guide' | 'open in Safari' | 'reminders' | 'reminders need iOS update' | 'no reminders';

export function whatThisBrowserGets(report: BrowserReport): BrowserOffer {
  if (!isIPhoneOrIPad(report)) return 'no reminders';
  if (!report.standalone) return isSafari(report.userAgent) ? 'install guide' : 'open in Safari';
  return report.webPush ? 'reminders' : 'reminders need iOS update';
}

/**
 * Safari itself, on an iPhone or iPad. Every iOS browser is WebKit, so the others are told apart
 * by their own tokens (CriOS, FxiOS, EdgiOS, ...). In-app browsers carry their app's tokens, or
 * lack Safari's `Version/… Safari/…` altogether.
 */
function isSafari(userAgent: string): boolean {
  if (/\b(CriOS|FxiOS|EdgiOS|OPiOS|OPT|YaBrowser|DuckDuckGo|GSA|FBAN|FBAV|Instagram|Line|Twitter|Snapchat|LinkedInApp|Pinterest|WhatsApp)\b/.test(userAgent)) {
    return false;
  }
  return /\bVersion\/[\d.]+\b/.test(userAgent) && /\bSafari\/[\d.]+/.test(userAgent);
}

function isIPhoneOrIPad({ userAgent, maxTouchPoints }: BrowserReport): boolean {
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent)) return true;
  // No Mac has a touch screen, so a "Mac" with touch is an iPad.
  return /\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1;
}
