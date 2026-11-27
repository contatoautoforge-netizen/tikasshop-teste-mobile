const states = {
  AC:'Acre', AL:'Alagoas', AP:'Amapá', AM:'Amazonas', BA:'Bahia', CE:'Ceará', DF:'Distrito Federal',
  ES:'Espírito Santo', GO:'Goiás', MA:'Maranhão', MT:'Mato Grosso', MS:'Mato Grosso do Sul',
  MG:'Minas Gerais', PA:'Pará', PB:'Paraíba', PR:'Paraná', PE:'Pernambuco', PI:'Piauí',
  RJ:'Rio de Janeiro', RN:'Rio Grande do Norte', RS:'Rio Grande do Sul', RO:'Rondônia', RR:'Roraima',
  SC:'Santa Catarina', SP:'São Paulo', SE:'Sergipe', TO:'Tocantins'
};

function validCpf(digits) {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  for (const length of [9,10]) {
    let sum = 0;
    for (let i=0; i<length; i++) sum += Number(digits[i]) * (length+1-i);
    if ((sum*10 % 11) % 10 !== Number(digits[length])) return false;
  }
  return true;
}

const addressFields = {
  cpf:11, nome:100, telefone:24, email:254, cep:9, estado:2, cidade:100,
  bairro:100, endereco:180, numero:20, complemento:120
};
function validPhone(digits) {
  return /^(?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])(?:9\d{8}|[2-5]\d{7})$/.test(digits);
}
function normalizeAddress(input) {
  const fields = {};
  for (const key of Object.keys(addressFields)) {
    fields[key] = typeof input?.[key] === 'string' ? input[key].trim() : '';
  }
  fields.cpf = fields.cpf.replace(/[.\s-]/g,'');
  fields.estado = fields.estado.toUpperCase();
  fields.telefone = fields.telefone.replace(/[()\s.-]/g,'').replace(/^\+55/,'').replace(/^55(?=\d{10,11}$)/,'');
  fields.cep = fields.cep.replace(/^(\d{5})-?(\d{3})$/,'$1-$2');
  return fields;
}
function addressErrors(input) {
  const a = normalizeAddress(input), errors = {};
  for (const [field,max] of Object.entries(addressFields)) {
    if (!a[field] && field !== 'complemento') errors[field] = 'Preencha este campo.';
    else if (a[field].length > max || /[\u0000-\u001f]/.test(a[field])) errors[field] = 'Revise este campo.';
  }
  if (!/^[\p{L}][\p{L}\p{M} .’'-]+$/u.test(a.nome)) errors.nome = 'Informe o nome do destinatário.';
  if (!validCpf(a.cpf)) errors.cpf = 'CPF inválido. Confira os 11 dígitos.';
  if (!validPhone(a.telefone)) errors.telefone = 'Informe o DDD e o telefone brasileiro.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email)) errors.email = 'Informe um e-mail válido.';
  if (!/^\d{5}-\d{3}$/.test(a.cep) || a.cep === '00000-000') errors.cep = 'Informe um CEP de oito dígitos.';
  if (!Object.hasOwn(states,a.estado)) errors.estado = 'Use uma UF válida, como SP.';
  if (!/^(?:\d[\p{L}\d /.-]*|s\/?n|sem número)$/iu.test(a.numero)) errors.numero = 'Informe o número ou s/n.';
  return errors;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normalizeAddress, validCpf, validPhone, addressErrors };
}
