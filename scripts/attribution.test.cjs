const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const script = readFileSync(path.join(__dirname, '../public/attribution.js'), 'utf8');
const host = 'https://store.example';
const tags = {utm_source:'tiktok',utm_medium:'ads',utm_campaign:'camp',utm_content:'video',utm_term:'term',ttclid:'click-A'};
function visit(url, referrer = '', previous = {}) {
  const sessionStorage = {getItem:()=>JSON.stringify(previous),setItem(){}};
  const page = {URL,URLSearchParams,sessionStorage,document:{referrer},location:new URL(url,host)};
  const result = vm.runInNewContext(script + ';JSON.stringify(visitAttribution)',page);
  return JSON.parse(result);
}
const tagged = new URLSearchParams(tags);
const expected = {...tags,utm_content:'video::click-A::'};
for (const route of ['/', '/triciculo-infantil', '/olympikus-corre-4-veloz']) {
  test('mantém as UTMs do produto até o checkout em ' + route,()=>{
    const ref = host + route + '?' + tagged;
    const checkout = route.replace(/\/$/, '') + '/checkout';
    assert.deepEqual(visit(checkout,ref),expected);
    assert.deepEqual(visit(checkout+'?ttclid=click-A',ref),expected);
    assert.deepEqual(visit(checkout+'?utm_source=tiktok',ref),expected);
    assert.deepEqual(visit(checkout+'?utm_content=::click-A::',ref),expected);
    assert.deepEqual(visit(checkout+'?ttclid=click-A','',expected),expected);
  });
}
test('separa cliques, fontes, campanhas e origens diferentes',()=>{
  const ref = host + '/triciculo-infantil?' + tagged;
  const checkout = '/triciculo-infantil/checkout';
  assert.deepEqual(visit(checkout+'?ttclid=click-B',ref,expected),{ttclid:'click-B',utm_content:'::click-B::'});
  assert.deepEqual(visit(checkout+'?utm_source=organic',ref,expected),{utm_source:'organic'});
  assert.deepEqual(visit(checkout+'?ttclid=click-A&utm_campaign=outra',ref,expected),
    {ttclid:'click-A',utm_campaign:'outra',utm_content:'::click-A::'});
  assert.deepEqual(visit(checkout,ref.replace(host,'https://other.example')),{});
  assert.deepEqual(visit('/checkout',ref),{});
});
test('não inventa campanha e aceita o primeiro valor útil na URL',()=>{
  assert.deepEqual(visit('/?ttclid=click-A'),{ttclid:'click-A',utm_content:'::click-A::'});
  assert.deepEqual(visit('/?utm_source=null&utm_source=&utm_source=tiktok'),{utm_source:'tiktok'});
  assert.deepEqual(visit('/checkout','',expected),expected);
});
