import {createHmac} from 'node:crypto';

const endpointOrigin = 'https://dnpgrcriaqpcybhzikvh.supabase.co';
const endpointPath = /^\/functions\/v1\/webhook-checkout\/universal\/[0-9a-f-]{36}$/i;

export function dialogPayload(order) {
  const {numero, shippingAddress: customer, quote} = order;
  const street = [customer.endereco, customer.numero, customer.complemento, customer.bairro]
    .filter(Boolean).join(', ');
  return {
    order_id: numero,
    status: 'paid',
    customer: {name: customer.nome, email: customer.email, phone: customer.telefone},
    address: {street, city: customer.cidade, state: customer.estado, zip: customer.cep},
    products: quote.items.map(item => ({
      name: quote.product + ' — ' + item.color,
      quantity: item.quantity,
      price: item.unitCents / 100
    })),
    amount: quote.total / 100
  };
}

export function dialogWebhook(endpoint, signingKey, send = fetch) {
  const url = new URL(endpoint);
  if (url.origin !== endpointOrigin || !endpointPath.test(url.pathname) ||
      !url.searchParams.get('token') || url.username || url.password || url.hash) {
    throw Error('URL de vendas pagas da Dialog inválida');
  }
  return async function notify(order) {
    const body = JSON.stringify(dialogPayload(order));
    const headers = {'content-type': 'application/json'};
    if (signingKey) {
      headers['x-webhook-signature'] = createHmac('sha256', signingKey).update(body).digest('hex');
    }
    const response = await send(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers, body
    });
    return response;
  };
}
