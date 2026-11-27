const storageKey = 'canada-cart-v1';
const products = catalog.variants.map(variant => ({
  name: catalog.title + ' — Cor: ' + variant.name,
  image: variant.images[0], price: catalog.price, was: catalog.was
}));
const productCoupon = 'MALAS80';
const couponKey = 'canada-product-coupon';

const shippingCoupon = 'ENVIO5';
const shippingCouponKey = 'canada-shipping-coupon';

function shippingCouponIsActive() {
  return sessionStorage.getItem(shippingCouponKey) === shippingCoupon;
}

function shippingCouponDiscount(subtotal, fee, active) {
  return active && subtotal > 1200 ? Math.min(500, fee) : 0;
}

function couponIsActive() {
  return sessionStorage.getItem(couponKey) === productCoupon;
}

function couponDiscount(subtotalCents, active) {
  return active && subtotalCents > 50000 ? 8000 : 0;
}

function readCart() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(Object.entries(values).filter(([id, count]) =>
      /^\d+$/.test(id) && Number(id) < products.length && Number.isSafeInteger(count) && count > 0));
  } catch { return {}; }
}
