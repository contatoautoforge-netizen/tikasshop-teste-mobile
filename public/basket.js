const storageKey = catalog.prefix + '-cart-v1';
const saleVariants = catalog.skus ?? catalog.variants;
const products = saleVariants.map(variant => variant && ({
  name: catalog.title + ' — Cor: ' + variant.name,
  image: variant.images[0], price: catalog.price, was: catalog.was
}));
const couponKey = catalog.prefix + '-product-coupon';

const shippingCouponKey = catalog.prefix + '-shipping-coupon';

function shippingCouponIsActive() {
  return catalog.coupons !== false && sessionStorage.getItem(shippingCouponKey) === shippingCoupon;
}


function couponIsActive() {
  return catalog.coupons !== false && sessionStorage.getItem(couponKey) === productCoupon;
}


function readCartSnapshot() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const items = Object.fromEntries(Object.entries(values).filter(([id, count]) =>
      /^\d+$/.test(id) && products[id] && Number.isSafeInteger(count) && count > 0));
    const landingSkus = {};
    for (const id of Object.keys(items)) {
      const sku = values._landingSkus?.[id];
      if (typeof sku === 'string') landingSkus[id] = sku;
    }
    const cartEvidence = {};
    for (const id of Object.keys(items)) {
      const evidence = values._cartEvidence?.[id];
      if (Array.isArray(evidence?.entries)) cartEvidence[id] = evidence;
    }
    return {items, landingSkus, cartEvidence};
  } catch { return {items:{}, landingSkus:{}, cartEvidence:{}, unavailable:true}; }
}

function readCart() {
  return readCartSnapshot().items;
}

// Keep quantities and their provenance in one localStorage write. Older carts
// contain only numeric keys and readCart deliberately ignores the metadata key.
function cartLandingSkus() {
  return readCartSnapshot().landingSkus;
}

function writeCart(items, landingSkus, evidence = readCartSnapshot().cartEvidence) {
  const kept = Object.fromEntries(Object.keys(items)
    .filter(id => tiktokCatalog.candidate(landingSkus[id]))
    .map(id => [id, landingSkus[id]]));
  const stored = {...items};
  if (Object.keys(kept).length) stored._landingSkus = kept;
  const audit = Object.fromEntries(Object.keys(items).filter(id => evidence[id]).map(id => [id, evidence[id]]));
  if (Object.keys(audit).length) stored._cartEvidence = audit;
  try { localStorage.setItem(storageKey, JSON.stringify(stored)); } catch {
    // If storage is full, keep the existing cart and SKU functionality available.
    delete stored._cartEvidence;
    try { localStorage.setItem(storageKey, JSON.stringify(stored)); } catch {}
  }
}

function linkObservation(link, quantity, dispatch, contentId = null) {
  return {...link, pageOrigin:location.origin, pagePath:location.pathname, quantity, dispatch, contentId, at:Date.now()};
}

// Keep a bounded, explicitly counted history for repeated additions of one variant.
function recordCartObservation(id, observation) {
  const {items, landingSkus, cartEvidence} = readCartSnapshot();
  if (!items[id]) return;
  const prior = cartEvidence[id] || {entries:[], omitted:0};
  const entries = [...prior.entries, observation];
  cartEvidence[id] = {entries:entries.slice(-8), omitted:(prior.omitted || 0) + Math.max(entries.length - 8, 0)};
  writeCart(items, landingSkus, cartEvidence);
}
