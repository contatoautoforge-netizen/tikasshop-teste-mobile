// BR Code de teste: o domínio reservado .invalid não recebe e-mails nem permite registrar uma chave Pix.
function testPixCode(order) {
  const field = (id,value) => id + String(value.length).padStart(2,'0') + value;
  const merchant = field('00','br.gov.bcb.pix') + field('01','checkout@example.invalid');
  const amount = (order.total / 100).toFixed(2);
  const transaction = order.numero.replace(/[^A-Za-z0-9]/g,'');
  const payload = field('00','01') + field('26',merchant) + field('52','0000') +
    field('53','986') + field('54',amount) + field('58','BR') +
    field('59','MALAS DE VIAGEM BRASIL') + field('60','TESTE') +
    field('62',field('05',transaction)) + '6304';
  let crc = 0xffff;
  for (const character of payload) {
    crc ^= character.charCodeAt(0) << 8;
    for (let bit=0; bit<8; bit++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return payload + crc.toString(16).toUpperCase().padStart(4,'0');
}

let pixTimer;
function displayDeadline(expiresAt) {
  const deadline = new Date(expiresAt);
  const date = deadline.toLocaleDateString('pt-BR',{day:'numeric',month:'short',year:'numeric'});
  const hour = deadline.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  const time = document.getElementById('pix-deadline');
  time.dateTime = deadline.toISOString();
  time.textContent = date + ', ' + hour;
  clearInterval(pixTimer);
  function tick() {
    const seconds = Math.max(0,Math.ceil((expiresAt - Date.now()) / 1000));
    const parts = [Math.floor(seconds / 3600),Math.floor(seconds / 60) % 60,seconds % 60];
    document.getElementById('pix-countdown').textContent = parts.map(n => String(n).padStart(2,'0')).join(':');
    if (seconds === 0) {
      clearInterval(pixTimer);
      document.getElementById('pix-state').textContent = 'Código expirado';
      document.getElementById('pix-copy').disabled = true;
      document.getElementById('pix-qr').hidden = true;
      document.getElementById('pix-toggle').hidden = true;
      document.getElementById('pix-copy-status').textContent = 'O prazo para este código de teste terminou.';
    }
  }
  pixTimer = setInterval(tick,1000);
  tick();
}

document.getElementById('pix-toggle').addEventListener('click',event => {
  const canvas = document.getElementById('pix-qr');
  canvas.hidden = !canvas.hidden;
  event.currentTarget.setAttribute('aria-expanded',String(!canvas.hidden));
  event.currentTarget.textContent = canvas.hidden ? 'Mostrar QR Code' : 'Ocultar QR Code';
});

function showTestPix(order) {
  const code = testPixCode(order);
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
  document.getElementById('pix-amount').textContent = brl(order.total);
  displayDeadline(order.pixExpiresAt);
  document.getElementById('pix-code').value = code;
  document.querySelector('.billing-page').hidden = true;
  document.getElementById('pix-screen').hidden = false;
  document.title = 'Código do pagamento · Malas de Viagem Brasil';
  window.scrollTo(0,0);
  document.getElementById('pix-title').focus({preventScroll:true});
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
  status.textContent = 'Código Pix de teste copiado.';
});
