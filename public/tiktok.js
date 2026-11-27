// TikTok's browser queue accepts events before the asynchronous SDK is ready.
(function (w, d, name) {
  if (w.location.hostname !== 'ofertashop-kitmalas.vercel.app') return;
  w.TiktokAnalyticsObject = name;
  const queue = w[name] = w[name] || [];
  queue.methods = ['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie','holdConsent','revokeConsent','grantConsent'];
  queue.setAndDefer = function (target, method) {
    target[method] = (...args) => target.push([method, ...args]);
  };
  for (const method of queue.methods) queue.setAndDefer(queue, method);
  queue.instance = function (id) {
    const instance = queue._i[id] || [];
    for (const method of queue.methods) queue.setAndDefer(instance, method);
    return instance;
  };
  queue.load = function (id, options) {
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    queue._i = queue._i || {};
    queue._i[id] = [];
    queue._i[id]._u = url;
    queue._t = queue._t || {};
    queue._t[id] = Date.now();
    queue._o = queue._o || {};
    queue._o[id] = options || {};
    const script = d.createElement('script');
    script.async = true;
    script.src = url + '?sdkid=' + id + '&lib=' + name;
    d.head.append(script);
  };
  // UTMify initializes the linked Ads pixel and sends PageView and ViewContent.
  w.tikTokPixelId = '6b09f7f2627f2f01bb1191c2';
  const managed = d.createElement('script');
  managed.async = true;
  managed.defer = true;
  managed.src = 'https://cdn.utmify.com.br/scripts/pixel/pixel-tiktok.js';
  d.head.append(managed);
})(window, document, 'ttq');
