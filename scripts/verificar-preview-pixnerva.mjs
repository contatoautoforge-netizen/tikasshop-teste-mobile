import {get} from '@vercel/blob';
import {createHmac} from 'node:crypto';
import {makePixnerva,prefix} from '../backend/pixnerva.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.PIX_PROVIDER!=='pixnerva')throw Error('Ambiente divergente');
for(const name of ['PIXNERVA_API_KEY','PIXNERVA_WEBHOOK_SECRET','PIXNERVA_PREVIEW_READ_WRITE_TOKEN','PIXNERVA_PREVIEW_SECRET']){
  if(!process.env[name])throw Error('Configuração ausente: '+name);
}
if(process.env.PIXNERVA_PREVIEW_STORE_ID!=='store_P3GUseSCoBuTIHXE')throw Error('Store divergente');
const store=await get('tikasshop/verificacao/leitura.json',{access:'private',useCache:false,token:process.env.PIXNERVA_PREVIEW_READ_WRITE_TOKEN});
if(store && store.statusCode!==200)throw Error('Falha na leitura do Blob de preview');
const res=await fetch('https://pixnerva.com.br/api/sales?limit=1&page=1',{redirect:'error',signal:AbortSignal.timeout(12000),headers:{'x-api-key':process.env.PIXNERVA_API_KEY}});
if(!res.ok)throw Error('Consulta Pixnerva HTTP '+res.status);
const sales=(await res.json()).data;
if(!Array.isArray(sales))throw Error('Formato da listagem Pixnerva divergente');
console.log('Conta Pixnerva e armazenamento de prévia validados por leitura.');
// The newest sale may belong to another application. Only inspect an identified preview order.
const latest=sales[0];
if(latest && /^tikasshop-preview-MV-[a-f0-9]{32}$/.test(latest.externalId)){
  const numero=latest.externalId.slice(prefix.length);
  const read=async file=>{
    const blob=await get('tikasshop/vendas/'+numero+'/'+file+'.json',{access:'private',useCache:false,token:process.env.PIXNERVA_PREVIEW_READ_WRITE_TOKEN});
    return blob && new Response(blob.stream).json();
  };
  const [order,known]=await Promise.all([read('pedido'),read('pix')]);
  if(order?.environment==='preview' && known?.saleId===latest.id){
    const verified=await makePixnerva({key:process.env.PIXNERVA_API_KEY}).lookup(order,known);
    if(!verified)throw Error('A consulta de leitura não reconciliou a cobrança com o pedido.');
    console.log('Consulta autenticada da prévia',JSON.stringify({numero,saleId:known.saleId,amountCents:verified.charge.totalCents,state:verified.state}));
  }
}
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

