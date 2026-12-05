import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {salesHandler,quote} from './vendas.mjs';
import {makeFruitfy} from './fruitfy.mjs';

const buyer={nome:'Cliente de Teste',email:'teste@example.invalid',telefone:'11912345678',cpf:'52998224725',cep:'01001000',
  endereco:'Rua Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
const products={'canada-v1':'malas','drift-v1':'triciclo','olympikus-corre-veloz-v1':'tenis'};
const storeId=randomUUID(),webhookSecret='teste-local-'.repeat(4);
for(const [catalog,items,shipping] of [['canada-v1',{0:1},2],['drift-v1',{0:1,2:1},2],['olympikus-corre-veloz-v1',{4:2,373:1},1]]){
  test('Fruitfy: criação, webhook, consulta após troca e deduplicação — '+catalog,async()=>{
    const records=new Map(),events=[],requests=[],id=randomUUID(),key=randomUUID();
    const body={catalog,items,shipping,payment:'pix',installments:1,address:buyer,note:'',
      attribution:{utm_source:'origem',utm_campaign:'campanha',sck:'atribuicao'}};
    const cents=body.expectedTotal=quote(body).total;
    let state='waiting_payment',driftAmount=0;
    const fruitfy=makeFruitfy({token:'teste',products,storeId,webhookSecret,async fetcher(url,req){
      assert.equal(req.headers.Authorization,'Bearer teste');assert.equal(req.headers['Store-Id'],storeId);
      if(req.method==='POST'){
        assert.equal(url,'https://api.fruitfy.io/api/pix/charge');
        const payload=JSON.parse(req.body);requests.push(payload);
        assert.equal(payload.items.reduce((n,i)=>n+i.quantity*i.value,0),cents);
        assert.equal(payload.items.reduce((n,i)=>n+i.quantity,0),Object.values(items).reduce((a,b)=>a+b,0));
        assert.ok(payload.items.every(i=>i.id===products[catalog]));
        assert.equal(payload.phone,'55'+buyer.telefone);assert.deepEqual(payload.utm,{utm_source:'origem',utm_campaign:'campanha'});
        return Response.json({data:{order_uuid:id,pix:{code:'000201TESTE'}}},{status:201});
      }
      assert.equal(url,'https://api.fruitfy.io/api/order/'+id);
      return Response.json({data:{uuid:id,status:state,payment_method:'pix',currency:'BRL',total_gross_amount:cents+driftAmount,
        total_paid_amount:state==='paid'?cents:0,paid_at:state==='paid'?'2026-12-01T00:00:00Z':null,
        items:[{id:products[catalog]}]}});
    }});
    const config={fruitfy,secret:'local',read:async p=>records.get(p)?.value,readVersion:async p=>records.get(p),
      async writeVersion(p,value,etag){assert.equal(records.get(p)?.etag,etag);const ver=randomUUID();records.set(p,{value,etag:ver});return ver;},
      async insert(p,value){if(records.has(p))throw Error('Já existe');records.set(p,{value,etag:randomUUID()});},
      publishOrder:async e=>events.push(e),issue:()=>assert.fail('Cobrança duplicada')};
    const create=salesHandler({...config,newProvider:'fruitfy'}),after=salesHandler({...config,newProvider:'kirvus'});
    driftAmount=1;
    const [,unverified]=await create({key,body});assert.equal(unverified.status,'processing');assert.equal(unverified.code,undefined);
    driftAmount=0;
    const [,original]=await after({key,body});assert.equal(original.code,'000201TESTE');
    assert.equal(original.status,'pending');assert.equal(original.total,cents);assert.equal(requests.length,1);
    const hook=(fields={},header=webhookSecret)=>fruitfy.webhook(new Request('https://site.invalid/api/fruitfy-webhook',
      {method:'POST',headers:{'Content-Type':'application/json','X-Tikasshop-Webhook':header},
        body:JSON.stringify({event:'order_paid',store:{id:storeId},order:{id,currency:'BRL',payment_method:'pix',total_gross_amount:cents},...fields})}),after);
    assert.equal((await hook({},'inválido')).status,403);assert.equal((await hook({store:{id:randomUUID()}})).status,403);
    assert.equal((await hook({order:{id,currency:'BRL',payment_method:'pix',total_gross_amount:1}})).status,409);
    assert.equal((await hook()).status,503);assert.deepEqual(events.map(e=>e.status),['waiting_payment']);
    state='paid';assert.equal((await hook()).status,200);assert.equal((await hook()).status,200);
    const [,paid]=await after({key,body:{consultar:true,atualizar:true}});assert.equal(paid.provider,'fruitfy');assert.equal(paid.status,'paid');
    assert.deepEqual(events.map(e=>[e.orderId,e.status,e.trackingParameters.sck,e.commission.totalPriceInCents]),
      ['waiting_payment','paid'].map(s=>[paid.numero,s,'atribuicao',cents]));
    assert.deepEqual(events[0].products,events[1].products);assert.equal(requests.length,1);
  });
}
test('Fruitfy: emissão incerta não cria uma segunda cobrança',async()=>{
  const records=new Map(),key=randomUUID();let posts=0;
  const fruitfy=makeFruitfy({token:'teste',products,storeId,webhookSecret,fetcher:async()=>{posts++;throw Error('Timeout');}});
  const handle=salesHandler({fruitfy,newProvider:'fruitfy',secret:'local',read:async p=>records.get(p),
    insert:async(p,v)=>{records.set(p,v);}});
  const body={catalog:'drift-v1',items:{0:1},shipping:2,payment:'pix',installments:1,address:buyer,note:'',expectedTotal:10790};
  assert.equal((await handle({key,body}))[1].status,'processing');
  assert.equal((await handle({key,body}))[1].status,'processing');assert.equal(posts,1);
});
