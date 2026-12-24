// The phone page (assets/shared/control.html) against a stand-in TV: signing in, every tab, the remote, and that it
// speaks to the TV alone. node tests/phone.test.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launch, ROOT, wait } from './browser.mjs';

const html = readFileSync(path.join(ROOT, 'assets/shared/control.html'));
let failed = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); if (!ok) failed++; };
const sent = [], json = o => ({ body: JSON.stringify(o) });
let password = '123456', keyNow = 'k1', own = false; const asked = [];
let serviceOn = false, display = {}, picks = [], screens = { list: [{ id: 'k1a2', name: 'سلمان', kid: true, stars: 3, cards: {} }] };
const faces = readFileSync(path.join(ROOT, 'assets/shared/faces.json')), files = {}, photos = [];
const tv = (url, q) => {
  const u = new URL(url);
  if (u.host !== 'tv.test') return null;
  if (u.pathname === '/') return { body: html, type: 'text/html; charset=utf-8' };
  if (u.pathname === '/api/login') return JSON.parse(q.postData).pin === password ? json({ key: keyNow }) : { ...json({ error: 'pin' }), status: 401 };
  if (u.pathname === '/api/password') { const o = JSON.parse(q.postData); asked.push([q.headers['X-Device'] || q.headers['x-device'], o.next]);
    if (o.next === '112233') return { ...json({ error: 'weak' }), status: 400 }; if (o.now !== password) return { ...json({ error: 'now' }), status: 403 };
    password = o.next; keyNow = 'k2'; own = true; return json({ key: keyNow }); }
  if (u.pathname === '/api/devices') return json([{ id: 'local', name: 'المجلس' }, { id: 'hall', name: 'الصالة' }]);
  if (u.pathname === '/faces.json') return { body: faces, type: 'application/json' };
  if (u.pathname === '/api/save') { const o = JSON.parse(q.postData); if (o.section === 'screens') screens = o.value; if (o.section === 'picks') picks = o.value; if (o.section === 'display') display = o.value; return json({ ok: true }); }
  if (u.pathname === '/api/upload') { const n = u.searchParams.get('name'); photos.push(n); files[n] = { size: 9, at: 1 }; return json({ ok: true }); }
  if (u.pathname === '/api/state') return (q.headers['X-Key'] || q.headers['x-key']) !== keyNow ? { ...json({}), status: 401 } : json({ tasks: [], reminders: [], family: [], picks, screens, files, display, ownPassword: own });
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
// what the page sent has reached the TV: waited for, as a busy computer takes longer
const till = async (ok, ms = 8000) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await wait(50); await wait(100); };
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

// a child's face: one of the characters, then a photo from the phone
await click('.tabs button[data-k="screens"]');
const kid = i => p.evaluate(i => document.querySelectorAll('.faces button')[i].click(), i);
check('a child\'s face: none, a photo, or one of the six characters', await p.until(() => document.querySelectorAll('.faces button').length === 8));
await kid(2); await till(() => screens.list[0].face === 'reem');
check('the character chosen is kept', screens.list[0].face === 'reem' && screens.list[0].stars === 3 && await p.evaluate(() => document.querySelectorAll('.faces button')[2].className === 'on'), JSON.stringify(screens.list));
await p.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 500; c.getContext('2d').fillRect(0, 0, 900, 500);
  const file = new File([await new Promise(r => c.toBlob(r))], 'a.png', { type: 'image/png' }), click = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return click.call(this); const d = new DataTransfer(); d.items.add(file); this.files = d.files; this.onchange(); };
});
await kid(1); await till(() => screens.list[0].face === 'photo');
check('a photo goes to that child\'s place on the TV', photos.join() === 'kid-k1a2' && screens.list[0].face === 'photo', photos.join() + ' ' + JSON.stringify(screens.list));

// stars by the day: a day is chosen, given as many as it earned, and any of them taken back
const starred = () => Object.values(screens.list[0].daily || {}).filter(v => v > 0).join();
const day = i => p.evaluate(i => document.querySelectorAll('.days button')[i].click(), i);
const star = async (sign, times = 1) => { for (; times--;) { await p.evaluate(s => [...document.querySelectorAll('.scr .st button')].find(b => b.textContent === s).click(), sign); await wait(250); } };
await day(4); await star('+', 3);
check('a day before gets several stars', screens.list[0].stars === 6 && starred() === '3' && await p.evaluate(() => { const b = document.querySelectorAll('.days button')[4]; return b.className === 'on sel' && b.textContent.includes('★3'); }), JSON.stringify(screens.list));
await star('−');
check('one of them is taken back, the rest stay', screens.list[0].stars === 5 && starred() === '2', JSON.stringify(screens.list));
await day(5);
check('a day without stars: none to take', await p.evaluate(() => [...document.querySelectorAll('.scr .st button')].find(b => b.textContent === '−').disabled) && screens.list[0].stars === 5);
await star('+'); await day(6); await star('+', 4);
check('each day keeps its own', starred() === '2,1,4' && screens.list[0].stars === 10, JSON.stringify(screens.list));
await p.evaluate(() => { window.prompt = () => '٨'; starSum('k1a2'); }); await wait(250);
check('the total is changed alone', screens.list[0].stars === 8 && starred() === '2,1,4', JSON.stringify(screens.list));
await p.evaluate(() => spreadStars('k1a2')); await wait(300);
check('stars heaped on one day spread over the empty days, the total as it was', starred() === '1,1,1,1,1,1,1' && screens.list[0].stars === 8, JSON.stringify(screens.list));

