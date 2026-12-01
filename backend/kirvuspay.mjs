// Server-side only. The caller supplies prices in cents from the saved order.
import { createHash, timingSafeEqual } from 'node:crypto';
import address from '../public/endereco.js';

function tokenDigest(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export class PixGatewayError extends Error {
  constructor(status, transactionFailed = false) {
    super(transactionFailed ? 'A KirvusPay marcou a cobrança Pix como FAILED.' : 'A KirvusPay respondeu com HTTP ' + status + '.');
    this.httpStatus = status;
    this.transactionFailed = transactionFailed;
  }
}

export async function createPixCharge({ publicKey, secretKey, apiBase, callbackUrl }, order, client, fetchImpl = fetch) {
  const endpoint = new URL(apiBase);
  if (endpoint.protocol !== 'https:' || !publicKey || !secretKey || new URL(callbackUrl).protocol !== 'https:') {
    throw new Error('Configuração da KirvusPay incompleta.');
  }
  if (!Number.isSafeInteger(order.totalCents) || order.totalCents <= 0 || !order.identifier) {
    throw new Error('Pedido sem identificador ou total válido.');
  }
  const buyer = address.normalizeAddress(client);
  if (!address.validCpf(buyer.cpf) || !address.validPhone(buyer.telefone) ||
      !buyer.nome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) {
    throw new Error('Revise os dados do comprador.');
  }
  const payload = {
    identifier: order.identifier,
    amount: order.totalCents / 100,
    client: { name: buyer.nome, email: buyer.email, phone: buyer.telefone, document: buyer.cpf },
    callbackUrl,
    isStrictWebhookToken: true
  };
  if (order.quote) {
    const q = order.quote;
    payload.products = q.items.map(item => ({ id:item.productId ?? 'canada-'+item.id, name:q.product+' — '+item.color,
      quantity:item.quantity, price:item.unitCents/100 }));
    payload.shippingFee = q.shipping/100;
    payload.discount = (q.discount+q.freightDiscount)/100;
    payload.metadata = { orderId:order.identifier, shippingMethod:q.method };
  }
  const response = await fetchImpl(new URL(endpoint.href.replace(/\/$/, '') + '/gateway/pix/receive'), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { 'content-type': 'application/json', 'x-public-key': publicKey, 'x-secret-key': secretKey },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new PixGatewayError(response.status);
  const data = await response.json();
  if (data.status === 'FAILED' || data.transactionStatus === 'FAILED') {
    throw new PixGatewayError(response.status, true);
  }
  const expiresAt = Date.parse(data.pix?.expiresAt);
  if (!data.transactionId ||
      typeof data.pix?.code !== 'string' || !data.pix.code.trim()) {
    throw new Error('A KirvusPay não retornou uma cobrança Pix válida.');
  }
  return {
    transactionId: data.transactionId, totalCents: order.totalCents,
    code: data.pix.code, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    webhookTokenHash: typeof data.webhookToken === 'string' && data.webhookToken ? tokenDigest(data.webhookToken) : null
  };
}

const eventStates = {
  TRANSACTION_CREATED: 'pending',
  TRANSACTION_PAID: 'paid',
  TRANSACTION_CANCELED: 'canceled',
  TRANSACTION_REFUNDED: 'refunded',
  TRANSACTION_CHARGED_BACK: 'charged_back'
};

// Look up the saved charge by transaction.id before accepting a notification.
export function pixEventState(event, charge) {
  const transaction = event?.transaction;
  if (!charge || !transaction || transaction.id !== charge.transactionId ||
      transaction.currency !== 'BRL' || transaction.paymentMethod !== 'PIX' ||
      !Number.isFinite(transaction.amount) || Math.round(transaction.amount * 100) !== charge.totalCents ||
      typeof event.token !== 'string' || !event.token || !/^[a-f0-9]{64}$/.test(charge.webhookTokenHash) ||
      !timingSafeEqual(Buffer.from(tokenDigest(event.token), 'hex'), Buffer.from(charge.webhookTokenHash, 'hex'))) {
    throw new Error('Notificação Pix inválida.');
  }
  return Object.hasOwn(eventStates, event.event) ? eventStates[event.event] : null;
}
