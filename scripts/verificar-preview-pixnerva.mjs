import {get} from '@vercel/blob';
import {createHmac} from 'node:crypto';
if(process.env.VERCEL_ENV!=='preview'||process.env.PIX_PROVIDER!=='pixnerva')throw Error('Ambiente divergente');
for(const name of ['PIXNERVA_API_KEY','PIXNERVA_WEBHOOK_SECRET','PIXNERVA_PREVIEW_READ_WRITE_TOKEN','PIXNERVA_PREVIEW_SECRET']){
  if(!process.env[name])throw Error('Configuração ausente: '+name);
}
if(process.env.PIXNERVA_PREVIEW_STORE_ID!=='store_P3GUseSCoBuTIHXE')throw Error('Store divergente');
const store=await get('tikasshop/verificacao/leitura.json',{access:'private',useCache:false,token:process.env.PIXNERVA_PREVIEW_READ_WRITE_TOKEN});
if(store && store.statusCode!==200)throw Error('Falha na leitura do Blob de preview');
const res=await fetch('https://pixnerva.com.br/api/sales?limit=1&page=1',{redirect:'error',signal:AbortSignal.timeout(12000),headers:{'x-api-key':process.env.PIXNERVA_API_KEY}});
if(!res.ok || !Array.isArray((await res.json()).data))throw Error('Consulta Pixnerva HTTP '+res.status);
console.log('Conta Pixnerva e armazenamento de prévia validados por leitura.');
if(process.argv.includes('--webhook')){
  const body=JSON.stringify({event:'preview.verificacao',data:{}}),ts=String(Math.floor(Date.now()/1000));
  const mac=createHmac('sha256',process.env.PIXNERVA_WEBHOOK_SECRET).update(ts+'.'+body).digest('hex');
  for(const [signature,status] of [[mac,200],['0'.repeat(64),403]]){
    const r=await fetch('https://tikasshop-pixnerva-hook.vercel.app/api/pixnerva-webhook',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
      headers:{'content-type':'application/json','x-pixnerva-timestamp':ts,'x-pixnerva-signature':signature},body});
    if(r.status!==status)throw Error('Falha na sonda do webhook HTTP '+r.status);
  }
  console.log('Webhook público aceitou a sonda assinada e recusou a assinatura inválida.');
}

