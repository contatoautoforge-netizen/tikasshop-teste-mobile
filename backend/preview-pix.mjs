import {get,put} from '@vercel/blob';
import {createHmac,randomUUID} from 'node:crypto';
import {salesHandler} from './vendas.mjs';
import {makePixnerva,nervaWebhook} from './pixnerva.mjs';

const token=process.env.PIXNERVA_PREVIEW_READ_WRITE_TOKEN;
const key=process.env.PIXNERVA_API_KEY, secret=process.env.PIXNERVA_PREVIEW_SECRET;
const signing=process.env.PIXNERVA_WEBHOOK_SECRET;
const ready=()=>process.env.VERCEL_ENV==='preview' && process.env.PIX_PROVIDER==='pixnerva' && key && secret && signing && token &&
  process.env.PIXNERVA_PREVIEW_STORE_ID==='store_P3GUseSCoBuTIHXE';
const options={access:'private',token};
async function readVersion(path){
  const b=await get('tikasshop/'+path+'.json',{...options,useCache:false});
  return b?{value:await new Response(b.stream).json(),etag:b.blob.etag}:null;
}
async function writeVersion(path,value,etag){
  const b=await put('tikasshop/'+path+'.json',JSON.stringify(value),{...options,addRandomSuffix:false,contentType:'application/json',
    ...(etag?{ifMatch:etag}:{allowOverwrite:false})});
  return b.etag;
}
const read=async path=>(await readVersion(path))?.value;
const pixnerva=makePixnerva({key});
const handle=salesHandler({newProvider:'pixnerva',pixnerva,secret,read,readVersion,writeVersion,insert:writeVersion,
  async publishOrder(payload){
    // Only the preview store receives the event. Exclude customer details from the test receipt.
    const {customer,...event}=payload;
    const path='tracking/'+event.orderId+'/'+event.status;
    try{await writeVersion(path,event);}catch(error){if(!await read(path))throw error;}
  },
  async allowCreation(cpf,numero){
    const id=createHmac('sha256',secret).update(Math.floor(Date.now()/300000)+':'+cpf).digest('hex');
    for(let i=0;i<5;i++){const path='limites/'+id+'/'+i;
      try{await writeVersion(path,numero);return true;}catch(error){const prior=await read(path);if(!prior)throw error;if(prior===numero)return true;}
    }return false;
  }
});
export async function orders(req){
  const headers={'Cache-Control':'private, no-store','X-Pix-Provider':'pixnerva','X-Pix-Environment':'preview'};
  if(!ready())return Response.json({error:'Prévia aguardando configuração.'},{status:503,headers});
  if(new URL(req.url).hostname==='tikasshop-pixnerva-hook.vercel.app')return new Response(null,{status:404,headers});
  if(req.method==='HEAD')return new Response(null,{headers});
  if(req.method!=='POST')return new Response(null,{status:405,headers});
  const raw=await req.text();
  if(raw.length>20000)return new Response(null,{status:413,headers});
  let body;try{body=JSON.parse(raw);}catch{return new Response(null,{status:400,headers});}
  if(!body||Array.isArray(body)||typeof body!=='object')return new Response(null,{status:400,headers});
  try{const [status,data]=await handle({key:req.headers.get('idempotency-key'),body});return Response.json(data,{status,headers});}
  catch{return Response.json({error:'Não foi possível consultar ou emitir agora.'},{status:503,headers});}
}
export async function webhook(req){
  if(!ready())return new Response(null,{status:503});
  const attempt=randomUUID();
  const audit=async record=>{
    await writeVersion('vendas/'+record.numero+'/webhooks/'+attempt+'/'+record.stage,record);
    console.info('pixnerva_webhook',JSON.stringify({...record,attempt}));
  };
  return nervaWebhook(req,signing,handle,{audit,reference:pixnerva.reference});
}

