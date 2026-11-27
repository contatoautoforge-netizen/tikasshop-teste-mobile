import assert from 'node:assert/strict';
import test from 'node:test';
import { createPixCharge, pixEventState } from './kirvuspay.mjs';

const settings = {
  publicKey: 'example-public', secretKey: 'example-secret',
  apiBase: 'https://example.invalid/api/v1', callbackUrl: 'https://example.invalid/notification'
};
const order = { identifier: 'test-order', totalCents: 11240 };
const client = { nome: 'Cliente Teste', email: 'teste@example.invalid', telefone: '+55 (11) 91234-5678', cpf: '529.982.247-25' };
const gatewayReply = {
  transactionId: 'tx-example', status: 'OK', webhookToken: 'example-token',
  pix: { code: 'example-code', expiresAt: '2027-01-01T10:00:00Z' }
};

test('valida os dados antes de enviar e mantém o total final em reais', async () => {
  let sent = 0;
  const fakeGateway = async (url, req) => {
    sent++;
    assert.equal(url.pathname, '/api/v1/gateway/pix/receive');
    assert.equal(req.redirect, 'error');
    const payload = JSON.parse(req.body);
    assert.equal(payload.amount, 112.40);
    assert.equal(payload.identifier, order.identifier);
    assert.equal(payload.client.phone, '11912345678');
    assert.equal(payload.client.document, '52998224725');
    assert.equal(payload.isStrictWebhookToken, true);
    return Response.json(gatewayReply);
  };
  for (const invalid of [{ cpf: '11111111111' }, { cpf: '52998224726' }, { telefone: '00912345678' }]) {
    await assert.rejects(createPixCharge(settings, order, { ...client, ...invalid }, fakeGateway), /comprador/);
  }
  const charge = await createPixCharge(settings, order, client, fakeGateway);
  assert.equal(sent, 1);
  assert.equal(charge.code, gatewayReply.pix.code);
  assert.equal(charge.expiresAt, Date.parse(gatewayReply.pix.expiresAt));
  assert.ok(!JSON.stringify(charge).includes(gatewayReply.webhookToken));

  const notification = {
    event: 'TRANSACTION_PAID', token: gatewayReply.webhookToken,
    transaction: { id: charge.transactionId, currency: 'BRL', amount: 112.40, paymentMethod: 'PIX' }
  };
  assert.equal(pixEventState(notification, charge), 'paid');
  assert.throws(() => pixEventState({ ...notification, token: 'invalid' }, charge));
  assert.throws(() => pixEventState({ ...notification, transaction: { ...notification.transaction, amount: 1 } }, charge));
  assert.throws(() => pixEventState({ ...notification, transaction: { ...notification.transaction, id: 'other' } }, charge));
});

test('uma falha da API não vira código de pagamento', async () => {
  await assert.rejects(createPixCharge(settings, order, client, async () => new Response(null, { status: 401 })), /401/);
  await assert.rejects(createPixCharge(settings, order, client, async () => Response.json({status:'FAILED'})), /cobrança/);
});
