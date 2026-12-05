const one = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const overlay = one('#overlay');
const gallery = one('#gallery');
const slide = gallery.firstElementChild.cloneNode(true);
const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const sectionIds = ['ofertas', 'videos', 'opinioes', 'descricao', 'recomendacoes'];
let selectedColor = catalog.skus ? 0 : null;
let selectedSize = null;
function selectedItem() {
  if (!catalog.skus) return selectedColor;
  return catalog.variants[selectedColor]?.skuBySize[selectedSize] ?? null;
}
function selectedLandingSku() {
  if (catalog.skus && catalog.variants[selectedColor]?.model !== catalog.variants[0].model) return null;
  return tiktokLandingSku;
}
let quantity = 1;
let lastFocus;
let toastTimer;

let cart = readCart();
function trackProducts(eventName, contents, valueCents) {
  try {
    const pixel = window.ttq;
    if (!pixel) return 'sdk_unavailable';
    pixel.track(eventName, {content_type:'product', contents, currency:'BRL', value:valueCents / 100});
    return 'sdk_called';
  } catch { return 'sdk_error'; }
}
function trackingItem(id, count) {
  return {content_id:catalog.prefix + '-' + id, content_name:products[id].name, quantity:count, price:catalog.price};
}
function renderCoupon() {
  const active = couponIsActive();
  const base = Math.round(catalog.price * 100);
  const discount = couponDiscount(base, active);
  const price = (base - discount) / 100;
  one('#pix-price').textContent = money.format(price);
  one('#purchase-price').textContent = money.format(price) + (discount ? ' com cupom' : '');
  one('#coupon-label').textContent = catalog.coupons === false ? 'Ofertas' : active ? 'Cupom resgatado' : 'Desconto de R$ 80';
  renderCouponControls();
}
renderCoupon();
window.addEventListener('pageshow', renderCoupon);

function updateDeliveryEstimate() {
  one('#delivery-estimate').textContent = deliveryEstimate(standardShipping);
}

updateDeliveryEstimate();
window.addEventListener('pageshow', updateDeliveryEstimate);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateDeliveryEstimate();
});

function element(tag, classes, text) {
  const node = document.createElement(tag);
  node.className = classes;
  if (text !== undefined) node.textContent = text;
  return node;
}

function control(action, classes, text, label) {
  const button = element('button', classes, text);
  button.type = 'button';
  button.dataset.action = action;
  if (label) button.setAttribute('aria-label', label);
  return button;
}

function updateBadge() {
  const link = one('header [data-action="cart"]');
  link.querySelector('span')?.remove();
  const count = Object.values(cart).reduce((sum, amount) => sum + amount, 0);
  if (count) link.append(element('span', 'absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-brand-foreground', count));
}
function changeCart(id, delta, landingSku) {
  if (!products[id]) return;
  const snapshot = readCartSnapshot();
  if (!snapshot.unavailable) cart = snapshot.items;
  const landingSkus = snapshot.landingSkus;
  if (landingSku !== undefined) {
    // A single commercial line may combine two visits. Use the verified
    // variant default if the contributing visits disagree.
    landingSkus[id] = !cart[id] || landingSkus[id] === landingSku ? landingSku : null;
  }
  const count = (cart[id] || 0) + delta;
  if (count > 0) cart[id] = count;
  else delete cart[id];
  writeCart(cart, landingSkus, snapshot.cartEvidence);
  updateBadge();
}

function notify(message, opensCart = false) {
  const notice = one('#notice');
  const box = element('div','fixed bottom-24 left-1/2 z-40 w-full max-w-md -translate-x-1/2 px-4');
  const classes = 'flex w-full items-center gap-2 rounded-xl bg-toast px-4 py-3 text-left text-[13px] font-semibold text-toast-foreground shadow-lg';
  const content = opensCart ? control('cart',classes) : element('div',classes);
  content.append(element('span','min-w-0 flex-1',message));
  if (opensCart) content.append(one('header [data-action="cart"] svg').cloneNode(true));
  box.append(content);
  notice.replaceChildren(box);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => notice.replaceChildren(), 3200);
}

