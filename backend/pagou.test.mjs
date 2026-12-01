import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {makePagou,pagouNotification,verifyPagouSignature} from './pagou.mjs';
import {salesHandler} from './vendas.mjs';

const buyer={nome:'Teste Local',email:'qa@example.invalid',telefone:'11912345678',cpf:'52998224725',cep:'01001000',endereco:'Rua Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
const body={catalog:'drift-v1',items:{3:1},payment:'pix',installments:1,shipping:2,note:'',address:buyer,expectedTotal:10790,
  attribution:{utm_source:'qa',utm_medium:'cpc',utm_campaign:'camp',utm_content:'video::click::',utm_term:'termo',src:'src',sck:'sck'}};
const url='https://example.invalid/api/pagou-webhook';
function fixture({timeout=false,validation=false}={}) {
  const files=new Map(),events=[],versions=new Map(),requests=[];
  let tx, writes=0;
  const pg=makePagou({token:'fixture',environment:'sandbox',webhookUrl:url,fetchImpl:async(input,options)=>{
    assert.equal(new URL(input).origin,'https://api.sandbox.pagou.ai');
    assert.equal(options.headers.Authorization,'Bearer fixture');
    requests.push(new URL(input).pathname);
    if(options.method==='POST'){
      writes++;
      const p=JSON.parse(options.body);
      assert.equal(p.amount,10790);assert.equal(p.products[0].sku,'drift-3');
      assert.equal(p.buyer.document.number,buyer.cpf);assert.equal(p.buyer.phone,'+5511912345678');
      assert.deepEqual(p.buyer.address,{street:buyer.endereco,number:buyer.numero,neighborhood:buyer.bairro,
        city:buyer.cidade,state:buyer.estado,zipCode:'01001000',country:'BR'});
      if(validation && writes===1)return Response.json({errors:[{field:'buyer.address.street',message:buyer.endereco}]},{status:422});
      tx={...p,id:randomUUID(),status:'pending',pix:{qr_code:'local-only',expiration_date:new Date(Date.now()+600000).toISOString()}};
      if(timeout)throw Error('network timeout');
      return Response.json({success:true,data:tx});
    }
    if(new URL(input).pathname.endsWith('/transactions')){
      return Response.json({success:true,data:tx?[{id:tx.id,payment:{external_ref:tx.external_ref}}]:[],next_cursor:null});
    }
    return Response.json({success:true,data:tx});
  }});
  const handlers=defaultName=>salesHandler({secret:'fixture',callbackBase:url,
    read:async p=>files.get(p),insert:async(p,v)=>{if(files.has(p))throw Error('exists');files.set(p,v);},
    readVersion:async p=>files.has(p)?{value:files.get(p),etag:versions.get(p)}:null,
    writeVersion:async(p,v,etag)=>{if(versions.get(p)!==etag)throw Error('race');const next=randomUUID();versions.set(p,next);files.set(p,v);return next;},
    newProvider:defaultName,pagou:pg,issue:()=>{throw Error('gateway legado em emissão inesperada');},
    lookup:()=>{throw Error('gateway legado em consulta inesperada');},publishOrder:async e=>events.push(e)});
  return {handle:handlers('pagou'),rollback:handlers('kirvus'),events,files,requests,get tx(){return tx;},get writes(){return writes;}};
}
function signedRequest(data,stamp=String(Math.floor(Date.now()/1000))) {
  const raw=JSON.stringify(data);
  const mac=createHmac('sha256','fixture-token').update(stamp+'.'+raw).digest('hex');
  return new Request(url,{method:'POST',headers:{'content-type':'application/json','x-pagou-timestamp':stamp,'x-pagou-signature':'sha256='+mac},body:raw});
}
test('Pagou: emissão concorrente, timeout, recuperação e rollback mantêm a mesma cobrança',async()=>{
  const f=fixture({timeout:true});const key=randomUUID();
  const results=await Promise.all([f.handle({key,body}),f.handle({key,body})]);
  assert.equal(f.writes,1);
  const [status,receipt]=await f.rollback({key,body:{consultar:true,atualizar:true}});
  assert.equal(status,200);assert.equal(receipt.code,'local-only');assert.equal(receipt.status,'pending');
  assert.equal(receipt.pixExpiresAt,Date.parse(f.tx.pix.expiration_date));
  const base='vendas/'+receipt.numero+'/';
  assert.equal(f.files.get(base+'pedido').provider,'pagou');
  assert.equal((f.files.get(base+'recuperado') ?? f.files.get(base+'pix')).transactionId,f.tx.id);
  assert.equal(f.files.get(base+'pedido').externalRef,receipt.numero);
  assert.deepEqual(f.events[0].trackingParameters,body.attribution);
  assert.equal(results[0][1].numero,receipt.numero);
});
test('Pagou: HMAC dos bytes originais, replay, valor, ID, moeda e ordem das notificações',async()=>{
  const f=fixture();const key=randomUUID();const [,order]=await f.handle({key,body});
  const event={event:'transaction',id:'evt_1',data:{id:f.tx.id,correlation_id:order.numero,event_type:'transaction.paid'}};
  const deliver=(e,stamp)=>pagouNotification(signedRequest(e,stamp),f.handle,'fixture-token');
  const bad=await pagouNotification(signedRequest(event),f.handle,'wrong');assert.equal(bad.status,403);
  assert.equal((await deliver(event,'1000000000')).status,403);
  assert.equal(verifyPagouSignature(Buffer.from('other bytes'),signedRequest(event).headers,'fixture-token'),'invalid');
  assert.equal((await deliver({...event,data:{...event.data,id:'different'}})).status,409);
  assert.equal((await deliver({...event,data:{...event.data,amount:1}})).status,409);
  f.tx.status='paid';
  for(const [k,v] of [['amount',10791],['currency','USD'],['external_ref','other'],['paid_amount',1]]){
    const old=f.tx[k];f.tx[k]=v;
    assert.equal((await deliver(event)).status,409);f.tx[k]=old;
  }
  const unsigned=()=>new Request(url+'?pedido='+order.numero,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(event)});
  f.tx.status='pending';assert.equal((await pagouNotification(unsigned(),f.handle,'fixture-token')).status,200);
  assert.equal(f.events.length,1);
  f.tx.status='paid';await Promise.all([deliver(event),deliver(event)]);
  assert.equal((await deliver(event)).status,200);
  f.tx.status='pending';await deliver({...event,id:'evt_old'});
  assert.equal((await f.handle({key,body:{consultar:true,atualizar:true}}))[1].status,'paid');
  assert.deepEqual(f.events.map(e=>e.status),['waiting_payment','paid']);
  assert.ok(f.events.every(e=>e.orderId===order.numero && e.commission.totalPriceInCents===10790));
});
test('Pagou: expiração e recusa verificadas não geram conversão paga',async()=>{
  for(const [remote,status] of [['expired','expired'],['refused','failed']]){
    const f=fixture();const key=randomUUID();await f.handle({key,body});f.tx.status=remote;
    assert.equal((await f.handle({key,body:{consultar:true,atualizar:true}}))[1].status,status);
    assert.deepEqual(f.events.map(e=>e.status),['waiting_payment']);
  }
});

