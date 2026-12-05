import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import mapping from '../public/tiktok-catalog.js';
import trike from '../public/drift.js';
import luggage from '../public/catalog.js';
import shoes from '../public/olympikus.js';
import {quote} from './vendas.mjs';
import {utmPayload} from './utmify.mjs';

const source = name => readFileSync(new URL('../public/' + name, import.meta.url),'utf8');
const sample = 'GPHWW30';
const visitCode = source('tiktok-landing.js') + '\ntiktokLandingSku';
const shop = source('shop.js');
const evidenceStubs={landingLinkEvidence:{source:'query'},recordCartObservation(){},linkObservation(){}};
const selectionSkuCode = shop.slice(shop.indexOf('function selectedLandingSku('), shop.indexOf('let quantity'));
const trackingCode = selectionSkuCode + shop.slice(shop.indexOf('function trackProducts('), shop.indexOf('function renderCoupon('));
const finishCode = shop.slice(shop.indexOf('function finishSelection('), shop.indexOf('function renderCartDiscounts('));
const registry = {[trike.id]:{'0':['fixture-purple','fixture-purple-ad'],'1':['fixture-yellow']}};

test('checkout reaberto mantém os itens e SKUs da mesma seleção',()=>{
  const checkout=source('checkout.js');
  const init=checkout.slice(checkout.indexOf('function positive('),checkout.indexOf('const draft = initialDraft()'));
  const saved={items:{2:1},landingSkus:{2:'sku-antigo'},requestKey:'local',attribution:{utm_campaign:'original'}};
  const cart={3:2,_landingSkus:{2:'removido',3:'sku-atual'}};
  function open(snapshot, direct=false, values=cart) {
    const context={catalog:trike,params:new URLSearchParams('draft=local'),direct,
      localStorage:{getItem:()=>JSON.stringify(values)},sessionStorage:{getItem:()=>JSON.stringify(snapshot)},
      draftKey:'local',productCoupon:'cupom',shippingCoupon:'frete',visitAttribution:{}};
    return JSON.parse(JSON.stringify(runInNewContext(source('basket.js')+init+'\ninitialDraft()',context)));
  }
  const previousEvidence={2:{entries:[{source:'referrer_path'}],omitted:0}};
  saved.cartEvidence=previousEvidence;cart._cartEvidence={3:{entries:[{source:'query'}],omitted:0}};
  const current=open(saved);
  assert.deepEqual(current.cartEvidence,cart._cartEvidence);
  assert.deepEqual(current.items,{3:2});
  assert.deepEqual(current.landingSkus,{3:'sku-atual'});
  assert.deepEqual(current.attribution,saved.attribution);
  assert.equal(current.requestKey,saved.requestKey);
  assert.deepEqual(open(saved,false,{2:1}).landingSkus,{});
  for(const frozen of [open({...saved,attempted:true}),open({...saved,receipt:{status:'paid'}}),open(saved,true)]) {
    assert.deepEqual(frozen.items,saved.items);
    assert.deepEqual(frozen.landingSkus,saved.landingSkus);
    assert.deepEqual(frozen.cartEvidence,previousEvidence);
  }
});

test('entrada por aba, recarga, URL ambígua, rota e visita nova',() => {
  const history = {state:{other:true},replaceState(state){this.state=state}};
  function land(entrySkuValues,pathname,type,tab=history) {
    return runInNewContext(visitCode,{entrySkuValues,history:tab,tiktokCatalog:mapping,document:{referrer:''},
      location:{pathname},performance:{getEntriesByType:()=>[{type}]}});
  }
  assert.equal(land([sample],'/triciculo-infantil','navigate'),sample);
  assert.equal(history.state.other,true);
  assert.equal(land([],'/triciculo-infantil','reload'),sample);
  assert.equal(land([],'/','reload',{state:history.state,replaceState(){}}),null);
  assert.equal(land([],'/triciculo-infantil','navigate'),null);
  assert.equal(land([sample,sample],'/triciculo-infantil','navigate'),null);
  assert.equal(land([sample+'\n'],'/triciculo-infantil','navigate'),null);
});

