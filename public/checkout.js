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
const direct = params.has('item');
const entryKey = direct ? 'product-' + params.get('item') + '-' + (params.get('qty') || 1) : 'cart';
const draftKey = 'bloom-checkout:' + (params.get('draft') || entryKey);
const firstOffer = catalog.variants.length + catalog.related.length;
const desired = [1,1,1];
const modal = $('#modal');
let note = '';
let deliveryAddress = null;
let submitting = false;
let lastFocus;

function positive(n) { return Number.isSafeInteger(n) && n > 0 && n <= 99999; }
function initialDraft() {
  const id = Number(params.get('item'));
  const qty = Number(params.get('qty') || 1);
  const selected = direct && Number.isInteger(id) && id >= 0 && id < catalog.variants.length && positive(qty) ? {[id]:qty} : {};
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(draftKey)) || {}; } catch {}
  const entries = direct || saved.receipt ? saved.items || selected : readCart();
  return {
    items:Object.fromEntries(Object.entries(entries).filter(([key,n]) => /^\d+$/.test(key) && products[key] && positive(n))),
    coupon:saved.receipt || saved.attempted ? saved.coupon === true : couponIsActive(),
    shipping:[0,1,2].includes(saved.shipping) ? saved.shipping : 2,
    requestKey:saved.requestKey || crypto.randomUUID(),
    receipt:saved.receipt || null,
    attempted:saved.attempted === true,
    card:saved.card === true,
    installments:Math.max(1,Math.min(12,Number(saved.installments) || 1)),
    submittedItems:saved.submittedItems || {}
  };
}
const draft = initialDraft();

function save() {
  try { sessionStorage.setItem(draftKey,JSON.stringify(draft)); } catch {}
}
function updateLine(id, count) {
  if (!products[id]) return;
  if (!direct) draft.items = readCart();
  if (positive(count)) draft.items[id] = count;
  else if (count <= 0) delete draft.items[id];
  if (!direct) {
    try { localStorage.setItem(storageKey,JSON.stringify(draft.items)); } catch {}
  }
  save();
  render();
}

function totals() {
  let count = 0, subtotal = 0, original = 0;
  for (const [id,quantity] of Object.entries(draft.items)) {
    count += quantity;
    subtotal += Math.round(products[id].price * 100) * quantity;
    original += Math.round(products[id].was * 100) * quantity;
  }
  const shipping = count ? shippingMethods[draft.shipping].cents : 0;
  const coupon = couponDiscount(subtotal,draft.coupon);
  const discount = original-subtotal;
  return {count,original,shipping,discount,coupon,savings:discount+coupon,total:subtotal-coupon+shipping};
}
function textAt(name,text,root=document) { valueNode(name,root).textContent = text; }

function updateCheckoutEstimates() {
  const estimates = shippingMethods.map(deliveryEstimate);
  for (const button of $$('[data-action="shipping"]')) {
    textAt('delivery-date', estimates[Number(button.dataset.index)], button);
  }
  for (const label of $$('#items [data-value="delivery-date"]')) {
    label.textContent = estimates[draft.shipping] + ' · ' + shippingMethods[draft.shipping].name;
  }
}