function openDialog(node) {
  if (!overlay.firstChild) lastFocus = document.activeElement;
  overlay.replaceChildren(node);
  document.body.style.overflow = 'hidden';
  const close = all('[data-action="close"]', overlay).at(-1);
  close?.focus({preventScroll:true});
}
function showTemplate(name) {
  const node = one('#template-' + name).content.firstElementChild.cloneNode(true);
  openDialog(node);
  return node;
}
function closeDialog() {
  if (!overlay.firstChild) return;
  overlay.replaceChildren();
  document.body.style.overflow = '';
  lastFocus?.focus({preventScroll:true});
}

function updateColors() {
  const variant = catalog.variants[selectedColor ?? 0];
  for (const button of all('[data-action="color"]')) {
    const active = Number(button.dataset.index) === selectedColor;
    button.setAttribute('aria-pressed', String(active));
    for (const cls of ['border-2','border-brand','text-brand']) button.classList.toggle(cls, active);
    button.classList.toggle('border-border', !active);
    if (overlay.contains(button)) button.classList.toggle('font-bold', active);
  }
  if (one('[data-testid="sheet-add-to-cart"]', overlay)) {
    const preview = one('.selection-heading img', overlay);
    preview.src = variant.images[0];
    preview.alt = catalog.title + ' — ' + variant.name;
    one('[data-selected-label]', overlay).textContent = selectedColor === null ? 'Selecione uma cor' : variant.name;
    if (catalog.skus) {
      one('[data-model]', overlay).value = variant.model;
      one('[data-selected-label]', overlay).textContent = variant.color;
      for (const button of all('[data-colors] button', overlay)) {
        button.hidden = catalog.variants[Number(button.dataset.index)].model !== variant.model;
      }
      for (const button of all('[data-action="size"]', overlay)) {
        const size = Number(button.dataset.index);
        button.disabled = !variant.sizes.includes(size);
        button.setAttribute('aria-pressed', String(size === selectedSize));
      }
    }
    for (const button of all('.selection-actions button', overlay)) button.disabled = selectedItem() === null;
  }
}

function selectColor(index, scrollToGallery, cover = null) {
  if (index !== selectedColor) selectedSize = null;
  selectedColor = index;
  const variant = catalog.variants[index];
  const images = cover ? [cover.src, ...variant.images] : variant.images;
  gallery.replaceChildren(...images.map((src, position) => {
    const button = slide.cloneNode(true);
    button.setAttribute('aria-label', 'Ampliar imagem ' + (position + 1));
    const img = one('img', button);
    img.src = src;
    img.alt = cover && position === 0 ? cover.alt : catalog.title + ' — ' + variant.name;
    img.loading = position ? 'lazy' : 'eager';
    img.fetchPriority = position ? 'auto' : 'high';
    return button;
  }));
  if (catalog.skus) {
    one('.info-title h1').textContent = 'Tênis Olympikus ' + variant.model + ' — ' + variant.color;
  }
  gallery.scrollLeft = 0;
  updateCounter();
  updateColors();
  if (scrollToGallery) gallery.scrollIntoView({behavior:'smooth',block:'start'});
}
function updateCounter() {
  const index = Math.round(gallery.scrollLeft / (gallery.clientWidth || 1));
  gallery.nextElementSibling.textContent = (index + 1) + '/' + gallery.children.length;
}
gallery.addEventListener('scroll', updateCounter, {passive:true});

