const catalog = {
  id: 'drift-v1',
  prefix: 'drift',
  route: '/triciculo-infantil',
  title: 'Triciclo Eletrico Drift 350w com Bluetooth e LEDs',
  store: 'Busca-Beneficio',
  monogram: 'BF',
  price: 107.90,
  was: 179.83,
  unitsSold: 789,
  averageRating: 4.9,
  reviews: [
    {
      author: 'Joana Modesto',
      comment: 'Qualidade do produto mt boaa e entrega no prazo tudo bem embalado e organizado',
      photo: {file:'na-caixa', alt:'Triciclo Fogo e Gelo e peças na caixa', width:675, height:1200}
    },
    {
      author: 'Rai da Conceição',
      comment: 'Meu filho amou, muito bom. Comprei em um outro lugar e não prestou, agr esse aqui top.',
      photo: {file:'luzes', alt:'Vista frontal do triciclo com os LEDs acesos', width:900, height:1200}
    },
    {
      author: 'Juliano Barbosa',
      comment: 'Excelente produto! um pouco chato para montar!.',
      photo: {file:'montado', alt:'Vista traseira do triciclo montado, com o carregador ao lado', width:900, height:1200}
    },
    {
      author: 'Clarice Freitas',
      comment: 'Muito bom meu filho amou.'
    }
  ],
  variants: [
    ['Roxo Galaxia', 'galaxia'], ['Amarelo Grafite', 'amarelo'],
    ['Fogo e Gelo', 'fogo-gelo'], ['Spider', 'spider'], ['Preto', 'preto']
  ].map(([name, file]) => ({
    name, thumb: '/assets/drift/' + file + '.jpg', images: ['/assets/drift/' + file + '.webp']
  })),
  videos: [1, 2, 3].map(i => ({
    name: 'Vídeo ' + i, video: '/assets/drift/video-' + i + '.mp4', thumb: '/assets/drift/video-' + i + '.jpg'
  })),
  description: [
    ['Triciclo elétrico Drift 350W', 'Motor de 350 W e três níveis de velocidade para curvas, derrapagens e movimentos de até 360°. O guidão controla a direção e a aceleração, e a estrutura baixa favorece a estabilidade nas manobras.'],
    ['Características', 'O assento ajusta de 75 a 90 cm. O pneu dianteiro de borracha oferece aderência e as rodas traseiras em PU facilitam o drift. O Bluetooth permite reproduzir músicas e a iluminação em LED complementa o modelo.'],
    ['Especificações', 'Bateria de lítio de 36 V, velocidade máxima de até 30 km/h e capacidade para até 100 kg. O desempenho varia com o peso do usuário, a carga da bateria, a inclinação e as condições do terreno.'],
    ['Orientações de uso', 'Use em áreas privadas, planas e secas, longe de trânsito, pedestres e obstáculos. Use capacete, joelheiras, cotoveleiras e os demais equipamentos de proteção. Menores de idade devem ter supervisão de um adulto e seguir as recomendações do fabricante.']
  ]
};

if (typeof module !== 'undefined') module.exports = catalog;
