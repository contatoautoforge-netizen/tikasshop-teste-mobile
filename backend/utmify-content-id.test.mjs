import assert from 'node:assert/strict';
import test from 'node:test';
import mapping from '../public/tiktok-catalog.js';
import {utmPayload} from './utmify.mjs';
import {quote} from './vendas.mjs';

test('cada item mantém o SKU de origem até a aprovação e o reenvio',()=>{
  const offer='drift-v1';
  const totals=quote({catalog:offer,items:{0:2,1:1,2:1},payment:'pix',installments:1,shipping:2});
  const record={numero:'local',createdAt:1,quote:totals,shippingAddress:{},
    attribution:{utm_source:'local',utm_campaign:'campanha-local'}};
  const prior=utmPayload(record,1000);
  const captured={0:'teste-roxo-anuncio',1:'teste-amarelo'};
  const lines=mapping.orderContents(offer,totals.items,captured).reverse();
  record.tiktokCatalog={id:mapping.catalogId,offer,lines};
  assert.deepEqual(utmPayload(record,1000),prior);
  record.tiktokCatalog.utmifyProductIds=true;
  const expected=structuredClone(prior);
  expected.products[0].id='teste-roxo-anuncio';
  expected.products[1].id='teste-amarelo';
  assert.deepEqual(utmPayload(record,1000),expected);
  assert.deepEqual(utmPayload(record,null).products,expected.products);
  assert.deepEqual(utmPayload(JSON.parse(JSON.stringify(record)),1000),expected);
});