test('caminho original, parâmetro encaminhado e referências incompletas',()=>{
  const url='https://arvonatalina.com.br/KDXQH77?utm_source=tiktok';
  assert.equal(mapping.visitCandidate([],url),'KDXQH77');
  assert.equal(mapping.visitCandidate(['KDXQH77'],url),'KDXQH77');
  assert.equal(mapping.visitCandidate(['OUTRO12'],url),null);
  assert.equal(mapping.visitCandidate([],new URL(url).origin),null);
  assert.equal(mapping.visitCandidate([],url.replace('.com.br/','.com.br.example/')),null);
  assert.equal(mapping.visitCandidate([],'https://ofertashop-kitmalas.vercel.app/triciculo-infantil'),null);
});

test('o SKU precisa pertencer à linha comprada mesmo quando vem do pedido',()=>{
  assert.equal(mapping.resolve(trike.id,'0',sample),sample);
  assert.equal(mapping.resolve(trike.id,'0','KDXQH77'),'KDXQH77');
  assert.equal(mapping.resolve(trike.id,'0','abc-123'),'abc-123');
  assert.equal(mapping.resolve(trike.id,'0','fixture-purple-ad',registry),'fixture-purple-ad');
  assert.equal(mapping.resolve(trike.id,'1','fixture-purple-ad',registry),'fixture-yellow');
  assert.equal(mapping.resolve(shoes.id,'0','fixture-purple-ad',registry),null);
  const lines = mapping.orderContents(trike.id,[{id:'0'},{id:'1'}],{'0':'fixture-purple-ad','1':null},registry);
  assert.deepEqual(lines.map(i=>i.contentId),['fixture-purple-ad','fixture-yellow']);
  assert.equal(mapping.orderContents(trike.id,[{id:'0'}],sample)[0].landingSku,undefined);
});

test('cada oferta emite um AddToCart por clique com o SKU da própria visita',()=>{
  const calls=[];
  for (const catalog of [trike,luggage,shoes]) {
    const sku='KDXQH77';
    runInNewContext(trackingCode+finishCode+'\nfinishSelection(false);',{
      ...evidenceStubs,catalog,selectedColor:0,products:[{name:catalog.title}],tiktokCatalog:mapping,tiktokLandingSku:sku,
      selectedItem:()=>0,quantity:1,changeCart(){},notify(){},closeDialog(){},
      window:{ttq:{track:(event,payload)=>calls.push([event,payload.contents[0].content_id])}}});
  }
  assert.deepEqual(calls,[trike,luggage,shoes].map(c=>['AddToCart','KDXQH77']));
});

test('trocar o modelo do tênis não leva o SKU da página inicial para outro modelo',()=>{
  const selectedColor=shoes.variants.findIndex(v=>v.model!==shoes.variants[0].model);
  assert.ok(selectedColor>0);
  assert.equal(runInNewContext(selectionSkuCode+'\nselectedLandingSku()',
    {catalog:shoes,selectedColor,tiktokLandingSku:'teste-corre'}),null);
});

