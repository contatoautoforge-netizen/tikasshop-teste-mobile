(() => {
  const endsAt = Date.parse('2026-12-06T00:00:00-03:00');
  const header = document.querySelector('header');
  if (!header || Date.now() >= endsAt) return;
  const banner = document.createElement('div');
  banner.className = 'offer-deadline';
  banner.innerHTML = '<div class="offer-deadline-track"><span class="offer-deadline-item"><span class="bf-badge-label"><img class="bf-shop-badge" src="/assets/tiktok-shop-badge.svg" alt="TikTok Shop"><strong>Black Friday</strong></span> A oferta encerra hoje às 00:00</span></div>';
  const item = banner.querySelector('.offer-deadline-item');
  const copy = item.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  item.after(copy);
  header.after(banner);
  function update() {
    banner.hidden = !(Date.now() < endsAt);
  }
  update();
  if (!banner.hidden) {
    setTimeout(update, Math.max(0, endsAt - Date.now()));
    window.addEventListener('pageshow', update);
    document.addEventListener('visibilitychange', update);
  }
})();
