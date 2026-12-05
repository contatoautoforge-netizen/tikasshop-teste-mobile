// Executar na estação de operação com VERCEL_TOKEN autorizado para a equipe.
import {setTimeout as delay} from 'node:timers/promises';

const provider = process.argv[2];
const providers=['pagou','kirvus','pixnerva','codefy','fruitfy'];
if (!providers.includes(provider)) throw Error('Uso: node conferencia/trocar-pix.mjs pagou|kirvus|pixnerva|codefy|fruitfy');
const project = 'prj_yEs5jzgf0BiZgTLH0audkIg3AHV5';
const name = 'kaio-conferencia-pix';
const alias = name+'.vercel.app';
const checkout = 'https://ofertashop-kitmalas.vercel.app/api/pedidos';

async function liveProvider() {
  const res = await fetch(checkout,{method:'HEAD',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  const active = res.headers.get('x-pix-provider');
  if (!res.ok || !providers.includes(active)) throw Error('O checkout não confirmou o gateway ativo.');
  return active;
}
async function api(path, method='GET', body) {
  if (!process.env.VERCEL_TOKEN) throw Error('Configure VERCEL_TOKEN na sessão do operador para administrar a Vercel.');
  const res = await fetch('https://api.vercel.com'+path+'?slug=kaio-c6d8',{method,redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+process.env.VERCEL_TOKEN,'Content-Type':'application/json'},
    body:body===undefined ? undefined : JSON.stringify(body)});
  if (!res.ok) throw Object.assign(Error('Vercel '+method+' '+path+' HTTP '+res.status),{status:res.status});
  return res.json();
}
function manifest(entries, prefix='') {
  return entries.flatMap(entry=>{
    const file = prefix+entry.name;
    if (entry.type==='directory') return manifest(entry.children,file+'/');
    if (entry.type!=='file' || !/^[a-f0-9]{40}$/.test(entry.uid)) throw Error('Fonte indisponível: '+file);
    return [{file,sha:entry.uid}];
  });
}
const original = await liveProvider();
if (original===provider) {
  console.log('O checkout já usa '+provider+'.');
} else {
  const current = await api('/v13/deployments/'+alias);
  if ((current.projectId ?? current.project?.id)!==project || current.target!=='production') throw Error('Projeto de origem divergente.');
  const listing = await api('/v6/deployments/'+current.id+'/files');
  const src = listing.find(entry=>entry.name==='src' && entry.type==='directory');
  const files = manifest(src ? src.children : listing);
  if(provider==='fruitfy' && !['api/fruitfy-webhook.mjs','backend/fruitfy.mjs'].every(path=>files.some(entry=>entry.file===path)))
    throw Error('A integração Fruitfy ainda não está instalada neste backend.');
  if(provider==='codefy' && !['api/codefy-webhook.mjs','backend/codefy.mjs','backend/verificar-codefy.mjs'].every(path=>files.some(entry=>entry.file===path)))
    throw Error('A integração Codefy ainda não está instalada neste backend.');
  for (const file of ['api/vendas.mjs','api/pagou-webhook.mjs','backend/verificar-gateway.mjs','backend/pagou.mjs','backend/kirvuspay.mjs','backend/utmify.mjs','vercel.json'])
    if (!files.some(entry=>entry.file===file)) throw Error('Arquivo ausente na implantação: '+file);
  const vars = await api('/v10/projects/'+project+'/env');
  const selectors = (vars.envs || vars).filter(v=>v.key==='PIX_PROVIDER' && v.target?.includes('production'));
  if (selectors.length!==1 || selectors[0].target.length!==1) throw Error('Seletor exclusivo de produção não encontrado.');
  const selector = '/v9/projects/'+project+'/env/'+selectors[0].id;
  if ((await api('/v13/deployments/'+alias)).id!==current.id) throw Error('A produção mudou durante a leitura. Execute novamente.');
  const updated = await api(selector,'PATCH',{value:provider});
  async function restoreSelector() {
    const active = await api('/v13/deployments/'+alias);
    const latest = await api('/v10/projects/'+project+'/env');
    const setting = (latest.envs || latest).find(v=>v.id===selectors[0].id);
    if (active.id===current.id && setting?.value===provider && updated.updatedAt && setting.updatedAt===updated.updatedAt)
      await api(selector,'PATCH',{value:original});
  }
  let deployment;
  try {
    deployment = await api('/v13/deployments','POST',{name,project,target:'production',files,
      projectSettings:{buildCommand:'node backend/verificar-gateway.mjs '+provider}});
  } catch (error) {
    if (error.status>=400 && error.status<500 && error.status!==408) await restoreSelector();
    throw error;
  }
  console.log('Publicação '+deployment.id+' iniciada.');
  for (let i=0;i<180;i++) {
    const state = await api('/v13/deployments/'+deployment.id);
    if (['ERROR','CANCELED'].includes(state.readyState)) {
      await restoreSelector();
      throw Error('A publicação '+deployment.id+' terminou em '+state.readyState+'. Confira o seletor antes de outra publicação.');
    }
    if (state.readyState==='READY' && (await api('/v13/deployments/'+alias)).id===deployment.id && await liveProvider()===provider) {
      console.log('Produção confirmada pelo checkout: '+provider);
      break;
    }
    if (i===179) throw Error('A Vercel ainda não confirmou a troca. Confira a publicação '+deployment.id+'.');
    await delay(3000);
  }
}
