import {recordCartEvidence} from './cart-evidence.mjs';
import {FruitfyError} from './fruitfy.mjs';
import {NervaError} from './pixnerva.mjs';
import {CodefyError} from './codefy.mjs';
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import canada from '../public/catalog.js';
import drift from '../public/drift.js';
import shoes from '../public/olympikus.js';
import rates from '../public/shipping.js';
import prices from '../public/precos.js';
import address from '../public/endereco.js';
import {PixGatewayError,pixEventState} from './kirvuspay.mjs';
import {PagouError} from './pagou.mjs';
import {trackingParameters,utmPayload} from './utmify.mjs';
import tiktokCatalog from '../public/tiktok-catalog.js';

const hash = input => createHash('sha256').update(input).digest('hex');
const orderNumber = key => 'MV-' + hash(key).slice(0,32);
const terminal = ['charged_back','refunded','paid','expired','canceled','failed'];
const pixWindowMs = 30 * 60 * 1000;
// Keep one URL already registered with KirvusPay: the account has no free webhook slots.
// This legacy URL label identifies the shared endpoint, not the incoming sale.
const callbackSlot = 'MV-f7f1c6882edfce73bdc7f40bedcc9076';
const validOrderNumber = id => typeof id === 'string' && /^MV-[0-9a-f]{32}$/.test(id);
const statuses = {PENDING:'pending',COMPLETED:'paid',CANCELED:'canceled',FAILED:'failed',REFUNDED:'refunded',EXPIRED:'expired',CHARGED_BACK:'charged_back'};
function invalid(message) { throw new RangeError(message); }

export function quote(body) {
  const catalog = body.catalog === canada.id ? canada : body.catalog === drift.id ? drift : body.catalog === shoes.id ? shoes : null;
  if (!catalog || body.payment!=='pix' || body.installments!==1 ||
      !Number.isInteger(body.shipping) || !rates[body.shipping]) invalid('Revise a forma de envio e o pagamento.');
  if ((catalog.coupons===false && (body.coupon!==undefined || body.shippingCoupon!==undefined)) ||
      (body.coupon!==undefined && body.coupon!==prices.productCoupon) ||
      (body.shippingCoupon!==undefined && body.shippingCoupon!==prices.shippingCoupon)) invalid('Cupom inválido.');
  if (!body.items || typeof body.items!=='object' || Array.isArray(body.items)) invalid('Carrinho inválido.');
  const entries=Object.entries(body.items);
  const saleVariants = catalog.skus ?? catalog.variants;
  if (!entries.length || entries.length>saleVariants.length) invalid('Selecione uma cor e quantidade.');
  const unit=Math.round(catalog.price*100);
  const items=entries.map(([id,quantity])=>{
    if (!/^(0|[1-9]\d*)$/.test(id) || !saleVariants[id] || !Number.isSafeInteger(quantity) || quantity<1 || quantity>99999)
      invalid('Cor ou quantidade inválida.');
    const item={id,color:saleVariants[id].name,quantity,unitCents:unit};
    // Preserve the existing order fingerprint for legacy luggage purchases.
    if(catalog!==canada)item.productId=catalog.prefix+'-'+id;
    return item;
  });
  const subtotal=items.reduce((sum,item)=>sum+item.quantity*unit,0);
  const method=rates[body.shipping];
  const discount=prices.couponDiscount(subtotal,Boolean(body.coupon));
  const freightDiscount=prices.shippingCouponDiscount(subtotal,method.cents,Boolean(body.shippingCoupon));
  return {product:catalog.title,items,subtotal,method:method.name,days:method.days,shipping:method.cents,discount,freightDiscount,total:subtotal-discount+method.cents-freightDiscount};
}

