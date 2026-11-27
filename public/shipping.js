const shippingMethods = [
  {name: 'JadLog', days: 2, cents: 2550},
  {name: 'Sedex-Express', days: 4, cents: 1750},
  {name: 'Correio', days: 7, cents: 0}
];
const standardShipping = shippingMethods[2];

function businessDaysFromToday(days) {
  const delivery = new Date();
  delivery.setHours(12, 0, 0, 0);
  let remaining = days;
  while (remaining > 0) {
    delivery.setDate(delivery.getDate() + 1);
    const weekday = delivery.getDay();
    if (weekday !== 0 && weekday !== 6) remaining--;
  }
  return delivery;
}

function deliveryEstimate(method) {
  const date = businessDaysFromToday(method.days).toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'});
  return 'Receba até ' + date;
}

if (typeof module !== 'undefined') module.exports = shippingMethods;
