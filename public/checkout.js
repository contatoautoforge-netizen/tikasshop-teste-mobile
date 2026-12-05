const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const valueNode = (name, root = document) => $('[data-value="' + name + '"]',root);
const brl = cents => (cents / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const params = new URLSearchParams(location.search);
if (!params.get('draft')) {
  const url = new URL(location.href);
  const id = crypto.randomUUID();
  params.set('draft',id); url.searchParams.set('draft',id);
  history.replaceState(null,'',url);
}
const direct = params.has('item') || params.has('revisao');
const entryKey = direct ? 'product-' + params.get('item') + '-' + (params.get('qty') || 1) : 'cart';
const draftKey = catalog.prefix + '-venda-pix:' + (params.get('draft') || entryKey);
const modal = $('#modal');
const checkoutCoupon = createCouponLabel();
$('#checkout-coupon').append(checkoutCoupon);
checkoutCoupon.querySelector('img').src='/assets/cobranca-cupom.png';
const couponValues = document.createElement('span');
couponValues.className='coupon-values';
couponValues.innerHTML='<b data-product-off></b><b data-freight-off></b>';
checkoutCoupon.insertBefore(couponValues,checkoutCoupon.lastElementChild);
let note = '';
let deliveryAddress = null;
const defaultKey = catalog.prefix + '-default-shipping';
function defaultShippingAddress() {
  try { return JSON.parse(sessionStorage.getItem(defaultKey)) || {}; } catch { return {}; }
}
let submitting = false;
let lastFocus;

function positive(n) { return Number.isSafeInteger(n) && n > 0 && n <= 99999; }
function initialDraft() {
  const id = Number(params.get('item'));
  const qty = Number(params.get('qty') || 1);
  const selected = params.has('item') && params.get('catalog') === catalog.id && Number.isInteger(id) && id >= 0 && products[id] && positive(qty) ? {[id]:qty} : {};
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(draftKey)) || {}; } catch {}
  const activeCart = !direct && !saved.attempted && !saved.receipt ? readCartSnapshot() : null;
  const entries = activeCart?.items ?? saved.items ?? selected;
  return {
    items:Object.fromEntries(Object.entries(entries).filter(([key,n]) => /^\d+$/.test(key) && products[key] && positive(n))),
    attribution:saved.attribution || visitAttribution,
    landingSkus:activeCart?.landingSkus ?? saved.landingSkus ?? (direct && !saved.attempted && !saved.receipt
      ? {[id]:tiktokCatalog.visitCandidate(params.getAll('sku'),document.referrer)}
      : {}),
    cartEvidence:activeCart?.cartEvidence ?? saved.cartEvidence ?? (direct && !saved.attempted && !saved.receipt && !saved.items && !saved.landingSkus && selected[id]
      ? {[id]:{entries:[linkObservation(tiktokCatalog.linkEvidence(params.getAll('sku'),document.referrer),qty,'direct_checkout')],omitted:0}}
      : {}),
    coupon:saved.receipt || saved.attempted || params.has('revisao') ? saved.coupon === true : couponIsActive(),
    shippingCoupon:saved.receipt || saved.attempted || params.has('revisao') ? saved.shippingCoupon === true : shippingCouponIsActive(),
    shipping:[0,1,2].includes(saved.shipping) ? saved.shipping : 2,
    requestKey:saved.requestKey || crypto.randomUUID(),
    receipt:saved.receipt || null,
    attempted:saved.attempted === true,
    submittedItems:saved.submittedItems || {}
  };
}
const draft = initialDraft();

function save() {
  try { sessionStorage.setItem(draftKey,JSON.stringify(draft)); } catch {}
}
function updateLine(id, count) {
  if (!products[id] || draft.attempted || draft.receipt) return;
  if (!direct) Object.assign(draft,readCartSnapshot());
  if (positive(count)) draft.items[id] = count;
  else if (count <= 0) delete draft.items[id];
  if (!direct) {
    writeCart(draft.items,draft.landingSkus);
  }
  save();
  render();
}

