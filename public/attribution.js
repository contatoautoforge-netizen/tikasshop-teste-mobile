const adFields = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','src','sck','ttclid'];
function attributionFields(query) {
  const incoming = {};
  for (const key of adFields) {
    const value = query.getAll(key).map(v=>v.trim()).find(v=>v && v !== 'null' && v !== 'undefined');
    if (value) incoming[key] = value.slice(0,512);
  }
  return incoming;
}
function checkoutReferrer() {
  if (!document.referrer || !/\/checkout(?:\.html)?\/?$/.test(location.pathname)) return {};
  const from = new URL(document.referrer);
  const productPath = location.pathname.replace(/\/checkout(?:\.html)?\/?$/, '') || '/';
  if (from.origin !== location.origin || (from.pathname.replace(/\/$/, '') || '/') !== productPath) return {};
  return attributionFields(from.searchParams);
}
function recoverClick(prior, incoming) {
  // A bare click marker can also arrive inside UTMify's utm_content.
  if (!prior.ttclid || (incoming.ttclid && incoming.ttclid !== prior.ttclid)) return incoming;
  const marker = '::' + prior.ttclid + '::';
  if (incoming.ttclid !== prior.ttclid && incoming.utm_content !== marker) return incoming;
  const result = {...prior,...incoming};
  if (incoming.utm_content === marker && prior.utm_content) result.utm_content = prior.utm_content;
  const compatible = adFields.every(key=>{
    const a = prior[key], b = incoming[key];
    if (!a || !b || a === b) return true;
    if (key === 'utm_content' && (a === marker || b === marker || a === b + marker)) return true;
    const suffix = key === 'utm_source' ? 'jLj' : key === 'utm_content' || key === 'utm_term' ? '::' : null;
    return suffix && b.startsWith(a + suffix);
  });
  return compatible ? result : incoming;
}
function adAttribution() {
  let incoming = attributionFields(new URLSearchParams(location.search));
  let previous = {};
  try { previous = JSON.parse(sessionStorage.getItem('malas:ad')) || {}; } catch {}
  const from = checkoutReferrer();
  // The referring product URL is evidence for this checkout. Storage alone
  // can fill a partially tagged URL only when its click ID is the same.
  const incomingKeys = Object.keys(incoming);
  // Also accept an exact subset of the immediately referring product URL.
  // Do not apply this rule to storage: an older visit can share a source.
  const fromSamePage = incomingKeys.every(key=>from[key] === incoming[key]);
  incoming = fromSamePage ? {...from,...incoming} : recoverClick(from,incoming);
  incoming = recoverClick(previous,incoming);
  // Keep the UTMify click-ID format even on direct checkout visits or a blocked CDN.
  if (incoming.ttclid && !(incoming.utm_content || '').includes('::')) {
    incoming.utm_content = [incoming.utm_content || '',incoming.ttclid,''].join('::');
  }
  try {
    if (Object.keys(incoming).length) sessionStorage.setItem('malas:ad',JSON.stringify(incoming));
    else return previous;
  } catch {}
  return incoming;
}
const visitAttribution = adAttribution();

function checkoutAttribution(decorated) {
  const result = new URLSearchParams();
  const hasVisit = Object.keys(visitAttribution).length > 0;
  for (const key of adFields) {
    const original = visitAttribution[key];
    const tagged = decorated.get(key);
    // A new ad click may have fewer parameters than the previous campaign.
    // Accept the vendor's lead/click suffix only when it belongs to this visit.
    const suffix = key === 'utm_source' ? 'jLj' : key === 'utm_content' || key === 'utm_term' ? '::' : null;
    const related = !hasVisit || tagged === original || (suffix && tagged?.startsWith((original || '') + suffix));
    const value = related && tagged && tagged !== 'null' && tagged !== 'undefined' ? tagged : original;
    if (value) result.set(key,value);
  }
  return result;
}
