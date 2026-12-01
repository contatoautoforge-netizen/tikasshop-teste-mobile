const couponCardsMarkup = catalog.coupons === false ? '<p class="text-sm text-muted-foreground">Nenhum cupom disponível para esta oferta.</p>' : `<article class="offer-ticket offer-shipping">
      <div class="offer-kind"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h13v12H9m6-9h4l3 4v5h-2M2 9h6m-6 4h4m9 4h1"/><circle cx="7" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/></svg>Envio</div>
      <div class="offer-details"><h3>R$ 5 de desconto</h3><p>em pedidos acima de R$ 12</p></div>

      <button type="button" class="offer-claim" id="offer-shipping" data-action="shipping-coupon" aria-label="Resgatar cupom de envio" aria-pressed="false">Resgatar</button>
    </article>
    <article class="offer-ticket offer-product">
      <div class="offer-kind"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(-45 12 12)"><path d="M2 6h20v4a2 2 0 000 4v4H2v-4a2 2 0 000-4z"/><path stroke-dasharray="2 2" d="M15 6v12"/></g></svg>Produto</div>
      <div class="offer-details"><h3>Desconto de R$ 80</h3><p>nos pedidos acima de R$ 500</p></div>
      <button type="button" class="offer-claim" id="offer-coupon" data-action="coupon" aria-label="Resgatar cupom de produto" aria-pressed="false">Resgatar</button>
    </article>`;
const offerStrip = document.querySelector('#offer-strip');
if (offerStrip) offerStrip.innerHTML = couponCardsMarkup;

document.body.insertAdjacentHTML('beforeend', `<dialog id="coupon-picker" aria-labelledby="picker-heading">
  <div class="picker-sheet">
    <header class="picker-header"><h2 id="picker-heading">Ofertas</h2><button type="button" aria-label="Fechar ofertas" data-action="close-offers" autofocus>×</button></header>
    <div class="picker-tickets"></div>
    <p class="picker-total" hidden aria-live="polite"></p>
  </div>
</dialog>`);
const couponPicker = document.getElementById('coupon-picker');
const pickerTickets = couponPicker.querySelector('.picker-tickets');
pickerTickets.innerHTML = couponCardsMarkup;
for (const button of pickerTickets.querySelectorAll('[id]')) button.removeAttribute('id');

function createCouponLabel() {
  const template = document.createElement('template');
  template.innerHTML = `<button type="button" class="info-coupon" data-action="choose-coupon" aria-haspopup="dialog" aria-controls="coupon-picker"><span><img src="/assets/ticket-C_aRGo7i.png" alt=""><span data-coupon-label>Ofertas</span></span><i class="info-arrow"></i></button>`;
  return template.content.firstElementChild;
}

function renderCouponControls() {
  const active = couponIsActive();
  for (const label of document.querySelectorAll('[data-coupon-label]')) {
    label.textContent = catalog.coupons === false ? 'Ofertas' : active ? 'Cupom resgatado' : 'Desconto de R$ 80';
  }
  for (const button of document.querySelectorAll('.offer-claim')) {
    const shipping = button.dataset.action === 'shipping-coupon';
    const claimed = shipping ? shippingCouponIsActive() : active;
    button.textContent = claimed ? 'Resgatado' : 'Resgatar';
    button.setAttribute('aria-label', (claimed ? 'Cupom resgatado' : 'Resgatar cupom') + (shipping ? ' de envio' : ' de produto'));
    button.setAttribute('aria-pressed', String(claimed));
  }
}

function claimCoupon(action) {
  if (action === 'shipping-coupon') sessionStorage.setItem(shippingCouponKey, shippingCoupon);
  else if (action === 'coupon') sessionStorage.setItem(couponKey, productCoupon);
  renderCouponControls();
}

let beforeCouponOverflow = '';
function setPickerTotal(text) {
  const line = couponPicker.querySelector('.picker-total');
  line.hidden = !text;
  line.textContent = text;
}
function openCouponPicker(totalText = '') {
  setPickerTotal(totalText);
  beforeCouponOverflow = document.body.style.overflow;
  renderCouponControls();
  couponPicker.showModal();
  document.body.style.overflow = 'hidden';
}
couponPicker.addEventListener('close', () => {
  document.body.style.overflow = beforeCouponOverflow;
});
couponPicker.addEventListener('click', event => {
  if (event.target === couponPicker || event.target.closest('[data-action="close-offers"]')) couponPicker.close();
});
