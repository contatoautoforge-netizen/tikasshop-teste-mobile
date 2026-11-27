const adFields = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','src','sck'];
function adAttribution() {
  const query = new URLSearchParams(location.search);
  const incoming = {};
  for (const key of adFields) {
    const value = query.get(key)?.trim().slice(0,512);
    if (value) incoming[key] = value;
  }
  try {
    if (Object.keys(incoming).length) sessionStorage.setItem('malas:ad',JSON.stringify(incoming));
    else return JSON.parse(sessionStorage.getItem('malas:ad')) || {};
  } catch {}
  return incoming;
}
const visitAttribution = adAttribution();
