// Render product-specific HTML before deployment so browsers never preload another offer's media.
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('cheerio');
const root = path.resolve(__dirname, '../public');
const offers = [{catalog: require('../public/drift.js'), script: '/drift.js'},
  {catalog: require('../public/olympikus.js'), script: '/olympikus.js'}];
const policyRoutes = load(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))('footer nav a')
  .map((_, link) => link.attribs.href).get();

function template(name, script, offer) {
  // Walk template contents alongside the live page, retaining case-sensitive SVG attributes.
  const source = fs.readFileSync(path.join(root, name), 'utf8').replaceAll('CJ MALAS', offer.store);
  const $ = load(source, {
    xml: {xmlMode:false, lowerCaseAttributeNames:false, lowerCaseTags:false}
  });
  for (const attr of ['src', 'href', 'poster']) {
    $('[' + attr + ']').each((_, el) => {
      const value = $(el).attr(attr);
      if (!/^(?:\/|#|[a-z]+:)/i.test(value)) $(el).attr(attr, '/' + value.replace(/^\.\//, ''));
    });
  }
  $('script[src="/catalog.js"]').attr('src', script);
  $('a[href]').each((_, link) => {
    const href = $(link).attr('href');
    if (policyRoutes.includes(href)) $(link).attr('href', offer.route + href);
  });
  return $;
}

function write(url, $) {
  const target = path.join(root, url + '.html');
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, $.html());
}

function renderReviews($, offer) {
  const section = $('#opinioes');
  const row = section.find('.review-list li').first().clone();
  const reviews = offer.reviews;
  const label = 'Avaliações (' + reviews.length + ')';
  const link = $('.info-rating').removeAttr('title').attr('aria-label', label);
  const star = link.children('span').first().clone();
  const count = link.children('b').clone().text('(' + reviews.length + ')');
  const separator = link.children('i').clone();
  link.empty().append(star);
  const heading = $('<h2 class="review-heading" id="reviews-title">');
  const rated = reviews.filter(review => Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5);
  const score = offer.averageRating ?? (rated.length ? rated.reduce((sum, review) => sum + review.rating, 0) / rated.length : null);
  if (Number.isFinite(score) && score >= 1 && score <= 5) {
    const average = score.toLocaleString('pt-BR', {minimumFractionDigits:1, maximumFractionDigits:1});
    link.append(' ' + average + ' ');
    link.attr('aria-label', average + ' de 5. ' + label);
    heading.append($('<span>').text('★ ' + average), ' ' + label);
  } else {
    heading.text(label);
  }
  link.append(count);
  if (Number.isInteger(offer.unitsSold) && offer.unitsSold > 0) {
    const sales = offer.unitsSold.toLocaleString('pt-BR') + (offer.unitsSold === 1 ? ' vendido' : ' vendidos');
    const accessibleLabel = link.attr('aria-label') || label;
    link.append(separator, sales).attr('aria-label', accessibleLabel + '. ' + sales);
  }
  section.empty().append(heading);
  if (reviews.length) {
    const list = $('<ul class="review-list">').appendTo(section);
    for (const review of reviews) {
      const item = row.clone();
      item.find('.review-avatar').text(review.author.split(/\s+/).map(word => word.charAt(0)).slice(0, 2).join(''));
      item.find('h3').text(review.author);
      const byline = item.find('.review-byline p');
      if (rated.includes(review)) {
        const stars = $('<span class="review-stars">').attr('aria-label', review.rating + ' de 5 estrelas')
          .text('★'.repeat(review.rating));
        byline.empty().append(stars);
      } else {
        byline.remove();
      }
      item.find('.review-copy').text(review.comment);
      const button = item.find('.review-photo');
      if (review.photos?.length) {
        const gallery = $('<div class="review-photos">');
        for (const photo of review.photos) {
          const tile = button.clone().attr('aria-label', 'Ampliar: ' + photo.alt);
          tile.find('img').attr(photo);
          gallery.append(tile);
        }
        button.replaceWith(gallery);
      } else if (review.photo) {
        const {file, alt, width, height} = review.photo;
        button.addClass('drift-review-photo').attr('aria-label', 'Ampliar: ' + alt);
        button.find('img').attr({src:'/assets/drift/' + file + '.jpg', alt, width, height});
      } else {
        button.remove();
      }
      list.append(item);
    }
  } else {
    section.append('<p class="mt-2 text-sm">Ainda não há avaliações para este produto.</p>');
  }
}

function renderDeadline($, offer) {
  if (offer.id !== 'drift-v1') return;
  const banner = $('<div class="offer-deadline" hidden data-ends-at="2026-12-06T00:00:00-03:00">');
  const track = $('<div class="offer-deadline-track">').appendTo(banner);
  const item = $('<span class="offer-deadline-item">')
    .append($('<strong>').text('Black Friday'), ' A oferta encerra hoje às 00:00');
  track.append(item, item.clone().attr('aria-hidden', 'true'));
  $('header').first().after(banner);
  $('head').append('<link rel="stylesheet" href="/offer-deadline.css"><script defer src="/offer-deadline.js"></script>');
}

function renderStore(offer, script) {
  const $ = template('index.html', script, offer);
  const price = offer.price.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  $('title').text(offer.title + ' · ' + offer.store);
  $('<meta name="description">').attr('content', offer.description[0][1]).appendTo('head');
  $('#checkout-destination').attr('href', offer.route + '/checkout');
  $('header button span.truncate').text(offer.searchLabel ?? 'triciclo elétrico drift');
  renderDeadline($, offer);
  $('.info-title h1').text(offer.title);
  $('#store-profile h2, #template-protection h2').text(offer.store);
  $('#store-profile').prepend($('<span class="store-monogram" aria-hidden="true">').text(offer.monogram));
  $('#store-profile a').attr('aria-label', 'Visitar ' + offer.store);
  const original = offer.was.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const percentOff = Math.round(100 * (1 - offer.price / offer.was));
  $('.bf-offer').attr('aria-label', 'Black Friday. De ' + original + ' por ' + price + ' no Pix. Ver ofertas.');
  $('.bf-discount').text('-' + percentOff + '%');
  if (offer.id === 'drift-v1') {
    $('.bf-dates, .selection-promo span').text('12 de nov – 5 de dezembro');
  }
  $('.bf-original, .selection-heading s').text(original);
  $('.bf-price > span').not('.bf-discount').html('R$ <strong>' + Math.trunc(offer.price) + '</strong>,' + offer.price.toFixed(2).split('.')[1]);
  $('#pix-price, [data-selection-price]').text(price);
  renderReviews($, offer);
  const first = offer.variants[0];
  $('#gallery img, .selection-heading img, #template-zoom img').attr({src:first.images[0], alt:offer.title + ' — ' + first.name});
  if (offer.galleryCover) {
    $('#gallery img').attr(offer.galleryCover);
    $('#gallery').next().text('1/' + (first.images.length + 1));
  }
  for (const sel of ['.info-swatches', '#recomendacoes .variant-grid', '[data-colors]']) {
    const list = $(sel);
    const prototype = list.find('button').first().clone();
    list.empty();
    offer.variants.forEach((variant, i) => {
      const button = prototype.clone().attr({'data-index':i, 'aria-label':variant.name});
      if (button.attr('data-testid')) button.attr('data-testid','color-' + i);
      button.find('img').attr('src',sel === '.info-swatches' ? variant.thumb : variant.images[0]);
      button.find('span').text(variant.name);
      if (variant.soldOut) button.attr({disabled:'', 'aria-label':variant.name + ' — Esgotado', title:'Esgotado'});
      list.append(button);
    });
  }
  $('.info-options').contents().first().replaceWith(offer.variants.filter(v => !v.soldOut).length + ' opções disponíveis');
  $('[data-selected-label]').parent().contents().first().replaceWith('Cor (' + offer.variants.length + ') ');
  $('#videos p').first().text(offer.videoHeading ?? 'Vídeos do produto');
  const videoCard = $('#videos [data-action="video"]').first().clone();
  const list = $('#videos [data-action="video"]').first().parent().empty();
  offer.videos.forEach((v,i) => {
    const card = videoCard.clone().attr({'data-index':i,'data-testid':'video-'+i,'aria-label':'Assistir ao vídeo '+(i+1)});
    card.find('img').attr('src',v.thumb);
    card.find('span.truncate').text(v.name);
    list.append(card);
  });
  if (!offer.videos.length) {
    $('#template-video').remove();
    list.append($('<p class="text-sm text-muted-foreground">').text('Ainda não há vídeos para este produto.'));
  } else $('#template-video video').attr({src:offer.videos[0].video,poster:offer.videos[0].thumb});
  $('#template-video video').siblings('p').last().text('Vídeo do produto');
  const desc = $('#descricao');
  desc.find('p').remove();
  for (const [heading, text] of offer.description) {
    desc.append($('<h3 class="mt-2 text-sm font-bold">').text(heading), $('<p class="mt-2 text-sm">').text(text));
    if (heading === offer.descriptionArt?.section) {
      const {src, alt, width, height} = offer.descriptionArt;
      desc.append($('<img class="product-detail-art">').attr({src, alt, width, height, loading:'lazy', decoding:'async'}));
    }
  }
  if (offer.skus) {
    $('[data-selected-label]').parent().before('<label class="model-picker">Modelo <select data-model></select></label>');
    $('[data-selected-label]').parent().contents().first().replaceWith('Cor · ');
    for (const model of new Set(offer.variants.map(v => v.model))) {
      $('[data-model]').append($('<option>').val(model).text(model));
    }
    const sizes = $('<div class="shoe-sizes" role="group" aria-label="Numeração brasileira">');
    for (const size of offer.sizes) {
      sizes.append($('<button type="button" data-action="size" aria-pressed="false">').attr('data-index', size).text(size));
    }
    $('[data-colors]').after($('<p class="my-2 text-sm font-bold">Numeração (BR)</p>'), sizes);
    $('#template-selection [role="dialog"]').attr('aria-label','Selecionar modelo, cor e numeração');
    $('.info-swatches button').slice(7).remove();
    $('[data-colors] button').each((i,el) => $(el).find('span').text(offer.variants[i].color));
    for (const selector of ['#recomendacoes .variant-grid','[data-colors]']) {
      $(selector).find('button img').each((i,el) => $(el).attr('src',offer.variants[i].thumb));
    }
    $('head').append('<link rel="stylesheet" href="/shoe-options.css">');
  }
  write(offer.route.slice(1), $);
}

function renderCheckout(offer, script) {
  const $ = template('checkout.html', script, offer);
  renderDeadline($, offer);
  $('title').text('Resumo do pedido · ' + offer.store);
  $('.billing-header p').text(offer.store + ' · pagamento por Pix');
  $('a[href="/index.html"]').attr('href',offer.route);
  $('#line [data-value="image"]').removeAttr('src');
  if (offer.skus) {
    if (process.env.VERCEL_ENV !== 'production') {
      $('body').attr('data-order-preview','true');
      $('[data-action="place"] strong').text('Checkout de prévia');
      $('#order-status').text('Prévia para conferência. A emissão do Pix está desativada.');
    }
  }
  write(offer.route.slice(1) + '/checkout', $);
}

for (const {catalog, script} of offers) {
  renderStore(catalog, script);
  renderCheckout(catalog, script);
  for (const route of policyRoutes) {
    const $ = template(route.slice(1) + '.html', script, catalog);
    $('a[href="/"]').attr('href', catalog.route);
    if (route === '/sobre-nos') {
      $('main section p').first().text('Confira as fotos, as cores e as especificações do triciclo elétrico na página do produto.');
      $('main section p').last().text('Tem dúvidas sobre o triciclo ou precisa de ajuda com uma compra? Fale com a loja pelos canais abaixo.');
    }
    if (catalog.skus && route === '/sobre-nos') {
      $('main section p').first().text('Confira os modelos de tênis Olympikus, as cores e a numeração na página do produto.');
      $('main section p').last().text('Tem dúvidas sobre o tênis ou precisa de ajuda com a compra? Fale com a loja pelos canais abaixo.');
    }
    write(catalog.route.slice(1) + route, $);
  }
}
