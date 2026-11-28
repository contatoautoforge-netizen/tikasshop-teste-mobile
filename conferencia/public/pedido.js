const token=location.hash.slice(1);
const form=document.querySelector('form'), statusLine=document.querySelector('#message'), code=document.querySelector('#code');
async function request(method='GET',body,refresh=false) {
  const res=await fetch(refresh?'/api/pedido?atualizar=1':'/api/pedido',{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body && JSON.stringify(body),cache:'no-store'});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error || 'Não foi possível consultar a cobrança.');
  return data;
}
function show(data) {
  if (Number.isSafeInteger(data.total)) {
    const format = cents => (cents / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    document.querySelector('#order-total').textContent = format(data.total);
    document.querySelector('#product-price').textContent = format(data.total - 1750 + 500);
    form.querySelector('button').textContent = 'Gerar cobrança de ' + format(data.total);
  }
  form.hidden=data.state!=='ready';
  document.querySelector('#refresh').hidden=!['processing','pending'].includes(data.state);
  const descriptions={ready:'',processing:'A emissão está em conferência. Reabra este link para consultar o pedido.',pending:'Aguardando pagamento. Para este teste, deixe o Pix pendente.',paid:'Pagamento confirmado.',expired:'Prazo do Pix encerrado.',canceled:'Cobrança cancelada.',refunded:'Cobrança estornada.',charged_back:'Cobrança contestada.',failed:'Emissão recusada.'};
  statusLine.textContent=descriptions[data.state] ?? 'Consulte o pedido novamente.';
  document.querySelector('#pix').hidden=data.state!=='pending' || !data.code;
  if(data.state==='pending' && data.code) {
    code.value=data.code;
    const qr=qrcode(0,'M');qr.addData(data.code,'Byte');qr.make();
    document.querySelector('#qr').innerHTML=qr.createSvgTag({cellSize:5,margin:20,scalable:true});
    document.querySelector('#qr svg').setAttribute('aria-label','QR Code da cobrança Pix');
  }
}
form.addEventListener('input',e=>e.target.setCustomValidity(''));
form.onsubmit=async event=>{
  event.preventDefault();
  const buyer=normalizeAddress(Object.fromEntries(new FormData(form)));
  const errors=addressErrors(buyer);
  for(const name of ['nome','email','telefone','cpf']) {
    if(errors[name]){form.elements[name].setCustomValidity(errors[name]);form.elements[name].reportValidity();return;}
  }
  const submit=form.querySelector('button');submit.disabled=true;statusLine.textContent='Emitindo Pix…';
  try {show(await request('POST',{nome:buyer.nome,email:buyer.email,telefone:buyer.telefone,cpf:buyer.cpf}));if(form.hidden)form.reset();}
  catch(e){statusLine.textContent=e.message;}finally{submit.disabled=false;}
};
document.querySelector('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(code.value);statusLine.textContent='Código Pix copiado.';}
  catch{code.focus();code.select();statusLine.textContent=document.execCommand('copy')?'Código Pix copiado.':'Código selecionado. Use Copiar no seu celular.';}
};
document.querySelector('#refresh').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try{show(await request('GET',undefined,true));}
  catch(e){statusLine.textContent=e.message;}finally{button.disabled=false;}
};
if(token)request().then(show).catch(e=>statusLine.textContent=e.message);
else statusLine.textContent='Abra o link privado deste pedido.';
