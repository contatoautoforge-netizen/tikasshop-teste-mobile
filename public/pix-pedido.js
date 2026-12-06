let pixTimer;
function displayDeadline(expiresAt, pending) {
  const deadline = new Date(expiresAt);
  const date = deadline.toLocaleDateString('pt-BR',{day:'numeric',month:'short',year:'numeric'});
  const hour = deadline.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  const time = document.getElementById('pix-deadline');
  time.dateTime = deadline.toISOString();
  time.textContent = date + ', ' + hour;
  clearInterval(pixTimer);
  if (!pending) {
    document.getElementById('pix-countdown').textContent='00:00:00';
    return;
  }
  function tick() {
    const seconds = Math.max(0,Math.ceil((expiresAt - Date.now()) / 1000));
    const parts = [Math.floor(seconds / 3600),Math.floor(seconds / 60) % 60,seconds % 60];
    document.getElementById('pix-countdown').textContent = parts.map(n => String(n).padStart(2,'0')).join(':');
    if (seconds === 0) {
      clearInterval(pixTimer);
      document.getElementById('pix-state').textContent = 'Código expirado';
      document.getElementById('pix-copy').disabled = true;
      document.getElementById('pix-qr').hidden = true;
      document.getElementById('pix-access').hidden = true;
      document.getElementById('pix-details').hidden = false;
      document.querySelector('.pix-payment').hidden = true;
      document.querySelector('.pix-help').hidden = true;
      document.getElementById('pix-code').value = '';
    }
  }
  pixTimer = setInterval(tick,1000);
  tick();
}

document.getElementById('pix-toggle').addEventListener('click',event => {
  const details = document.getElementById('pix-details');
  details.hidden = !details.hidden;
  event.currentTarget.setAttribute('aria-expanded',String(!details.hidden));
  event.currentTarget.textContent = details.hidden ? 'Visualizar o código' : 'Ocultar o código';
});

function drawOrderCode(code) {
  const qr = qrcode(0,'M');
  qr.addData(code,'Byte');
  qr.make();
  const canvas = document.getElementById('pix-qr');
  const modules = qr.getModuleCount(), margin = 4, scale = 6;
  canvas.width = canvas.height = (modules + 2*margin) * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#000';
  for (let y=0; y<modules; y++) {
    for (let x=0; x<modules; x++) {
      if (qr.isDark(y,x)) ctx.fillRect((x+margin)*scale,(y+margin)*scale,scale,scale);
    }
  }
}
function showOrderPix(order) {
  clearInterval(pixTimer);
  const labels={processing:'Confirmando a emissão do Pix',pending:'Aguardando o pagamento',paid:'Pagamento confirmado',failed:'Emissão recusada',expired:'Código expirado',canceled:'Pedido cancelado',refunded:'Pagamento estornado',charged_back:'Pagamento contestado'};
  const pending=order.status==='pending' && Boolean(order.code);
  const timed=(pending || order.status==='expired') && Number.isFinite(order.pixExpiresAt);
  const awaitingFruitfyCode=order.provider==='fruitfy' && order.status==='processing' && !order.code;
  document.getElementById('pix-state').textContent=awaitingFruitfyCode?'Código Pix indisponível':labels[order.status] || 'Consultando o pedido';
  document.getElementById('pix-amount').textContent=brl(order.total);
  document.getElementById('pix-reference').textContent='Pedido '+order.numero;
  document.getElementById('pix-retry').hidden=!(order.status==='failed' && order.retry?.catalog===catalog.id);
  const labelsByField={document:'CPF',email:'e-mail',name:'nome completo',phone:'telefone',address:'endereço'};
  const fields=(order.fields || []).filter(path=>path.startsWith('buyer.')).map(path=>labelsByField[path.split('.')[1]]).filter(Boolean);
  const validation=document.getElementById('pix-validation');
  validation.hidden=!awaitingFruitfyCode && (order.status!=='failed' || !fields.length);
  validation.textContent=awaitingFruitfyCode?'Toque em “Atualizar situação do pedido” para consultar este mesmo Pix. Se o código continuar indisponível, informe o número do pedido ao atendimento.':validation.hidden?'':'Confira os dados indicados pela Pagou.ai: '+[...new Set(fields)].join(', ')+'.';
  document.querySelector('.pix-payment').hidden=!pending;
  document.querySelector('.pix-help').hidden=!pending;
  document.querySelector('.pix-expiry').hidden=!timed;
  document.querySelector('.pix-deadline').hidden=!timed;
  document.getElementById('pix-code').value=pending?order.code:'';
  document.getElementById('pix-copy').disabled=!pending;
  document.getElementById('pix-access').hidden=!pending;
  document.getElementById('pix-qr').hidden=!pending;
  document.getElementById('pix-details').hidden=pending && document.getElementById('pix-toggle').getAttribute('aria-expanded')!=='true';
  if (pending) drawOrderCode(order.code);
  if (timed) displayDeadline(order.pixExpiresAt,pending);
  document.querySelector('.billing-page').hidden=true;
  document.getElementById('pix-screen').hidden=false;
  document.title='Código do pagamento · '+catalog.store;
}

document.getElementById('pix-copy').addEventListener('click',async () => {
  const field = document.getElementById('pix-code');
  const status = document.getElementById('pix-copy-status');
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    field.focus();
    field.select();
    field.setSelectionRange(0,field.value.length);
    try {
      if (!document.execCommand('copy')) throw new Error('copy');
    } catch {
      status.textContent = 'Código selecionado. Use a opção Copiar do seu celular.';
      return;
    }
  }
  status.textContent = 'Código Pix copiado.';
});