function setQuantity(value) {
  quantity = Math.min(99999,Math.max(1,value));
  const base = Math.round(catalog.price * 100) * quantity;
  const discount = couponDiscount(base, couponIsActive());
  one('[data-sheet-coupon]',overlay).textContent = catalog.coupons === false ? 'Ofertas' : discount ? 'Cupom aplicado' : 'Desconto de R$ 80';
  one('[data-selection-total]',overlay).textContent = money.format((base - discount) / 100) + (discount ? ' com cupom' : '');
  one('[data-selection-price]',overlay).textContent = money.format((base - discount) / 100);
  one('[data-action="decrease"]',overlay).nextElementSibling.textContent = quantity;
}
function openSelection() {
  showTemplate('selection');
  setQuantity(1);
  updateColors();
}
function enterCheckout(direct) {
  const decorated = new URL(one('#checkout-destination').href);
  const destination = new URL(decorated.pathname, location.href);
  destination.searchParams.set('draft', crypto.randomUUID());
  for (const [key,value] of checkoutAttribution(decorated.searchParams)) destination.searchParams.set(key,value);
  if (direct) {
    destination.searchParams.set('catalog', catalog.id);
    destination.searchParams.set('item', selectedItem());
    destination.searchParams.set('qty', quantity);
  }
  const entries = direct ? [[selectedItem(), quantity]] : Object.entries(cart);
  const landingSkus = direct ? {[selectedItem()]:selectedLandingSku()} : cartLandingSkus();
  try {
    const key = catalog.prefix + '-venda-pix:' + destination.searchParams.get('draft');
    const cartEvidence = direct ? {[selectedItem()]:{entries:[
      linkObservation(landingLinkEvidence, quantity, 'direct_checkout')
    ], omitted:0}} : readCartSnapshot().cartEvidence;
    sessionStorage.setItem(key, JSON.stringify({landingSkus,cartEvidence}));
  } catch {}
  const subtotal = entries.reduce((sum, [, count]) => sum + count * Math.round(catalog.price * 100), 0);
  trackProducts('InitiateCheckout', entries.map(([id,count]) => trackingItem(id,count)), subtotal - couponDiscount(subtotal,couponIsActive()));
  location.assign(destination);
}

function finishSelection(buy) {
  const item = selectedItem();
  if (item === null) return;
  closeDialog();
  if (buy) {
    enterCheckout(true);
    return;
  }
  const landingSku = selectedLandingSku();
  changeCart(item, quantity, landingSku);
  const content = trackingItem(item,quantity);
  const sku = tiktokCatalog.resolve(catalog.id, item, landingSku);
  if (sku) content.content_id = sku;
  const dispatch = trackProducts('AddToCart', [content], quantity * Math.round(catalog.price * 100));
  recordCartObservation(item, linkObservation(landingLinkEvidence, quantity, dispatch, content.content_id));
  notify('Produto adicionado! Clique no carrinho para finalizar sua compra', true);
}

function renderCartDiscounts(summary) {
  const subtotalCents = Number(summary.dataset.subtotal);
  const discount = couponDiscount(subtotalCents, couponIsActive());
  summary.dataset.total = money.format((subtotalCents-discount) / 100);
  summary.replaceChildren();
  if (couponIsActive()) {
    const couponRow = element('div','mt-2 flex justify-between text-sm text-brand');
    couponRow.append(element('span','',discount ? 'Cupom aplicado' : 'Cupom válido acima de R$ 500'),element('span','',discount ? '−'+money.format(discount / 100) : ''));
    const totalRow = element('div','mt-2 flex justify-between font-bold');
    totalRow.append(element('span','','Total dos produtos'),element('strong','',money.format((subtotalCents - discount) / 100)));
    summary.append(couponRow,totalRow);
  }
  if (shippingCouponIsActive()) {
    const rates = shippingMethods.map(method => {
      const fee = method.cents - shippingCouponDiscount(subtotalCents,method.cents,true);
      return method.name + (fee ? ' ' + money.format(fee / 100) : ' grátis');
    });
    summary.append(element('p','mt-2 text-sm font-bold','Frete com cupom'),
      element('p','text-xs text-muted-foreground',rates.join(' · ')));
  }
}