// a poet of today, chosen by the household: with the poet's name and the source, or not at all
await click('.tabs button[data-k="screen"]');
const pick = (text, who, src) => p.evaluate((t, w, s) => { document.getElementById('pick-text').value = t; document.getElementById('pick-who').value = w; document.getElementById('pick-src').value = s; addPick(); }, text, who, src);
await pick('شطر أول\nشطر ثان', 'شاعر', ''); await wait(200);
const unnamed = picks.length;
await pick('شطر أول\nشطر ثان', 'شاعر', 'ديوانه');
check('a verse of the household\'s own: kept with its poet and source, refused without', await p.until(() => document.querySelectorAll('#pick-list li').length === 1) && !unnamed && picks[0].who === 'شاعر' && picks[0].src === 'ديوانه', JSON.stringify(picks));
await pick('ا1\nا2\nا3\nا4\nا5\nا6\n\nب1\nب2', 'شاعر', 'ديوانه'); await wait(200);
check('a whole poem pasted once: two verses a card, and a blank line parts them', picks.map(x => x.text.replace(/\n/g, ' ')).slice(1).join('|') === 'ا1 ا2 ا3 ا4|ا5 ا6|ب1 ب2' && new Set(picks.map(x => x.id)).size === 4, JSON.stringify(picks));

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
// the household's own password: refused when the two differ, when it is easy or the present one is wrong; then this phone stays in
await click('.tabs button[data-k="screen"]');
// the screen's cards: each one off and on by itself, at once
const cards = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-card]')].map(x => [x.dataset.card, x.checked])));
const all = Object.keys(await cards());
check('a switch for every card of the screen, all on at first', ['prayers', 'weather', 'alerts', 'occ', 'fam', 'shows', 'games', 'verse', 'hadith', 'series', 'matches'].every(k => all.includes(k)) && new Set(all).size === all.length && Object.values(await cards()).every(Boolean), all.join(' '));
await click('[data-card="games"]'); await till(() => display.cards); await click('[data-card="series"]'); await till(() => !display.cards.series);
check('one turned off is saved at once, and stays off', display.cards && display.cards.games === false && display.cards.series === false && display.cards.shows === true && !(await cards()).games && (await cards()).weather, JSON.stringify(display.cards));
await click('[data-card="games"]'); await till(() => display.cards.games); check('and on again', display.cards.games === true && (await cards()).games);
const setPass = (now, next, again = next) => p.evaluate(async v => { ['pass-now', 'pass-new', 'pass-again'].forEach((id, i) => document.getElementById(id).value = v[i]); await savePass(); return document.getElementById('toast').textContent; }, [now, next, again]);
check('the password is asked twice, hidden', /مختلفة/.test(await setPass('123456', 'نخلة 1448', 'نخلة 1449')) && !asked.length && await p.evaluate(() => document.getElementById('pass-new').type === 'password'));
check('an easy one, or a wrong present one, changes nothing', /سهلة/.test(await setPass('123456', '112233')) && /الحالية غير صحيحة/.test(await setPass('000000', 'نخلة 1448')) && password === '123456');
const set = await setPass('123456', 'نخلة 1448'); await p.evaluate(async () => { STATE = await api('/api/state'); render(); });
check('the household\'s own password: set on the link\'s TV, and this phone stays in', /من اختيارك/.test(set) && password === 'نخلة 1448' && asked.every(a => a[0] === 'local') && await shown('#app')
  && await p.evaluate(() => localStorage.getItem('tvkey') === 'k2' && !document.getElementById('pass-new').value && document.getElementById('pass-now-l').textContent === 'كلمة المرور الحالية'), set + ' ' + JSON.stringify(asked));
await p.evaluate(() => logout()); await signIn('123456'); await wait(400);
check('the old PIN opens nothing any more, the password does', !await shown('#app') && (await signIn('نخلة 1448'), await p.until(() => !document.getElementById('app').hidden)));
const outside = p.requests.map(r => r.split(' ')[1]).filter(u => new URL(u).host !== 'tv.test');
check('the phone speaks to the TV alone', !outside.length, outside.slice(0, 3).join(' '));
check('no script errors', !p.errors.length, p.errors.join('; '));

await browser.close();
console.log(failed ? `\n${failed} failed` : '\nall phone page tests passed');
process.exit(failed ? 1 : 0);
