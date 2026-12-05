const endpoint='https://api.utmify.com.br/api-credentials/orders';
const keys=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','src','sck'];

export function trackingParameters(input) {
  return Object.fromEntries(keys.map(key=>[key,typeof input?.[key]==='string' ? input[key].trim().slice(0,512) || null : null]));
}

function utc(value) {
  return new Date(value).toISOString().slice(0,19).replace('T',' ');
}

export function utmPayload(order,paidAt) {
  const {quote,shippingAddress,numero}=order;
  // Keep the product identity fixed across pending, approved and retried deliveries.
  const snapshot=order.tiktokCatalog;
  const lines=snapshot?.utmifyProductIds===true && Array.isArray(snapshot.lines) ? snapshot.lines : [];
  const contentIds=new Map(lines
    .filter(line=>typeof line.contentId==='string' && line.contentId.length>0)
    .map(line=>[line.lineId,line.contentId]));
  return {
    orderId:numero,platform:'Ofertashop Kit Malas',paymentMethod:'pix',
    status:paidAt?'paid':'waiting_payment',createdAt:utc(order.createdAt),
    approvedDate:paidAt?utc(paidAt):null,refundedAt:null,
    customer:{name:shippingAddress.nome,email:shippingAddress.email,phone:null,document:null,country:'BR'},
    products:quote.items.map(item=>({id:contentIds.get(item.id) ?? item.productId ?? 'canada-'+item.id,name:quote.product+' — '+item.color,
      planId:null,planName:null,quantity:item.quantity,priceInCents:item.unitCents})),
    trackingParameters:order.attribution,
    commission:{totalPriceInCents:quote.total,gatewayFeeInCents:0,userCommissionInCents:quote.total,currency:'BRL'}
  };
}

export async function postUtmOrder(payload,token=process.env.UTMIFY_API_TOKEN) {
  if(!token)throw Error('UTMify sem credencial.');
  const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{'content-type':'application/json','x-api-token':token},body:JSON.stringify(payload)});
  if(!response.ok)throw Error('UTMify HTTP '+response.status);
}
