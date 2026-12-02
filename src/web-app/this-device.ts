import type { BrowserOffer } from './what-this-browser-gets';

// What this device gets. The native app always gets Reminders; the website asks
// whatThisBrowserGets (this-device.web.ts).
export const thisDeviceGets: BrowserOffer = 'reminders';
