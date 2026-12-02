import type * as Native from './this-device';
import { whatThisBrowserGets } from './what-this-browser-gets';

// What this browser gets, from what it reports about itself. It can't change while the page is
// open: adding to the Home Screen opens a separate app.
function standalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches;
}

export const thisDeviceGets: typeof Native.thisDeviceGets =
  typeof navigator === 'undefined'
    ? 'no reminders'
    : whatThisBrowserGets({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
        standalone: standalone(),
        webPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
      });
