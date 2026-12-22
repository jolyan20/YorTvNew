// The phone page (assets/shared/control.html) against a stand-in TV: signing in, every tab, the remote, and that it
// speaks to the TV alone. node tests/phone.test.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launch, ROOT, wait } from './browser.mjs';

const html = readFileSync(path.join(ROOT, 'assets/shared/control.html'));
let failed = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); if (!ok) failed++; };
const sent = [], json = o => ({ body: JSON.stringify(o) });
let serviceOn = false;
const tv = (url, q) => {
  const u = new URL(url);
  if (u.host !== 'tv.test') return null;
  if (u.pathname === '/') return { body: html, type: 'text/html; charset=utf-8' };
  if (u.pathname === '/api/login') return JSON.parse(q.postData).pin === '123456' ? json({ key: 'k1' }) : { ...json({ error: 'pin' }), status: 401 };
  if (u.pathname === '/api/devices') return json([{ id: 'local', name: 'المجلس' }, { id: 'hall', name: 'الصالة' }]);
  if (u.pathname === '/api/state') return json({ tasks: [], reminders: [], family: [], screens: {}, display: {} });
  if (u.pathname === '/api/prefs') return json({ regions: [{ name: 'الرياض', cities: ['الرياض'] }], city: ['الرياض'], teams: [] });
  if (u.pathname === '/api/remote') {
    if (!q.postData) return json({ on: serviceOn, apps: [{ pkg: 'com.google.android.youtube.tv', name: 'YouTube' }, { pkg: 'net.shahid', name: 'شاهد' }] });
    const o = JSON.parse(q.postData); sent.push(o);
    const why = o.do === 'key' && !serviceOn && !['volup', 'voldown', 'mute', 'play'].includes(o.key) ? 'off' : '';
    return json({ ok: !why, why, on: serviceOn });
  }
  return json({});
};
const browser = await launch(), p = await browser.open('http://tv.test/', { width: 390, height: 844, mobile: true, route: tv });
const shown = s => p.evaluate(s => { const e = document.querySelector(s); return !!e && !!e.getClientRects().length; }, s);
const click = s => p.evaluate(s => document.querySelector(s).click(), s);
const press = s => p.evaluate(s => document.querySelector(s).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true })), s);
const release = s => p.evaluate(s => document.querySelector(s).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true })), s);
const signIn = pin => p.evaluate(pin => { document.getElementById('pin').value = pin; document.querySelector('#pinbox .main').click(); }, pin);

await signIn('000000'); await wait(400);
check('a wrong PIN opens nothing', !await shown('#app'));
await signIn('123456');
check('the right PIN opens the page', await p.until(() => !document.getElementById('app').hidden));
const list = await p.evaluate(() => [document.querySelectorAll('#device-select').length, [...document.getElementById('device-select').options].map(o => o.textContent).join('،'), document.getElementById('device-select').getClientRects().length]);
check('one link for every TV: both are in the list at the top', list[0] === 1 && list[1] === 'المجلس،الصالة' && list[2] === 1, list.join(' '));
const wide = await p.evaluate(async () => {
  const out = [];
  for (const b of document.querySelectorAll('.tabs button')) { b.click(); await new Promise(r => setTimeout(r, 60)); if (document.documentElement.scrollWidth > innerWidth + 1) out.push(b.textContent.trim()); }
  return out;
});
check('every tab fits a phone\'s width', !wide.length, wide.join('، '));

await click('.tabs button[data-k="remote"]');
check('the remote: the TV\'s apps', await p.until(() => document.querySelectorAll('#rm-apps button').length === 2));
check('the TV\'s service off: the card that says how to turn it on', await shown('#rm-off'));
serviceOn = true;
for (const k of ['up', 'up', 'right', 'ok']) await press(`#rm-pad button[data-k="${k}"]`);
await release('#rm-pad'); await press('#rm-keys button[data-k="back"]'); await release('#rm-keys'); await wait(400);
const keys = sent.filter(o => o.do === 'key').map(o => o.key).join(',');
check('the keys reach the TV in the order pressed', keys === 'up,up,right,ok,back', keys);
await p.evaluate(() => { document.getElementById('rm-text').value = 'سورة البقرة'; [...document.querySelectorAll('button')].find(b => b.textContent.includes('ابحث في يوتيوب')).click(); });
await wait(300);
await p.evaluate(() => document.getElementById('rm-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
await wait(300);
const typed = sent.filter(o => o.do !== 'key').map(o => o.do + ':' + o.text).join(' | ');
check('YouTube search and typing', typed === 'youtube:سورة البقرة | type:سورة البقرة', typed);
await click('#rm-apps button[data-pkg="net.shahid"]'); await wait(300);
check('an app opens from the row', sent.some(o => o.do === 'open' && o.pkg === 'net.shahid'));
await p.evaluate(() => { document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); });
await wait(300);
check('a keyboard\'s arrow works as the remote\'s', sent.at(-1).do === 'key' && sent.at(-1).key === 'down', JSON.stringify(sent.at(-1)));
check('that card goes once the service is on', await p.until(() => !document.querySelector('#rm-off').getClientRects().length, 9000));
const outside = p.requests.map(r => r.split(' ')[1]).filter(u => new URL(u).host !== 'tv.test');
check('the phone speaks to the TV alone', !outside.length, outside.slice(0, 3).join(' '));
check('no script errors', !p.errors.length, p.errors.join('; '));

await browser.close();
console.log(failed ? `\n${failed} failed` : '\nall phone page tests passed');
process.exit(failed ? 1 : 0);
