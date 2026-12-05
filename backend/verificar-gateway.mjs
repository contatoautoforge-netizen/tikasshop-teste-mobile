// Preflight de produção. Usa consultas de leitura, sem criar pedidos nem emitir Pix.
import {createHash} from 'node:crypto';

const [provider, reference] = process.argv.slice(2);
if (!['kirvus','pagou','pixnerva','codefy','fruitfy'].includes(provider) || process.env.PIX_PROVIDER !== provider)
  throw Error('O seletor de produção diverge do gateway solicitado.');

for (const key of ['KIRVUS_PUBLIC_KEY','KIRVUS_SECRET_KEY','PAGOU_API_SECRET',
  'PAGOU_WEBHOOK_TOKEN','UTMIFY_API_TOKEN','BLOB_READ_WRITE_TOKEN']) {
  if (!process.env[key]) throw Error('Configuração ausente: '+key);
}

if(provider==='fruitfy'){
  const {makeFruitfy,fruitfyConfig}=await import('./fruitfy.mjs');
  const fruitfy=makeFruitfy(fruitfyConfig(process.env));
  if(!fruitfy)throw Error('Configuração Fruitfy incompleta.');
  await fruitfy.verifyAccount();
} else if(provider==='codefy'){
  await import('./verificar-codefy.mjs');
} else if(provider==='pixnerva'){
  await import('./verificar-piloto-pixnerva.mjs');
} else if (provider === 'pagou') {
  process.argv.push('--ativar');
  await import('./verificar-pagou.mjs');
} else {
  const url = new URL('https://app.kirvuspay.com.br/api/v1/gateway/transactions');
  // The conference service already uses this reference for authenticated lookups.
  const conference = 'conferencia-'+createHash('sha256').update(process.env.PIX_ACCESS).digest('hex').slice(0,24);
  const identifier = reference || conference;
  url.searchParams.set('clientIdentifier',identifier);
  const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'x-public-key':process.env.KIRVUS_PUBLIC_KEY,'x-secret-key':process.env.KIRVUS_SECRET_KEY}});
  if (response.status===404 && !reference) {
    console.log('KirvusPay respondeu à consulta de conferência sem transação.');
  } else {
    if (!response.ok) throw Error('Consulta KirvusPay HTTP '+response.status);
    const transaction = await response.json();
    if (!transaction.id || transaction.clientIdentifier!==identifier || transaction.currency!=='BRL' || transaction.paymentMethod!=='PIX')
      throw Error('Resposta incompatível na consulta de conferência KirvusPay.');
    console.log('Consulta autenticada de transação Pix KirvusPay validada.');
  }
}
console.log('Gateway de novas cobranças validado: '+provider);