function totals() {
  let count = 0, subtotal = 0, original = 0;
  for (const [id,quantity] of Object.entries(draft.items)) {
    count += quantity;
    subtotal += Math.round(products[id].price * 100) * quantity;
    original += Math.round((products[id].was ?? products[id].price) * 100) * quantity;
  }
  const shipping = count ? shippingMethods[draft.shipping].cents : 0;
  const coupon = couponDiscount(subtotal,draft.coupon);
  const discount = original-subtotal;
  const freightDiscount = shippingCouponDiscount(subtotal,shipping,draft.shippingCoupon);
  return {count,subtotal,original,shipping,discount,coupon,freightDiscount,savings:discount+coupon+freightDiscount,total:subtotal-coupon+shipping-freightDiscount};
}
function textAt(name,text,root=document) { valueNode(name,root).textContent = text; }

function updateCheckoutEstimates() {
  for (const button of $$('[data-action="shipping"]')) {
    textAt('delivery-date', deliveryEstimate(shippingMethods[Number(button.dataset.index)]), button);
  }
}

function render() {
  const {count,subtotal,original,shipping,discount,coupon,freightDiscount,savings,total} = totals();
  const lines = $('#items');
  lines.replaceChildren();
  for (const [id,qty] of Object.entries(draft.items)) {
    const item = products[id];
    const row = $('#line').content.firstElementChild.cloneNode(true);
    row.dataset.item = id;
    const img = valueNode('image',row);
    img.src = item.image;
    img.alt = item.name;
    textAt('name',catalog.title,row);
    textAt('color',saleVariants[id].name,row);
    const linePrice = Math.round(item.price*100) - (count === 1 ? coupon : 0);
    textAt('price',brl(linePrice),row);
    if (item.was) {
      textAt('was',brl(Math.round(item.was*100)),row);
      textAt('percent','−'+Math.round(100*(1-linePrice/(100*item.was)))+'%',row);
    } else {
      valueNode('was',row).hidden=true;
      valueNode('percent',row).hidden=true;
    }
    textAt('quantity',qty,row);
    lines.append(row);
  }
  updateCheckoutEstimates();
  if (!count) {
    const empty = document.createElement('p');
    empty.className = 'p-4 text-sm text-muted-foreground';
    empty.textContent = 'Seu carrinho está vazio.';
    lines.append(empty);
  }
  $('#order-coupon').hidden = !coupon;
  const label = '('+count+(count === 1 ? ' item)' : ' itens)');
  textAt('shop-count',catalog.store);
  textAt('footer-count','Total '+label);
  textAt('button-note',shipping-freightDiscount ? 'Oferta exclusiva no Pix' : 'Oferta exclusiva no Pix · Frete grátis');
  for (const [name,amount] of Object.entries({original,shipping,discount,coupon,freightDiscount,savings,total,netShipping:shipping-freightDiscount,netProduct:subtotal-coupon})) {
    for (const node of $$('[data-value="'+name+'"]')) node.textContent = brl(amount);
  }
  for (const button of $$('[data-action="shipping"]')) {
    const fee = shippingMethods[Number(button.dataset.index)].cents;
    textAt('shipping-price',brl(fee-shippingCouponDiscount(subtotal,fee,draft.shippingCoupon)),button);
    const active = Number(button.dataset.index) === draft.shipping;
    button.setAttribute('aria-pressed',String(active));
    for (const cls of ['bg-brand-soft','border-brand']) button.classList.toggle(cls,active);
    for (const cls of ['bg-background','border-border']) button.classList.toggle(cls,!active);
  }
  const a = deliveryAddress;
  textAt('recipient', a ? a.nome+', (+55)'+a.telefone.slice(0,2)+'*'.repeat(a.telefone.length-4)+a.telefone.slice(-2) : 'Endereço de envio');
  textAt('address', a ? [a.endereco,a.numero,a.complemento,a.bairro,a.cidade,states[a.estado],a.cep].filter(Boolean).join(', ') : 'Adicionar endereço');
  checkoutCoupon.disabled = document.body.hasAttribute('data-order-preview') || !count || submitting || draft.attempted || Boolean(draft.receipt);
  renderCouponControls();
  if (coupon || draft.shippingCoupon) checkoutCoupon.querySelector('[data-coupon-label]').textContent='Desconto da loja';
  const productChip=$('[data-product-off]',couponValues), freightChip=$('[data-freight-off]',couponValues);
  productChip.hidden=!coupon;productChip.textContent='− '+brl(coupon);
  freightChip.hidden=!freightDiscount;freightChip.textContent='− '+brl(freightDiscount);

  if (couponPicker.open) setPickerTotal('Total do pedido: ' + brl(total));
  $('[data-action="place"]').disabled = document.body.hasAttribute('data-order-preview') || !count || submitting || Boolean(draft.receipt);
}

