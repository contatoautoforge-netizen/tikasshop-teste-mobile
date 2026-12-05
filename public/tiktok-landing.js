// The history entry belongs to this tab and this navigation, including reloads.
const tiktokLandingSku = (() => {
  const values = entrySkuValues;
  const previous = history.state?.tikasshopLanding;
  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  if (!values.length && reload && previous?.path === location.pathname) {
    return tiktokCatalog.candidate(previous.sku);
  }
  const sku = tiktokCatalog.visitCandidate(values, document.referrer);
  try {
    if (sku || previous) history.replaceState({...history.state,
      tikasshopLanding:{path:location.pathname,sku}}, '');
  } catch { /* Storage restrictions must not affect the storefront. */ }
  return sku;
})();
