import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import {
  detectPushBlocker,
  isStandalone,
  supportsPush,
  type PushBlocker,
} from '../services/platform';
import {
  ensurePushRegistered,
  registerPushIfPermitted,
  setPushOptedOut,
} from '../services/pushRegistration';

export interface PushState {
  loading: boolean;
  busy: boolean;
  blocker: PushBlocker;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  deviceCount: number;
  serverConfigured: boolean;
  whatsappFallback: boolean;
  error: string | null;
}

/**
 * Owns the "can this phone receive notifications, and is it set up?" question.
 *
 * Permission is never requested on load. Browsers reject prompts that are not
 * tied to a tap, and on iOS an unprompted request is silently ignored, so
 * `enable()` must be called from a real button press.
 */
export function usePush() {
  const [state, setState] = useState<PushState>({
    loading: true,
    busy: false,
    blocker: 'NONE',
    permission: supportsPush() ? Notification.permission : 'unsupported',
    subscribed: false,
    deviceCount: 0,
    serverConfigured: false,
    whatsappFallback: false,
    error: null,
  });

  const refresh = useCallback(async () => {
    try {
      let subscribed = false;
      if (supportsPush()) {
        const registration = await navigator.serviceWorker.getRegistration();
        subscribed = Boolean(await registration?.pushManager.getSubscription());

        // Signing out detaches this device on purpose. The permission grant
        // survives, so restore the subscription rather than asking again.
        if (!subscribed && Notification.permission === 'granted') {
          subscribed = await registerPushIfPermitted();
        }
      }

      // Read after any re-registration, so the device count is not stale.
      const status = await api.pushStatus();

      setState((previous) => ({
        ...previous,
        loading: false,
        subscribed,
        deviceCount: status.deviceCount,
        serverConfigured: status.serverConfigured,
        whatsappFallback: status.whatsappFallback,
        permission: supportsPush() ? Notification.permission : 'unsupported',
        blocker: detectPushBlocker(status.serverConfigured),
      }));
    } catch {
      setState((previous) => ({ ...previous, loading: false }));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = useCallback(async (): Promise<boolean> => {
    setState((previous) => ({ ...previous, busy: true, error: null }));

    try {
      const blocker = detectPushBlocker(true);
      if (blocker === 'IOS_NEEDS_INSTALL') {
        setState((previous) => ({
          ...previous,
          busy: false,
          blocker,
          error: 'Add the app to your Home Screen first, then open it from there.',
        }));
        return false;
      }
      if (blocker === 'UNSUPPORTED') {
        setState((previous) => ({
          ...previous,
          busy: false,
          blocker,
          error: 'This browser cannot show notifications. Try Chrome or Safari.',
        }));
        return false;
      }

      const { publicKey, enabled } = await api.pushPublicKey();
      if (!enabled || !publicKey) {
        setState((previous) => ({
          ...previous,
          busy: false,
          blocker: 'SERVER_NOT_CONFIGURED',
          error: 'Notifications are not set up on the server yet. Ask your administrator.',
        }));
        return false;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState((previous) => ({
          ...previous,
          busy: false,
          permission,
          blocker: permission === 'denied' ? 'PERMISSION_DENIED' : previous.blocker,
          error:
            permission === 'denied'
              ? 'Notifications are blocked. Turn them on for this app in your phone settings.'
              : 'Notifications were not allowed.',
        }));
        return false;
      }

      setPushOptedOut(false);
      await ensurePushRegistered(publicKey);
      await refresh();
      setState((previous) => ({ ...previous, busy: false, subscribed: true, error: null }));
      return true;
    } catch (error) {
      setState((previous) => ({
        ...previous,
        busy: false,
        error: error instanceof Error ? error.message : 'Could not turn on notifications.',
      }));
      return false;
    }
  }, [refresh]);

  const disable = useCallback(async () => {
    setState((previous) => ({ ...previous, busy: true }));
    setPushOptedOut(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api.pushUnsubscribe(subscription.endpoint);
        await subscription.unsubscribe();
      }
      await refresh();
    } finally {
      setState((previous) => ({ ...previous, busy: false, subscribed: false }));
    }
  }, [refresh]);

  const sendTest = useCallback(async () => {
    setState((previous) => ({ ...previous, busy: true, error: null }));
    try {
      await api.pushTest();
      return true;
    } catch (error) {
      setState((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : 'Test notification failed.',
      }));
      return false;
    } finally {
      setState((previous) => ({ ...previous, busy: false }));
    }
  }, []);

  return { ...state, installed: isStandalone(), refresh, enable, disable, sendTest };
}
