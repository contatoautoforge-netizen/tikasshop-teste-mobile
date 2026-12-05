import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {salesHandler} from './vendas.mjs';
import {makeCodefy} from './codefy.mjs';

const buyer={nome:'Cliente de Teste',email:'teste@example.invalid',telefone:'11912345678',cpf:'52998224725',cep:'01001000',
  endereco:'Rua Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
for(const [catalog,expectedTotal,route,items,shoeDescription] of [
  ['canada-v1',10700,'/',{0:1}],
  ['drift-v1',10790,'/triciculo-infantil',{0:1}],
  ['olympikus-corre-veloz-v1',9990,'/olympikus-corre-4-veloz',{4:1},'Tenis esportivo — Corre 4 — Branco · BR 38'],
  ['olympikus-corre-veloz-v1',29970,'/olympikus-corre-4-veloz',{4:2,373:1},'Tenis esportivo — Corre 4 — Branco · BR 38; Veloz 4 — Bege · BR 35']
]){
  test('Codefy: emissão, recuperação e webhook — '+catalog+' '+expectedTotal,async()=>{
    const records=new Map(),events=[],requests=[];
    const key=randomUUID(),id=randomUUID();
    let state='pending',unknown=true;
    let numero,callback;
    const codefy=makeCodefy({publicKey:'publica-teste',secretKey:'segredo-teste',signingKey:'teste',
      callbackUrl:'https://backend.invalid/api/codefy-webhook',async fetcher(url,req){
        assert.equal(req.headers['x-secret-key'],'segredo-teste');
        if(req.method==='POST'){
          const body=JSON.parse(req.body);requests.push(body);numero=body.external_id;callback=body.callbackUrl;
          assert.equal(body.amount,expectedTotal/100);
          assert.equal(new URL(body.origin_url).pathname,route);
          assert.equal(body.customer.cpf,buyer.cpf);
          assert.deepEqual(body.trackingParameters,{utm_source:'origem',utm_campaign:'campanha',sck:'atribuicao'});
          if(unknown)throw Error('Timeout após emissão');
        }else assert.ok(url.endsWith('/'+numero) || url.endsWith('/'+id));
        return Response.json({success:true,transaction:{id,external_id:numero,amount:expectedTotal/100,status:state,pix_code:'000201TESTE'}});
      }});
    const config={codefy,secret:'local',read:async p=>records.get(p)?.value,readVersion:async p=>records.get(p),
      async writeVersion(p,value,etag){assert.equal(records.get(p)?.etag,etag);const ver=randomUUID();records.set(p,{value,etag:ver});return ver;},
      async insert(p,value){if(records.has(p))throw Error('Já existe');records.set(p,{value,etag:randomUUID()});},
      publishOrder:async e=>events.push(e),issue:()=>assert.fail('Não emitir nova cobrança na Kirvus')};
    const handle=salesHandler({...config,newProvider:'codefy'});
    const after=salesHandler({...config,newProvider:'kirvus'});
    const body={catalog,items,payment:'pix',installments:1,shipping:2,address:buyer,note:'',expectedTotal,
      attribution:{utm_source:'origem',utm_campaign:'campanha',sck:'atribuicao'}};
    if(catalog!=='canada-v1')unknown=false;
    const [http,created]=await handle({key,body});
    assert.equal(http,unknown?202:201);
    assert.equal(created.status,unknown?'processing':'pending');
    assert.equal((await after({key,body}))[1].code,'000201TESTE');
    assert.equal(requests.length,1);
    const order=records.get('vendas/'+numero+'/pedido').value;
    assert.equal(requests[0].description,shoeDescription ?? order.quote.product);
    if(shoeDescription){
      assert.match(order.quote.product,/Olympikus/);
      assert.match(events[0].products[0].name,/Olympikus/);
    }
    const hook=(url=callback,overrides={})=>codefy.webhook(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,external_id:numero,status:'paid',amount:expectedTotal/100,...overrides})}),after);
    const bad=new URL(callback);bad.searchParams.set('token','a'.repeat(64));
    assert.equal((await hook(bad)).status,403);
    assert.equal((await hook(callback,{amount:1})).status,409);
    assert.equal((await hook(callback,{id:'outro'})).status,503);
    assert.equal((await hook()).status,503);
    assert.deepEqual(events.map(e=>e.status),['waiting_payment']);
    state='paid';
    assert.equal((await hook()).status,200);
    assert.equal((await hook()).status,200);
    const [,paid]=await after({key,body:{consultar:true,atualizar:true}});
    assert.equal(paid.provider,'codefy');assert.equal(paid.status,'paid');
    assert.deepEqual(events.map(e=>[e.orderId,e.status,e.commission.totalPriceInCents,e.trackingParameters.utm_source,e.trackingParameters.sck]),
      ['waiting_payment','paid'].map(s=>[numero,s,expectedTotal,'origem','atribuicao']));
  });
}
test('Codefy: consulta rejeita vínculo, valor, moeda ou ambiente incompatíveis',async()=>{
  const tx={id:'id',external_id:'ordem',amount:99.9,status:'paid'};
  for(const invalid of [{id:'outra'},{amount:9.99},{external_id:'estranho'},{currency:'USD'},{livemode:false},{payment_method:'card'},{status:'error'}]){
    const api=makeCodefy({fetcher:async()=>Response.json({success:true,transaction:{...tx,...invalid}})});
    assert.equal(await api.lookup({numero:'ordem',quote:{total:9990}},'id'),null);
  }
});