for (const catalog of [luggage,trike,shoes]) {
  test(catalog.id + ': um AddToCart, preço e contrato comercial preservados',()=>{
    const calls=[];
    const product=catalog.skus?.[0] || catalog.variants[0];
    const products=[{name:catalog.title+' — Cor: '+product.name}];
    runInNewContext(trackingCode+finishCode+'\nfinishSelection(false);',{
      ...evidenceStubs,catalog,selectedColor:0,products,tiktokCatalog:mapping,tiktokLandingSku:sample,
      selectedItem:()=>0,quantity:2,changeCart(){},notify(){},closeDialog(){},
      window:{ttq:{track:(...args)=>calls.push(args)}}});
    assert.equal(calls.length,1);
    const [[event,params]]=calls;
    assert.equal(event,'AddToCart');
    assert.deepEqual(JSON.parse(JSON.stringify(params)),{content_type:'product',contents:[{
      content_id:sample,content_name:products[0].name,quantity:2,price:catalog.price}],currency:'BRL',value:catalog.price*2});
    const body={catalog:catalog.id,items:{0:2},payment:'pix',installments:1,shipping:2};
    const attribution={utm_source:'local',utm_content:'local::click-local::'};
    const totals=quote(body);
    const record={quote:totals,shippingAddress:{},numero:'local',createdAt:0,attribution};
    const before=utmPayload(record,1000);
    record.tiktokCatalog={id:mapping.catalogId,offer:catalog.id,
      lines:mapping.orderContents(catalog.id,totals.items,{'0':sample})};
    const after=JSON.parse(JSON.stringify(record));
    assert.equal(after.tiktokCatalog.lines[0].landingSku,sample);
    assert.equal(after.tiktokCatalog.lines[0].contentId,sample);
    assert.deepEqual(utmPayload(after,1000),before);
  });
}

test('origem e envio ficam vinculados a cada adição, inclusive ao comprar direto',()=>{
  const data=new Map(),session=new Map(),calls=[];
  const localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const sessionStorage={getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v)};
  function add(url,referrer,id,{buy=false,sdk=true,fail=false}={}) {
    const location=new URL(url);
    location.assign=()=>{};
    const context={catalog:trike,tiktokCatalog:mapping,localStorage,sessionStorage,location,URL,
      entrySkuValues:location.searchParams.getAll('sku'),document:{referrer},performance:{getEntriesByType:()=>[]},
      history:{state:{},replaceState(){}},quantity:1,selectedColor:id,selectedItem:()=>id,updateBadge(){},
      notify(){},closeDialog(){},crypto:{randomUUID:()=>'test-draft'},one:()=>({href:'https://shop.invalid/triciculo-infantil/checkout'}),
      productCoupon:'discount',checkoutAttribution:()=>[],couponDiscount:()=>0,window:sdk?{ttq:{track(name,payload){
        if(fail)throw Error('test');calls.push([name,payload.contents[0].content_id]);
      }}}:{}};
    const slice=(a,b)=>shop.slice(shop.indexOf(a),shop.indexOf(b));
    runInNewContext([source('tiktok-landing.js'),source('basket.js'),selectionSkuCode,
      slice('function trackProducts','function renderCoupon'),slice('function changeCart','function notify'),
      slice('function enterCheckout','function renderCartDiscounts'),'let cart=readCart();finishSelection('+buy+');'].join('\n'),context);
  }
  const root='https://shop.invalid/triciculo-infantil';
  add(root+'?sku=SKU0001&utm_source=privado','https://ads.example/path?private=1',0);
  add(root,'https://arvonatalina.com.br/SKU0002?ttclid=privado',2);
  add(root,'',3,{sdk:false});add(root,'',4,{fail:true});
  const cart=JSON.parse(data.get('drift-cart-v1'));
  assert.deepEqual(cart._landingSkus,{'0':'SKU0001','2':'SKU0002'});
  const records=Object.values(cart._cartEvidence).map(a=>a.entries[0]);
  assert.deepEqual(records.map(x=>[x.source,x.contentId,x.dispatch]),[
    ['query','SKU0001','sdk_called'],['referrer_path','SKU0002','sdk_called'],
    ['no_sku','drift-3','sdk_unavailable'],['no_sku','drift-4','sdk_error']]);
  assert.equal(records[0].pagePath,'/triciculo-infantil');
  assert.equal(records[0].referrerOrigin,'https://ads.example');
  assert.ok(!JSON.stringify(records).includes('privado'));
  add(root+'?sku=SKU0003','',0,{buy:true});
  const direct=JSON.parse(session.get('drift-venda-pix:test-draft')).cartEvidence[0].entries[0];
  assert.equal(direct.dispatch,'direct_checkout');assert.equal(direct.querySku,'SKU0003');assert.equal(direct.contentId,null);
  assert.deepEqual(calls.map(c=>c[0]),['AddToCart','AddToCart','InitiateCheckout']);
});
