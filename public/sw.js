/* Folio service worker: shows Web Push reminders and keeps the home-screen badge in step. No offline cache. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Folio', body: e.data?.text() || '' }; }
  const badge = Number.isInteger(d.badge) && d.badge > 0 ? self.navigator.setAppBadge?.(d.badge) : null;
  e.waitUntil(Promise.all([badge, self.registration.showNotification(d.title || 'Folio', { body: d.body || '', tag: d.tag, icon: '/icon-192.png', data: { url: d.url || '/#home' } })]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/#home', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.location.origin));
    return open ? open.navigate(url).then(c => (c || open).focus()) : self.clients.openWindow(url);
  }));
});
