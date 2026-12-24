// The pictures in the README: the screen and the phone page of a made-up household (demo.mjs). node tests/screens.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { launch, PAGE, ROOT, wait } from './browser.mjs';
import { clockAt, demo } from './demo.mjs';

const OUT = path.join(ROOT, 'docs/screens'); mkdirSync(OUT, { recursive: true });
const browser = await launch();

async function screen(name, time, more, js) {
  const at = Date.parse(`2027-01-14T${time}:00+03:00`);
  const p = await browser.open(PAGE + '#teams=136013&panel=verse&city=' + encodeURIComponent('الرياض'), { width: 1600, height: 900, route: demo(at, more), init: clockAt(at) });
  await p.until(() => HOURS.length && PRAYERS.length && TODAY_GAMES.length && Object.keys(SERIES).length > 3, 9000);
  await p.evaluate(() => { turnCard = () => { }; loadControl = () => { }; });
  if (js) await p.evaluate(js);
  await wait(1500);
  await p.shot(path.join(OUT, name + '.jpg'), 84);
  if (p.errors.length) { console.log(name, p.errors[0]); process.exitCode = 1; }
  await p.close();
}
const card = title => `CARD_TURN = Math.max(0, cardSlides().findIndex(f => f().title.includes('${title}'))); renderPanel(); 0`;
const message = (text, style, sender) => `CTRL.message = { text: '${text}', style: '${style}', sender: '${sender}', at: Date.now(), until: Date.now() + 6e4, sound: 'off' }; renderMessage(); 0`;
const LONG = 4 * 36e5;

// the phone page, signed in to a stand-in TV
async function phone(tabs) {
  const at = Date.parse('2027-01-14T16:10:00+03:00'), answer = demo(at), html = readFileSync(path.join(ROOT, 'assets/shared/control.html')), json = x => ({ body: JSON.stringify(x) });
  const control = JSON.parse(answer('http://127.0.0.1:8766/api/public').body);
  const state = { tvs: [{ id: 'local', name: 'المجلس', me: true, on: true }, { id: 'hall', name: 'الصالة', on: true }], me: { id: 'local', name: 'المجلس' }, files: {}, menu: [], ...control };
  const route = url => {
    const u = new URL(url);
    if (u.host !== 'tv.test') return null;
    if (u.pathname === '/') return { body: html, type: 'text/html; charset=utf-8' };
    if (u.pathname === '/faces.json') return { body: readFileSync(path.join(ROOT, 'assets/shared/faces.json')), type: 'application/json' };
    if (u.pathname === '/api/devices') return json([{ id: 'local', name: 'المجلس' }, { id: 'hall', name: 'الصالة' }]);
    if (u.pathname === '/api/state') return json(state);
    if (u.pathname === '/api/prefs') return json({ regions: [{ name: 'الرياض', cities: ['الرياض'] }], city: ['الرياض'], teams: [] });
    if (u.pathname === '/api/remote') return json({ on: true, apps: ['YouTube', 'المتصفح', 'الملفات'].map((name, i) => ({ pkg: 'app' + i, name })) });
    return json({});
  };
  await Promise.all(tabs.map(async tab => {
    const p = await browser.open('http://tv.test/#' + tab, { width: 390, height: 780, mobile: true, route, init: clockAt(at) + "localStorage.setItem('tvkey', 'demo');" });
    await p.until(() => !document.getElementById('app').hidden); await wait(700);
    await p.shot(path.join(OUT, `phone-${tab}.jpg`), 84);
    if (p.errors.length) { console.log(tab, p.errors[0]); process.exitCode = 1; }
    await p.close();
  }));
}

await Promise.all([
  screen('day', '10:24', {}, card('آية')),
  screen('evening', '20:12', { night: true }, card('مهامي')),
  screen('adhan', '17:27', { night: true }),
  screen('message', '20:40', { night: true }, message('العشاء جاهز، تفضلوا على السفرة', 'announcement', 'أم سلمان')),
  screen('warning', '13:05', {}, `NCM = [{ lvl: 3, text: 'أمطار غزيرة ورياح شديدة السرعة وجريان السيول', from: 0, to: Date.now() + ${LONG} }]; renderAlerts(); ${card('حديث')}`),
  phone(['remote', 'home', 'tasks', 'screens']),
]);
await browser.close();
