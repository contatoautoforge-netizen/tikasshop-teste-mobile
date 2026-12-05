// Read the account behind the server token without issuing a payment.
const response=await fetch('https://api.fruitfy.io/api/me',{
  headers:{Authorization:'Bearer '+process.env.FRUITFY_API_TOKEN,Accept:'application/json',
    ...(process.env.FRUITFY_STORE_UUID ? {'Store-Id':process.env.FRUITFY_STORE_UUID} : {})},
  redirect:'error',signal:AbortSignal.timeout(12000)
});
if(!response.ok){
  console.log('Fruitfy: consulta da loja HTTP '+response.status);
}else{
  const body=await response.json();
  const store=(body.data ?? body).user?.current_store;
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if(!uuid.test(store?.uuid))throw Error('A Fruitfy não identificou a loja.');
  console.log('Loja Fruitfy '+store.uuid+' / '+String(store.registration_status).replace(/[^a-z_]/gi,''));
}

