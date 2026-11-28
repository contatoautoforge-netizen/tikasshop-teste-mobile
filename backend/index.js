const previousPrices = [9714,9714,9714,9714,9714,9714,407910,267910,29900,48519,2990,5990,2490];
const shippingPrices = [2550, 1750, 0];
const reply = (body, status=200) => Response.json(body, {status,headers:{'Cache-Control':'no-store'}});
const receipt = row => ({numero:row.order_number,total:row.total_cents,pagamento:row.method,parcelas:row.installments,status:'teste_registrado'});

async function order(request, db) {
  if(request.method!=='POST') return reply({error:'Use POST.'},405);
  const key=request.headers.get('Idempotency-Key') || '';
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return reply({error:'Chave inválida.'},400);
  if(!request.headers.get('content-type')?.startsWith('application/json')) return reply({error:'Formato inválido.'},415);
  const raw=await request.text();
  if(raw.length>2048) return reply({error:'Pedido grande demais.'},413);
  let data;
  try{data=JSON.parse(raw);}catch{return reply({error:'JSON inválido.'},400);}
  if(!data || typeof data!=='object' || Array.isArray(data)) return reply({error:'Pedido inválido.'},422);
  const lookup=()=>db.prepare('SELECT order_number,selection,total_cents,method,installments FROM test_orders WHERE request_key=?').bind(key).first();
  if(data.consultar===true){const row=await lookup();return row?reply(receipt(row)):reply({error:'Pedido não encontrado.'},404);}
  if(Object.keys(data).some(k=>!['items','shipping','payment','installments','coupon','catalog','shippingCoupon'].includes(k))) return reply({error:'Envie apenas a seleção de teste.'},422);
  const {items,shipping,payment,installments,coupon}=data;
  const luggage = data.catalog === 'canada-v1';
  if(data.catalog !== undefined && !luggage) return reply({error:'Catálogo inválido.'},422);
  if (luggage && payment !== 'pix') return reply({error:'Esta oferta aceita apenas Pix.'},422);
  if (data.shippingCoupon !== undefined && (!luggage || data.shippingCoupon !== 'ENVIO5')) return reply({error:'Cupom de envio inválido.'},422);
  const productPrices = luggage ? Array(8).fill(10700) : previousPrices;
  if(coupon!==undefined && coupon!==(luggage ? 'MALAS80' : 'SOFA25')) return reply({error:'Cupom inválido.'},422);
  if(!Number.isInteger(shipping)||shipping<0||shipping>=shippingPrices.length||!['pix','cartao'].includes(payment)||!Number.isInteger(installments)||installments<1||installments>(payment==='pix'?1:12))return reply({error:'Revise as opções.'},422);
  if(!items || typeof items!=='object' || Array.isArray(items)||!Object.keys(items).length || Object.keys(items).length>productPrices.length)return reply({error:'Selecione um produto.'},422);
  let subtotal=0;
  for(const [id,qty] of Object.entries(items)){
    if(!/^(0|[1-9]\d*)$/.test(id)||Number(id)>=productPrices.length||!Number.isSafeInteger(qty)||qty<1||qty>99999)return reply({error:'Quantidade inválida.'},422);
    subtotal+=productPrices[id]*qty;
  }
  let discount=0;
  if(coupon && luggage && subtotal>50000) discount=8000;
  else if(coupon && !luggage && subtotal>8000) discount=Math.min(1500,Math.round(subtotal/4));
  const shippingDiscount=data.shippingCoupon && subtotal>1200 ? Math.min(500,shippingPrices[shipping]) : 0;
  const total=subtotal-discount+shippingPrices[shipping]-shippingDiscount;
  const selection=JSON.stringify({items,shipping,payment,installments,coupon,catalog:data.catalog,shippingCoupon:data.shippingCoupon});
  const number='TESTE-'+crypto.randomUUID().slice(0,8).toUpperCase()+'-'+crypto.randomUUID().slice(0,8).toUpperCase();
  await db.prepare('INSERT INTO test_orders(request_key,order_number,selection,total_cents,method,installments) VALUES(?,?,?,?,?,?) ON CONFLICT(request_key) DO NOTHING').bind(key,number,selection,total,payment,installments).run();
  const row=await lookup();
  return row.selection===selection?reply(receipt(row),row.order_number===number?201:200):reply({error:'Pedido já registrado.',receipt:receipt(row)},409);
}
export default {
  async fetch(request,env) {
    if(new URL(request.url).pathname!=='/api/pedidos')return reply({error:'Recurso não encontrado.'},404);
    try{return await order(request,env.DB);}catch{return reply({error:'Falha ao registrar. Tente novamente.'},503);}
  }
};
