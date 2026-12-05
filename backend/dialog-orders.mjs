const paidPath = /^vendas\/(MV-[a-f0-9]{32})\/paid\.json$/;

// Reads the immutable paid markers independently of payment callbacks and ad events.
export async function dispatchDialogPage({listPaid, read, write, notify, since, cursor, now = Date.now}) {
  if (!Number.isFinite(since)) throw Error('Data de início da Dialog inválida');
  const page = await listPaid(cursor);
  for (const blob of page.blobs) {
    const match = paidPath.exec(blob.pathname);
    if (!match || new Date(blob.uploadedAt).getTime() < since) continue;
    const id = match[1];
    const base = 'vendas/' + id + '/';
    const receipt = 'dialog/entregas/' + id;
    const prior = await read(receipt);
    if (prior && (prior.value.state !== 'retry' || prior.value.after > now())) continue;
    const [paid, refunded, reversed, saved] = await Promise.all([
      read(base + 'paid'), read(base + 'refunded'), read(base + 'charged_back'), read(base + 'pedido')
    ]);
    if (!paid || !saved || saved.value.numero !== id || refunded || reversed) continue;
    const paidTime = Date.parse(paid.value);
    if (!Number.isFinite(paidTime) || paidTime < since) continue;
    let version;
    try {
      version = await write(receipt, {state: 'sending', at: now()}, prior?.etag);
    } catch (error) {
      // A concurrent run can claim the same order first.
      const winner = await read(receipt);
      if (winner && winner.etag !== prior?.etag) continue;
      throw error;
    }
    // The provider does not document idempotent retries. Keep an ambiguous
    // response for reconciliation instead of issuing a second notification.
    let result = {state: 'check', at: now()};
    try {
      const response = await notify(saved.value);
      const body = await response.text();
      let reply;
      try { reply = JSON.parse(body); } catch { /* May be an empty acknowledgment. */ }
      if (response.ok && (body.trim() === '' || (reply && !reply.error && reply.success !== false && reply.ok !== false))) {
        result = {state: 'accepted', at: now(), http: response.status};
      } else if (response.status === 402 || response.status === 429) {
        result = {state: 'retry', after: now() + 30 * 60_000, http: response.status};
      } else {
        result.http = response.status;
      }
    } catch { /* Never log the private URL or customer details. */ }
    await write(receipt, result, version);
  }
  return page.hasMore ? page.cursor : null;
}
