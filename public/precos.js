const productCoupon = 'MALAS80';

const shippingCoupon = 'ENVIO5';

function couponDiscount(subtotalCents, active) {
  return active && subtotalCents > 50000 ? 8000 : 0;
}

function shippingCouponDiscount(subtotal, fee, active) {
  return active && subtotal > 1200 ? Math.min(500, fee) : 0;
}

if (typeof module !== 'undefined') module.exports = {productCoupon,shippingCoupon,couponDiscount,shippingCouponDiscount};