function openCart() {
  one('#notice').replaceChildren();
  const root = one('#template-protection').content.firstElementChild.cloneNode(true);
  root.setAttribute('aria-label','Carrinho');
  const panel = root.lastElementChild;
  panel.className = 'absolute bottom-0 left-1/2 max-h-[80vh] w-full max-w-md -translate-x-1/2 overflow-y-auto rounded-t-2xl bg-background p-4';
  const header = panel.firstElementChild;
  panel.replaceChildren(header);
  const entries = Object.entries(cart);
  one('h2',header).textContent = 'Carrinho (' + entries.reduce((s,[,n])=>s+n,0) + ')';
  if (!entries.length) panel.append(element('p','py-8 text-center text-sm text-muted-foreground','Seu carrinho está vazio'));
  else {
    const list = element('ul','mt-3 space-y-3');
    let subtotalCents = 0;
    for (const [id,count] of entries) {
      const item = products[id];
      subtotalCents += count * Math.round(item.price * 100);
      const row = element('li','flex gap-3');
      row.dataset.id = id;
      const img = element('img','h-20 w-20 shrink-0 rounded-lg object-cover');
      img.src = item.image;
      img.alt = item.name;
      const info = element('div','min-w-0 flex-1');
      const price = element('p','mt-1 text-sm font-bold text-brand',money.format(item.price) + ' ');
      if (item.was) price.append(element('span','text-xs font-normal text-muted-foreground line-through',money.format(item.was)));
      const controls = element('div','mt-1 flex items-center gap-2');
      const circle = 'grid h-6 w-6 place-items-center rounded-full border border-border';
      controls.append(control('cart-less',circle,'−','Diminuir'),element('span','text-sm',count),control('cart-more',circle,'+','Aumentar'),control('remove','ml-auto p-1 text-xs text-muted-foreground','Remover'));
      info.append(element('p','line-clamp-2 text-xs',item.name),price,controls);
      row.append(img,info);
      list.append(row);
    }
    const subtotal = element('div','mt-4 flex items-center justify-between border-t border-border pt-3');
    subtotal.append(element('span','text-sm','Subtotal'),element('strong','text-base font-bold',money.format(subtotalCents / 100)));
    panel.append(list,subtotal);
    const summary = element('div','');
    summary.id = 'cart-discounts';
    summary.dataset.subtotal = subtotalCents;
    panel.append(createCouponLabel(),summary);
    renderCartDiscounts(summary);
    panel.append(control('checkout','mt-3 block w-full rounded-full bg-brand py-3 text-center text-sm font-bold text-brand-foreground','Finalizar compra'));
  }
  openDialog(root);
  renderCouponControls();
}

function openVideo(index) {
  const data = catalog.videos[index];
  const dialog = showTemplate('video');
  const video = one('video', dialog);
  video.src = data.video;
  video.poster = data.thumb;
  video.muted = true;
  video.nextElementSibling.textContent = data.name;
  video.play().catch(() => {});
}

