(() => {
  const banner = document.querySelector('.offer-deadline');
  if (!banner) return;
  const endsAt = Date.parse(banner.dataset.endsAt);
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
