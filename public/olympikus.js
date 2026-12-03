// Preserve row order: each model/color owns twelve numeric item IDs, one per BR size.
const shoeColors = [
  ["Corre 4","Branco","2I3-0603-014",[1,2,3,4,5]],
  ["Corre 4","Amarelo","2I3-0603-030",[1,2,3,4,5,6]],
  ["Corre 4","Azul","2I3-0603-008",[1,2,3,4,5,6,7,8]],
  ["Corre 4","Azul Turquesa e Marinho","2I3-0603-542",[1,2,3,4,5]],
  ["Corre 4","Bege","2I3-0603-004",[1,2,3,4,5,6,7,8,9]],
  ["Corre 4","Bege e Cobre","SE7-0263-004",[1,2,3,4,5,6]],
  ["Corre 4","Branco e Laranja","2I3-0603-318",[1,2,3,4,5,6]],
  ["Corre 4","Chumbo","SE7-08FS-040",[1,2,3,4]],
  ["Corre 4","Chumbo e Bege","2I3-0603-933",[1,2,3,4,5,6]],
  ["Corre 4","Cinza","SE7-08OD-010",[1,2,3,4,5,6]],
  ["Corre 4","Creme","SE7-08U7-QXV",[1,2,3,4,5,6]],
  ["Corre 4","Laranja","2I3-0603-042",[1,2,3,4,5,6]],
  ["Corre 4","Laranja e Verde","2I3-0603-960",[1,2,3,4,5,6]],
  ["Corre 4","Marrom","2I3-0603-B72",[1,2,3,4,5,6]],
  ["Corre 4","Marrom e Verde","2I3-0603-811",[1,2,3,4,5,6]],
  ["Corre 4","Preto","SE7-08OD-006",[1,2,3,4,5,6]],
  ["Corre 4","Preto e Chumbo","2I3-0603-793",[1,2,3,4,5,6]],
  ["Corre 4 50 Anos","Bege","SE7-07CG-004",[1,2,3,4,5,6]],
  ["Corre 4 S","Azul","SE7-084F-008",[1,2,3,4,5]],
  ["Corre 4 S","Bege e Cinza","SE7-084F-945",[1,2,3,4,5]],
  ["Corre 4 S","Branco","SE7-084F-014",[1,2,3,4,5]],
  ["Corre 4 S","Cinza","SE7-084F-010",[1,2,3,4,5]],
  ["Corre 4 S","Preto","SE7-084F-006",[1,2,3,4,5]],
  ["Corre 4 S Feminino","Azul e Rosa","SE7-08PB-791",[1,2,3,4,5,6,7]],
  ["Corre 4 S Feminino","Bege","SE7-08PB-004",[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Azul","SE7-08PA-008",[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Bege","SE7-08PA-004",[1,2,3,4,5,6]],
  ["Corre 4 S Masculino","Preto","SE7-08PA-006",[1,2,3,4,5,6,7,8]],
  ["Corre 4 S Masculino","Verde Militar","SE7-08PA-192",[1,2,3,4,5,6,7,8]],
  ["Corre 4 Strava","Bege","SE7-0835-004",[1,2,3,4,5,6]],
  ["Corre 4 Vanderlei","Azul Royal e Verde","SE7-07EF-545",[1,2,3,4,5,6,7,8,9]],
  ["Veloz 4","Bege","SE7-08DV-004",[1,2,3,4,5]],
  ["Veloz 4","Branco e Verde","SE7-08GK-114",[1,2,3,4,5,6]],
  ["Veloz 4","Chumbo","SE7-08DV-040",[1,2,3,4,5]],
  ["Veloz 4","Lilás","SE7-08DV-022",[1,2,3,4,5]],
  ["Veloz 4","Preto e Chumbo","SE7-08DV-793",[1,2,3,4,5]],
  ["Veloz 4 Feminino","Areia","SE7-08S4-072",[1,2,3,4,5,6]],
  ["Veloz 4 Feminino","Bege","SE7-08DU-004",[1,2,3,4,5]],
  ["Veloz 4 Feminino","Bege e Cinza","SE7-08L1-945",[1,2,3,4,5]],
  ["Veloz 4 Feminino","Branco","SE7-08YT-014",[1,2,3,4,5,6]],
  ["Veloz 4 Feminino","Branco e Verde","SE7-08DU-114",[1,2,3,4,5]],
  ["Veloz 4 Feminino","Nude","SE7-08YT-203",[1,2,3,4,5,6]],
  ["Veloz 4 Masculino","Chumbo","SE7-08MF-040",[1,2,3,4,5,6]],
  ["Veloz 4 Masculino","Cinza","SE7-08I4-010",[1,2,3,4,5]],
  ["Veloz 4 Masculino","Cinza Claro","SE7-08I4-375",[1,2,3,4,5]],
  ["Veloz 4 Masculino","Preto e Chumbo","SE7-08XV-793",[1,2,3,4,5,6]]
];
const soldOutReferences = new Set(['2I3-0603-542', '2I3-0603-960', '2I3-0603-811']);
const sizes = Array.from({length:12}, (_, i) => 34 + i);
const variants = shoeColors.map(([model, color, reference, angles], index) => {
  const path = '/assets/olympikus/' + reference + '/';
  const soldOut = soldOutReferences.has(reference);
  const availableSizes = soldOut ? [] : sizes;
  const skuBySize = Object.fromEntries(availableSizes.map(size => [size, index * 12 + size - 34]));
  return {model, color, name:model + ' — ' + color, reference, soldOut, sizes:availableSizes, skuBySize,
    thumb:path + 'thumb.webp', images:angles.map(angle => path + angle + '.webp')};
});
const catalog = {
  id:'olympikus-corre-veloz-v1', prefix:'olympikus-corre-veloz',
  route:'/olympikus-corre-4-veloz', title:'Tênis Olympikus Corre 4 e Veloz 4',
  searchLabel:'tênis Olympikus Corre 4 e Veloz 4', store:'Olympikus Loja', monogram:'OL',
  price:99.90, was:449.89, averageRating:4.9, unitsSold:411, sizes, variants,
  reviews:[
    {
      author:'Ana Oliveira',
      comment:'Qualidade: material bom, bem leve.\nDesign: igual do anúncio, o detalhe do lado muito bonito.',
      photos:[
        {src:'/assets/olympikus/avaliacoes/ana-1.webp', alt:'Tênis no pé ao lado da caixa rosa Corre', width:750, height:1000},
        {src:'/assets/olympikus/avaliacoes/ana-2.webp', alt:'Par de tênis de cadarços verdes sobre a caixa', width:751, height:1000}
      ]
    },
    {
      author:'Bruna Silva',
      comment:'Qualidade: otimo.\nDesign: bonito.\nMaravilhoso, uso tamanho 37, porém como ficou um pouco apertado, dei ele pra minha namorada e vou comprar outro no tamanho 38 pra mim. Tenis excelente.',
      photos:[
        {src:'/assets/olympikus/avaliacoes/bruna-1.webp', alt:'Detalhe lateral do par de tênis com cadarços verdes', width:751, height:1000}
      ]
    },
    {
      author:'Rodrigo Paes',
      comment:'Muito bonito, leve e confortável.\nEntrega super rápida tbm.',
      photos:[
        {src:'/assets/olympikus/avaliacoes/rodrigo-1.webp', alt:'Solado e vista lateral do tênis preto', width:562, height:1000},
        {src:'/assets/olympikus/avaliacoes/rodrigo-2.webp', alt:'Par de tênis pretos visto de cima', width:750, height:1000}
      ]
    }
  ],
  galleryCover:{src:'/assets/olympikus/capa-black-friday.webp', alt:'Virada de coleção — Black Friday. Tênis Olympikus Corre 4 amarelo neon.'},
  videoHeading:'Vídeos dos colaboradores',
  videos:['O tênis nos pés', 'Apresentação do tênis', 'Detalhes do tênis'].map((name, i) => ({
    name, video:'/assets/olympikus/colaboradores/video-' + (i + 1) + '.mp4',
    thumb:'/assets/olympikus/colaboradores/capa-' + (i + 1) + '.jpg'
  })),
  skus:variants.flatMap(variant => sizes.map(size => variant.soldOut ? null : ({
    name:variant.name + ' · BR ' + size, images:variant.images
  }))),
  descriptionArt:{section:'Olympikus Corre 4', src:'/assets/olympikus/corre-4-detalhes.webp', width:1024, height:1536,
    alt:'Corre 4 amarelo com detalhes da entressola Eleva Pro 2.0 e da malha ventilada do cabedal.'},
  description:[
    ['Olympikus Corre 4','Tênis de corrida de cano baixo para treinos e provas. No Corre 4, a entressola Eleva Pro 2.0 amortece a passada, e o cabedal ventilado ajuda a manter o conforto durante os treinos de rua.'],
    ['Olympikus Veloz 4','O Veloz 4 combina um cabedal flexível com amortecimento leve para os treinos de corrida. Na versão feminina, a trama em knit acompanha o formato do pé e favorece a ventilação.'],
    ['Modelos, cores e numeração','Escolha o modelo, a cor e o número brasileiro. Todos os modelos e cores disponíveis têm numeração do 34 ao 45.']
  ]
};
if (typeof module !== 'undefined') module.exports = catalog;
