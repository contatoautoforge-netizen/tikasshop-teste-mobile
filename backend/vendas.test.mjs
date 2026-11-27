import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {salesHandler,quote} from './vendas.mjs';

const buyer={nome:'Cliente de Teste',email:'teste@example.invalid',telefone:'(11) 91234-5678',cpf:'52998224725',cep:'01001-000',endereco:'Rua de Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
const body={catalog:'canada-v1',items:{0:1},payment:'pix',installments:1,shipping:1,shippingCoupon:'ENVIO5',address:buyer,note:'',expectedTotal:11240};
test('frete e cupons calculados sobre os itens do catálogo',()=>{
  assert.equal(quote(body).total,11240);
  assert.equal(quote({...body,items:{1:5},shipping:2,coupon:'MALAS80'}).total,49950);
  assert.equal(quote({...body,items:{1:6},shipping:2,coupon:'MALAS80'}).total,51940);
  assert.equal(quote({...body,items:{1:6},shipping:0,coupon:'MALAS80'}).total,53990);
  for(const items of [{9:1},{0:-1},{0:'1'},{}])assert.throws(()=>quote({...body,items}));
});
test('emissão isolada, repetição concorrente e confirmação do mesmo pedido',async()=>{
  const files=new Map(),charges=new Map();
  const events=[];
  const handle=salesHandler({secret:'local-fixture',callbackBase:'https://example.invalid/api',
    publishOrder:async event=>events.push(event),
    read:async path=>files.get(path),
    insert:async(path,value)=>{if(files.has(path))throw Error('exists');files.set(path,value);},
    lookup:async()=>null,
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
  const [,b]=await handle({key:key2,body:{...body,items:{5:2},shipping:2,expectedTotal:19980}});
  assert.equal(charges.size,2);assert.notEqual(a.numero,b.numero);assert.notEqual(a.code,b.code);
  assert.equal(a.total,11240);assert.equal(b.total,19980);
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
  const callback={callback:a.numero,signature:new URL(receipt.url).searchParams.get('assinatura'),
    body:{event:'TRANSACTION_PAID',token:receipt.token,transaction:{id:receipt.charge.transactionId,amount:112.4,currency:'BRL',paymentMethod:'PIX'}}};
  assert.equal((await handle({...callback,signature:'bad'}))[0],403);
  assert.ok(events.every(event=>event.status==='waiting_payment'));
  assert.equal((await handle(callback))[0],200);assert.equal((await handle(callback))[0],200);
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
    assert.equal(event.commission.totalPriceInCents,11240);
    assert.ok(!JSON.stringify(event).includes(buyer.cpf));
  }
});
