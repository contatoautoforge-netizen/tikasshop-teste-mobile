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


function readCart() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(Object.entries(values).filter(([id, count]) =>
      /^\d+$/.test(id) && products[id] && Number.isSafeInteger(count) && count > 0));
  } catch { return {}; }
}
