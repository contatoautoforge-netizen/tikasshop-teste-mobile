// Transporte local da prévia. Os gatilhos continuam em shop.js.
if(location.hostname!=='ofertashop-kitmalas.vercel.app'){
  window.ttq={track(name,payload){
    const key='preview:pixel';
    const history=JSON.parse(sessionStorage.getItem(key)||'[]');
    sessionStorage.setItem(key,JSON.stringify([...history.slice(-49),{name,payload}]));
  }};
}
