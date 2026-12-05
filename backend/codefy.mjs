import {createHmac,timingSafeEqual} from 'node:crypto';

const base='https://usecodefy.com/api/v1';
const states=new Set(['pending','paid','expired','refunded']);
const orderFormat=/^MV-[a-f0-9]{32}$/;
export class CodefyError extends Error {
  constructor(httpStatus) {
    super('Codefy HTTP '+httpStatus);
    this.httpStatus=httpStatus;
  }
}

export function makeCodefy({publicKey,secretKey,callbackUrl,signingKey,fetcher=fetch}) {
  const headers={'x-public-key':publicKey,'x-secret-key':secretKey};
  const signature=numero=>createHmac('sha256',signingKey).update('codefy/callback/'+numero).digest('hex');
  async function request(path,body) {
    const response=await fetcher(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:body?{...headers,'content-type':'application/json'}:headers,body:body?JSON.stringify(body):undefined});
    if(!response.ok)throw new CodefyError(response.status);
    const data=await response.json();
    if(data?.success!==true)throw Error('Resposta Codefy inconclusiva.');
    return data;
  }
  function verify(tx,numero,total,id) {
    if(!tx || typeof tx.id!=='string' || !tx.id || (id && tx.id!==id) || tx.external_id!==numero ||
      !states.has(tx.status) || tx.sandbox===true || tx.livemode===false || (tx.currency!=null && tx.currency!=='BRL') ||
      (tx.payment_method!=null && String(tx.payment_method).toLowerCase()!=='pix') ||
      !['number','string'].includes(typeof tx.amount) || Math.round(Number(tx.amount)*100)!==total)return null;
    const expires=Date.parse(tx.expires_at);
    return {state:tx.status,charge:{transactionId:tx.id,totalCents:total,code:typeof tx.pix_code==='string'?tx.pix_code:'',
      expiresAt:Number.isFinite(expires)?expires:null}};
  }
  return {
    async verifyAccount(){
      const {account}=await request('/me');
      if(account?.status!=='active' || account.livemode!==true || !['live','production'].includes(account.environment))
        throw Error('Conta de produção Codefy não confirmada.');
    },
    async issue(intent,buyer,originUrl,attribution){
      const url=new URL(callbackUrl);
      url.searchParams.set('token',signature(intent.identifier));
      const trackingParameters=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term','sck']
        .filter(key=>attribution?.[key]).map(key=>[key,attribution[key]]));
      const {transaction}=await request('/gateway/pix/receive',{amount:intent.totalCents/100,external_id:intent.identifier,
        description:intent.quote.product,origin_url:originUrl,callbackUrl:url.href,trackingParameters,
        customer:{name:buyer.nome,cpf:buyer.cpf,email:buyer.email,phone:buyer.telefone}});
      const verified=verify(transaction,intent.identifier,intent.totalCents);
      if(!verified || verified.state!=='pending')throw Error('Consultar transação original Codefy.');
      return verified.charge;
    },
    async lookup(order,id){
      try {
        const {transaction}=await request('/gateway/transactions/'+encodeURIComponent(id || order.numero));
        return verify(transaction,order.numero,order.quote.total,id);
      } catch(error){if(error instanceof CodefyError && error.httpStatus===404)return null;throw error;}
    },
    async webhook(req,handle){
      if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
      if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return new Response(null,{status:415});
      const token=new URL(req.url).searchParams.get('token');
      if(!/^[a-f0-9]{64}$/.test(token || ''))return new Response(null,{status:403});
      let body;
      try{
        let size=0;const chunks=[];
        for await(const chunk of req.body){size+=chunk.length;if(size>16384)return new Response(null,{status:413});chunks.push(chunk);}
        body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      }catch{return new Response(null,{status:400});}
      const numero=body?.external_id;
      if(!orderFormat.test(numero) || !timingSafeEqual(Buffer.from(token),Buffer.from(signature(numero))))return new Response(null,{status:403});
      if(typeof body.id!=='string' || !body.id || body.id.length>160 || !['paid','expired','refunded'].includes(body.status) ||
        !['number','string'].includes(typeof body.amount))return new Response(null,{status:400});
      try{
        const [status]=await handle({codefyEvent:{numero,id:body.id,state:body.status,cents:Math.round(Number(body.amount)*100)}});
        return new Response(null,{status});
      }catch{return new Response(null,{status:503});}
    }
  };
}
