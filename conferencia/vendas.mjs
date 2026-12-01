import {createHmac} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {createPixCharge} from '../backend/kirvuspay.mjs';
import {salesHandler} from '../backend/vendas.mjs';
import {postUtmOrder} from '../backend/utmify.mjs';
const apiBase='https://app.kirvuspay.com.br/api/v1';
const callbackBase='https://kaio-conferencia-pix.vercel.app/api/vendas';
const publicKey=process.env.KIRVUS_PUBLIC_KEY,secretKey=process.env.KIRVUS_SECRET_KEY;
async function readVersion(path) {
  const item=await get(path+'.json',{access:'private',useCache:false});
  return item ? {value:await new Response(item.stream).json(),etag:item.blob.etag} : null;
}
const handle=salesHandler({
  secret:secretKey,callbackBase,publishOrder:postUtmOrder,
  read:async path=>(await readVersion(path))?.value,
  readVersion,
  async writeVersion(path,value,etag) {
    const condition=etag===undefined ? {allowOverwrite:false} : {ifMatch:etag};
    const written=await put(path+'.json',JSON.stringify(value),{access:'private',addRandomSuffix:false,contentType:'application/json',...condition});
    return written.etag;
  },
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
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Use POST.'});
  if(!req.headers['content-type']?.startsWith('application/json'))return res.status(415).json({});
  if(!req.body || typeof req.body!=='object' || Array.isArray(req.body) || JSON.stringify(req.body).length>20000)return res.status(400).json({});
  if(!publicKey || !secretKey)return res.status(503).json({error:'Pix temporariamente indisponível.'});
  try{
    const [status,reply]=await handle({key:req.headers['idempotency-key'],body:req.body,callback:req.query.pedido,signature:req.query.assinatura});
    return res.status(status).json(reply);
  }catch{return res.status(503).json({error:'Não foi possível confirmar agora. Consulte o mesmo pedido novamente.'});}
}
