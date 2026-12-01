// Render product-specific HTML before deployment so browsers never preload another offer's media.
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('cheerio');
const root = path.resolve(__dirname, '../public');
const offers = [{catalog: require('../public/drift.js'), script: '/drift.js'}];

function template(name, script) {
  // Walk template contents alongside the live page, retaining case-sensitive SVG attributes.
  const $ = load(fs.readFileSync(path.join(root, name), 'utf8'), {
    xml: {xmlMode:false, lowerCaseAttributeNames:false, lowerCaseTags:false}
  });
  for (const attr of ['src', 'href', 'poster']) {
    $('[' + attr + ']').each((_, el) => {
      const value = $(el).attr(attr);
      if (!/^(?:\/|#|[a-z]+:)/i.test(value)) $(el).attr(attr, '/' + value.replace(/^\.\//, ''));
    });
  }
  $('script[src="/catalog.js"]').attr('src', script);
  return $;
}

function write(url, $) {
  const target = path.join(root, url + '.html');
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, $.html());
}

function renderStore(offer, script) {
  const $ = template('index.html', script);
  const price = offer.price.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  $('title').text(offer.title + ' · ' + offer.store);
  $('<meta name="description">').attr('content', offer.description[0][1]).appendTo('head');
  $('#checkout-destination').attr('href', offer.route + '/checkout');
  $('header button span.truncate').text('triciclo elétrico drift');
  $('.info-title h1').text(offer.title);
  $('#store-profile h2, #template-protection h2').text(offer.store);
  $('.bf-offer').attr('aria-label', offer.title + ' por ' + price + ' no Pix');
  $('.bf-art').text('DRIFT');
  $('.bf-price > span').not('.bf-discount').html('R$ <strong>' + Math.trunc(offer.price) + '</strong>,' + offer.price.toFixed(2).split('.')[1]);
  $('.bf-discount, .bf-name, .bf-original, .bf-dates, .selection-promo, .selection-heading s').remove();
  $('#pix-price, [data-selection-price]').text(price);
  $('#coupon-label, [data-sheet-coupon]').text('Ofertas');
  $('.info-rating').removeAttr('title').attr('aria-label','Ver avaliações').text('Avaliações');
  $('#opinioes').empty().append('<h2 class="review-heading" id="reviews-title">Avaliações</h2><p class="mt-2 text-sm">Ainda não há avaliações para este produto.</p>');
  const first = offer.variants[0];
  $('#gallery img, .selection-heading img, #template-zoom img').attr({src:first.images[0], alt:offer.title + ' — ' + first.name});
  for (const sel of ['.info-swatches', '#recomendacoes .variant-grid', '[data-colors]']) {
    const list = $(sel);
    const prototype = list.find('button').first().clone();
    list.empty();
    offer.variants.forEach((variant, i) => {
      const button = prototype.clone().attr({'data-index':i, 'aria-label':variant.name});
      if (button.attr('data-testid')) button.attr('data-testid','color-' + i);
      button.find('img').attr('src',variant.images[0]);
      button.find('span').text(variant.name);
      list.append(button);
    });
  }
  $('.info-options').contents().first().replaceWith(offer.variants.length + ' opções disponíveis');
  $('[data-selected-label]').parent().contents().first().replaceWith('Cor (' + offer.variants.length + ') ');
  $('#videos p').first().text('Vídeos do produto');
  const videoCard = $('#videos [data-action="video"]').first().clone();
  const list = $('#videos [data-action="video"]').first().parent().empty();
  offer.videos.forEach((v,i) => {
    const card = videoCard.clone().attr({'data-index':i,'data-testid':'video-'+i,'aria-label':'Assistir ao vídeo '+(i+1)});
    card.find('img').attr('src',v.thumb);
    card.find('span.truncate').text(v.name);
    list.append(card);
  });
  $('#template-video video').attr({src:offer.videos[0].video,poster:offer.videos[0].thumb});
  $('#template-video video').siblings('p').last().text('Vídeo do produto');
  const desc = $('#descricao');
  desc.find('p').remove();
  for (const [heading, text] of offer.description) {
    desc.append($('<h3 class="mt-2 text-sm font-bold">').text(heading), $('<p class="mt-2 text-sm">').text(text));
  }
  write(offer.route.slice(1), $);
}

function renderCheckout(offer, script) {
  const $ = template('checkout.html', script);
  $('title').text('Resumo do pedido · ' + offer.store);
  $('.billing-header p').text(offer.store + ' · Pix via KirvusPay');
  $('.billing-saving').attr('hidden','');
  $('[data-value="discount"]').closest('.billing-fee').attr('hidden','');
  $('[data-value="original"]').closest('.billing-fee').attr('hidden','');
  $('a[href="/index.html"]').attr('href',offer.route);
  $('#line h3 span').remove();
  $('#line [data-value="image"]').removeAttr('src');
  write(offer.route.slice(1) + '/checkout', $);
}

for (const {catalog, script} of offers) {
  renderStore(catalog, script);
  renderCheckout(catalog, script);
}
