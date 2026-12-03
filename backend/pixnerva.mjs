import {createHmac,timingSafeEqual} from 'node:crypto';
const root='https://pixnerva.com.br/api/sales';
const idOK=v=>typeof v==='string' && /^[\w-]{1,128}$/.test(v);
const states=new Set(['pending','paid','failed','expired','refunded']);
const amountCents=value=>{
  if(typeof value!=='number' && !(typeof value==='string' && /^\d+(?:\.\d{1,2})?$/.test(value)))return NaN;
  const n=Number(value);
  return Number.isFinite(n) && n>=0 ? Math.round(n*100) : NaN;
};
export const prefix='tikasshop-prod-';
export const webhookUrl='https://kaio-conferencia-pix.vercel.app/api/pixnerva-webhook';
export class NervaError extends Error {
  constructor(httpStatus){super('Pixnerva HTTP '+httpStatus);this.httpStatus=httpStatus;}
}
export function makePixnerva({key,fetchImpl=fetch}) {
  async function request(path, payload, ref){
    if(!key)throw Error('Chave Pixnerva ausente');
    const r=await fetchImpl(root+path,{method:payload?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8500),
      headers:{'x-api-key':key,...(payload?{'content-type':'application/json','idempotency-key':ref}:{})},
      body:payload?JSON.stringify(payload):undefined});
    if(!r.ok)throw new NervaError(r.status);
    return r.json();
  }
  function decode(s,ref,cents,created){
    if(!idOK(s.id)||!states.has(s.status)||amountCents(s.amount)!==cents||
      (s.externalId!=null && s.externalId!==ref)||(s.paymentMethod!=null && s.paymentMethod!=='PIX')||
      (s.currency!=null && s.currency!=='BRL'))throw Error('Cobrança Pixnerva divergente');
    const at=Date.parse(s.createdAt || created);
    const deadline=Date.parse(s.expiresAt);
    return {provider:'pixnerva',externalRef:ref,saleId:s.id,transactionId:s.transactionId??null,
      totalCents:cents,expiresAt:Number.isFinite(deadline)?deadline:at+1800000,
      code:typeof s.pixCode==='string' && s.pixCode.trim()?s.pixCode:null};
  }
  async function lookup(order,known,notified){
    const ref=prefix+order.numero;
    let id=known?.saleId || notified;
    if(id && notified && id!==notified)return null;
    if(!id){
      const query=new URLSearchParams({search:order.shippingAddress.email,startDate:order.createdAt,limit:'20'});
      for(let page=1;page<=10;page++){
        query.set('page',String(page));
        const list=await request('?'+query);
        const found=list.data.find(s=>s.externalId===ref);
        if(found){id=found.id;break;}
        // Some list responses omit externalId. Confirm the reference on the detail before binding a payment.
        for(const item of list.data){
          if(item.externalId!=null || !idOK(item.id) || Math.round(item.amount*100)!==order.quote.total)continue;
          const detail=await request('/'+encodeURIComponent(item.id));
          if(detail.id===item.id && detail.externalId===ref){id=item.id;break;}
        }
        if(id)break;
        if(list.data.length<20 || page*20>=list.total)break;
      }
    }
    if(!idOK(id))return null;
    const s=await request('/'+encodeURIComponent(id));
    if(s.id!==id || (!known?.saleId && s.externalId!==ref) || (known?.transactionId && known.transactionId!==s.transactionId))return null;
    const charge=decode(s,ref,order.quote.total,order.createdAt);
    return {state:s.status,charge};
  }
  async function issue(order,buyer){
    const ref=prefix+order.identifier;
    if(order.totalCents<1||order.totalCents>1000000)throw new NervaError(422);
    const payload={amount:order.totalCents/100,externalId:ref,postbackUrl:webhookUrl,description:order.quote.product,expirationInSeconds:1800,
      customer:{document:buyer.cpf,name:buyer.nome,email:buyer.email,phone:buyer.telefone},
      items:order.quote.items.map(i=>({description:order.quote.product+' — '+i.color,quantity:i.quantity,unitPrice:i.unitCents/100,tangible:true}))};
    let s;
    try{s=await request('',payload,ref);}catch(error){
      if(error instanceof NervaError && error.httpStatus<500 && error.httpStatus!==409)throw error;
      const recovered=await lookup({numero:order.identifier,quote:order.quote,shippingAddress:buyer,createdAt:order.createdAt});
      if(recovered)return {...recovered.charge,code:recovered.state==='pending'?recovered.charge.code:null};
      if(error.httpStatus===409 || Date.now()-Date.parse(order.createdAt)>=23*3600000)throw error;
      s=await request('',payload,ref);
    }
    const charge=decode(s,ref,order.totalCents,order.createdAt);
    return {...charge,code:s.status==='pending'?charge.code:null};
  }
  async function reference(saleId){
    if(!idOK(saleId))return null;
    const detail=await request('/'+encodeURIComponent(saleId));
    if(detail.id!==saleId)throw Error('Resposta de outra cobrança');
    return detail.externalId;
  }
  return {issue,lookup,reference};
}
export async function nervaWebhook(req,secret,handle,{audit=async()=>{},reference}={}){
  const reply=status=>new Response(null,{status});
  if(req.method!=='POST')return reply(405);
  const stamp=req.headers.get('x-pixnerva-timestamp'),signature=req.headers.get('x-pixnerva-signature');
  const rejectAuth=()=>{console.warn('pixnerva_webhook',JSON.stringify({receivedAt:new Date().toISOString(),authenticated:false,status:403}));return reply(403);};
  if(!secret||!/^\d{10}$/.test(stamp)||!/^([a-f0-9]{64})$/i.test(signature)||Math.abs(Date.now()/1000-Number(stamp))>300)return rejectAuth();
  const chunks=[];let size=0;
  for await (const c of req.body??[]){size+=c.length;if(size>65536)return reply(413);chunks.push(c);}
  const raw=Buffer.concat(chunks);
  const mac=createHmac('sha256',secret).update(stamp+'.').update(raw).digest();
  if(!timingSafeEqual(mac,Buffer.from(signature,'hex')))return rejectAuth();
  let message;try{message=JSON.parse(raw)}catch{return reply(400)}
  if(message?.previewProbe===true)return reply(400);
  const d=message?.data;
  if(!['sale.pending','sale.paid','sale.failed','sale.expired','sale.refunded','sale.status_changed'].includes(message?.event))return reply(200);
  if(!idOK(d?.id))return reply(400);
  const receivedAt=new Date().toISOString();
  const entry={source:'webhook',receivedAt,event:message.event,saleId:d.id,authenticated:true};
  let stage='referencia',status=503,outcome='repetir',state=null;
  try{
    const ref=d.externalId ?? await reference?.(d.id);
    if(typeof ref!=='string')throw Error('Referência indisponível');
    if(!ref.startsWith(prefix))return reply(200);
    const numero=ref.slice(prefix.length);
    if(!/^MV-[a-f0-9]{32}$/.test(numero))return reply(400);
    entry.numero=numero;
    stage='recepcao';
    const amount=amountCents(d.amount);
    if(Number.isSafeInteger(amount))entry.amountCents=amount;
    await audit({...entry,stage});
    if(!Number.isSafeInteger(amount) || (d.paymentMethod!=null && d.paymentMethod!=='PIX')){
      status=400;outcome='dados_invalidos';
    }else{
      stage='conciliacao';
      const [http,data]=await handle({nervaEvent:{numero,saleId:d.id,amount,event:message.event}});
      status=http;state=data?.state??null;outcome=data?.outcome??(http===200?'processado':'repetir');
      entry.providerState=data?.providerState??null;
    }
    stage='resultado';
    await audit({...entry,stage,status,state,outcome});
    return reply(status);
  }catch(error){
    console.warn('pixnerva_webhook',JSON.stringify({...entry,stage,status:503,outcome:'repetir',errorType:error?.name,providerHttp:error?.httpStatus}));
    if(entry.numero && stage==='conciliacao'){
      try{await audit({...entry,stage:'resultado',status:503,outcome:'repetir',state:null});}catch{}
    }
    return reply(503);
  }
}
