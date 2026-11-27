const adFields = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','src','sck','ttclid'];
function adAttribution() {
  const query = new URLSearchParams(location.search);
  const incoming = {};
  for (const key of adFields) {
    const value = query.get(key)?.trim().slice(0,512);
    if (value) incoming[key] = value;
  }
  // Keep the UTMify click-ID format even on direct checkout visits or a blocked CDN.
  if (incoming.ttclid && !(incoming.utm_content || '').includes('::')) {
    incoming.utm_content = [incoming.utm_content || '',incoming.ttclid,''].join('::');
  }
  try {
    if (Object.keys(incoming).length) sessionStorage.setItem('malas:ad',JSON.stringify(incoming));
    else return JSON.parse(sessionStorage.getItem('malas:ad')) || {};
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
