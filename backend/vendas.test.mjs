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
  const handle=salesHandler({secret:'local-fixture',callbackBase:'https://example.invalid/api',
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
  await Promise.all([handle({key,body}),handle({key,body})]);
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
  assert.equal((await handle(callback))[0],200);assert.equal((await handle(callback))[0],200);
  assert.equal((await handle({key,body:{consultar:true}}))[1].status,'paid');
  assert.equal((await handle({key:key2,body:{consultar:true}}))[1].status,'pending');
});
