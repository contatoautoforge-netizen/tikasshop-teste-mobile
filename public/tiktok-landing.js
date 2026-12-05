// The history entry belongs to this tab and this navigation, including reloads.
let landingLinkEvidence;
const tiktokLandingSku = (() => {
  const values = entrySkuValues;
  const previous = history.state?.tikasshopLanding;
  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  if (!values.length && reload && previous?.path === location.pathname) {
    landingLinkEvidence = previous.linkEvidence || {source:'unknown'};
    return tiktokCatalog.candidate(previous.sku);
  }
  landingLinkEvidence = tiktokCatalog.linkEvidence(values, document.referrer);
  const sku = tiktokCatalog.visitCandidate(values, document.referrer);
  try {
    if (sku || previous || landingLinkEvidence.source !== 'no_sku' || landingLinkEvidence.referrerOrigin) history.replaceState({...history.state,
      tikasshopLanding:{path:location.pathname,sku,linkEvidence:landingLinkEvidence}}, '');
  } catch { /* Storage restrictions must not affect the storefront. */ }
  return sku;
})();
