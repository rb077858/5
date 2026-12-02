// Small helpers shared by the account module, luz and the admin page (no DOM, also run by Node).
// Phone numbers are kept as 05XXXXXXXX; +972 / spaces / dashes are accepted when typing.
export function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3).replace(/^0/, '');   // +972 53… and the common +972 053…
  if (d.length === 9 && d[0] === '5') d = '0' + d;
  return /^05\d{8}$/.test(d) ? d : null;
}
export const showPhone = p => p ? `${p.slice(0, 3)}-${p.slice(3)}` : '';
// "the same first + last name" ignoring spaces, quotes and Hebrew final letters
export function nameKey(f, l) {
  const n = x => String(x).toLowerCase().replace(/[ךםןףץ]/g, c => 'כמנפצ'['ךםןףץ'.indexOf(c)]).replace(/[^א-תa-z0-9]/g, '');
  return `${n(f)}_${n(l)}`;
}

export function deviceName() {
  const ua = navigator.userAgent;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const os = /iPhone/.test(ua) ? 'אייפון' : /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'אייפד'
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'טלפון אנדרואיד' : 'טאבלט אנדרואיד') : /Windows/.test(ua) ? 'מחשב Windows' : /Mac/.test(ua) ? 'מק' : /Linux/.test(ua) ? 'מחשב Linux' : 'מכשיר';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return (br ? `${os} · ${br}` : os) + (standalone ? ' (אפליקציה)' : '');
}
