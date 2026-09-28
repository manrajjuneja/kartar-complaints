import { api } from './api';
import { platformLabel, supportsPush, urlBase64ToUint8Array } from './platform';

/**
 * Set when somebody taps "Turn off on this device".
 *
 * Turning notifications off leaves the browser permission granted, which is
 * indistinguishable from having signed out. Without this flag the automatic
 * re-registration below would switch notifications straight back on.
 */
const OPTED_OUT_KEY = 'kartar_push_opted_out';

function optedOut(): boolean {
  try {
    return localStorage.getItem(OPTED_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPushOptedOut(value: boolean) {
  try {
    if (value) localStorage.setItem(OPTED_OUT_KEY, '1');
    else localStorage.removeItem(OPTED_OUT_KEY);
  } catch {
    /* private browsing with storage disabled */
  }
}

/**
 * Creates this device's push subscription if it does not have one, and tells
 * the server about it. Assumes permission has already been granted.
 */
export async function ensurePushRegistered(publicKey: string): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }

  await api.pushSubscribe(subscription.toJSON(), platformLabel());
}

/**
 * Re-registers this device after signing in, but only if the person already
 * allowed notifications at some point.
 *
 * Signing out deletes the subscription on purpose, so a shared phone stops
 * delivering the previous person's tasks. The browser's permission grant
 * outlives that, though, so when somebody signs back in on their own phone we
 * can restore their notifications without asking a second time.
 *
 * Silent by design: this runs in the background after login, and a device that
 * cannot subscribe is not a reason to interrupt anybody. The Account screen
 * still reports the real state and offers the button.
 */
export async function registerPushIfPermitted(): Promise<boolean> {
  try {
    if (!supportsPush()) return false;
    if (Notification.permission !== 'granted') return false;
    if (optedOut()) return false;

    const { publicKey, enabled } = await api.pushPublicKey();
    if (!enabled || !publicKey) return false;

    await ensurePushRegistered(publicKey);
    return true;
  } catch {
    return false;
  }
}
