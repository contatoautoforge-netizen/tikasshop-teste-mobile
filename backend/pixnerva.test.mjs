import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {makePixnerva,nervaWebhook,prefix,webhookUrl} from './pixnerva.mjs';
import {pilotSelector,pilotPath,pilotDuration} from './piloto-pixnerva.mjs';
import {salesHandler} from './vendas.mjs';

test('piloto: timeout, fechamento, consulta, webhook e atribuição convergem para uma venda',async()=>{
  const buyer={nome:'Teste Local',email:'qa@example.invalid',telefone:'11912345678',cpf:'52998224725',cep:'01001000',endereco:'Rua Teste',numero:'1',bairro:'Centro',cidade:'São Paulo',estado:'SP'};
  const body={catalog:'drift-v1',items:{0:1},payment:'pix',installments:1,shipping:2,note:'',address:buyer,expectedTotal:10790,attribution:{utm_source:'preview',utm_content:'video::clique::'}};
  const key=randomUUID(),store=new Map(),stamps=new Map(),events=[];
  let sale,posts=0;
  const gateway=makePixnerva({key:'teste-local',fetchImpl:async(url,opts)=>{
    assert.equal(opts.headers['x-api-key'],'teste-local');
    if(opts.method==='POST'){
      const p=JSON.parse(opts.body);assert.equal(p.amount,107.90);assert.equal(p.items[0].unitPrice,107.90);
      assert.equal(opts.headers['idempotency-key'],p.externalId);
      assert.equal(p.tracking,undefined);assert.equal(p.postbackUrl,webhookUrl);posts++;
      sale={...p,id:'s-1',transactionId:'tx-1',status:'pending',paymentMethod:'PIX',pixCode:'SIMULADO-SEM-VALOR'};
      throw Error('timeout após criação');
    }
    return Response.json(url.includes('?')?{data:sale?[sale]:[],total:sale?1:0}:sale);
  }});
  let active=true;
  let kirvusIssues=0;
  const handle=salesHandler({newProvider:'kirvus',selectPilot:async()=>active,pixnerva:gateway,secret:'fixture',read:async k=>store.get(k),
    issue:async order=>{kirvusIssues++;return {transactionId:'k-local',totalCents:order.totalCents,code:'K-LOCAL',expiresAt:Date.now()+1800000};},
    insert:async(k,v)=>{if(store.has(k))throw Error('exists');store.set(k,v);},
    readVersion:async k=>store.has(k)?{value:store.get(k),etag:stamps.get(k)}:null,
    writeVersion:async(k,v,expected)=>{if(stamps.get(k)!==expected)throw Error('race');const id=randomUUID();stamps.set(k,id);store.set(k,v);return id;},
    publishOrder:async event=>events.push(event)});
  await Promise.all([handle({key,body}),handle({key,body})]);
  active=false;
  const [,receipt]=await handle({key,body:{consultar:true,atualizar:true}});
  assert.equal(posts,1);assert.equal(receipt.code,sale.pixCode);assert.equal(receipt.total,10790);
  assert.deepEqual(events.map(e=>e.status),['waiting_payment']);
  const persisted=store.get('vendas/'+receipt.numero+'/pedido');
  assert.equal(persisted.environment,'production');
  assert.equal(persisted.shippingAddress.endereco,buyer.endereco);
  assert.deepEqual(persisted.quote.items.map(i=>[i.productId,i.quantity]),[['drift-0',1]]);
  assert.equal(sale.externalId,prefix+receipt.numero);
  const receipts=[];
  async function notify(change={},valid=true,event='sale.pending'){
    const data=JSON.stringify({event,data:{externalId:sale.externalId,id:sale.id,paymentMethod:'PIX',amount:107.90,...change}});
    const stamp=String(Math.floor(Date.now()/1000)),sig=createHmac('sha256',valid?'token':'errado').update(stamp+'.'+data).digest('hex');
    const q=new Request('https://teste.invalid/hook',{method:'POST',body:data,headers:{'x-pixnerva-timestamp':stamp,'x-pixnerva-signature':sig}});
    return (await nervaWebhook(q,'token',handle,{audit:async x=>receipts.push(x),reference:gateway.reference})).status;
  }
  assert.equal(await notify({},false),403);assert.equal(await notify({amount:1}),409);
  assert.equal(await notify({id:'outra-venda'}),409);assert.equal(await notify(),200);
  assert.equal(events.length,1);
  sale.status='expired';await notify();assert.equal((await handle({key,body:{consultar:true}}))[1].status,'expired');
  assert.equal(await notify({},true,'sale.paid'),503);
  sale.status='paid';assert.equal(await notify({externalId:undefined,amount:'107.90'},true,'sale.paid'),200);
  assert.equal(await notify({},true,'sale.paid'),200);
  assert.equal(receipts.filter(r=>r.event==='sale.paid' && r.status===200 && r.state==='paid' && r.authenticated).length,2);
  sale.status='pending';await notify();
  assert.equal((await handle({key,body:{consultar:true}}))[1].status,'paid');
  assert.deepEqual(events.map(e=>e.status),['waiting_payment','paid']);
  assert.deepEqual(events[1].trackingParameters,events[0].trackingParameters);
  assert.equal(events[1].trackingParameters.utm_content,body.attribution.utm_content);
  assert.equal(store.get('vendas/'+receipt.numero+'/conciliacao/webhook/paid').saleId,sale.id);
  assert.equal(store.get('vendas/'+receipt.numero+'/conciliacao/consulta/pending').source,'consulta');
  const [,next]=await handle({key:randomUUID(),body});
  assert.equal(next.provider,'kirvus');assert.equal(kirvusIssues,1);assert.equal(posts,1);
});

test('vaga única com disputa, tempo limite e resultado incerto da reserva',async()=>{
  const q={total:10790,items:[{productId:'drift-4',unitCents:10790,quantity:1}]};
  let value=null,version=0,time=10,timeout=false;
  const select=pilotSelector({now:()=>time,readVersion:async path=>{
    assert.equal(path,pilotPath);return value?{value:{...value},etag:String(version)}:null;
  },writeVersion:async(path,next,etag)=>{
    if(etag!==String(version))throw Error('conflito');
    value=next;version++;
    if(timeout)throw Error('timeout após gravação');
  }});
  assert.equal(await select('a',q),false);
  value={openedAt:10,status:'open'};
  for(const bad of [{...q,total:10990},{...q,items:[{...q.items[0],quantity:2}]},
    {...q,items:[{...q.items[0],productId:'canada-0'}]}])assert.equal(await select('a',bad),false);
  time+=pilotDuration;assert.equal(await select('a',q),false);time=11;
  timeout=true;
  const results=await Promise.all(Array.from({length:25},(_,i)=>select('p'+i,q)));
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(await select(value.owner,q),true);
  value.status='closed';assert.equal(await select('outro',q),false);
});
