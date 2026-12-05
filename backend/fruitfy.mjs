import {timingSafeEqual} from 'node:crypto';

const base = 'https://api.fruitfy.io/api';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const statusMap = new Map(Object.entries({
  waiting_payment:'pending', pending:'pending', paid:'paid', refused:'failed', failed:'failed',
  canceled:'canceled', refunded:'refunded', chargeback:'charged_back'
}));
const notifications = new Map(Object.entries({
  order_waiting_payment:'pending', order_paid:'paid', order_canceled:'canceled', order_refunded:'refunded',
  order_chargeback:'charged_back', chargeback:'charged_back'
}));

export class FruitfyError extends Error {
  constructor(httpStatus) { super('Fruitfy HTTP '+httpStatus); this.httpStatus=httpStatus; }
}

export function fruitfyConfig(env) {
  return {token:env.FRUITFY_API_TOKEN,storeId:env.FRUITFY_STORE_UUID,webhookSecret:env.FRUITFY_WEBHOOK_SECRET,
    products:{'canada-v1':env.FRUITFY_PRODUCT_CANADA,'drift-v1':env.FRUITFY_PRODUCT_DRIFT,
      'olympikus-corre-veloz-v1':env.FRUITFY_PRODUCT_TENIS}};
}

export function makeFruitfy({token,storeId,webhookSecret,products,fetcher=fetch}) {
  if(!token || !uuid.test(storeId) || !/^[a-zA-Z0-9_-]{32,128}$/.test(webhookSecret || '') ||
     !['canada-v1','drift-v1','olympikus-corre-veloz-v1'].every(k=>products?.[k]?.trim())) return null;
  const headers={Authorization:'Bearer '+token,'Store-Id':storeId,Accept:'application/json','Content-Type':'application/json'};
  async function request(path,body) {
    const res=await fetcher(base+path,{method:body?'POST':'GET',headers,redirect:'error',
      signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined});
    if(!res.ok)throw new FruitfyError(res.status);
    const json=await res.json();
    if(json?.success===false)throw Error('Resposta Fruitfy inconclusiva.');
    return json.data ?? json;
  }
  return {
    async verifyAccount() {
      const {user}=await request('/me');
      if(user?.current_store?.uuid!==storeId || user.current_store.registration_status!=='approved')
        throw Error('Conta Fruitfy ainda não confirmada para produção.');
    },
    async issue(order,buyer,catalog,attribution) {
      const id=products[catalog];
      const quantity=order.quote.items.reduce((sum,item)=>sum+item.quantity,0);
      const value=Math.floor(order.totalCents/quantity), extra=order.totalCents%quantity;
      if(!id || !Number.isSafeInteger(order.totalCents) || value<1)throw Error('Oferta Fruitfy sem preço válido.');
      // The charge endpoint accepts only unit amounts. Allocate freight and discounts in integer cents.
      const items=[{id,value,quantity:quantity-extra}];
      if(extra)items.push({id,value:value+1,quantity:extra});
      const utm=Object.fromEntries(Object.entries(attribution||{}).filter(([k,v])=>
        ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].includes(k) && v));
      const data=await request('/pix/charge',{name:buyer.nome,email:buyer.email,phone:'55'+buyer.telefone,
        cpf:buyer.cpf,items,utm});
      const transactionId=data.order_uuid ?? data.order?.uuid;
      if(!uuid.test(transactionId) || data.total_gross_amount!=null && data.total_gross_amount!==order.totalCents)
        throw Error('Emissão Fruitfy sem referência ou com valor divergente.');
      const raw=data.pix?.code ?? data.pix_code ?? data.pix?.copy_paste ?? data.pix_copy_paste ?? data.qr_code;
      const code=typeof raw==='string' && raw.startsWith('000201') && raw.length<=4096 ? raw : '';
      const expiry=Date.parse(data.pix?.expires_at ?? data.expires_at);
      return {transactionId,productId:id,issuedCode:code,totalCents:order.totalCents,expiresAt:Number.isFinite(expiry)?expiry:null};
    },
    async lookup(order,charge) {
      if(!uuid.test(charge?.transactionId))return null;
      const r=await request('/order/'+charge.transactionId);
      const state=statusMap.get(r.status);
      if(Array.isArray(r.items) && (!r.items.length || r.items.some(item=>item.id!==charge.productId)))return null;
      if(!state || r.uuid!==charge.transactionId || r.payment_method!=='pix' ||
        (r.currency!=null && r.currency!=='BRL') || r.total_gross_amount!==order.quote.total ||
        (state==='paid' && (!r.paid_at || r.total_paid_amount!==order.quote.total)))return null;
      const raw=charge.issuedCode || r.pix?.code || r.pix_code;
      const code=typeof raw==='string' && raw.startsWith('000201') && raw.length<=4096 ? raw : '';
      return {state,code};
    },
    async webhook(req,handle) {
      if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
      const key=req.headers.get('X-Tikasshop-Webhook') || '';
      const a=Buffer.from(key), b=Buffer.from(webhookSecret);
      if(a.length!==b.length || !timingSafeEqual(a,b))return new Response(null,{status:403});
      if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return new Response(null,{status:415});
      let event;
      try {
        const chunks=[];let size=0;
        for await(const chunk of req.body){size+=chunk.length;if(size>65536)return new Response(null,{status:413});chunks.push(chunk);}
        event=JSON.parse(Buffer.concat(chunks).toString());
      } catch{return new Response(null,{status:400});}
      if(event?.store?.id!==storeId)return new Response(null,{status:403});
      const state=notifications.get(event.event),order=event.order;
      if(!state)return new Response(null,{status:204});
      if(!uuid.test(order?.id) || order.payment_method!=='pix' || order.currency!=='BRL' ||
        !Number.isSafeInteger(order.total_gross_amount))return new Response(null,{status:400});
      try {
        const [status]=await handle({fruitfyEvent:{id:order.id,cents:order.total_gross_amount,state}});
        return new Response(null,{status});
      } catch{return new Response(null,{status:503});}
    }
  };
}
