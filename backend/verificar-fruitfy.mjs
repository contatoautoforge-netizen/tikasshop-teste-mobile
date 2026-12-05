// Checks only the documented read endpoints. No customer or financial values are logged.
import {randomUUID} from 'node:crypto';

const storeId=process.env.FRUITFY_STORE_UUID;
const headers={Authorization:'Bearer '+process.env.FRUITFY_API_TOKEN,Accept:'application/json'};
if(storeId)headers['Store-Id']=storeId;

async function check(path,label) {
  const response=await fetch('https://api.fruitfy.io/api'+path,{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
  console.log('Fruitfy '+label+' HTTP '+response.status);
  return response;
}

const account=await check('/me','conta');
if(account.ok){
  const body=await account.json();
  const store=(body.data ?? body).user?.current_store;
  if(!store || store.uuid!==storeId)throw Error('A conta Fruitfy não confirmou a loja configurada.');
  console.log('Situação cadastral Fruitfy: '+String(store.registration_status).replace(/[^a-z_]/gi,''));
}
if(storeId && !account.ok){
  const summary=await check('/store/'+encodeURIComponent(storeId)+'/total-sold','acesso à loja');
  await summary.body?.cancel();
  const lookup=await check('/order/'+randomUUID(),'consulta de referência inexistente');
  await lookup.body?.cancel();
}
