import {createHmac, timingSafeEqual} from 'node:crypto';

const hosts = {production:'https://api.pagou.ai', sandbox:'https://api.sandbox.pagou.ai'};
const states = {pending:'pending', processing:'pending', processed:'pending', paid:'paid',
  expired:'expired', canceled:'canceled', refused:'failed', refunded:'refunded', chargedback:'charged_back'};
const validId = value => (typeof value === 'string' || Number.isSafeInteger(value)) && /^[a-zA-Z0-9_-]{1,100}$/.test(String(value));

export class PagouError extends Error {
  constructor(status, diagnostic = {}) {
    super('Pagou.ai HTTP ' + status);
    this.httpStatus = status;
    this.diagnostic = diagnostic;
  }
}

// Keep field paths and the provider's request ID, never the rejected buyer values.
function validationDiagnostic(problem) {
  const allowed = /^(?:buyer(?:\.(?:name|email|phone|document(?:\.(?:number|type))?|address(?:\.(?:street|city|state|number|zipCode|neighborhood|country|complement))?))?|products(?:\.\d+(?:\.(?:name|price|quantity|tangible|sku))?)?|external_ref|amount|method|currency|notify_url|ip_address)$/;
  const errors = problem?.errors;
  const paths = Array.isArray(errors) ? errors.map(e => e?.field ?? e?.path) : Object.keys(errors ?? {});
  const fields = [...new Set(paths.map(p => Array.isArray(p) ? p.join('.') : p).filter(p => typeof p === 'string' && allowed.test(p)))];
  const requestId = typeof problem?.requestId === 'string' && /^[a-f0-9-]{32,36}$/i.test(problem.requestId) ? problem.requestId : undefined;
  const summary = [problem?.title,problem?.detail,problem?.message,...(Array.isArray(errors) ? errors.map(e=>e?.message) : [])].filter(v=>typeof v==='string').join(' ').toLowerCase();
  const hints = [
    ['address',/endere[cç]o|\baddress\b/],['document',/\bcpf\b|\bdocument/],
    ['ip_address',/\bip[_ ]?address\b|\bip do/],['phone',/telefone|\bphone\b/],
    ['email',/e-?mail/],['name',/nome completo|full name/],['products',/produto|product/],
    ['permission',/permiss[aã]o|unauthorized|not enabled|n[aã]o habilitado/]
  ].filter(([,pattern])=>pattern.test(summary)).map(([hint])=>hint);
  return {fields,requestId,hints};
}

