import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {dialogPayload, dialogWebhook} from './dialog.mjs';
import {dispatchDialogPage} from './dialog-orders.mjs';

const id = 'MV-' + 'a'.repeat(32);
const paid = '2026-12-05T22:00:00.000Z';
const order = {numero: id, quote: {product: 'Triciclo Drift', total: 10790,
  items: [{color: 'Spider', quantity: 1, unitCents: 10790}]},
  shippingAddress: {nome: 'Teste', email: 'teste@example.invalid', telefone: '00000000000',
    endereco: 'Rua Teste', numero: '1', bairro: 'Centro', cidade: 'Cidade', estado: 'SP', cep: '00000-000',
    cpf: 'ignorar'}, attribution: {utm_source: 'ignorar'}, note: 'ignorar'};

function fixture(reply = () => Response.json({success: true})) {
  const base = 'vendas/' + id + '/';
  const receipt = 'dialog/entregas/' + id;
  const rows = new Map([[base + 'paid', {value: paid}], [base + 'pedido', {value: order}]]);
  let sends = 0, rev = 0, time = Date.parse(paid);
  const deps = {
    since: time, now: () => time,
    listPaid: async () => ({blobs: [{pathname: base + 'paid.json', uploadedAt: paid}]}),
    read: async path => rows.get(path),
    write: async (path, value, etag) => {
      if (rows.get(path)?.etag !== etag) throw Error('Conflito');
      const next = String(++rev);
      rows.set(path, {value, etag: next});
      return next;
    },
    notify: async saved => { assert.equal(saved.numero, id); sends++; return reply(sends); }
  };
  return {deps, rows, base, receipt, sends: () => sends, advance: ms => {time += ms;}};
}

test('envia campos documentados, omite CPF, atribuição e código gerado pela loja', async () => {
  const url = 'https://dnpgrcriaqpcybhzikvh.supabase.co/functions/v1/webhook-checkout/universal/' +
    '00000000-0000-0000-0000-000000000001?token=local';
  const notify = dialogWebhook(url, 'local', async (_, options) => {
    assert.equal(options.headers['x-webhook-signature'], createHmac('sha256', 'local').update(options.body).digest('hex'));
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), {order_id: id, status: 'paid',
      customer: {name: 'Teste', email: 'teste@example.invalid', phone: '00000000000'},
      address: {street: 'Rua Teste, 1, Centro', city: 'Cidade', state: 'SP', zip: '00000-000'},
      products: [{name: 'Triciclo Drift — Spider', quantity: 1, price: 107.9}], amount: 107.9});
    return Response.json({success:true});
  });
  await notify(order);
  assert.throws(() => dialogWebhook(url.replace('webhook-checkout','webhook-recovery')));
  assert.equal(dialogPayload({...order,quote:{...order.quote,total:21580}}).amount,215.80);
});

test('duas execuções concorrentes e nova varredura entregam o pedido uma vez', async () => {
  const f = fixture();
  await Promise.all([dispatchDialogPage(f.deps), dispatchDialogPage(f.deps)]);
  await dispatchDialogPage(f.deps);
  assert.equal(f.sends(), 1);
  assert.equal(f.rows.get(f.receipt).value.state, 'accepted');
});

test('ignora pedidos anteriores à ativação, sem pagamento, estornados e contestados', async () => {
  for (const state of ['old','pending','refunded','charged_back']) {
    const f = fixture();
    if (state === 'old') f.deps.since++;
    else if (state === 'pending') f.rows.delete(f.base + 'paid');
    else f.rows.set(f.base + state, {value: paid});
    await dispatchDialogPage(f.deps);
    assert.equal(f.sends(), 0);
  }
});

test('recusa por saldo permite retomar com o mesmo pedido, respeitando o intervalo', async () => {
  const f = fixture(n => n === 1 ? new Response(null,{status:402}) : Response.json({success:true}));
  await dispatchDialogPage(f.deps);
  await dispatchDialogPage(f.deps);
  assert.equal(f.sends(), 1);
  f.advance(1_800_000);
  await dispatchDialogPage(f.deps);
  assert.equal(f.sends(), 2);
  assert.equal(f.rows.get(f.receipt).value.state, 'accepted');
});

test('resposta ambígua ou desconexão não provoca um segundo aviso', async () => {
  for (const reply of [() => new Response(null,{status:502}), () => Response.json({success:false}),
    () => { throw Error('timeout'); }]) {
    const f = fixture(reply);
    await dispatchDialogPage(f.deps);
    await dispatchDialogPage(f.deps);
    assert.equal(f.sends(), 1);
    assert.equal(f.rows.get(f.receipt).value.state, 'check');
  }
});