test('pedido histórico sem provedor continua consultando a KirvusPay depois da ativação',async()=>{
  const f=fixture(), key=randomUUID();
  const [,receipt]=await f.handle({key,body});
  const base='vendas/'+receipt.numero+'/';
  const order=f.files.get(base+'pedido');
  delete order.provider;
  const oldCharge={transactionId:'legacy',totalCents:10790,code:'codigo-anterior',issuedAt:Date.now()};
  f.files.set(base+'pix',oldCharge);
  const service=salesHandler({newProvider:'pagou',secret:'fixture',read:async p=>f.files.get(p),
    insert:async(p,v)=>f.files.set(p,v),pagou:{lookup:()=>assert.fail('Gateway errado')},
    lookup:async numero=>({id:'legacy',clientIdentifier:numero,paymentMethod:'PIX',currency:'BRL',chargeAmount:107.9,status:'COMPLETED'})});
  const [,reopened]=await service({key,body:{consultar:true}});
  assert.equal(reopened.code,'codigo-anterior');assert.equal(reopened.provider,'kirvus');
  const [,paid]=await service({key,body:{consultar:true,atualizar:true}});
  assert.equal(paid.status,'paid');
  assert.equal(f.files.get(base+'pix'),oldCharge);
});

test('recusa definitiva mantém a seleção e permite nova tentativa explícita com uma única chave',async()=>{
  const f=fixture({validation:true}), key=randomUUID();
  const [,refused]=await f.handle({key,body});
  assert.equal(refused.status,'failed');assert.deepEqual(refused.fields,['buyer.address.street']);
  const [,again]=await f.handle({key,body:{consultar:true,atualizar:true}});
  assert.deepEqual(again.retry,refused.retry);
  assert.deepEqual(again.retry.items,body.items);
  assert.equal(again.retry.shipping,2);assert.equal(again.retry.catalog,body.catalog);
  assert.equal(f.writes,1);assert.equal(f.events.length,0);
  const [,accepted]=await f.handle({key:again.retry.key,body});
  assert.equal(accepted.status,'pending');assert.equal(accepted.code,'local-only');
  assert.equal(accepted.retry,undefined);
  assert.equal((await f.handle({key:again.retry.key,body}))[1].numero,accepted.numero);
  assert.equal(f.writes,2);assert.equal(f.events.length,1);
});
