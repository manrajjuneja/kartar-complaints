/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

/**
 * The service worker.
 *
 * Two jobs: keep the app shell available so it opens instantly (and still
 * opens on a weak factory connection), and receive push notifications. The
 * second one is the reason this file is hand-written instead of generated -
 * Workbox's generateSW strategy cannot add a `push` handler.
 */

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Serve index.html for navigations so deep links like /complaints/42 work when the
// app is opened from a notification while offline. API calls are excluded:
// they must always hit the network.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//],
  })
);

self.addEventListener('install', () => {
  // A new version should take over straight away rather than waiting for every
  // tab to close, otherwise phones can sit on an old build for weeks.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  taskId?: number;
  type?: string;
}

function readPayload(event: PushEvent): PushPayload {
  if (!event.data) return {};
  try {
    return event.data.json() as PushPayload;
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  const title = payload.title || 'Kartar Complaints';
  const url = payload.url || '/';

  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || 'You have an update in Kartar Complaints.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      // Grouping by task means a second update about the same task replaces
      // the first instead of stacking up on the lock screen.
      tag: payload.taskId ? `task-${payload.taskId}` : payload.type || 'general',
      renotify: true,
      requireInteraction: false,
      data: { url, taskId: payload.taskId ?? null, type: payload.type ?? null },
      // iOS ignores actions, so the app never relies on them: everything can
      // also be done after tapping through to the task.
      actions: [{ action: 'open', title: 'Open task' }],
    } as NotificationOptions)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = (event.notification.data || {}) as { url?: string };
  const targetUrl = new URL(data.url || '/', self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      // Reuse an open window if there is one: on a phone, opening a second
      // copy of the app is jarring and loses whatever was on screen.
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'NAVIGATE', url: data.url || '/' });
          return;
        }
      }

      await self.clients.openWindow(targetUrl);
    })()
  );
});

// Lets the page ask a waiting worker to activate after an update is offered.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
