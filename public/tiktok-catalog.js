// First value is the independently verified default for direct visits. Additional
// values are campaign SKUs verified for this exact sellable variant in Abo.
const tiktokCatalog = (() => {
  const catalogId = '7714281130576414472';
  const verified = Object.freeze({});

  function candidate(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
      !/[^A-Za-z0-9_.-]/.test(value) ? value : null;
  }

  function resolve(offer, line, incoming, registry = verified) {
    if (!Object.hasOwn(registry, offer) || !Object.hasOwn(registry[offer], line)) return null;
    const skus = registry[offer][line];
    return skus.includes(incoming) ? incoming : skus[0] || null;
  }

  function visitCandidate(values, referrer) {
    let pathSku = null;
    try {
      const url = new URL(referrer);
      if (url.origin === 'https://arvonatalina.com.br') {
        pathSku = /^\/([A-Z0-9]{7})\/?$/.exec(url.pathname)?.[1] || null;
      }
    } catch { /* The browser may omit the referrer. */ }
    if (!values.length) return pathSku;
    const forwarded = values.length === 1 ? candidate(values[0]) : null;
    return pathSku && pathSku !== forwarded ? null : forwarded;
  }

  function orderContents(offer, items, candidates, registry = verified) {
    return items.map(({id}) => {
      const incoming = candidates && typeof candidates === 'object' && !Array.isArray(candidates)
        && Object.hasOwn(candidates,id) ? candidate(candidates[id]) : null;
      const sku = resolve(offer, id, incoming, registry);
      return {lineId:id, ...(incoming ? {landingSku:incoming} : {}),
        ...(sku ? {contentId:sku} : {status:'unmapped'})};
    });
  }

  return {catalogId, candidate, visitCandidate, resolve, orderContents};
})();

if (typeof module !== 'undefined') module.exports = tiktokCatalog;
