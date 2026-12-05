import {timingSafeEqual} from 'node:crypto';
import {get, list, put} from '@vercel/blob';
import {dialogWebhook} from '../backend/dialog.mjs';
import {dispatchDialogPage} from '../backend/dialog-orders.mjs';

async function read(path) {
  const blob = await get(path + '.json', {access: 'private', useCache: false});
  return blob ? {value: await new Response(blob.stream).json(), etag: blob.blob.etag} : null;
}

async function write(path, value, etag) {
  const condition = etag ? {ifMatch: etag} : {allowOverwrite: false};
  const blob = await put(path + '.json', JSON.stringify(value), {
    access: 'private', addRandomSuffix: false, contentType: 'application/json', ...condition
  });
  return blob.etag;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).end();
  const {CRON_SECRET, DIALOG_PAID_WEBHOOK_URL, DIALOG_PAID_FROM, VERCEL_ENV} = process.env;
  const received = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + CRON_SECRET);
  if (!CRON_SECRET || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return res.status(401).end();
  }
  if (VERCEL_ENV !== 'production') return res.status(204).end();
  if (!DIALOG_PAID_WEBHOOK_URL || !DIALOG_PAID_FROM) return res.status(503).end();
  try {
    const since = Date.parse(DIALOG_PAID_FROM);
    const notify = dialogWebhook(DIALOG_PAID_WEBHOOK_URL, process.env.DIALOG_SIGNING_KEY);
    const cursorKey = 'dialog/leitura';
    const previous = await read(cursorKey);
    let cursor = previous?.value?.cursor;
    const listPaid = cursor => list({prefix: 'vendas/', cursor: cursor || undefined, limit: 1000});
    const stop = Date.now() + 30_000;
    do {
      cursor = await dispatchDialogPage({listPaid, read, write, notify, since, cursor});
    } while (cursor && Date.now() < stop);
    await write(cursorKey, {cursor, checkedAt: new Date().toISOString()}, previous?.etag);
    return res.status(200).end();
  } catch {
    console.error('Falha na conferência de envios da Dialog');
    return res.status(503).end();
  }
}
