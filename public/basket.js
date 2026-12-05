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
    return {items, landingSkus};
  } catch { return {items:{}, landingSkus:{}}; }
}

function readCart() {
  return readCartSnapshot().items;
}

// Keep quantities and their provenance in one localStorage write. Older carts
// contain only numeric keys and readCart deliberately ignores the metadata key.
function cartLandingSkus() {
  return readCartSnapshot().landingSkus;
}

function writeCart(items, landingSkus) {
  const kept = Object.fromEntries(Object.keys(items)
    .filter(id => tiktokCatalog.candidate(landingSkus[id]))
    .map(id => [id, landingSkus[id]]));
  const stored = Object.keys(kept).length ? {...items, _landingSkus:kept} : items;
  try { localStorage.setItem(storageKey, JSON.stringify(stored)); } catch {}
}
