// These are browser observations. They never supply IDs to payment or tracking.
const sources = new Set(['query','referrer_path','no_sku','invalid_or_conflicting_query','unknown']);
const outcomes = new Set(['sdk_called','sdk_unavailable','sdk_error','direct_checkout']);
const observedSku = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(value) ? value : null;

function origin(value) {
  if (typeof value !== 'string' || value.length > 255) return null;
  try {
    const url = new URL(value);
    return ['http:','https:'].includes(url.protocol) && url.origin === value ? value : null;
  } catch { return null; }
}

function observation(entry, paths) {
  if (!entry || !sources.has(entry.source) || !outcomes.has(entry.dispatch) ||
      !Number.isSafeInteger(entry.at) || entry.at < 0 || entry.at > 8640000000000000 ||
      !Number.isSafeInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 99999) return null;
  return {at:entry.at, quantity:entry.quantity, source:entry.source,
    pageOrigin:origin(entry.pageOrigin), pagePath:paths.has(entry.pagePath) ? entry.pagePath : null,
    querySku:observedSku(entry.querySku), referrerSku:observedSku(entry.referrerSku),
    referrerOrigin:origin(entry.referrerOrigin), dispatch:entry.dispatch,
    addToCartContentId:entry.dispatch==='direct_checkout' ? null : observedSku(entry.contentId)};
}

export function recordCartEvidence(order, evidence, route, trackingProducts) {
  const root=route==='/' ? '' : route;
  const paths=new Set([route, root+'/', root+'/index.html', root+'/checkout', root+'/checkout.html', root+'/checkout/']);
  for (const [index,line] of order.tiktokCatalog.lines.entries()) {
    const source=evidence?.[line.lineId];
    const entries=Array.isArray(source?.entries) ? source.entries.slice(-8) : [];
    const omitted=Number.isSafeInteger(source?.omitted) && source.omitted>=0 ? source.omitted : 0;
    line.cartEvidence={entries:entries.map(entry=>observation(entry,paths)).filter(Boolean),omitted};
    line.purchaseProductId=trackingProducts[index].id;
  }
}
