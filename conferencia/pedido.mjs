import { get, put, del } from '@vercel/blob';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createPixCharge, pixEventState } from '../backend/kirvuspay.mjs';
import address from '../public/endereco.js';
import catalog from '../public/catalog.js';

const base = 'https://app.kirvuspay.com.br/api/v1';
const origin = 'https://' + (process.env.VERCEL_PROJECT_PRODUCTION_URL || 'kaio-conferencia-pix.vercel.app');
const total = Math.round(catalog.price * 100) + 1750 - 500;
const options = { access:'private', addRandomSuffix:false, contentType:'application/json' };
const hash = value => createHash('sha256').update(value).digest();
const orderId = () => 'conferencia-' + hash(process.env.PIX_ACCESS).toString('hex').slice(0,24);
const file = name => orderId() + '/' + name + '.json';

async function read(name) {
  const object = await get(file(name),{access:'private',useCache:false});
  return object ? new Response(object.stream).json() : null;
}
async function write(name,value) {
  return put(file(name),JSON.stringify(value),options);
}
function headers() {
  return {'x-public-key':process.env.KIRVUS_PUBLIC_KEY,'x-secret-key':process.env.KIRVUS_SECRET_KEY};
}
async function confirmedState(charge) {
  for (const state of ['charged_back','refunded','paid','canceled','expired','failed']) {
    if (await read(state)) return state;
  }
  return Number.isFinite(charge.expiresAt) && Date.now() >= charge.expiresAt ? 'expired' : 'pending';
}
function visible(charge,state) {
  return {state,total:charge.totalCents,expiresAt:charge.expiresAt,code:state==='pending'?charge.code:undefined};
}
async function remember(name,value) {
  try { await write(name,value); }
  catch (error) { if (!await read(name)) throw error; }
}

async function recover(existing, expectedTotal = existing.totalCents) {
  const url = new URL(base+'/gateway/transactions');
  url.searchParams.set('clientIdentifier',orderId());
  const response = await fetch(url,{headers:headers(),redirect:'error',signal:AbortSignal.timeout(9000)});
  if (!response.ok) return existing ? visible(existing,await confirmedState(existing)) : {state:'processing'};
  const data = await response.json();
  if (!data.id || data.clientIdentifier !== orderId() || data.currency !== 'BRL' || data.paymentMethod !== 'PIX' ||
      Math.round(data.chargeAmount*100) !== expectedTotal || (existing && existing.transactionId !== data.id))
    return {state:'processing'};
  const states={PENDING:'pending',COMPLETED:'paid',CANCELED:'canceled',FAILED:'failed',REFUNDED:'refunded',EXPIRED:'expired',CHARGED_BACK:'charged_back'};
  const state=states[data.status];
  if (!state) return {state:'processing'};
  const code=data.pixInformation?.qrCode || existing?.code;
  if (state==='pending' && !code) return {state:'processing'};
  const expiresAt=Date.parse(data.pixInformation?.expiresAt);
  const recovered=existing || {transactionId:data.id,totalCents:expectedTotal,code,expiresAt:Number.isFinite(expiresAt)?expiresAt:null};
  if (!existing) await remember('recuperado',recovered);
  if (state!=='pending') await remember(state,true);
  return visible(recovered,await confirmedState(recovered));
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const send = (status,body) => res.status(status).json(body);
  try {
    if (!process.env.KIRVUS_PUBLIC_KEY || !process.env.KIRVUS_SECRET_KEY || !process.env.PIX_ACCESS)
      return send(503,{error:'Configuração do Pix pendente.'});
    if (req.query?.notificar) {
      if (req.query.notificar !== hash('aviso/'+process.env.PIX_ACCESS).toString('hex')) return send(404,{});
      if (req.method !== 'POST') return send(405,{});
      const body=req.body;
      const charge=await read('charge') || await read('recuperado');
      if (!charge) return send(503,{});
      if (!charge.webhookTokenHash) {
        if (body?.transaction?.id !== charge.transactionId) return send(403,{});
        const verified=await recover(charge);
        return send(verified.state==='processing' || (verified.state==='pending' && body.event!=='TRANSACTION_CREATED') ? 503 : 200,{});
      }
      let state;
      try { state=pixEventState(body,charge); } catch { return send(403,{}); }
      if (state && state!=='pending' && !await read(state)) {
        try { await write(state,true); } catch(e) { if(!await read(state)) throw e; }
      }
      return send(200,{received:true});
    }
    const authorization=req.headers.authorization || '';
    if (!timingSafeEqual(hash(authorization),hash('Bearer '+process.env.PIX_ACCESS))) return send(403,{error:'Abra o link privado do pedido.'});
    if (req.method==='GET' && req.query?.validar==='1') {
      const response=await fetch(base+'/gateway/producer/credentials',{headers:headers(),redirect:'error',signal:AbortSignal.timeout(9000)});
      if (!response.ok) return send(502,{gatewayStatus:response.status});
      const data=await response.json();
      return send(200,{gatewayStatus:response.status,transactions:data.permissions?.includes('PRODUCER_TRANSACTIONS')===true});
    }
    if (!['GET','POST'].includes(req.method)) return send(405,{});
    const charge=await read('charge') || await read('recuperado');
    if (charge && req.method==='GET' && req.query?.atualizar==='1') return send(200,await recover(charge));
    if (charge) return send(200,visible(charge,await confirmedState(charge)));
    const issuance = await read('emissao');
    // Older issuance records predate the saved total and used a fixed Sedex quote.
    if (issuance) return send(200,await recover(null, issuance.totalCents ?? 11240));
    if (req.method==='GET') return send(200,{state:'ready',total});
    if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) return send(403,{});
    const buyer=address.normalizeAddress(req.body);
    if (!address.validCpf(buyer.cpf) || !address.validPhone(buyer.telefone) || !/^[\p{L}][\p{L}\p{M} .’'-]+$/u.test(buyer.nome) ||
      !buyer.nome || buyer.nome.length>100 || buyer.email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email))
      return send(422,{error:'Confira nome, e-mail, telefone com DDD e CPF.'});
    try { await write('emissao',{started:Date.now(),totalCents:total}); }
    catch (e) { if(await read('emissao')) return send(202,{state:'processing'}); throw e; }
    let result;
    try {
      result=await createPixCharge({publicKey:process.env.KIRVUS_PUBLIC_KEY,secretKey:process.env.KIRVUS_SECRET_KEY,
        apiBase:base,callbackUrl:origin+'/api/pedido?notificar='+hash('aviso/'+process.env.PIX_ACCESS).toString('hex')}, {identifier:orderId(),totalCents:total},buyer);
    } catch (e) {
      if (/HTTP (400|401|403|422)\./.test(e.message)) {
        await del(file('emissao'));
        return send(422,{error:'A KirvusPay recusou a emissão. Confira os dados e a habilitação da conta.'});
      }
      return send(202,{state:'processing'});
    }
    await write('charge',result);
    return send(201,visible(result,'pending'));
  } catch {
    return send(503,{error:'Não foi possível consultar o pedido. Reabra o mesmo link.'});
  }
}
