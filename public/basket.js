const storageKey = 'bloom-cart-v1';
const products = [
  ...catalog.variants.map(variant => ({
    name: catalog.title + ' — Cor: ' + variant.name,
    image: variant.images[0], price: catalog.price, was: catalog.was
  })),
  ...catalog.related,
  {name:'Kit 4 Almofadas Tecido Bouclé 45x45cm', image:'assets/kit4-almofadas-1-opt.webp', price:29.90, was:299},
  {name:'[Combo⚡] Chaise / Apoio de pé Bloom Bouclé', image:'assets/chaise-cinza-1-opt.webp', price:59.90, was:489},
  {name:'Blindagem Impermeabilizante (protege o tecido)', image:'assets/blindagem-1-opt.webp', price:24.90, was:199}
];

const productCoupon = 'SOFA25';
const couponKey = 'bloom-product-coupon';

function couponIsActive() {
  return sessionStorage.getItem(couponKey) === productCoupon;
}

function couponDiscount(subtotalCents, active) {
  return active && subtotalCents > 8000 ? Math.min(1500, Math.round(subtotalCents / 4)) : 0;
}

function readCart() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(Object.entries(values).filter(([id, count]) =>
      /^\d+$/.test(id) && Number(id) < products.length && Number.isSafeInteger(count) && count > 0));
  } catch { return {}; }
}
