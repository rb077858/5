// Service worker: shows every push notification itself, whether or not the site is open.
// (The Firebase SDK is not loaded here on purpose: it hides notifications while any page of the
// site is visible, which swallowed admin messages sent from the admin page on the same phone.)
// The admin page uses this registration's push subscription for its own FCM token (alerts to the admin).

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = { data: { title: e.data && e.data.text() } }; }
  // the sender puts the content in `data`; older messages may still carry `notification`
  const d = { ...(p.notification || {}), ...(p.data || {}) };
  const icon = d.icon || new URL('icon-192.png', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || 'ניהול המחזור', {
    body: d.body || '',
    icon, badge: d.badge || icon,
    tag: d.tag || undefined,
    renotify: !!d.tag,
    lang: 'he', dir: 'rtl',
    data: { url: d.link || d.url || self.registration.scope },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
