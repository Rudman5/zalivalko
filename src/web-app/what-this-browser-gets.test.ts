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

function report(overrides: Partial<BrowserReport>): BrowserReport {
  return { userAgent: IPHONE_SAFARI, maxTouchPoints: 5, standalone: false, webPush: true, ...overrides };
}

describe('what this browser gets', () => {
  it('shows iPhone Safari, outside the Home Screen, the install guide', () => {
    expect(whatThisBrowserGets(report({ standalone: false, webPush: false }))).toBe('install guide');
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
