import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash,createHmac} from 'node:crypto';
import {salesHandler,quote} from './vendas.mjs';
import {createPixCharge} from './kirvuspay.mjs';

const buyer={nome:'Cliente de Teste',email:'teste@example.invalid',telefone:'(11) 91234-5678',cpf:'52998224725',cep:'01001-000',endereco:'Rua de Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
const body={catalog:'canada-v1',items:{0:1},payment:'pix',installments:1,shipping:1,shippingCoupon:'ENVIO5',address:buyer,note:'',expectedTotal:11950};
function versionedStore(files) {
  const versions=new Map();
  return {
    readVersion:async path=>files.has(path) ? {value:files.get(path),etag:versions.get(path) || 'legacy'} : null,
    writeVersion:async(path,value,etag)=>{
      const current=files.has(path) ? versions.get(path) || 'legacy' : undefined;
      if(etag!==current)throw Error('Precondition failed');
      const revision=randomUUID();
      files.set(path,value);
      versions.set(path,revision);
      return revision;
    }
  };
}
test('Pixnerva padrão atende pedidos independentes de todos os catálogos com a vaga já utilizada',async()=>{
  const files=new Map(),events=[];
  const handle=salesHandler({newProvider:'pixnerva',secret:'local',...versionedStore(files),
    read:async p=>files.get(p),insert:async(p,v)=>{if(files.has(p))throw Error('exists');files.set(p,v);},
    selectPilot:()=>assert.fail('O padrão não depende da vaga'),issue:()=>assert.fail('Kirvus indevida'),
    pixnerva:{issue:async intent=>({saleId:randomUUID(),code:'teste-local',totalCents:intent.totalCents})},
    publishOrder:async e=>events.push(e)});
  for(const purchase of [body,{...body,catalog:'drift-v1',items:{0:2},shipping:2,shippingCoupon:undefined,expectedTotal:21580},
    {...body,catalog:'olympikus-corre-veloz-v1',items:{11:1},shipping:2,shippingCoupon:undefined,expectedTotal:9990,attribution:{utm_campaign:'teste-local'}}]){
    const key=randomUUID();
    const [http,receipt]=await handle({key,body:purchase});
    assert.equal(http,201);assert.equal(receipt.provider,'pixnerva');
    const order=files.get('vendas/'+receipt.numero+'/pedido');
    assert.equal(order.environment,'production');assert.equal(order.pilot,undefined);
    assert.equal((await handle({key,body:purchase}))[1].numero,receipt.numero);
  }
  assert.deepEqual(events.map(e=>e.status),['waiting_payment','waiting_payment','waiting_payment']);
  const shoes=events.at(-1);
  assert.equal(shoes.commission.totalPriceInCents,9990);
  assert.equal(shoes.products[0].priceInCents,9990);
  assert.match(shoes.products[0].name,/Corre 4 — Branco · BR 45/);
  assert.equal(shoes.trackingParameters.utm_campaign,'teste-local');
});
test('triciclo: preço, variante e atribuição atravessam checkout e Pix sem misturar os pedidos',async()=>{
  const files=new Map(), events=[], requests=[];
  const handle=salesHandler({
    secret:'local', callbackBase:'https://example.invalid/api', ...versionedStore(files),
    read:async p=>files.get(p), insert:async(p,v)=>{if(files.has(p))throw Error('exists');files.set(p,v);},
    publishOrder:async e=>events.push(e),
    issue:(order,client,callbackUrl)=>createPixCharge({publicKey:'test',secretKey:'test',apiBase:'https://example.invalid',callbackUrl},
      order,client,async(url,req)=>{
        requests.push(JSON.parse(req.body));
        return Response.json({transactionId:randomUUID(),status:'OK',pix:{code:'local-test'}});
      })
  });
  const purchase={...body,catalog:'drift-v1',items:{3:2},shipping:2,shippingCoupon:undefined,
    expectedTotal:21580,attribution:{utm_source:'local'},landingSkus:{3:'teste-spider'}};
  const key=randomUUID();
  assert.equal((await handle({key,body:{...purchase,expectedTotal:21400}}))[0],422);
  assert.throws(()=>quote({...purchase,items:{5:1}}));
  assert.throws(()=>quote({...purchase,coupon:'DESCONTO-INVALIDO'}));
  assert.equal(quote({...purchase,coupon:'MALAS80'}).total,21580);
  assert.equal(quote({...purchase,items:{3:5},coupon:'MALAS80'}).total,45950);
  assert.equal(quote({...purchase,items:{3:1},shipping:1,shippingCoupon:'ENVIO5'}).total,12040);
  const [status,receipt]=await handle({key,body:purchase});
  assert.equal(status,201);
  assert.equal(receipt.total,21580);
  const snapshot = files.get('vendas/'+receipt.numero+'/pedido').tiktokCatalog;
  assert.deepEqual(snapshot.lines,[{lineId:'3',landingSku:'teste-spider',contentId:'teste-spider'}]);
  assert.equal((await handle({key,body:{consultar:true}}))[1].code,'local-test');
  await handle({key,body:{...purchase,landingSkus:{3:'changed-on-retry'}}});
  assert.deepEqual(files.get('vendas/'+receipt.numero+'/pedido').tiktokCatalog,snapshot);
  assert.equal(requests.length,1);
  assert.equal(requests[0].amount,215.8);
  assert.deepEqual(requests[0].products,[{id:'drift-3',name:'Triciclo Eletrico Drift 350w com Bluetooth e LEDs — Spider',quantity:2,price:107.9}]);
  assert.equal(events[0].products[0].id,'teste-spider');
  assert.equal(events[0].products[0].priceInCents,10790);
  assert.equal(events[0].trackingParameters.utm_source,'local');
  assert.equal(events[0].orderId,receipt.numero);
  assert.equal((await handle({key,body}))[0],409);
  assert.equal(quote({...purchase,items:{4:1}}).total,10790);
});
test('recusas do gateway ficam registradas sem dados privados, e erro temporário segue em consulta',async()=>{
  for(const [status,failed,expected] of [[403,false,'failed'],[200,true,'failed'],[503,false,'processing']]){
    const files=new Map();
    const key=randomUUID();
    let requests=0;
    const handle=salesHandler({secret:'local',callbackBase:'https://example.invalid/api',
      read:async path=>files.get(path),insert:async(path,value)=>files.set(path,value),
      issue:(order,client,callbackUrl)=>createPixCharge({
        publicKey:'test',secretKey:'test',apiBase:'https://example.invalid',callbackUrl
      },order,client,async()=>{
        requests++;
        return Response.json({status:'FAILED',message:client.email},{status});
      })
    });
    const [,reply]=await handle({key,body});
    assert.equal(reply.status,expected);
    assert.equal(reply.code,undefined);
    const diagnostic=files.get('vendas/'+reply.numero+'/resposta-emissao');
    assert.deepEqual(diagnostic,{at:new Date(diagnostic.at).toISOString(),httpStatus:status,transactionFailed:failed});
    await handle({key,body});
    assert.equal(requests,1);
  }
});
test('frete e cupons calculados sobre os itens do catálogo',()=>{
  assert.equal(quote(body).total,11950);
  assert.equal(quote({...body,items:{1:4},shipping:2,coupon:'MALAS80'}).total,42800);
  assert.equal(quote({...body,items:{1:5},shipping:2,coupon:'MALAS80'}).total,45500);
  assert.equal(quote({...body,items:{1:6},shipping:2,coupon:'MALAS80'}).total,56200);
  assert.equal(quote({...body,items:{1:6},shipping:0,coupon:'MALAS80'}).total,58250);
  for(const items of [{9:1},{0:-1},{0:'1'},{}])assert.throws(()=>quote({...body,items}));
});
test('emissão isolada, repetição concorrente e confirmação do mesmo pedido',async()=>{
  const files=new Map(),charges=new Map();
  const events=[];
  const handle=salesHandler({secret:'local-fixture',callbackBase:'https://example.invalid/api',
    ...versionedStore(files),
    publishOrder:async event=>events.push(event),
    read:async path=>files.get(path),
    insert:async(path,value)=>{if(files.has(path))throw Error('exists');files.set(path,value);},
    lookup:async(id,field)=>{
      assert.equal(field,'id');
      for(const [clientIdentifier,{charge}] of charges){
        if(charge.transactionId===id)return {id,clientIdentifier};
      }
      return null;
    },
    issue:async(order,buyer,url)=>{
      assert.equal(buyer.cpf,body.address.cpf);
      const token=randomUUID(),transactionId=randomUUID();
      const charge={transactionId,code:'local-'+transactionId,totalCents:order.totalCents,expiresAt:Date.now()+86400000,
        webhookTokenHash:createHash('sha256').update(token).digest('hex')};
      charges.set(order.identifier,{charge,url,token});
      return charge;
    }
  });
  const key=randomUUID(),key2=randomUUID();
  const tagged={...body,attribution:{utm_source:'Meta',utm_content:'anuncio-42',cpf:'descartar'}};
  await Promise.all([handle({key,body:tagged}),handle({key,body:tagged})]);
  const [,a]=await handle({key,body:{consultar:true}});
  const [,b]=await handle({key:key2,body:{...body,items:{5:2},shipping:2,expectedTotal:21400}});
  assert.equal(charges.size,2);assert.notEqual(a.numero,b.numero);assert.notEqual(a.code,b.code);
  assert.equal(a.total,11950);assert.equal(b.total,21400);
  assert.equal((await handle({key:randomUUID(),body:{consultar:true}}))[0],404);
  assert.equal((await handle({key:randomUUID(),body:{...body,expectedTotal:1}}))[0],422);
  assert.equal((await handle({key:randomUUID(),body:{...body,address:{...buyer,cpf:'11111111111'}}}))[0],422);
  assert.equal((await handle({key,body:{...body,note:'outro pedido'}}))[0],409);
  const record=files.get('vendas/'+a.numero+'/pedido');
  const savedPix=files.get('vendas/'+a.numero+'/pix');
  assert.equal(a.pixExpiresAt,savedPix.issuedAt+30*60*1000);
  assert.equal((await handle({key,body:{consultar:true}}))[1].pixExpiresAt,a.pixExpiresAt);
  // Legacy charges keep the same deadline when reopened, even without a gateway expiry.
  delete savedPix.issuedAt;
  savedPix.expiresAt=null;
  assert.equal((await handle({key,body:{consultar:true}}))[1].pixExpiresAt,Date.parse(record.createdAt)+30*60*1000);
  savedPix.expiresAt=Date.now()-1;
  const expired=(await handle({key,body:{consultar:true}}))[1];
  assert.equal(expired.status,'expired');
  assert.equal(expired.code,undefined);
  assert.equal(record.shippingAddress.cep,'01001-000');assert.ok(!JSON.stringify(record).includes(buyer.cpf));
  const receipt=charges.get(a.numero);
  assert.equal(receipt.url,charges.get(b.numero).url);
  const params=new URL(receipt.url).searchParams;
  const callback={callback:params.get('pedido'),signature:params.get('assinatura'),
    body:{event:'TRANSACTION_PAID',token:receipt.token,transaction:{id:receipt.charge.transactionId,amount:119.5,currency:'BRL',paymentMethod:'PIX'}}};
  assert.equal((await handle({...callback,signature:'bad'}))[0],403);
  assert.equal((await handle({...callback,body:{...callback.body,transaction:{...callback.body.transaction,identifier:b.numero}}}))[0],403);
  assert.ok(events.every(event=>event.status==='waiting_payment'));
  assert.equal((await handle(callback))[0],200);assert.equal((await handle(callback))[0],200);
  const oldSignature=createHmac('sha256','local-fixture').update('venda/'+a.numero).digest('hex');
  assert.equal((await handle({...callback,callback:a.numero,signature:oldSignature}))[0],200);
  assert.equal((await handle({key,body:{consultar:true}}))[1].status,'paid');
  assert.equal((await handle({key:key2,body:{consultar:true}}))[1].status,'pending');
  const sequence=events.filter(event=>event.orderId===a.numero);
  assert.deepEqual(sequence.map(event=>event.status),['waiting_payment','paid']);
  assert.equal(sequence[0].createdAt,sequence[1].createdAt);
  assert.equal(sequence[0].approvedDate,null);
  assert.ok(sequence[1].approvedDate);
  for(const event of sequence){
    assert.equal(event.trackingParameters.utm_content,'anuncio-42');
    assert.equal(event.trackingParameters.cpf,undefined);
    assert.equal(event.commission.totalPriceInCents,11950);
    assert.ok(!JSON.stringify(event).includes(buyer.cpf));
  }
});

test('Pix de R$ 107,00: confirmações simultâneas em instâncias diferentes publicam paid uma vez',async()=>{
  const files=new Map(),sent=[],key=randomUUID(),transactionId=randomUUID(),token=randomUUID();
  let callbackUrl;
  let notifyStarted,finishSend;
  const started=new Promise(resolve=>{notifyStarted=resolve;});
  const finish=new Promise(resolve=>{finishSend=resolve;});
  const services={
    ...versionedStore(files),secret:'local-fixture',callbackBase:'https://example.invalid/api',
    read:async path=>files.get(path),
    insert:async(path,value)=>{if(files.has(path))throw Error('exists');files.set(path,value);},
    lookup:async()=>null,
    issue:async(order,buyer,url)=>{
      callbackUrl=new URL(url);
      return {transactionId,code:'test-only',totalCents:order.totalCents,webhookTokenHash:createHash('sha256').update(token).digest('hex')};
    },
    publishOrder:async payload=>{
      sent.push(payload);
      if(payload.status==='paid'){notifyStarted();await finish;}
    }
  };
  const first=salesHandler(services),second=salesHandler(services);
  const [,pending]=await first({key,body:{...body,shipping:2,expectedTotal:10700,attribution:{utm_source:'TikTok'}}});
  assert.equal(pending.status,'pending');
  const callback={callback:callbackUrl.searchParams.get('pedido'),signature:callbackUrl.searchParams.get('assinatura'),
    body:{token,event:'TRANSACTION_PAID',transaction:{id:transactionId,identifier:pending.numero,currency:'BRL',paymentMethod:'PIX',amount:107.00}}};
  const inFlight=first(callback);
  await started;
  try {
    assert.equal((await second(callback))[0],503);
    assert.equal((await second({key,body:{consultar:true}}))[1].status,'paid');
  } finally {finishSend();}
  assert.equal((await inFlight)[0],200);
  assert.equal((await second(callback))[0],200);
  assert.deepEqual(sent.map(p=>[p.orderId,p.status,p.commission.totalPriceInCents]),[
    [pending.numero,'waiting_payment',10700],[pending.numero,'paid',10700]
  ]);
  // An abandoned or failed delivery can be reclaimed without resending pending.
  const receipt='vendas/'+pending.numero+'/utm-pago';
  files.set(receipt,{owner:'expired',expiresAt:Date.now()-1});
  const unavailable=salesHandler({...services,publishOrder:async()=>{throw Error('API unavailable');}});
  await assert.rejects(unavailable(callback),/API unavailable/);
  assert.equal((await second(callback))[0],200);
  assert.equal(files.get(receipt),true);
});

test('auditoria do carrinho é imutável e o recibo reflete somente o envio pago aceito',async()=>{
  for(const failAudit of [false,true]){
    const files=new Map(),sent=[],key=randomUUID(),id=randomUUID(),token=randomUUID();let callback;
    const handle=salesHandler({...versionedStore(files),secret:'local',callbackBase:'https://local.invalid',
      read:async p=>files.get(p),insert:async(p,v)=>{
        if(files.has(p) || (failAudit && p.endsWith('/auditoria/purchase-utmify')))throw Error('storage');
        files.set(p,v);
      },
      issue:async(intent,buyer,url)=>{callback=new URL(url);return {transactionId:id,code:'local',
        totalCents:intent.totalCents,webhookTokenHash:createHash('sha256').update(token).digest('hex')};},
      publishOrder:async p=>sent.push(p)});
    const line={source:'query',querySku:'SKU0001',referrerOrigin:'https://ads.example',pageOrigin:'https://shop.example',
      pagePath:'/triciculo-infantil',at:123,dispatch:'sdk_called',quantity:1,contentId:'SKU0001'};
    const orderBody={...body,catalog:'drift-v1',items:{0:1,2:1},shipping:2,expectedTotal:21580,
      landingSkus:{0:'SKU0001'},attribution:{utm_source:'original'},cartEvidence:{
        0:{entries:[line]},2:{entries:[{...line,source:'no_sku',querySku:null,contentId:'drift-2',
          referrerOrigin:'https://bad.invalid/?personal=1',pagePath:'/personal'}]}}};
    const [,order]=await handle({key,body:orderBody}),base='vendas/'+order.numero+'/';
    const lines=files.get(base+'pedido').tiktokCatalog.lines;
    assert.deepEqual(lines.map(l=>[l.purchaseProductId,l.cartEvidence.entries[0].addToCartContentId]),
      [['SKU0001','SKU0001'],['drift-2','drift-2']]);
    assert.equal(lines[1].cartEvidence.entries[0].referrerOrigin,null);assert.equal(lines[1].cartEvidence.entries[0].pagePath,null);
    assert.equal(files.has(base+'auditoria/purchase-utmify'),false);
    await handle({key,body:{...orderBody,cartEvidence:{},landingSkus:{0:'OUTRO'}}});
    assert.deepEqual(files.get(base+'pedido').tiktokCatalog.lines,lines);
    const event={callback:callback.searchParams.get('pedido'),signature:callback.searchParams.get('assinatura'),body:{
      token,event:'TRANSACTION_PAID',transaction:{id,identifier:order.numero,currency:'BRL',paymentMethod:'PIX',amount:215.80}}};
    assert.equal((await handle(event))[0],200);assert.equal((await handle(event))[0],200);
    assert.equal(files.get(base+'utm-pago'),true);
    assert.deepEqual(sent.map(p=>p.status),['waiting_payment','paid']);
    assert.deepEqual(sent[1].products.map(p=>p.id),['SKU0001','drift-2']);assert.equal(sent[1].trackingParameters.utm_source,'original');
    const receipt=files.get(base+'auditoria/purchase-utmify');
    if(failAudit)assert.equal(receipt,undefined);
    else assert.deepEqual(receipt.items,[{lineId:'0',productId:'SKU0001',quantity:1},{lineId:'2',productId:'drift-2',quantity:1}]);
  }
});