// The private order ID and the gateway reference are distinct. Only the browser holds the retrieval key.
export function salesHandler({read,insert,readVersion,writeVersion,issue,lookup,allowCreation,secret,callbackBase,publishOrder,
  newProvider='kirvus',pagou,pixnerva,codefy,fruitfy,selectPilot}) {
  const sign=id=>createHmac('sha256',secret).update('venda/'+id).digest('hex');
  async function saveOnce(path,value) {
    try {await insert(path,value);return true;}
    catch(e){if(await read(path))return false;throw e;}
  }
  async function rememberState(base,state) {
    if(terminal.includes(state))await saveOnce(base+state,new Date().toISOString());
  }
  async function deliverOnce(path,order,paidAt) {
    const prior=await readVersion(path);
    if(prior?.value===true)return true; // Includes receipts written before leases were introduced.
    if(prior?.value?.expiresAt>Date.now())return false;
    // Claim before sending. A unique owner gives each lease its own Blob ETag.
    const lease={owner:randomUUID(),expiresAt:Date.now()+120_000};
    const owned=await writeVersion(path,lease,prior?.etag);
    let payload;
    try {
      payload=utmPayload(order,paidAt);
      await publishOrder(payload);
    } catch(error) {
      await writeVersion(path,{expiresAt:0},owned);
      throw error;
    }
    await writeVersion(path,true,owned);
    if(paidAt && order.tiktokCatalog?.lines?.some(line=>line.cartEvidence)){
      // The existing delivery receipt is final before this optional audit write.
      try {
        await saveOnce('vendas/'+order.numero+'/auditoria/purchase-utmify',{
          acceptedAt:new Date().toISOString(), orderId:payload.orderId, status:payload.status,
          totalCents:payload.commission.totalPriceInCents, currency:payload.commission.currency,
          items:payload.products.map((product,index)=>({
            lineId:order.quote.items[index].id, productId:product.id, quantity:product.quantity
          }))
        });
      } catch {console.warn('Registro de auditoria UTMify indisponível',order.numero);}
    }
    return true;
  }
  async function syncTracking(base,order) {
    if(!publishOrder || !order.attribution)return true;
    if(!await deliverOnce(base+'utm-pendente',order,null))return false;
    const paidAt=await read(base+'paid');
    return !paidAt || deliverOnce(base+'utm-pago',order,paidAt);
  }
  async function tryTracking(base,order) {
    try {await syncTracking(base,order);}
    catch {console.warn('Sincronização UTMify pendente',order.numero);}
  }
  async function result(base,order,charge) {
    const flags=await Promise.all(terminal.map(state=>read(base+state)));
    const index=flags.findIndex(Boolean);
    let state=index>=0?terminal[index]:(charge?.code?'pending':'processing');
    // Charges saved before issuedAt was recorded use the original order timestamp.
    const shopDeadline=charge ? (charge.issuedAt ?? Date.parse(order.createdAt)) + pixWindowMs : null;
    const pixExpiresAt=charge && Number.isFinite(charge.expiresAt)
      ? (order.provider==='pagou' ? charge.expiresAt : Math.min(shopDeadline,charge.expiresAt)) : shopDeadline;
    if(state==='pending' && pixExpiresAt<=Date.now())state='expired';
    const refusal=state==='failed' && !charge && order.provider==='pagou' ? await read(base+'resposta-emissao') : null;
    const canCorrect=refusal?.httpStatus===422;
    let retry;
    if(canCorrect){
      const hex=createHmac('sha256',secret).update('corrigir/'+order.numero).digest('hex');
      retry={key:[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-'),
        items:Object.fromEntries(order.quote.items.map(item=>[item.id,item.quantity])),
        catalog:[drift, shoes].find(entry => order.quote.items[0]?.productId?.startsWith(entry.prefix+'-'))?.id ?? canada.id,
        shipping:rates.findIndex(rate=>rate.name===order.quote.method),
        coupon:order.quote.discount>0,shippingCoupon:order.quote.freightDiscount>0};
    }
    return {numero:order.numero,total:order.quote.total,pagamento:'pix',provider:order.provider ?? 'kirvus',status:state,
      ...(retry ? {retry,fields:refusal.fields ?? []} : {}),
      code:state==='pending'?charge.code:undefined,pixExpiresAt};
  }
  async function savedCharge(base) {
    return await read(base+'recuperado') || await read(base+'pix');
  }
  async function reconcile(base,order,charge,notificationId) {
    if(order.provider==='fruitfy'){
      if(!fruitfy || !charge || (notificationId && charge.transactionId!==notificationId))return null;
      const mapping='fruitfy/pedidos/'+charge.transactionId;
      if(await read(mapping)!==order.numero && !await saveOnce(mapping,order.numero) && await read(mapping)!==order.numero)return null;
      const verified=await fruitfy.lookup(order,charge);
      if(!verified)return null;
      if(!charge.code && verified.code){
        await saveOnce(base+'recuperado',{...charge,code:verified.code});
        charge=await savedCharge(base);
      }
      await rememberState(base,verified.state);
      return {...await result(base,order,charge),providerState:verified.state};
    }
    if(order.provider==='codefy'){
      if(!codefy || (notificationId && charge && charge.transactionId!==notificationId))return null;
      const verified=await codefy.lookup(order,charge?.transactionId || notificationId);
      if(!verified)return null;
      if(!charge || (!charge.code && verified.charge.code)){
        if(verified.charge.code || verified.state!=='pending'){
          await saveOnce(base+'recuperado',verified.charge);
          charge=await savedCharge(base);
          if(charge?.transactionId!==verified.charge.transactionId)return null;
        }
      }
      await rememberState(base,verified.state);
      return {...await result(base,order,charge),providerState:verified.state};
    }
    if(order.provider==='pixnerva'){
      if(order.environment!=='production' || !pixnerva)return null;
      const verified=await pixnerva.lookup(order,charge,notificationId);
      if(!verified)return null;
      if(!charge || (!charge.code && verified.charge.code)){
        await saveOnce(base+'recuperado',verified.charge);
        charge=await savedCharge(base);
        if(charge?.saleId!==verified.charge.saleId)return null;
      }
      await rememberState(base,verified.state);
      const source=notificationId?'webhook':'consulta';
      await saveOnce(base+'conciliacao/'+source+'/'+verified.state,{
        at:new Date().toISOString(),source,state:verified.state,numero:order.numero,saleId:verified.charge.saleId,
        transactionId:verified.charge.transactionId,amountCents:order.quote.total
      });
      const current=await result(base,order,charge);
      return notificationId ? {...current,providerState:verified.state} : current;
    }
    if(order.provider==='pagou'){
      if(notificationId && charge && notificationId!==charge.transactionId)return null;
      const verified=await pagou.lookup(order,charge?.transactionId ?? notificationId);
      if(!verified)return null;
      if(!charge || (!charge.code && verified.charge.code)){
        if(!verified.charge.code && verified.state==='pending')return result(base,order,charge);
        await saveOnce(base+'recuperado',verified.charge);
        charge=await savedCharge(base);
        if(charge.transactionId!==verified.charge.transactionId)return null;
      }
      await rememberState(base,verified.state);
      return result(base,order,charge);
    }
    const tx=await lookup(order.numero);
    if(!tx || !tx.id || tx.clientIdentifier!==order.numero || tx.paymentMethod!=='PIX' || tx.currency!=='BRL' ||
       Math.round(tx.chargeAmount*100)!==order.quote.total || (charge && tx.id!==charge.transactionId))return null;
    const state=statuses[tx.status];
    if(!state)return null;
    if(!charge && tx.pixInformation?.qrCode){
      const expiresAt=Date.parse(tx.pixInformation.expiresAt);
      charge={transactionId:tx.id,totalCents:order.quote.total,code:tx.pixInformation.qrCode,expiresAt:Number.isFinite(expiresAt)?expiresAt:null};
      await saveOnce(base+'recuperado',charge);
    }
    await rememberState(base,state);
    return result(base,order,charge);
  }
  return async ({key,body,callback,signature,pagouEvent,nervaEvent,codefyEvent,fruitfyEvent})=>{
    if(fruitfyEvent){
      const {id,cents,state}=fruitfyEvent;
      const numero=await read('fruitfy/pedidos/'+id);
      if(!validOrderNumber(numero))return [503,{}];
      const base='vendas/'+numero+'/';
      const order=await read(base+'pedido');
      if(order?.provider!=='fruitfy' || order.quote.total!==cents)return [409,{}];
      const verified=await reconcile(base,order,await savedCharge(base),id);
      if(!verified || (state!==verified.providerState && state!=='pending' &&
        !(state==='paid' && ['refunded','charged_back'].includes(verified.providerState))))return [503,{}];
      if(['paid','pending'].includes(verified.status) && !await syncTracking(base,order))return [503,{}];
      await saveOnce(base+'conciliacao/webhook/'+state,{at:new Date().toISOString(),transactionId:id,state:verified.providerState});
      return [200,{}];
    }
    if(codefyEvent){
      const {numero,id,state,cents}=codefyEvent;
      const base='vendas/'+numero+'/';
      const order=await read(base+'pedido');
      if(!order)return [503,{}];
      if(order.provider!=='codefy' || order.quote.total!==cents)return [409,{}];
      const verified=await reconcile(base,order,await savedCharge(base),id);
      if(!verified)return [503,{}];
      if(await read(base+'paid') && !await syncTracking(base,order))return [503,{}];
      if(verified.providerState!==state && !(state==='paid' && verified.providerState==='refunded'))return [503,{}];
      await saveOnce(base+'conciliacao/webhook/'+state,{at:new Date().toISOString(),transactionId:id,state:verified.providerState});
      return [200,{}];
    }
    if(nervaEvent){
      const base='vendas/'+nervaEvent.numero+'/';
      const order=await read(base+'pedido');
      if(!order)return [503,{outcome:'pedido_indisponivel'}];
      if(order.provider!=='pixnerva' || order.environment!=='production')return [409,{outcome:'ambiente_divergente'}];
      if(nervaEvent.amount!==order.quote.total)return [409,{outcome:'valor_divergente'}];
      const verified=await reconcile(base,order,await savedCharge(base),nervaEvent.saleId);
      if(!verified)return [409,{outcome:'cobranca_divergente'}];
      if(nervaEvent.event==='sale.paid' && !['paid','refunded','charged_back'].includes(verified.providerState))
        return [503,{outcome:'aguardando_confirmacao_da_api',state:verified.status}];
      if(['pending','paid'].includes(verified.status) && !await syncTracking(base,order))
        return [503,{outcome:'rastreamento_pendente',state:verified.status}];
      return [200,{outcome:'conciliado',state:verified.status,providerState:verified.providerState}];
    }
    if(pagouEvent){
      const base='vendas/'+pagouEvent.numero+'/';
      const order=await read(base+'pedido');
      if(!order || order.provider!=='pagou')return [200,{}];
      if((pagouEvent.amount!=null && pagouEvent.amount!==order.quote.total) ||
        (pagouEvent.currency!=null && pagouEvent.currency!=='BRL') ||
        (pagouEvent.method!=null && pagouEvent.method!=='pix'))return [409,{}];
      const receipt=pagouEvent.eventId ? base+'eventos/'+hash(pagouEvent.eventId) : null;
      if(receipt && await read(receipt))return [200,{}];
      const verified=await reconcile(base,order,await savedCharge(base),pagouEvent.transactionId);
      if(!verified)return [409,{}];
      if(['pending','paid'].includes(verified.status) && !await syncTracking(base,order))return [503,{}];
      if(receipt)await saveOnce(receipt,true);
      return [200,{}];
    }
    if(callback){
      if(!validOrderNumber(callback) || typeof signature!=='string' || !/^[a-f0-9]{64}$/.test(signature) ||
        !timingSafeEqual(Buffer.from(sign(callback)),Buffer.from(signature)))return [403,{}];
      let numero=callback;
      if(callback===callbackSlot){
        const tx=body.transaction;
        if(typeof tx?.id!=='string' || !tx.id || tx.id.length>160)return [400,{}];
        numero=tx.identifier ?? tx.clientIdentifier;
        if(numero==null){
          const verified=await lookup(tx.id,'id');
          if(!verified || verified.id!==tx.id)return [503,{}];
          numero=verified.clientIdentifier;
        }
        if(!validOrderNumber(numero))return [400,{}];
      }
      const base='vendas/'+numero+'/';
      const order=await read(base+'pedido');if(!order)return [404,{}];
      if(order.provider && order.provider!=='kirvus')return [403,{}];
      const charge=await read(base+'pix') || await read(base+'recuperado');
      if(!charge?.webhookTokenHash){
        const verified=await reconcile(base,order,charge);
        if(verified && ['pending','paid'].includes(verified.status) && !await syncTracking(base,order))return [503,{}];
        return [verified && !(verified.status==='pending' && body.event!=='TRANSACTION_CREATED')?200:503,{}];
      }
      let state;
      try{state=pixEventState(body,charge);}catch{return [403,{}];}
      await rememberState(base,state);
      if((state==='pending' || state==='paid') && !await syncTracking(base,order))return [503,{}];
      return [200,{}];
    }
    if(typeof key!=='string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(key))return [400,{error:'Chave do pedido inválida.'}];
    const numero=orderNumber(key), base='vendas/'+numero+'/';
    if(body.consultar===true){
      const order=await read(base+'pedido');
      if(!order)return [404,{error:'Pedido não encontrado.'}];
      const charge=await savedCharge(base);
      const saved=await result(base,order,charge);
      if(saved.status==='processing' || (['pending','expired'].includes(saved.status) && body.atualizar===true)){
        const verified=await reconcile(base,order,charge);
        if(verified){
          if(['pending','paid'].includes(verified.status))await tryTracking(base,order);
          return [200,verified];
        }
      }
      if(charge && ['pending','paid'].includes(saved.status))await tryTracking(base,order);
      return [200,saved];
    }
    let totals;
    const buyer=address.normalizeAddress(body.address);
    if(Object.keys(address.addressErrors(buyer)).length)return [422,{error:'Revise o endereço, o telefone e o CPF.'}];
    try{totals=quote(body);}catch(e){if(e instanceof RangeError)return [422,{error:e.message}];throw e;}
    if(body.expectedTotal!==totals.total)return [422,{error:'O total mudou. Atualize o checkout e confira o valor antes de continuar.'}];
    if(typeof body.note!=='string' || body.note.length>200)return [422,{error:'Nota do pedido inválida.'}];
    const {cpf,...shippingAddress}=buyer;
    const fingerprint=createHmac('sha256',secret).update(JSON.stringify([totals,buyer,body.note])).digest('hex');
    const prior=await read(base+'pedido');
    if(!prior && allowCreation && !await allowCreation(buyer.cpf,numero))return [429,{error:'Muitas emissões em sequência. Aguarde alguns minutos e consulte seus pedidos anteriores.'}];
    if(!['kirvus','pagou','pixnerva','codefy','fruitfy'].includes(newProvider) || (newProvider==='fruitfy' && !fruitfy) || (newProvider==='pixnerva' && !pixnerva) || (newProvider==='codefy' && !codefy))
      throw Error('Provedor padrão indisponível');
    const pilot=!prior && newProvider==='kirvus' && pixnerva && selectPilot && await selectPilot(numero,totals);
    const provider=pilot?'pixnerva':newProvider;
    const order={numero,provider,...(provider==='pixnerva'?{environment:'production'}:{}),...(pilot?{pilot:'drift-1'}:{}),
      externalRef:numero,createdAt:new Date().toISOString(),quote:totals,shippingAddress,note:body.note,fingerprint,
      attribution:trackingParameters(body.attribution)};
    order.tiktokCatalog = {id:tiktokCatalog.catalogId, offer:body.catalog, utmifyProductIds:true,
      lines:tiktokCatalog.orderContents(body.catalog, totals.items, body.landingSkus)};
    if(!prior && body.cartEvidence && typeof body.cartEvidence==='object' && !Array.isArray(body.cartEvidence)){
      const offer=[canada,drift,shoes].find(entry=>entry.id===body.catalog);
      recordCartEvidence(order,body.cartEvidence,offer.route,utmPayload(order,null).products);
    }
    if(prior || !await saveOnce(base+'pedido',order)){
      const saved=prior || await read(base+'pedido');
      if(saved.fingerprint!==fingerprint)return [409,{error:'Este pedido já foi enviado com outra seleção. Reabra o pedido original.'}];
      const existing=await savedCharge(base);
      if(['pixnerva','pagou','codefy','fruitfy'].includes(saved.provider) && !existing?.code){
        const verified=await reconcile(base,saved,existing);
        if(verified){
          if(['pending','paid'].includes(verified.status))await tryTracking(base,saved);
          return [200,verified];
        }
      }
      if(saved.provider==='pixnerva' && !existing && (await result(base,saved,null)).status==='processing'){
        const age=Date.now()-Date.parse(saved.createdAt);
        if(age>=120000 && age<23*3600000){
          // Only an explicit repeat supplies the original buyer, verified above by fingerprint.
          const recovered=await pixnerva.issue({identifier:numero,createdAt:saved.createdAt,totalCents:saved.quote.total,quote:saved.quote},buyer);
          await saveOnce(base+'pix',{...recovered,issuedAt:Date.now()});
          const persisted=await savedCharge(base);
          if(persisted?.code)await tryTracking(base,saved);
          return [200,await result(base,saved,persisted)];
        }
      }
      return [200,await result(base,saved,existing)];
    }
    let charge;
    const intent={identifier:numero,createdAt:order.createdAt,totalCents:totals.total,quote:totals};
    try {
      if(order.provider==='fruitfy'){
        charge=await fruitfy.issue(intent,buyer,body.catalog,order.attribution);
      }else if(order.provider==='codefy'){
        const route=[drift,shoes].find(product=>product.id===body.catalog)?.route || '/';
        const description=body.catalog===shoes.id ? 'Tenis esportivo' : totals.product;
        charge=await codefy.issue({...intent,description},buyer,'https://ofertashop-kitmalas.vercel.app'+route,order.attribution);
      }else charge=order.provider==='pixnerva' ? await pixnerva.issue(intent,buyer) : order.provider==='pagou' ? await pagou.issue(intent,buyer)
      : await issue(intent,buyer,callbackBase+'?pedido='+callbackSlot+'&assinatura='+sign(callbackSlot));}
    catch(error){
      if(error instanceof PixGatewayError || error instanceof PagouError || error instanceof NervaError || error instanceof CodefyError || error instanceof FruitfyError){
        const diagnostic={at:new Date().toISOString(),httpStatus:error.httpStatus,transactionFailed:Boolean(error.transactionFailed),
          ...(error instanceof PagouError ? error.diagnostic : {})};
        await saveOnce(base+'resposta-emissao',diagnostic);
        if(error instanceof PagouError && error.httpStatus===422)
          console.warn('Validação Pagou.ai',numero,JSON.stringify(error.diagnostic));
        if(error.transactionFailed || [400,401,403,422].includes(error.httpStatus))await rememberState(base,'failed');
      }
      return [202,await result(base,order,null)];
    }
    charge.issuedAt=Date.now();
    await saveOnce(base+'pix',charge);
    if(['pagou','pixnerva','codefy','fruitfy'].includes(order.provider) && !charge.code){
      const verified=await reconcile(base,order,charge);
      if(verified){
        if(['paid','pending'].includes(verified.status))await tryTracking(base,order);
        return [201,verified];
      }
    }
    if(charge.code)await tryTracking(base,order);
    return [201,await result(base,order,charge)];
  };
}