function render() {
  const lines = $('#items');
  lines.replaceChildren();
  for (const [id,qty] of Object.entries(draft.items)) {
    const item = products[id];
    const row = $('#line').content.firstElementChild.cloneNode(true);
    row.dataset.item = id;
    const img = valueNode('image',row);
    img.src = item.image;
    img.alt = item.name;
    textAt('name',item.name,row);
    textAt('price',brl(Math.round(item.price*100)),row);
    textAt('was',brl(Math.round(item.was*100)),row);
    textAt('percent',Math.round(100*(1-item.price/item.was))+'%OFF',row);
    textAt('quantity',qty,row);
    lines.append(row);
  }
  updateCheckoutEstimates();
  const {count,original,shipping,discount,coupon,savings,total} = totals();
  if (!count) {
    const empty = document.createElement('p');
    empty.className = 'p-4 text-sm text-muted-foreground';
    empty.textContent = 'Seu carrinho está vazio.';
    lines.append(empty);
  }
  $('#order-coupon').hidden = !draft.coupon || !count;
  valueNode('coupon').parentElement.hidden = !coupon;
  $('#order-coupon-label').textContent = coupon ? 'Cupom aplicado' : 'Cupom válido acima de R$ 80';
  const label = '('+count+(count === 1 ? ' item)' : ' itens)');
  textAt('shop-count','TikasShop '+label);
  textAt('summary-count','Resumo do carrinho '+label);
  textAt('footer-count','Total '+label);
  for (const [name,amount] of Object.entries({original,shipping,discount,coupon,savings,total})) {
    for (const node of $$('[data-value="'+name+'"]')) node.textContent = brl(amount);
  }
  for (const button of $$('[data-action="shipping"]')) {
    const active = Number(button.dataset.index) === draft.shipping;
    button.setAttribute('aria-pressed',String(active));
    for (const cls of ['bg-brand-soft','border-brand']) button.classList.toggle(cls,active);
    for (const cls of ['bg-background','border-border']) button.classList.toggle(cls,!active);
  }
  for (const article of $$('[data-offer]')) {
    const index = Number(article.dataset.offer);
    textAt('offer-quantity',desired[index],article);
    const inCart = draft.items[firstOffer+index] || 0;
    textAt('offer-count',inCart ? inCart+' no carrinho' : 'Nenhum no carrinho',article);
  }
  if (deliveryAddress) textAt('address',deliveryAddress.endereco+', '+deliveryAddress.numero+' ›');
  $('#pix').checked = !draft.card;
  $('[data-action="card"]').setAttribute('aria-pressed',String(draft.card));
  textAt('installments',draft.card ? draft.installments+'× sem juros' : 'Sem juros em até 12 parcelas');
  $('[data-action="place"]').disabled = !count || submitting || Boolean(draft.receipt);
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
function showAddress() {
  const content=$('#address').content.firstElementChild.cloneNode(true);
  content.setAttribute('role','group');content.removeAttribute('aria-modal');
  openDialog('Endereço de entrega',content,true);
  for (const input of $$('input[name]',content)) {
    input.value=deliveryAddress?.[input.name] || '';
    input.addEventListener('input',()=>{input.setCustomValidity('');input.removeAttribute('aria-invalid');});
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
  const data=Object.fromEntries($$('input[name]',form).map(input=>[input.name,input.value]));
  const addr=normalizeAddress(data);
  const errors=addressErrors(addr);
  const cep=$('#cep',form);
  if(cep.dataset.loading){$('#cep-status',form).textContent='Aguarde a consulta do CEP.';cep.focus();return;}
  if(cep.dataset.missing) errors.cep='CEP não encontrado. Revise este campo.';
  let first;
  for(const input of $$('input[name]',form)){
    const message=errors[input.name] || '';
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid',String(Boolean(message)));
    if(message && !first) first=input;
  }
  if(first){first.focus();first.reportValidity();return;}
  deliveryAddress=addr;
  dismiss();render();
  $('#order-status').textContent='Endereço salvo. Confira o resumo e toque em Fazer pedido.';
}

function showCard() {
  const box=sheet('Cartão de crédito','<p class="text-sm">Escolha o parcelamento. O pagamento ficará pendente.</p><label class="text-sm">Parcelamento<select id="parcelas"></select></label><button class="sheet-primary" data-action="save-card">Selecionar cartão</button>');
  const total=totals().total;
  for(let n=1;n<=12;n++){
    const option=document.createElement('option');
    option.value=n;
    const base=Math.floor(total/n), extra=total%n;
    option.textContent=extra ? n+'× sem juros · total '+brl(total) : n+'× de '+brl(base)+' sem juros';
    option.selected=n===draft.installments;
    $('#parcelas',box).append(option);
  }
}
function showDone(order){
  const box=sheet('Pedido de teste registrado','<p class="text-sm">Teste concluído</p><p class="mt-3 font-bold" data-receipt></p><p class="mt-2 text-sm" data-amount></p><p class="mt-2 text-sm">Guarde o número para identificar este teste. Nenhuma cobrança ou entrega será iniciada.</p><a class="sheet-primary block text-center" href="./index.html">Voltar à loja</a>');
  $('[data-receipt]',box).textContent=order.numero;
  $('[data-amount]',box).textContent='Total '+brl(order.total)+' · '+(order.pagamento==='pix'?'Pix':'Cartão em '+order.parcelas+'×');
  $('#order-status').textContent='Pedido '+order.numero+' · Teste concluído';
}
async function orderRequest(body){
  const response=await fetch('/api/pedidos',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','Idempotency-Key':draft.requestKey},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const result=await response.json();
  return {response,result};
}
function complete(order){
  if(!order.numero || order.status!=='teste_registrado') throw new Error('Resposta inesperada.');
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
    try{localStorage.setItem(storageKey,JSON.stringify(cart));}catch{}
  }
  deliveryAddress=null;note='';
  render();showDone(order);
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
    const payload={items:draft.submittedItems,shipping:draft.shipping,payment:draft.card?'cartao':'pix',installments:draft.card?draft.installments:1};
    if (draft.coupon) payload.coupon = productCoupon;
    const {response,result}=await orderRequest(payload);
    if(response.ok) complete(result);
    else if(response.status===409 && result.receipt) complete(result.receipt);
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
  const offer=Number(btn.closest('[data-offer]')?.dataset.offer);
  switch(action){
    case 'more':updateLine(id,draft.items[id]+1);break;
    case 'less':updateLine(id,Math.max(1,draft.items[id]-1));break;
    case 'remove':updateLine(id,0);break;
    case 'offer-more':case 'offer-less':
      desired[offer]=Math.max(1,Math.min(999,desired[offer]+(action==='offer-more'?1:-1)));render();break;
    case 'offer-add':{
      const key=firstOffer+offer;updateLine(key,(draft.items[key]||0)+desired[offer]);break;
    }
    case 'summary':{
      const panel=$('#breakdown');panel.hidden=!panel.hidden;
      btn.setAttribute('aria-expanded',String(!panel.hidden));
      $('svg',btn)?.classList.toggle('rotate-180',panel.hidden);break;
    }
    case 'shipping':draft.shipping=Number(btn.dataset.index);save();render();break;
    case 'address':showAddress();break;
    case 'save-address': saveAddress();break;
    case 'note':{
      const form=sheet('Adicionar nota','<label class="text-sm">Nota do pedido<textarea maxlength="200" rows="3" placeholder="Ex.: Embalar para presente"></textarea></label><button class="sheet-primary" data-action="save-note">Salvar</button>');
      $('textarea',form).value=note;break;
    }
    case 'save-note':note=$('textarea',modal).value.trim();$('[data-action="note"]').textContent=note?'Editar nota ›':'Adicionar nota ›';dismiss();break;
    case 'methods':sheet('Método de pagamento','<button class="sheet-primary" data-action="use-pix">Pix</button><button class="sheet-primary" data-action="card">Cartão de crédito</button><p class="mt-3 text-sm text-muted-foreground">Boleto bancário indisponível</p>');break;
    case 'use-pix':draft.card=false;save();render();dismiss();break;
    case 'card':showCard();break;
    case 'save-card':draft.card=true;draft.installments=Number($('#parcelas').value);save();render();dismiss();break;
    case 'place':place();break;
    case 'close':dismiss();break;
  }
});
$('#pix').addEventListener('change',()=>{draft.card=false;save();render();});
window.addEventListener('storage',event=>{
  if(!direct && event.key===storageKey){draft.items=readCart();render();}
});
window.addEventListener('pageshow', () => {
  if (!draft.receipt && !draft.attempted) draft.coupon = couponIsActive();
  render();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateCheckoutEstimates();
});
save();render();
if (draft.receipt) showDone(draft.receipt);
else if (draft.attempted) recoverOrder();
