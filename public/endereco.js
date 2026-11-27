const addressFields = {
  nome:100, telefone:24, email:254, cep:9, estado:2, cidade:100,
  bairro:100, endereco:180, numero:20, complemento:120
};
function normalizeAddress(input) {
  const fields = {};
  for (const key of Object.keys(addressFields)) {
    fields[key] = typeof input?.[key] === 'string' ? input[key].trim() : '';
  }
  fields.estado = fields.estado.toUpperCase();
  fields.telefone = fields.telefone.replace(/[()\s.-]/g,'').replace(/^\+55/,'');
  fields.cep = fields.cep.replace(/^(\d{5})-?(\d{3})$/,'$1-$2');
  return fields;
}
function addressErrors(input) {
  const a = normalizeAddress(input), errors = {};
  for (const [field,max] of Object.entries(addressFields)) {
    if (!a[field] && field !== 'complemento') errors[field] = 'Preencha este campo.';
    else if (a[field].length > max || /[\u0000-\u001f]/.test(a[field])) errors[field] = 'Revise este campo.';
  }
  if (!/^\p{L}.*\s+\p{L}/u.test(a.nome)) errors.nome = 'Informe o nome e o sobrenome.';
  if (!/^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(a.telefone)) errors.telefone = 'Informe o DDD e o telefone brasileiro.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email)) errors.email = 'Informe um e-mail válido.';
  if (!/^\d{5}-\d{3}$/.test(a.cep) || a.cep === '00000-000') errors.cep = 'Informe um CEP de oito dígitos.';
  if (!'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ').includes(a.estado)) errors.estado = 'Use uma UF válida, como SP.';
  if (!/^(?:\d[\p{L}\d /.-]*|s\/?n|sem número)$/iu.test(a.numero)) errors.numero = 'Informe o número ou s/n.';
  return errors;
}
