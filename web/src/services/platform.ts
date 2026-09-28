/**
 * Which phone is this, and is the app installed?
 *
 * This matters more than usual here: on iPhone the Push API simply does not
 * exist until the user has added the app to their Home Screen and opened it
 * from that icon. Detecting that is the difference between showing a useful
 * instruction and showing a button that can never work.
 */

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS 13+ reports itself as a Mac, so the touch check catches it.
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

/** True when running as an installed app rather than inside a browser tab. */
export function isStandalone(): boolean {
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone;
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone === true;
}

export function isSafari(): boolean {
  const ua = navigator.userAgent;
  return /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/.test(ua);
}

export function platformLabel(): string {
  if (isIOS()) return isStandalone() ? 'iPhone (installed)' : 'iPhone (browser)';
  if (isAndroid()) return isStandalone() ? 'Android (installed)' : 'Android (browser)';
  return isStandalone() ? 'Desktop (installed)' : 'Desktop browser';
}

export function supportsPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export type PushBlocker =
  | 'NONE'
  | 'IOS_NEEDS_INSTALL'
  | 'UNSUPPORTED'
  | 'PERMISSION_DENIED'
  | 'SERVER_NOT_CONFIGURED';

/**
 * Why can this person not receive push notifications right now? Returned as a
 * code so the UI can show specific, actionable wording instead of a generic
 * "notifications unavailable".
 */
export function detectPushBlocker(serverConfigured: boolean): PushBlocker {
  if (!serverConfigured) return 'SERVER_NOT_CONFIGURED';
  if (isIOS() && !isStandalone()) return 'IOS_NEEDS_INSTALL';
  if (!supportsPush()) return 'UNSUPPORTED';
  if (Notification.permission === 'denied') return 'PERMISSION_DENIED';
  return 'NONE';
}

/** Converts the VAPID public key into the format PushManager expects. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}