function activeDialog(){return $('dialog',modal);}
function dismiss(){
  const dialog = activeDialog();
  if (dialog) dialog.close();
}
function openDialog(title,content,address=false) {
  const previous = activeDialog();
  if (previous) previous.remove();
  else lastFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label',title);
  if (address) dialog.className='address-sheet';
  if (!address) {
    const heading=document.createElement('div');
    heading.className='sheet-heading';
    const h=document.createElement('h2'); h.textContent=title;
    const x=document.createElement('button');x.textContent='×';x.dataset.action='close';x.setAttribute('aria-label','Fechar');
    heading.append(h,x);dialog.append(heading);
  }
  dialog.append(content);
  modal.replaceChildren(dialog);
  dialog.addEventListener('close',()=>{
    dialog.remove();document.body.style.overflow='';lastFocus?.focus({preventScroll:true});

  },{once:true});
  document.body.style.overflow='hidden';dialog.showModal();
}
function sheet(title, markup) {
  const body=document.createElement('div');
  body.innerHTML=markup;
  openDialog(title,body);
  return body;
}
function contactDigits(value, phone) {
  let digits=value.replace(/\D/g,'');
  if(phone && (/^\s*\+55/.test(value) || /^55\d{10,11}$/.test(digits))) digits=digits.slice(2);
  return digits;
}
function formatContact(digits, phone) {
  digits=digits.slice(0,11);
  if(!phone) return digits.replace(/^(\d{3})(\d)/,'$1.$2')
    .replace(/^(\d{3}\.\d{3})(\d)/,'$1.$2').replace(/(\.\d{3})(\d{1,2})$/,'$1-$2');
  if(!digits) return '';
  const number=digits.slice(2);
  const prefix=number.length>8 ? 5 : 4;
  return '('+digits.slice(0,2)+(number ? ') '+number.slice(0,prefix) : '')+
    (number.length>prefix ? '-'+number.slice(prefix) : '');
}
function bindContactField(input, form) {
  const phone=input.name==='telefone';
  const feedback=form.querySelector('#'+input.name+'-error');
  let touched=false;
  function validate() {
    const digits=contactDigits(input.value,phone);
    const valid=phone ? validPhone(digits) : validCpf(digits);
    const message=valid ? '' : phone ? 'Informe um telefone válido com DDD (10 ou 11 dígitos).' : 'Informe um CPF válido com 11 dígitos.';
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid',String(!valid));
    feedback.textContent=message;
  }
  function format() {
    const raw=input.value;
    const digits=contactDigits(raw,phone);
    const removed=raw.replace(/\D/g,'').length-digits.length;
    const before=Math.max(0,raw.slice(0,input.selectionStart).replace(/\D/g,'').length-removed);
    const masked=formatContact(digits,phone);
    if(raw!==masked){
      input.value=masked;
      let position=0, seen=0;
      while(position<masked.length && seen<before){
        if(/\d/.test(masked[position])) seen++;
        position++;
      }
      input.setSelectionRange(position,position);
    }
    if(touched || feedback.textContent) validate();
  }
  input.addEventListener('beforeinput',event=>{
    let start=input.selectionStart,end=input.selectionEnd;
    if(start!==end) return;
    if(event.inputType==='deleteContentBackward'){
      while(start>0 && /\D/.test(input.value[start-1])) start--;
      if(start!==end) input.setSelectionRange(Math.max(0,start-1),end);
    }else if(event.inputType==='deleteContentForward'){
      while(end<input.value.length && /\D/.test(input.value[end])) end++;
      if(start!==end) input.setSelectionRange(start,Math.min(input.value.length,end+1));
    }
  });
  input.addEventListener('paste',event=>{
    if(!event.clipboardData) return;
    event.preventDefault();
    const pasted=contactDigits(event.clipboardData.getData('text/plain'),phone);
    if(!pasted) return;
    const {selectionStart:start,selectionEnd:end,value}=input;
    const kept=(value.slice(0,start)+value.slice(end)).replace(/\D/g,'').length;
    input.setRangeText(pasted.slice(0,11-kept),start,end,'end');
    format();
  });
  input.addEventListener('input',format);
  input.addEventListener('blur',()=>{touched=true;validate();});
  format();
}
function showAddress() {
  const content=$('#address').content.firstElementChild.cloneNode(true);
  const saved = defaultShippingAddress();
  openDialog('Endereço de entrega',content,true);
  $('[data-address-title]',content).textContent = deliveryAddress || saved.nome ? 'Editar o endereço' : 'Adicionar endereço';
  $('[data-action="delete-address"]',content).hidden = !deliveryAddress && !saved.nome;
  $('#default-address',content).checked = Boolean(saved.nome);
  for (const [uf,name] of Object.entries(states)) $('#estado',content).add(new Option(name,uf));
  content.addEventListener('submit',event=>{event.preventDefault();saveAddress();});
  for (const input of $$('[name]',content)) {
    input.value=(deliveryAddress || saved)[input.name] || '';
    input.addEventListener('input',()=>{input.setCustomValidity('');input.removeAttribute('aria-invalid');});
    if(input.name==='cpf' || input.name==='telefone') bindContactField(input,content);
  }
  const cep=$('#cep',content), status=$('#cep-status',content);
  let generation=0;
  const filled={};
  cep.addEventListener('input',async()=>{
    const digits=cep.value.replace(/\D/g,'').slice(0,8);
    cep.value=digits.length>5 ? digits.slice(0,5)+'-'+digits.slice(5) : digits;
    const attempt=++generation;
    delete cep.dataset.missing;
    delete cep.dataset.loading;
    status.textContent='';
    for (const [name,old] of Object.entries(filled)) {
      const field=content.querySelector('[name="'+name+'"]');
      if(field.value===old) field.value='';
      delete filled[name];
    }
    if(digits.length!==8) return;
    cep.dataset.loading='true';
    status.textContent='Buscando endereço…';
    const names={endereco:'logradouro',bairro:'bairro',cidade:'localidade',estado:'uf'};
    const before=Object.fromEntries(Object.keys(names).map(name=>[name,$('#'+name,content).value]));
    try{
      const result=await fetch('https://viacep.com.br/ws/'+digits+'/json/',{signal:AbortSignal.timeout(5500),referrerPolicy:'no-referrer',credentials:'omit'});
      if(!result.ok) throw new Error('lookup');
      const data=await result.json();
      if(attempt!==generation || !content.isConnected) return;
      if(data.erro){
        cep.dataset.missing='true';
        status.textContent='CEP não encontrado. Confira os oito dígitos.';
        return;
      }
      for(const [name,source] of Object.entries(names)){
        const field=$('#'+name,content);
        if (data[source] && field.value===before[name]) {
          field.value=data[source];filled[name]=field.value;field.setCustomValidity('');
        }
      }
      status.textContent='Confira o endereço e complete os campos que faltam.';
    }catch{
      if(attempt===generation) status.textContent='Busca indisponível. Preencha o endereço manualmente.';
    }finally{
      if(attempt===generation) delete cep.dataset.loading;
    }
  });
}
function saveAddress() {
  const form=activeDialog();
  const data=Object.fromEntries($$('[name]',form).map(input=>[input.name,input.value]));
  const addr=normalizeAddress(data);
  const errors=addressErrors(addr);
  const cep=$('#cep',form);
  if(cep.dataset.loading){$('#cep-status',form).textContent='Aguarde a consulta do CEP.';cep.focus();return;}
  if(cep.dataset.missing) errors.cep='CEP não encontrado. Revise este campo.';
  let first;
  for(const input of $$('[name]',form)){
    const message=errors[input.name] || '';
    const feedback=form.querySelector('#'+input.name+'-error');
    if(feedback) feedback.textContent=message;
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid',String(Boolean(message)));
    if(message && !first) first=input;
  }
  if(first){first.focus();first.reportValidity();return;}
  if ($('#default-address',form).checked) {
    const {cpf, ...shippingInfo} = addr;
    sessionStorage.setItem(defaultKey,JSON.stringify(shippingInfo));
  } else sessionStorage.removeItem(defaultKey);
  deliveryAddress=addr;
  dismiss();render();
  $('#order-status').textContent='';
}

