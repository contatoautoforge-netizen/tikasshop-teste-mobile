import {createHmac,randomUUID} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {createPixCharge} from '../backend/kirvuspay.mjs';
import {salesHandler} from '../backend/vendas.mjs';
import {makePagou,pagouNotification} from '../backend/pagou.mjs';
import {postUtmOrder} from '../backend/utmify.mjs';
import {makePixnerva,nervaWebhook} from '../backend/pixnerva.mjs';
import {fruitfyConfig,makeFruitfy} from '../backend/fruitfy.mjs';
import {makeCodefy} from '../backend/codefy.mjs';
const apiBase='https://app.kirvuspay.com.br/api/v1';
const callbackBase='https://kaio-conferencia-pix.vercel.app/api/vendas';
const publicKey=process.env.KIRVUS_PUBLIC_KEY,secretKey=process.env.KIRVUS_SECRET_KEY;
const newProvider=process.env.PIX_PROVIDER || 'kirvus';
const production=process.env.VERCEL_ENV==='production';
const fruitfy=production ? makeFruitfy(fruitfyConfig(process.env)) : undefined;
const signing=process.env.PIXNERVA_WEBHOOK_SECRET;
const codefy=production && process.env.CODEFY_PUBLIC_KEY && process.env.CODEFY_SECRET_KEY && secretKey
  ? makeCodefy({publicKey:process.env.CODEFY_PUBLIC_KEY,secretKey:process.env.CODEFY_SECRET_KEY,signingKey:secretKey,
    callbackUrl:'https://kaio-conferencia-pix.vercel.app/api/codefy-webhook'}) : undefined;
const pixnerva=production && process.env.PIXNERVA_API_KEY && signing
  ? makePixnerva({key:process.env.PIXNERVA_API_KEY}) : undefined;
async function readVersion(path) {
  const item=await get(path+'.json',{access:'private',useCache:false});
  return item ? {value:await new Response(item.stream).json(),etag:item.blob.etag} : null;
}
async function writeVersion(path,value,etag){
  const condition=etag===undefined ? {allowOverwrite:false} : {ifMatch:etag};
  const written=await put(path+'.json',JSON.stringify(value),{access:'private',addRandomSuffix:false,contentType:'application/json',...condition});
  return written.etag;
}
const handle=salesHandler({
  newProvider,
  codefy,
  fruitfy,
  pixnerva,
  pagou:makePagou({token:process.env.PAGOU_API_SECRET,
    environment:process.env.VERCEL_ENV==='production' ? 'production' : 'sandbox',
    webhookUrl:process.env.VERCEL_ENV==='production' ? 'https://kaio-conferencia-pix.vercel.app/api/pagou-webhook'
      : 'https://'+process.env.VERCEL_URL+'/api/pagou-webhook'}),
  secret:secretKey,callbackBase,publishOrder:process.env.VERCEL_ENV==='preview' ? undefined : postUtmOrder,
  read:async path=>(await readVersion(path))?.value,
  readVersion,
  writeVersion,
  insert:(path,value)=>put(path+'.json',JSON.stringify(value),{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json'}),
  async allowCreation(cpf,numero){
    const bucket=Math.floor(Date.now()/300000);
    const group=createHmac('sha256',secretKey).update(bucket+':'+cpf).digest('hex');
    for(let slot=0;slot<5;slot++){
      const path='limites/'+group+'/'+slot+'.txt';
      try{
        await put(path,numero,{access:'private',allowOverwrite:false,addRandomSuffix:false,ttlDays:1});
        return true;
      }catch(error){
        const saved=await get(path,{access:'private',useCache:false});
        if(!saved)throw error;
        if(await new Response(saved.stream).text()===numero)return true;
      }
    }
    return false;
  },
  issue:(order,buyer,callbackUrl)=>createPixCharge({publicKey,secretKey,apiBase,callbackUrl},order,buyer),
  async lookup(id,field='clientIdentifier'){
    const url=new URL(apiBase+'/gateway/transactions');url.searchParams.set(field,id);
    const res=await fetch(url,{headers:{'x-public-key':publicKey,'x-secret-key':secretKey},redirect:'error',signal:AbortSignal.timeout(8000)});
    return res.ok?res.json():null;
  }
});
export function receivePagou(request){
  return pagouNotification(request,handle,process.env.PAGOU_WEBHOOK_TOKEN);
}
export function receiveFruitfy(request){
  return fruitfy ? fruitfy.webhook(request,handle) : new Response(null,{status:503});
}
export function receiveCodefy(request){
  return codefy ? codefy.webhook(request,handle) : new Response(null,{status:503});
}
export function receivePixnerva(request){
  if(!pixnerva)return new Response(null,{status:503});
  const attempt=randomUUID();
  return nervaWebhook(request,signing,handle,{reference:pixnerva.reference,async audit(record){
    await writeVersion('vendas/'+record.numero+'/webhooks/'+attempt+'/'+record.stage,record);
    console.info('pixnerva_webhook',JSON.stringify({...record,attempt}));
  }});
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method==='HEAD'){
    const configured=publicKey && secretKey && (newProvider==='kirvus' || (newProvider==='codefy' && codefy) || (newProvider==='fruitfy' && fruitfy) || (newProvider==='pixnerva' && pixnerva) ||
      (newProvider==='pagou' && process.env.PAGOU_API_SECRET && process.env.PAGOU_WEBHOOK_TOKEN));
    if(configured)res.setHeader('X-Pix-Provider',newProvider);
    return res.status(configured?200:503).end();
  }
  if(req.method!=='POST')return res.status(405).json({error:'Use POST.'});
  if(!req.headers['content-type']?.startsWith('application/json'))return res.status(415).json({});
  if(!req.body || typeof req.body!=='object' || Array.isArray(req.body))return res.status(400).json({});
  const {cartEvidence,...original}=req.body;
  if(JSON.stringify(original).length>20000)return res.status(400).json({});
  // Discard oversized optional diagnostics. The established checkout payload has its original limit.
  if(cartEvidence!==undefined && JSON.stringify(cartEvidence).length>3000000)delete req.body.cartEvidence;
  if(!publicKey || !secretKey)return res.status(503).json({error:'Pix temporariamente indisponível.'});
  try{
    const [status,reply]=await handle({key:req.headers['idempotency-key'],body:req.body,callback:req.query.pedido,signature:req.query.assinatura});
    return res.status(status).json(reply);
  }catch{return res.status(503).json({error:'Não foi possível confirmar agora. Consulte o mesmo pedido novamente.'});}
}
