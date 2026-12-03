import { describe, expect, it } from 'vitest';

import { whatThisBrowserGets, type BrowserReport } from './what-this-browser-gets';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const DESKTOP_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

// Other browsers and in-app browsers on an iPhone: none of them can add to the Home Screen.
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const IPHONE_FIREFOX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15';
const IPHONE_EDGE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/131.0.2903.68 Mobile/15E148 Safari/605.1.15';
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 17_5; en_GB; en; scale=3.00; 1179x2556; 659385614)';
const IPHONE_FACEBOOK =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.47.106;FBBV/663023404;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/en_GB;FBOP/5]';

function report(overrides: Partial<BrowserReport>): BrowserReport {
  return { userAgent: IPHONE_SAFARI, maxTouchPoints: 5, standalone: false, webPush: true, ...overrides };
}

describe('what this browser gets', () => {
  it('shows iPhone Safari, outside the Home Screen, the install guide', () => {
    expect(whatThisBrowserGets(report({ standalone: false, webPush: false }))).toBe('install guide');
  });

  it('asks other iPhone browsers and in-app browsers to open the page in Safari', () => {
    for (const userAgent of [IPHONE_CHROME, IPHONE_FIREFOX, IPHONE_EDGE, IPHONE_INSTAGRAM, IPHONE_FACEBOOK]) {
      expect(whatThisBrowserGets(report({ userAgent })), userAgent).toBe('open in Safari');
    }
  });

  it('gives the iPhone Home Screen app with web push Reminders', () => {
    expect(whatThisBrowserGets(report({ standalone: true, webPush: true }))).toBe('reminders');
  });

  it('tells the iPhone Home Screen app without web push (before iOS 16.4) that Reminders need an update', () => {
    expect(whatThisBrowserGets(report({ standalone: true, webPush: false }))).toBe('reminders need iOS update');
  });

  it('treats an iPad reporting itself as a Mac, with touch, as an iPad', () => {
    const ipad = { userAgent: IPAD_AS_MAC, maxTouchPoints: 5 };
    expect(whatThisBrowserGets(report({ ...ipad, standalone: false }))).toBe('install guide');
    expect(whatThisBrowserGets(report({ ...ipad, standalone: true, webPush: true }))).toBe('reminders');
  });

  it('gives Safari on a Mac, without touch, normal use without Reminders', () => {
    expect(whatThisBrowserGets(report({ userAgent: IPAD_AS_MAC, maxTouchPoints: 0 }))).toBe('no reminders');
  });

  it('gives desktop Chrome normal use without Reminders, even with web push', () => {
    expect(whatThisBrowserGets(report({ userAgent: DESKTOP_CHROME, maxTouchPoints: 0 }))).toBe('no reminders');
  });

  it('gives Android Chrome normal use without Reminders, installed or not', () => {
    expect(whatThisBrowserGets(report({ userAgent: ANDROID_CHROME }))).toBe('no reminders');
    expect(whatThisBrowserGets(report({ userAgent: ANDROID_CHROME, standalone: true }))).toBe('no reminders');
  });
});