function showDone(order){
  const url=new URL(location.href);
  url.hash='pedido='+draft.requestKey;
  history.replaceState(null,'',url);
  showOrderPix(order);
}
async function orderRequest(body){
  if(document.body.hasAttribute('data-order-preview')) throw new Error('Checkout de prévia');
  const response=await fetch('/api/pedidos',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','Idempotency-Key':draft.requestKey},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const result=await response.json();
  return {response,result};
}
function complete(order){
  if(!order.numero || !['processing','pending','paid','refunded','expired','canceled','failed','charged_back'].includes(order.status)) throw new Error('Resposta inesperada.');
  draft.receipt=order;draft.attempted=false;
  const placed=draft.submittedItems || {};
  delete draft.submittedItems;
  save();
  if(!direct){
    const cart=readCart();
    for(const [id,qty] of Object.entries(placed)){
      if(cart[id]===qty) delete cart[id];
      else if(cart[id]>qty) cart[id]-=qty;
    }
    writeCart(cart,cartLandingSkus());
  }
  deliveryAddress=null;note='';
  render();showDone(order);window.scrollTo(0,0);$('#pix-title').focus({preventScroll:true});
}
async function recoverOrder(){
  submitting=true;render();
  try{
    const {response,result}=await orderRequest({consultar:true});
    if(response.ok) complete(result);
    else if(response.status===404){draft.attempted=false;save();}
    else throw new Error();
  }catch{
    $('#order-status').textContent='Falha ao consultar o pedido. Toque em Fazer pedido para tentar novamente.';
  }finally{submitting=false;render();}
}
async function place(){
  if(submitting) return;
  if(draft.receipt){showDone(draft.receipt);return;}
  if(draft.attempted){
    await recoverOrder();
    if(draft.receipt || draft.attempted) return;
  }
  if(!totals().count) return;
  if(!deliveryAddress){showAddress();return;}
  submitting=true;draft.attempted=true;draft.submittedItems={...draft.items};save();render();
  $('#order-status').textContent='Registrando pedido…';
  try{
    const payload={catalog:catalog.id,items:draft.submittedItems,shipping:draft.shipping,payment:'pix',installments:1,expectedTotal:totals().total,address:deliveryAddress,note};
    payload.attribution=draft.attribution;
    payload.landingSkus=draft.landingSkus;
    payload.cartEvidence=Object.fromEntries(Object.keys(draft.submittedItems).filter(id=>draft.cartEvidence[id]).map(id=>[id,draft.cartEvidence[id]]));
    if (draft.coupon) payload.coupon = productCoupon;
    if (draft.shippingCoupon) payload.shippingCoupon = shippingCoupon;
    const {response,result}=await orderRequest(payload);
    if(response.ok) complete(result);

    else{
      if(response.status>=400 && response.status<500){draft.attempted=false;save();}
      $('#order-status').textContent=result.error || 'Não foi possível registrar o pedido.';
    }
  }catch{
    $('#order-status').textContent='Não foi possível confirmar o pedido. Tente novamente.';
  }finally{submitting=false;render();}
}

document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-action]');
  if (!btn || submitting || (draft.receipt && btn.dataset.action !== 'close')) return;
  const action=btn.dataset.action;
  const row=btn.closest('[data-item]');
  const id=row?.dataset.item;
  switch(action){
    case 'more':updateLine(id,draft.items[id]+1);break;
    case 'less':
      if (draft.items[id] > 1 || window.confirm('Remover esta cor do pedido?')) updateLine(id,draft.items[id]-1);
      break;
    case 'remove':updateLine(id,0);break;
    case 'shipping':draft.shipping=Number(btn.dataset.index);save();render();break;
    case 'address':showAddress();break;
    case 'delete-address':
      if (window.confirm('Excluir este endereço de entrega?')) {
        sessionStorage.removeItem(defaultKey);deliveryAddress=null;dismiss();render();
      }
      break;
    case 'terms':
      sheet('Termos de uso e venda','<p>Ao fazer o pedido, a loja registra os produtos e o endereço e solicita o Pix ao provedor Pix pelo valor apresentado. A confirmação do pagamento é feita pelo gateway. O Correio grátis tem prazo de até 14 dias corridos. As demais opções usam dias úteis.</p>');break;
    case 'privacy':
      sheet('Política de privacidade','<p>A Malas de Viagem Brasil registra os itens, a nota e os dados de entrega para atender o pedido. Nome, e-mail, telefone e CPF são enviados ao provedor Pix para emitir o Pix. Apenas o CEP é enviado ao ViaCEP. O CPF não é guardado no navegador nem no registro de entrega da loja.</p><p>A loja envia à UTMify nome, e-mail, número, itens, valor e situação do pedido, além dos parâmetros do anúncio, para identificar quais campanhas geram vendas.</p>');break;
    case 'note':{
      const form=sheet('Adicionar nota','<label class="text-sm">Nota do pedido<textarea maxlength="200" rows="3" placeholder="Ex.: Embalar para presente"></textarea></label><button class="sheet-primary" data-action="save-note">Salvar</button>');
      $('textarea',form).value=note;break;
    }
    case 'save-note':note=$('textarea',modal).value.trim();$('[data-action="note"]').textContent=note?'Editar nota ›':'Adicionar nota ›';dismiss();break;
    case 'methods':
      sheet('Método de pagamento','<p class="text-sm"><strong>Pix à vista</strong></p><p class="mt-2 text-sm text-muted-foreground">O cartão está indisponível nesta oferta.</p>');
      break;
    case 'choose-coupon': if (!checkoutCoupon.disabled) openCouponPicker('Total do pedido: ' + brl(totals().total)); break;
    case 'shipping-coupon': case 'coupon':
      if (checkoutCoupon.disabled) return;
      claimCoupon(action);
      draft.coupon = couponIsActive();
      draft.shippingCoupon = shippingCouponIsActive();
      save();render();
      break;
    case 'place':place();break;
    case 'close':dismiss();break;
  }
});
window.addEventListener('storage',event=>{
  if(!direct && !draft.attempted && !draft.receipt && (event.key===storageKey || event.key===null)){
    Object.assign(draft,readCartSnapshot());
    render();
  }
});
window.addEventListener('pageshow', () => {
  if (!draft.receipt && !draft.attempted && !params.has('revisao')) {
    if (!direct) Object.assign(draft,readCartSnapshot());
    draft.coupon = couponIsActive();
    draft.shippingCoupon = shippingCouponIsActive();
  }
  render();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateCheckoutEstimates();
});
async function refreshReceipt(checkGateway) {
  const button=$('#pix-refresh');
  button.disabled=true;
  try {
    const {response,result}=await orderRequest({consultar:true,atualizar:checkGateway});
    if (!response.ok || !result.numero) throw new Error();
    draft.receipt=result;save();showDone(result);
    $('#pix-feedback').textContent=checkGateway?'Situação atualizada.':'';
  } catch {
    $('#pix-feedback').textContent='Não foi possível consultar o pedido. Tente novamente.';
  } finally {button.disabled=false;}
}
$('#pix-refresh').onclick=()=>refreshReceipt(true);
$('#pix-retry').onclick=()=>{
  const retry=draft.receipt?.retry;
  if(!retry || retry.catalog!==catalog.id || draft.receipt.status!=='failed')return;
  const url=new URL(location.href);
  const id=crypto.randomUUID();
  url.hash='';
  url.searchParams.set('draft',id);
  url.searchParams.set('revisao','1');
  sessionStorage.setItem(catalog.prefix+'-venda-pix:'+id,JSON.stringify({
    items:retry.items,shipping:retry.shipping,coupon:retry.coupon,shippingCoupon:retry.shippingCoupon,
    requestKey:retry.key,attribution:draft.attribution,landingSkus:draft.landingSkus,cartEvidence:draft.cartEvidence
  }));
  location.assign(url);
};
const receivedKey=new URLSearchParams(location.hash.slice(1)).get('pedido');
if(receivedKey && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(receivedKey)){
  if(receivedKey!==draft.requestKey)draft.receipt=null;
  draft.requestKey=receivedKey;draft.attempted=true;
  $('.billing-page').hidden=true;$('#pix-screen').hidden=false;
  if(draft.receipt)showDone(draft.receipt);
  else {
    $('#pix-state').textContent='Consultando o pedido';
    for(const node of $$('.pix-expiry,.pix-deadline,.pix-payment,.pix-help'))node.hidden=true;
  }
  refreshReceipt(false);
}else{
  save();render();
  if(draft.receipt)showDone(draft.receipt);
  else if(draft.attempted)recoverOrder();
}
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && draft.receipt && !$('#pix-refresh').disabled) refreshReceipt(false);
});

const addressBar = $('.billing-address');
window.addEventListener('scroll',()=>addressBar.classList.toggle('compact',Boolean(deliveryAddress) && window.scrollY>120),{passive:true});