function toggleDescription(button) {
  const box = button.previousElementSibling;
  const expanded = box.firstElementChild.classList.toggle('max-h-44') === false;
  box.firstElementChild.classList.toggle('overflow-hidden',!expanded);
  box.lastElementChild.hidden = expanded;
  button.firstChild.textContent = expanded ? 'Ver menos' : 'Ver mais';
  button.setAttribute('aria-expanded',String(expanded));
  one('svg',button).classList.toggle('rotate-180',expanded);
}
function toggleAccordion(button) {
  const opening = button.getAttribute('aria-expanded') !== 'true';
  for (const item of all('[data-action="accordion"]')) {
    const expanded = item === button && opening;
    item.setAttribute('aria-expanded',String(expanded));
    item.nextElementSibling.hidden = !expanded;
    one('svg',item).classList.toggle('rotate-180',expanded);
  }
}
function navigateSection(button) {
  const index = Number(button.dataset.index);
  for (const tab of all('nav button')) {
    const active = tab === button;
    for (const cls of ['border-b-2','border-foreground','font-bold','text-foreground']) tab.classList.toggle(cls,active);
    tab.classList.toggle('text-muted-foreground',!active);
  }
  document.getElementById(sectionIds[index]).scrollIntoView({behavior:'smooth'});
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  event.preventDefault();
  const index = Number(button.dataset.index);
  switch (button.dataset.action) {
    case 'choose-coupon': {
      const summary = one('#cart-discounts',overlay);
      openCouponPicker(summary ? 'Total dos produtos: ' + summary.dataset.total : '');
      break;
    }
    case 'next-offer': {
      const strip = one('#offer-strip');
      strip.scrollTo({left:strip.scrollLeft < (strip.scrollWidth - strip.clientWidth) / 2 ? strip.scrollWidth : 0, behavior:'smooth'});
      break;
    }
    case 'shipping-coupon': case 'coupon': {
      claimCoupon(button.dataset.action);
      renderCoupon();
      const summary = one('#cart-discounts',overlay);
      if (summary) {
        renderCartDiscounts(summary);
        setPickerTotal('Total dos produtos: ' + summary.dataset.total);
      }
      if (one('[data-sheet-coupon]', overlay)) setQuantity(quantity);
      if (!couponPicker.open) notify(button.dataset.action === 'coupon' ? 'Cupom resgatado para pedidos acima de R$ 500.' : 'Cupom de envio resgatado.');
      break;
    }
    case 'bookmark': {
      const saved = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(saved));
      button.setAttribute('aria-label', saved ? 'Remover dos salvos' : 'Salvar produto');
      break;
    }
    case 'store': one('#store-profile').scrollIntoView({behavior:'smooth',block:'center'}); break;
    case 'share': case 'protection': showTemplate(button.dataset.action); break;
    case 'copy':
      try { await navigator.clipboard.writeText(location.href); closeDialog(); notify('Link copiado'); }
      catch { window.prompt('Copiar link',location.href); }
      break;
    case 'select': case 'buy': openSelection(); break;
    case 'close': closeDialog(); break;
    case 'color':
      selectColor(index,!overlay.contains(button));
      history.replaceState({...history.state, luggageColor:index}, '');
      break;
    case 'size':
      if (catalog.variants[selectedColor]?.sizes?.includes(index)) {
        selectedSize = index;
        updateColors();
      }
      break;
    case 'increase': setQuantity(quantity + 1); break;
    case 'decrease': setQuantity(quantity - 1); break;
    case 'confirm': case 'confirm-buy': finishSelection(button.dataset.action === 'confirm-buy'); break;
    case 'zoom': {
      const photo = one('img',button);
      const zoom = one('img',showTemplate('zoom'));
      zoom.src = photo.src;
      zoom.alt = photo.alt;
      break;
    }
    case 'video': openVideo(index); break;
    case 'description': toggleDescription(button); break;
    case 'accordion': toggleAccordion(button); break;
    case 'section': navigateSection(button); break;
    case 'reviews':
      for (const review of all('#opinioes li[hidden]')) review.hidden = false;
      button.hidden = true;
      break;
    case 'cart': openCart(); break;
    case 'cart-more': case 'cart-less': case 'remove': {
      const id = button.closest('[data-id]').dataset.id;
      const delta = button.dataset.action === 'remove' ? -cart[id] : button.dataset.action === 'cart-more' ? 1 : -1;
      changeCart(id,delta);
      openCart();
      break;
    }
    case 'checkout': closeDialog(); enterCheckout(false); break;
    case 'top': window.scrollTo({top:0,behavior:'smooth'}); break;
  }
});
overlay.addEventListener('change', event => {
  if (!event.target.matches('[data-model]')) return;
  const index = catalog.variants.findIndex(variant => variant.model === event.target.value && !variant.soldOut);
  if (index >= 0) selectColor(index, false);
});
document.addEventListener('keydown', event => {
  if (couponPicker.open || !overlay.firstChild) return;
  if (event.key === 'Escape') closeDialog();
  if (event.key !== 'Tab') return;
  const controls = all('button, a[href], video[controls]',overlay);
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
const backTop = one('#back-top');
window.addEventListener('scroll',() => { backTop.hidden = window.scrollY <= 600; },{passive:true});
window.addEventListener('storage',event => {
  if (event.key === storageKey) { cart = readCart(); updateBadge(); }
});
updateBadge();

window.addEventListener('pageshow', () => {
  const color = history.state?.luggageColor;
  if (Number.isInteger(color) && catalog.variants[color] && !catalog.variants[color].soldOut) selectColor(color,false);
  else if (catalog.skus) selectColor(0, false, catalog.galleryCover);
  cart = readCart();
  updateBadge();
});
