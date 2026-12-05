const shippingMethods = [
  {name: 'JadLog', days: 2, cents: 2550},
  {name: 'Sedex-Express', days: 4, cents: 1750},
  {name: 'Correio', days: 14, calendarDays: true, cents: 0}
];
const standardShipping = shippingMethods[2];

function deliveryDate(method) {
  const delivery = new Date();
  delivery.setHours(12, 0, 0, 0);
  let remaining = method.days;
  while (remaining > 0) {
    delivery.setDate(delivery.getDate() + 1);
    const weekday = delivery.getDay();
    if (method.calendarDays || (weekday !== 0 && weekday !== 6)) remaining--;
  }
  return delivery;
}

function deliveryEstimate(method) {
  const date = deliveryDate(method).toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'});
  return 'Receba até ' + date + (method.calendarDays ? ' (' + method.days + ' dias corridos)' : '');
}

if (typeof module !== 'undefined') module.exports = shippingMethods;
