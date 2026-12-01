// Read-only preflight for a deployment with server-side credentials.
import {createHmac} from 'node:crypto';
const host = process.env.VERCEL_ENV === 'production' ? 'https://api.pagou.ai' : 'https://api.sandbox.pagou.ai';
const token = process.env.PAGOU_API_SECRET;
if (!token) throw Error('PAGOU_API_SECRET ausente');
const response = await fetch(host + '/v2/transactions?limit=1', {
  headers:{Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(12000)
});
if (!response.ok) throw Error('Autenticação Pagou.ai HTTP ' + response.status);
const page = await response.json();
if (page.success !== true || !Array.isArray(page.data)) throw Error('Contrato de consulta Pagou.ai inesperado');
console.log('Consulta autenticada Pagou.ai validada');
if (process.argv.includes('--ativar')) {
  if (process.env.PIX_PROVIDER !== 'pagou' || !process.env.PAGOU_WEBHOOK_TOKEN) throw Error('Ativação Pix incompleta');
  const endpoint = 'https://kaio-conferencia-pix.vercel.app/api/pagou-webhook';
  // No transaction ID or order reference. Only exercises transport and signature verification.
  const body = JSON.stringify({event:'transaction',data:{correlation_id:'preflight'}});
  const stamp = String(Math.floor(Date.now()/1000));
  const mac = createHmac('sha256',process.env.PAGOU_WEBHOOK_TOKEN).update(stamp+'.'+body).digest('hex');
  for (const [signature,expected] of [[mac,200],['0'.repeat(64),403]]) {
    const result = await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json',
      'x-pagou-timestamp':stamp,'x-pagou-signature':'sha256='+signature},body,redirect:'error',signal:AbortSignal.timeout(9000)});
    if (result.status !== expected) throw Error('Validação de assinatura do endpoint falhou: HTTP '+result.status);
  }
  console.log('PIX_PROVIDER=pagou. Assinatura válida aceita e inválida recusada');
}
