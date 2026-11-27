const storageKey = 'canada-cart-v1';
const products = catalog.variants.map(variant => ({
  name: catalog.title + ' — Cor: ' + variant.name,
  image: variant.images[0], price: catalog.price, was: catalog.was
}));
const couponKey = 'canada-product-coupon';

const shippingCouponKey = 'canada-shipping-coupon';

function shippingCouponIsActive() {
  return sessionStorage.getItem(shippingCouponKey) === shippingCoupon;
}


function couponIsActive() {
  return sessionStorage.getItem(couponKey) === productCoupon;
}


function readCart() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(Object.entries(values).filter(([id, count]) =>
      /^\d+$/.test(id) && Number(id) < products.length && Number.isSafeInteger(count) && count > 0));
  } catch { return {}; }
}
