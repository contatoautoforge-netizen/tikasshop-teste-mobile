// Preserve row order: each model/color owns twelve numeric item IDs, one per BR size.
const shoeColors = [
  ["Corre 4","Branco","2I3-0603-014",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4","Amarelo","2I3-0603-030",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Azul","2I3-0603-008",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6,7,8]],
  ["Corre 4","Azul Turquesa e Marinho","2I3-0603-542",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4","Bege","2I3-0603-004",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5,6,7,8,9]],
  ["Corre 4","Bege e Cobre","SE7-0263-004",[38,39,40,41,44],[1,2,3,4,5,6]],
  ["Corre 4","Branco e Laranja","2I3-0603-318",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Chumbo","SE7-08FS-040",[42],[1,2,3,4]],
  ["Corre 4","Chumbo e Bege","2I3-0603-933",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Cinza","SE7-08OD-010",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Creme","SE7-08U7-QXV",[40],[1,2,3,4,5,6]],
  ["Corre 4","Laranja","2I3-0603-042",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Laranja e Verde","2I3-0603-960",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5,6]],
  ["Corre 4","Marrom","2I3-0603-B72",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Marrom e Verde","2I3-0603-811",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Preto","SE7-08OD-006",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4","Preto e Chumbo","2I3-0603-793",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4 50 Anos","Bege","SE7-07CG-004",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4 S","Azul","SE7-084F-008",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4 S","Bege e Cinza","SE7-084F-945",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4 S","Branco","SE7-084F-014",[35,39,42,43],[1,2,3,4,5]],
  ["Corre 4 S","Cinza","SE7-084F-010",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4 S","Preto","SE7-084F-006",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5]],
  ["Corre 4 S Feminino","Azul e Rosa","SE7-08PB-791",[34,35,36,37,38,39,40],[1,2,3,4,5,6,7]],
  ["Corre 4 S Feminino","Bege","SE7-08PB-004",[34,35,36,37,38,39,40],[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Azul","SE7-08PA-008",[38,39,40,41,42,43,44],[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Bege","SE7-08PA-004",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5,6]],
  ["Corre 4 S Masculino","Preto","SE7-08PA-006",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Verde Militar","SE7-08PA-192",[38,39,40,41,42,43,44],[1,2,3,4,5,6,7,8]],
  ["Corre 4 Strava","Bege","SE7-0835-004",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6]],
  ["Corre 4 Vanderlei","Azul Royal e Verde","SE7-07EF-545",[34,35,36,37,38,39,40,41,42,43,44,45],[1,2,3,4,5,6,7,8,9]],
  ["Veloz 4","Bege","SE7-08DV-004",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4","Branco e Verde","SE7-08GK-114",[41],[1,2,3,4,5,6]],
  ["Veloz 4","Chumbo","SE7-08DV-040",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4","Lilás","SE7-08DV-022",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4","Preto e Chumbo","SE7-08DV-793",[34,35,36,37,38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4 Feminino","Areia","SE7-08S4-072",[34,36,37,39],[1,2,3,4,5,6]],
  ["Veloz 4 Feminino","Bege","SE7-08DU-004",[34,35,36,37,38,39,40,41],[1,2,3,4,5]],
  ["Veloz 4 Feminino","Bege e Cinza","SE7-08L1-945",[34,35,36,37,38,39,40],[1,2,3,4,5]],
  ["Veloz 4 Feminino","Branco","SE7-08YT-014",[34,35,36,37,38,39],[1,2,3,4,5,6]],
  ["Veloz 4 Feminino","Branco e Verde","SE7-08DU-114",[34,35,36,37,38,39,40],[1,2,3,4,5]],
  ["Veloz 4 Feminino","Nude","SE7-08YT-203",[34,35,36,37,38,39],[1,2,3,4,5,6]],
  ["Veloz 4 Masculino","Chumbo","SE7-08MF-040",[37,38,39,40,41,42,43,44],[1,2,3,4,5,6]],
  ["Veloz 4 Masculino","Cinza","SE7-08I4-010",[38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4 Masculino","Cinza Claro","SE7-08I4-375",[38,39,40,41,42,43,44],[1,2,3,4,5]],
  ["Veloz 4 Masculino","Preto e Chumbo","SE7-08XV-793",[37,38,39,40,41,42,43,44],[1,2,3,4,5,6]]
];
const sizes = Array.from({length:12}, (_, i) => 34 + i);
const variants = shoeColors.map(([model, color, reference, sizes, angles], index) => {
  const path = '/assets/olympikus/' + reference + '/';
  const skuBySize = Object.fromEntries(sizes.map(size => [size, index * 12 + size - 34]));
  return {model, color, name:model + ' — ' + color, reference, sizes, skuBySize,
    thumb:path + 'thumb.webp', images:angles.map(angle => path + angle + '.webp')};
});
const catalog = {
  id:'olympikus-corre-veloz-v1', prefix:'olympikus-corre-veloz',
  route:'/olympikus-corre-4-veloz', title:'Tênis Olympikus Corre 4 e Veloz 4',
  searchLabel:'tênis Olympikus Corre 4 e Veloz 4', store:'Olympikus Loja', monogram:'OL',
  price:99.90, was:449.89, coupons:false, reviews:[], videos:[], sizes, variants,
  skus:variants.flatMap(variant => sizes.map(size => variant.sizes.includes(size)
    ? {name:variant.name + ' · BR ' + size, images:variant.images} : null)),
  description:[
    ['Olympikus Corre 4','Tênis de corrida de cano baixo para treinos e provas. No Corre 4, a entressola Eleva Pro 2.0 amortece a passada, e o cabedal ventilado ajuda a manter o conforto durante os treinos de rua.'],
    ['Olympikus Veloz 4','O Veloz 4 combina um cabedal flexível com amortecimento leve para os treinos de corrida. Na versão feminina, a trama em knit acompanha o formato do pé e favorece a ventilação.'],
    ['Modelos, cores e numeração','Escolha o modelo, a cor e o número brasileiro. A grade varia conforme a versão do tênis.']
  ]
};
if (typeof module !== 'undefined') module.exports = catalog;