export function makePagou({token, environment, webhookUrl, fetchImpl = fetch}) {
  async function request(path, payload) {
    if (!token || !Object.hasOwn(hosts, environment)) throw Error('Configuração Pagou.ai incompleta');
    const res = await fetchImpl(hosts[environment] + '/v2/transactions' + path, {
      method:payload ? 'POST' : 'GET', redirect:'error', signal:AbortSignal.timeout(8500),
      headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
      body:payload ? JSON.stringify(payload) : undefined
    }).catch(() => { throw new PagouError(0); });
    if (!res.ok) {
      const problem = await res.json().catch(() => null);
      throw new PagouError(res.status,validationDiagnostic(problem));
    }
    const result = await res.json();
    if (result.success !== true || !result.data) throw Error('Resposta Pagou.ai incompleta');
    return result;
  }

  async function issue(order, buyer) {
    const url = new URL(webhookUrl);
    url.searchParams.set('pedido', order.identifier);
    const payload = {
      external_ref:order.identifier, amount:order.totalCents, currency:'BRL', method:'pix', notify_url:url.href,
      buyer:{name:buyer.nome, email:buyer.email, phone:'+55' + buyer.telefone.replace(/\D/g,''),
        document:{type:'CPF',number:buyer.cpf},
        address:{street:buyer.endereco,number:buyer.numero,complement:buyer.complemento || undefined,
          neighborhood:buyer.bairro,city:buyer.cidade,state:buyer.estado,zipCode:buyer.cep.replace(/\D/g,''),country:'BR'}},
      products:order.quote.items.map(item => ({sku:item.productId ?? 'canada-' + item.id,
        name:order.quote.product + ' — ' + item.color, price:item.unitCents, quantity:item.quantity, tangible:true}))
    };
    let data;
    try {
      ({data} = await request('',payload));
    } catch (error) {
      if (!(error instanceof PagouError) || (error.httpStatus !== 0 && error.httpStatus !== 409 && error.httpStatus < 500)) throw error;
      const saved = {numero:order.identifier,createdAt:order.createdAt,shippingAddress:buyer,quote:order.quote};
      const id = await findId(saved);
      if (id) {
        const verified = await lookup(saved,id);
        if (!verified) throw Error('Referência divergente na recuperação Pagou.ai');
        return verified.state === 'pending' ? verified.charge : {...verified.charge,code:null};
      }
      if (error.httpStatus === 409) throw error;
      // The account has no matching charge. Replay the same unique external_ref once.
      ({data} = await request('',payload));
    }
    if (!validId(data.id) || data.method !== 'pix' || data.currency !== 'BRL' || data.amount !== order.totalCents ||
        (data.external_ref != null && data.external_ref !== order.identifier)) throw Error('Cobrança divergente');
    const charge = toCharge(data, order.identifier);
    // A creation response, including a status of paid, never settles the order.
    if (data.status !== 'pending' && data.status !== 'processing') charge.code = null;
    return charge;
  }

  async function findId(order) {
    // List responses contain payment.external_ref. Detail responses contain external_ref at the root.
    const params = new URLSearchParams({email:order.shippingAddress.email,limit:'100',
      dateFrom:new Date(Date.parse(order.createdAt)-60000).toISOString(), currency:'BRL'});
    let cursor;
    do {
      if (cursor) params.set('cursor',cursor);
      const page = await request('?' + params);
      const found = page.data.find(row => row.payment?.external_ref === order.numero);
      if (found) return found.id;
      if (page.next_cursor && page.next_cursor === cursor) throw Error('Cursor repetido');
      cursor = page.next_cursor;
    } while (cursor);
    return null;
  }

  async function lookup(order, transactionId) {
    transactionId ??= await findId(order);
    if (!validId(transactionId)) return null;
    const {data} = await request('/' + encodeURIComponent(transactionId));
    if (String(data.id) !== String(transactionId) || data.external_ref !== order.numero ||
        data.method !== 'pix' || data.currency !== 'BRL' || data.amount !== order.quote.total) return null;
    if (data.status === 'paid' && data.paid_amount != null && data.paid_amount !== order.quote.total) return null;
    const state = Object.hasOwn(states,data.status) ? states[data.status] : null;
    return state ? {state,charge:toCharge(data,order.numero)} : null;
  }
  return {issue,lookup};
}

function toCharge(data, reference) {
  const expires = Date.parse(data.pix?.expiration_date);
  return {provider:'pagou', externalRef:reference, transactionId:String(data.id), totalCents:data.amount,
    code:typeof data.pix?.qr_code === 'string' && data.pix.qr_code.trim() ? data.pix.qr_code : null,
    expiresAt:Number.isFinite(expires) ? expires : null};
}

export function verifyPagouSignature(raw, headers, token, now = Date.now()) {
  const stamp = headers.get('x-pagou-timestamp'), signature = headers.get('x-pagou-signature');
  if (stamp === null && signature === null) return 'unsigned';
  if (!token || !/^\d{10}$/.test(stamp) || !/^sha256=[a-f0-9]{64}$/.test(signature) ||
      Math.abs(now / 1000 - Number(stamp)) > 300) return 'invalid';
  const digest = createHmac('sha256',token).update(stamp + '.').update(raw).digest();
  return timingSafeEqual(digest,Buffer.from(signature.slice(7),'hex')) ? 'signed' : 'invalid';
}

export async function pagouNotification(request, handle, token) {
  const reply = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if (request.method !== 'POST') return reply(405);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return reply(415);
  const chunks = [];
  let length = 0;
  for await (const chunk of request.body ?? []) {
    length += chunk.length;
    if (length > 96 * 1024) return reply(413);
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks);
  const auth = verifyPagouSignature(raw,request.headers,token);
  if (auth === 'invalid') return reply(403);
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400);
  if (body.event && body.event !== 'transaction') return reply(200);
  const data = body.data ?? body;
  const hint = new URL(request.url).searchParams.get('pedido');
  const numero = data.correlation_id ?? data.external_ref ?? hint;
  if (!/^MV-[0-9a-f]{32}$/.test(numero)) return reply(hint ? 400 : 200);
  if (!validId(data.id) || (hint && hint !== numero)) return reply(400);
  if (auth === 'signed' && !validId(body.id)) return reply(400);
  try {
    const [status] = await handle({pagouEvent:{numero,transactionId:String(data.id),
      amount:data.amount, currency:data.currency, method:data.method,
      eventId:auth === 'signed' ? String(body.id) : null}});
    return reply(status);
  } catch { return reply(503); }
}
