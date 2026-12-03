import {get,list,put} from '@vercel/blob';
import {pilotPath,pilotDuration} from '../backend/piloto-pixnerva.mjs';
import {makePixnerva} from '../backend/pixnerva.mjs';

const action=process.argv[2]??'status';
if(!['status','conferir','abrir','fechar'].includes(action))throw Error('Use status, conferir, abrir ou fechar.');
if(process.env.VERCEL_ENV!=='production' || process.env.VERCEL_PROJECT_ID!=='prj_yEs5jzgf0BiZgTLH0audkIg3AHV5' ||
  !process.env.BLOB_READ_WRITE_TOKEN)throw Error('Use o ambiente privado do backend de produção kaio-conferencia-pix.');
const path=pilotPath+'.json';
const opts={access:'private',addRandomSuffix:false,contentType:'application/json'};
const blob=await get(path,{access:'private',useCache:false});
const state=blob && await new Response(blob.stream).json();
if(action==='abrir'){
  if(!process.env.PIXNERVA_API_KEY || !process.env.PIXNERVA_WEBHOOK_SECRET || process.env.PIX_PROVIDER!=='kirvus')
    throw Error('Confira os segredos da Pixnerva e o gateway padrão no backend.');
  if(state)throw Error('Este piloto já foi aberto ou encerrado. A vaga não é renovável.');
  await put(path,JSON.stringify({status:'open',openedAt:Date.now()}),{...opts,allowOverwrite:false});
}else if(action==='fechar' && state?.status!=='closed'){
  // If reservation wins the race, the owner remains visible after closure.
  const options=blob ? {ifMatch:blob.blob.etag} : {allowOverwrite:false};
  try{
    await put(path,JSON.stringify({...state,status:'closed',closedAt:Date.now()}),{...opts,...options});
  }catch(error){
    const latest=await get(path,{access:'private',useCache:false});
    if(!latest)throw error;
    const value=await new Response(latest.stream).json();
    if(value.status!=='closed')
      await put(path,JSON.stringify({...value,status:'closed',closedAt:Date.now()}),{...opts,ifMatch:latest.blob.etag});
  }
}
const current=await get(path,{access:'private',useCache:false});
const result=current && await new Response(current.stream).json();
console.log(JSON.stringify({status:result?.status??'desligado',pedido:result?.owner??null,
  fimDaJanela:result?.openedAt?new Date(result.openedAt+pilotDuration).toISOString():null}));
if(action==='conferir' && result?.owner){
  const base='vendas/'+result.owner+'/';
  const read=async path=>{
    const item=await get(path,{access:'private',useCache:false});
    return item ? new Response(item.stream).json() : null;
  };
  const [order,pix,recovered,paidAt,waitingSent,paidSent]=await Promise.all(
    ['pedido','pix','recuperado','paid','utm-pendente','utm-pago'].map(file=>read(base+file+'.json')));
  if(order?.provider!=='pixnerva' || order.environment!=='production')
    throw Error('Reserva sem pedido Pixnerva confirmado no armazenamento.');
  const charge=recovered||pix;
  const live=await makePixnerva({key:process.env.PIXNERVA_API_KEY}).lookup(order,charge);
  const deliveries=[];
  let cursor;
  do{
    const page=await list({prefix:base+'webhooks/',cursor,limit:100});
    for(const file of page.blobs.filter(f=>f.pathname.endsWith('/resultado.json'))){
      const record=await read(file.pathname);
      if(record)deliveries.push({at:record.receivedAt,event:record.event,authenticated:record.authenticated,
        saleId:record.saleId,status:record.status,state:record.state,providerState:record.providerState});
    }
    cursor=page.hasMore?page.cursor:undefined;
  }while(cursor);
  console.log(JSON.stringify({pedido:order.numero,centavos:order.quote.total,cobranca:live?.charge.saleId,
    transacao:live?.charge.transactionId,consultaApi:live?.state??'inconclusiva',pagoPersistidoEm:paidAt,
    utmifyPendenteAceito:waitingSent===true,utmifyPagoAceito:paidSent===true,
    itens:order.quote.items.length,enderecoPresente:Boolean(order.shippingAddress?.cep),entregasWebhook:deliveries},null,2));
}
