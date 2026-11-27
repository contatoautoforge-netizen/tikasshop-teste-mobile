// TikTok's browser queue accepts events before the asynchronous SDK is ready.
(function (w, d, name) {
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
  queue.load('DBKISUBC77U24SKT8BE0');
  queue.page();
})(window, document, 'ttq');
