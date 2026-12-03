import {get} from '@vercel/blob';
import {pilotPath} from './piloto-pixnerva.mjs';

if(process.env.VERCEL_ENV!=='production' || !['kirvus','pixnerva'].includes(process.env.PIX_PROVIDER) ||
  !process.env.PIXNERVA_API_KEY || !process.env.PIXNERVA_WEBHOOK_SECRET)throw Error('Configuração do piloto incompleta.');
const r=await fetch('https://pixnerva.com.br/api/sales?limit=1&page=1',{
  headers:{'x-api-key':process.env.PIXNERVA_API_KEY},redirect:'error',signal:AbortSignal.timeout(10000)
});
if(!r.ok || !Array.isArray((await r.json()).data))throw Error('A consulta da conta Pixnerva falhou: HTTP '+r.status);
const blob=await get(pilotPath+'.json',{access:'private',useCache:false});
const control=blob && await new Response(blob.stream).json();
console.log('Pixnerva autenticada. Estado da vaga:',control?.status??'desligado');
