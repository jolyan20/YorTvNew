// The screen in a real Chrome: node tests/page.test.mjs
// Its household is made up (demo.mjs), its clock stands on a Thursday afternoon, and nothing reaches the network.
import { readFileSync } from 'node:fs';
import { launch, ownFiles, PAGE, wait } from './browser.mjs';
import { clockAt, demo } from './demo.mjs';

let failed = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); if (!ok) failed++; };
const browser = await launch(), json = x => ({ body: JSON.stringify(x) });
const AT = Date.parse('2027-01-14T16:10:00+03:00'), H = 36e5, DAY = 24 * H, SIZES = [[1920, 1080], [1280, 720], [960, 540]];

async function open(hash = '', { at = AT, route = demo(at), size = [1920, 1080], seed = '', fades = false } = {}) {
  const p = await browser.open(PAGE + '#' + hash, { width: size[0], height: size[1], route, init: clockAt(at) + seed });
  if (!await p.until(() => document.documentElement.classList.contains('ready'), 20000)) p.errors.push('never shown');   // long, for a busy computer: the speed is quick's to measure
  if (!fades) await p.evaluate(still);
  return p;
}
// the new content at once, to be measured, and whatever was half faded
const still = () => { crossfade = (el, update) => { el.__u = update; update(); };
  Element.prototype.animate = () => ({ cancel() { } }); document.getAnimations().forEach(a => { if (a.constructor === Animation) a.cancel(); });
  document.querySelectorAll('*').forEach(e => { if (e.__out) { clearTimeout(e.__out); e.__out = 0; e.__u(); } }); };
// what is drawn outside its own panel, or off the screen
const spills = () => {
  document.getAnimations().forEach(a => { try { if (a.effect.getTiming().iterations !== Infinity) a.finish(); } catch (e) { } });
  const out = [];
  document.querySelectorAll('.stage > .c, .md > .c, .bottom > .c').forEach(box => {
    const B = box.getBoundingClientRect();
    if (getComputedStyle(box).display === 'none' || !B.width) return;
    if (B.left < -1 || B.top < -1 || B.right > innerWidth + 1 || B.bottom > innerHeight + 1) out.push('off screen: ' + box.className);
    box.querySelectorAll('*').forEach(e => {
      const cs = getComputedStyle(e), R = e.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0' || (e.closest('svg') && e.tagName !== 'svg') || !R.width || !R.height) return;
      if (R.left < B.left - 1 || R.right > B.right + 1 || R.top < B.top - 1 || R.bottom > B.bottom + 1)
        out.push((box.id || box.className) + ' › ' + (e.textContent || e.tagName).trim().slice(0, 30));
    });
  });
  return out;
};
const loaded = () => HOURS.length && PRAYERS.length && TODAY_GAMES.length && Object.keys(SERIES).length > 3;

const TESTS = {
  // ---- three screens, with the household's data and with none at all
  async screens() {
    for (const size of SIZES) for (const online of [true, false]) {
      const p = await open('city=' + encodeURIComponent('جدة') + '&lat=21.5433&lon=39.1728', { size, route: online ? demo(AT) : ownFiles });
      if (online) await p.until(loaded, 8000);
      await wait(700);
      const tag = `${size.join('x')}${online ? '' : ' without the internet'}`;
      const r = await p.evaluate(() => {
        const t = id => document.getElementById(id).textContent, f = document.querySelector('.clock-face').getBoundingClientRect(), b = document.querySelector('.clockwrap').getBoundingClientRect();
        return { h: t('ck-h'), m: t('ck-m'), city: t('city'), photo: document.querySelector('.photo').style.backgroundImage, indic: document.body.innerText.match(/[٠-٩۰-۹]+/g) || [],
          round: Math.abs(f.width - f.height) < 2 && f.left >= b.left - 1 && f.right <= b.right + 1 && f.top >= b.top - 1 && f.width > .3 * innerHeight };
      });
      const out = await p.evaluate(spills);
      check(`${tag}: shown, no script errors`, !p.errors.length, p.errors.join('; '));
      check(`${tag}: 12-hour clock, the settings' city, a photo, Western digits`, r.h === '4' && r.m === '10' && r.city === 'جدة' && /photos\/spa-/.test(r.photo) && !r.indic.length, JSON.stringify(r));
      check(`${tag}: the watch, whole with its frame, inside its panel`, r.round);
      check(`${tag}: everything inside its panel`, !out.length, out.slice(0, 5).join(' | '));
      if (online) {
        const cut = await p.evaluate(() => {
          const lines = [...document.querySelectorAll('#v2-series .rw>div:nth-child(2)')], bad = [], t0 = Date.parse('2027-01-15T12:00:00+03:00');
          if (lines.length !== 2) return ['lines: ' + lines.length];
          for (let d = 0; d < 366; d++) lines.forEach((w, i) => {
            const o = document.createElement('div'); o.innerHTML = showRows({ next: { t: t0 + d * 864e5 } }, Date.now()); w.innerHTML = o.children[1].innerHTML;
            const [a, b] = [...w.children].map(x => x.getBoundingClientRect()), q = w.getBoundingClientRect();   // the day and the date, whole and apart
            if (a.right > q.right + .1 || b.left < q.left - .1 || (a.left - b.right) * 1920 / innerWidth < 9) bad.push(i + ' ' + w.textContent);
          });
          return bad;
        });
        check(`${tag}: a film's date whole, whatever the day of the year`, !cut.length, cut.length + ': ' + cut.slice(0, 3).join(' | '));
      }
      await p.close();
    }
  },

  // ---- the turning card: each one, at each size, drawn inside its panel
  async cards() {
    for (const size of SIZES) {
      const p = await open('teams=136013&panel=verse', { size });
      await p.until(loaded, 8000);
      const r = await p.evaluate(async spillsText => {
        const spills = eval(spillsText), seen = {}, bad = [], fix = (id, h, a, hrs, hs, as, st) => ({ idEvent: id, idLeague: '4668', strLeague: 'Saudi Pro League', strHomeTeam: h, strAwayTeam: a, idHomeTeam: '136013', idAwayTeam: '9',
          strTimestamp: new Date(Date.now() + hrs * 36e5).toISOString(), intHomeScore: hs, intAwayScore: as, strStatus: st });
        TEAM_FIX = [fix('1', 'Al-Hilal', 'Al-Nassr', -20, 2, 1, 'FT'), fix('2', 'Al-Ittihad', 'Al-Hilal', 50), fix('3', 'Al-Hilal', 'Al-Ahli', 120), fix('4', 'Al-Hilal', 'Al-Fateh', 190), fix('5', 'Al-Shabab', 'Al-Hilal', 260)];
        WEEK_POOL = [1, 2, 3, 4, 5, 6, 7].map(i => ({ name: 'مسلسل طويل الاسم جدًا في هذا الأسبوع ' + i, date: '2027-01-1' + (3 + i % 6), ep: 'الموسم 2، الحلقة ' + i, rating: 7.4 }));
        CTRL.family = [...CTRL.family, { id: 'z', name: 'ميلاد عبدالرحمن بن عبدالعزيز', date: '2019-01-14', yearly: true }]; FAM_CACHE.key = ''; tickFamily();
        const draw = name => {
          renderPanel(); const t = document.getElementById('week-hd').textContent.trim(), n = document.querySelectorAll('#week-list li').length;
          seen[t] = n; if (!t || !n) bad.push(name + ': empty'); spills().filter(x => x.startsWith('c lt')).forEach(x => bad.push(t + ' ' + x));
        };
        for (const panel of ['prayers', 'forecast', 'shows']) { CONFIG.panel = panel; CARD_TURN = 0; draw(panel); }
        CONFIG.panel = 'verse'; window.summaryTime = () => true; window.kahfTime = () => true;
        for (CARD_TURN = 0; CARD_TURN < cardSlides().length; CARD_TURN++) draw('card ' + CARD_TURN);
        const s = bedtimeSlide(); setHTML(document.getElementById('week-list'), s.rows.join('')); spills().forEach(x => bad.push('bedtime ' + x));
        return { seen, bad };
      }, `(${spills})`);
      const want = ['سورة الكهف', 'مواقيت', 'الطقس', 'هذا الأسبوع', 'مباريات فرقك', 'الورد', 'آية اليوم', 'حديث اليوم', 'أذكار', 'مهام', 'نجوم', 'مسلسلاتي', 'مناسبة اليوم'];
      const missing = want.filter(w => !Object.keys(r.seen).some(t => t.includes(w)));
      check(`${size.join('x')}: ${Object.keys(r.seen).length} different cards, none missing`, !missing.length, missing.join('، ') + ' in ' + Object.keys(r.seen).join('، '));
      check(`${size.join('x')}: every card inside its panel`, !r.bad.length && !p.errors.length, r.bad.slice(0, 5).join(' | ') + p.errors.join('; '));
      await p.close();
    }
  },

  // ---- the small boxes round the numbers, the lines in balance, one count of the minutes, and a screen with some cards off
  async boxes() {
    const p = await open('panel=verse&teams=136013', { size: [1920, 1080] });
    await p.until(loaded, 8000);
    const r = await p.evaluate(spillsText => {
      const spills = eval(spillsText), $ = q => [...document.querySelectorAll(q)], box = e => e.getBoundingClientRect(), out = { bad: [] }, words = q => $(q).map(e => e.textContent.trim()).join(' | '), stage = document.querySelector('.stage').style;
      pixelShift = () => { }; stage.transition = 'none'; stage.transform = 'none';
      loadControl = () => { }; turnCard = () => { }; watchRev = () => { };
      out.clock = [words('#prayer-count .bx'), words('.dn .bx'), words('#hijri>*'), words('.sn .bx')].join(' || ');
      // the three calendars, every month of each: four columns equally apart, from edge to edge
      const ds = document.querySelector('.ds'), names = [['محرم', 'ربيع الأول', 'جمادى الآخرة', 'ذو القعدة'], ['يناير', 'سبتمبر', 'نوفمبر', 'ديسمبر'], ['الحمل', 'السرطان', 'العقرب', 'الميزان']];
      names[0].forEach((_, i) => {
        ['hijri', 'greg', 'shamsi'].forEach((id, k) => { document.getElementById(id).innerHTML = dateCells(29, names[k][i], 12, ['1448 هـ', '2027 م', '1405 هـ.ش'][k]); });
        const col = c => { const b = ['hijri', 'greg', 'shamsi'].map(id => box(document.getElementById(id).children[c])); return [Math.min(...b.map(q => q.left)), Math.max(...b.map(q => q.right)), b.map(q => Math.round(q.left + q.right))]; }, C = [0, 1, 2, 3].map(col), D = box(ds);
        const gaps = [0, 1, 2].map(k => C[k][0] - C[k + 1][1]);
        if (Math.max(...gaps) - Math.min(...gaps) > 1.5 || gaps[0] < 14 || D.right - C[0][1] > 1 || C[3][0] - D.left > 1 || C.some(c => Math.max(...c[2]) - Math.min(...c[2]) > 3)) out.bad.push('dates ' + names.map(n => n[i]) + ' ' + gaps.map(Math.round));
      });
      // every star and season of the year beside the longest day's name, and what is left to the next
      const dn = document.querySelector('.dn'), sn = document.getElementById('next-star'), days = document.getElementById('day-name'), now = Date.now; days.textContent = 'الأربعاء';
      SEASONS.stars.forEach(([at, star]) => { const farm = (SEASONS.farmers.filter(x => x[0] <= at).pop() || SEASONS.farmers[SEASONS.farmers.length - 1])[1];
        document.getElementById('seasons').innerHTML = seasonsNow({ starSeasonName: star, starSeasonDay: 13, farmerSeasonName: farm, farmerSeasonDay: 39 }); sn.innerHTML = seasonsLeft({ starSeasonName: star, starSeasonDay: 1, farmerSeasonName: farm, farmerSeasonDay: 1 });
        const gap = box(days).left - box(document.getElementById('seasons')).right; if (gap < 8 || dn.scrollWidth > dn.clientWidth) out.bad.push(star + ' ' + farm + ' ' + Math.round(gap)); spills().filter(x => /clockwrap/.test(x)).forEach(x => out.bad.push(farm + ' ' + x)); });
      tickDates();
      // the clock's card and the alert say one count, the clock's own, at every moment of a prayer's last ten minutes
      const pr = PRAYERS.find(x => x.key === 'Maghrib'), p0 = riyadhParts(), away = (atMin(pr) - p0.h * 60 - p0.mi) * 60 - p0.s; out.seen = new Set();
      for (let s = 1; s <= 595; s += 9) {
        window.setClockOffset((away - s) * 1000); const q = riyadhParts(); tickPrayer();
        const a = document.querySelector('#prayer-count .bx').textContent, b = (ALERTS.find(x => /al-prayer/.test(x)) || '').replace(/<[^>]+>/g, '').replace(/^.*بعد /, ''), face = humanRemaining((atMin(pr) - q.h * 60 - q.mi) * 60);
        out.seen.add(a); if (a !== b || a !== face) out.bad.push(`${q.h}:${q.mi}:${q.s} ${a} / ${b} / ${face}`);
      }
      window.setClockOffset(0); tickPrayer(); out.seen = out.seen.size;
      // an occasion: its name over its year, the number over its word
      out.occ = []; const occ = document.getElementById('p-occ');
      occasionDates().forEach(x => { renderOccasion(x, occ); const m = occ.querySelector('.m'), d = occ.querySelector('.n48'); out.occ.push(m.textContent.trim() + ' / ' + d.textContent.trim());
        [m, d].forEach(e => { const s = e.querySelector('small'); if (!s && !/نزول|اليوم|يومان|:/.test(e.textContent)) out.bad.push('one line: ' + e.textContent); if (s && box(s).top < box(e).top + 20) out.bad.push('not under it: ' + e.textContent); if (getComputedStyle(e).textAlign !== 'center') out.bad.push('not in the middle'); }); });
      spills().filter(x => /bottom|\bc\b/.test(x)).forEach(x => out.bad.push('occasions ' + x));
      renderOccasion({ label: 'ميلاد', ic: 'birthday', t: Date.UTC(2027, 0, 20), ord: 'العمر 8', o: {} }, document.getElementById('p-fam'));
      out.age = words('#p-fam .e .bx'); out.films = $('#v2-series .show').map(s => [...s.querySelectorAll('.rw>div:first-child .bx')].map(e => e.textContent).join('/')).join(' | ');
      setHTML(document.getElementById('week-list'), seriesSlide().rows.join('')); out.posters = $('.posters>div').map(s => s.querySelectorAll('.ep .bx').length).join();
      const gm = document.querySelector('.p-match .gm'), at = box(gm.querySelector('.at')), lg = box(gm.querySelector('.cp .l')); out.game = gm.querySelector('.at').textContent; if (at.top < lg.bottom) out.bad.push('the date over the competition');
      // verses and hadiths from edge to edge, the last line from the right, not a letter changed; a single line in the middle
      const ul = document.getElementById('week-list'), lay = s => { ul.className = 'txt'; ul.innerHTML = s.rows.join(''); fitCard(ul); return ul.querySelector('.quote'); }; out.lines = [0, 0];
      VERSES.forEach((v, k) => { const q = lay(verseOfDay(k)), t = q.childNodes[1], g = document.createRange(), L = {}; if (t.data !== v.text) out.bad.push('changed: ' + v.text);
        for (let i = 0; i < t.length; i++) { if (t.data[i] === ' ') continue; g.setStart(t, i); g.setEnd(t, i + 1); const b = g.getBoundingClientRect(); if (!b.width) continue; const y = Math.round((b.top + b.bottom) / 40); (L[y] = L[y] || []).push(b.left, b.right); }
        const Q = box(q), solo = q.classList.contains('solo'), rows = Object.keys(L).map(Number).sort((a, b) => a - b).filter((y, i, a) => !i || y - a[i - 1] > 1); out.lines[solo ? 0 : 1]++;
        if (solo !== (Math.round(q.offsetHeight / parseFloat(getComputedStyle(q).lineHeight)) === 1)) out.bad.push('lines: ' + v.text.slice(0, 30));
        if (!solo && getComputedStyle(q).textAlign !== 'justify') out.bad.push('not justified'); });
      if (getComputedStyle(lay(hadithOfDay(0))).textAlign !== 'justify' || getComputedStyle(lay(wisdomOfDay(0))).textAlign !== 'center') out.bad.push('hadith or poem');
      renderPanel();
      // any of the fixed cards off, in every combination: gone, and the rest fill their row and their column
      const keys = [...Object.keys(PANELS), 'alerts'], sel = { ...PANELS, alerts: '#alerts' }, was = CTRL.display; out.sets = 0;
      for (let n = 0; n < 1 << keys.length; n++) {
        CTRL.display = { ...was, cards: Object.fromEntries(keys.map((k, i) => [k, !(n >> i & 1)])) }; renderAlerts(); renderV2(); out.sets++;
        const up = q => { const e = document.querySelector(q); return e.getClientRects().length > 0; }, tag = keys.filter((k, i) => n >> i & 1).join();
        keys.forEach((k, i) => { if (up(sel[k]) === !!(n >> i & 1)) out.bad.push(k + ' wrong with off: ' + tag); });
        const row = ['occ', 'fam', 'shows', 'games'].filter(k => up(sel[k])).map(k => box(document.querySelector(sel[k]))), col = ['prayers', 'weather', 'alerts'].filter(k => up(sel[k])).map(k => box(document.querySelector(sel[k])));
        if (row.length > 1 && (Math.abs(Math.max(...row.map(q => q.right)) - 1864) > 1 && Math.abs(Math.max(...row.map(q => q.right)) + Math.min(...row.map(q => q.left)) - 1920) > 2)) out.bad.push('the row does not fill: ' + tag);
        if (col.length && (Math.abs(Math.min(...col.map(q => q.top)) - 36) > 1 || Math.abs(Math.max(...col.map(q => q.bottom)) - 776) > 1)) out.bad.push('the column does not fill: ' + tag);
        if (n % 9 === 0 || n === (1 << keys.length) - 1) spills().forEach(x => out.bad.push(tag + ' ' + x));
      }
      CTRL.display = { ...was, cards: { alerts: false } }; NCM = [{ lvl: 3, text: 'أمطار غزيرة', from: 0, to: now() + 36e5 }]; showAlerts(); out.warn = document.getElementById('alerts').getClientRects().length; NCM = []; showAlerts(); out.warn += document.getElementById('alerts').getClientRects().length;
      CTRL.display = { ...was, cards: { series: false } }; out.olds = [panelOn('shows'), (CTRL.display.cards.shows = true, panelOn('shows'))].join(); CTRL.display = was;
      out.bad = [...new Set(out.bad)]; return out;
    }, `(${spills})`);
    check('the clock\'s card: the time left, the star\'s and the season\'s day, the date\'s day and month, and the days left, each in a small box', r.clock === 'ساعة و16 دقيقة || 13 | 39 || 6 | شعبان | 8 | 1448 هـ || يوم واحد | يوم واحد', r.clock);
    check('the calendars in balance, every star and season whole, the row and the column filled whatever is off, nothing outside', !r.bad.length && r.sets === 128, r.bad.length + ': ' + r.bad.slice(0, 8).join(' | '));
    check('the clock\'s card and the alert count a prayer\'s last minutes alike', r.seen === 10, r.seen);
    check('an occasion: its name over its year, the number over its word', r.occ.some(x => /^رمضان 1448 هـ \/ \d+ يوم/.test(x)) && r.occ.some(x => /^يوم عرفة 1448 هـ/.test(x)), r.occ.join(' | '));
    check('the age, the part and the episode, and a game\'s day, date and time: each in its box', r.age === '8' && r.films === '1/9 | 2/5' && r.posters === '2,2,2' && r.game === 'الخميس 14 يناير|6:40 م', JSON.stringify([r.age, r.films, r.posters, r.game]));
    check('verses: some of one line, in the middle; the rest from edge to edge', r.lines[1] > 20, r.lines.join());
    check('an official warning shows even with the alerts off, and only then', r.warn === 1, r.warn);
    check('settings of before: the films\' panel goes with their card until it has its own switch', r.olds === 'false,true', r.olds);
    check('boxes: no script errors', !p.errors.length, p.errors.join('; '));
    await p.close();
    // one card gives way to the next: it fades out, changes unseen, and fades in, on a TV with little memory too
    for (const [low, stall] of [[false, 0], [true, 0], [true, 350]]) {
      const f = await open('panel=verse', { fades: true }); await f.until(loaded, 8000); await wait(900);
      const s = await f.evaluate(async (low, stall) => {
        turnCard = () => { }; loadControl = () => { }; document.documentElement.classList.toggle('lowram', low); const ul = document.getElementById('week-list'), hd = document.getElementById('week-hd'), k = CARD_TURN, draw = renderPanel, seen = [], drawn = [];
        const op = e => +getComputedStyle(e).opacity, frame = () => new Promise(requestAnimationFrame); renderPanel = () => { drawn.push(Math.max(op(ul), op(hd))); draw(); };
        navigateCard(1); navigateCard(1); navigateCard(1);
        if (stall) { const t = performance.now(); while (performance.now() - t < stall); }   // the TV is busy as the fade begins
        for (const t = performance.now(); performance.now() - t < 5000 && !(drawn.length && op(ul) === 1);) { await frame(); seen.push([op(ul), op(hd)]); }
        await frame(); await frame();
        return { turned: CARD_TURN === (k + 3) % cardSlides().length, drawn, end: [op(ul), op(hd)].join(), mid: seen.filter(x => x[0] > .05 && x[0] < .95).length, together: seen.every(x => Math.abs(x[0] - x[1]) < .1), left: ul.getAnimations().length + hd.getAnimations().length, moved: getComputedStyle(ul).transform };
      }, low, stall);
      check(`a card fades out whole, changes once, unseen, and fades in${low ? ', on a TV with little memory too' : ''}${stall ? ' that is busy at that moment' : ''}`, s.turned && s.drawn.length === 1 && s.drawn[0] < .01 && s.end === '1,1' && s.mid > 2 && s.together && !s.left && s.moved === 'none' && !f.errors.length, JSON.stringify(s) + f.errors.join('; '));
      await f.close();
    }
  },

  // ---- every verse and hadith fits
  async verses() {
    for (const size of SIZES) {
      const p = await open('panel=verse', { size });
      const r = await p.evaluate(() => {
        const ul = document.getElementById('week-list'), bad = [];
        let least = 99;
        for (const s of [...VERSES.keys()].map(verseOfDay).concat([...HADITH.keys()].map(hadithOfDay), [...WISDOM.keys()].map(k => wisdomOfDay(k)))) {
          ul.className = 'txt'; ul.innerHTML = s.rows.join(''); fitCard(ul);
          const C = document.querySelector('.week').getBoundingClientRect(), last = ul.lastElementChild.getBoundingClientRect(), q = ul.querySelector('.quote').getBoundingClientRect();
          least = Math.min(least, parseFloat(getComputedStyle(ul.querySelector('.quote')).fontSize) / innerWidth * 1920);
          if (last.bottom > C.bottom - 2 || q.top < C.top || q.left < C.left || q.right > C.right) bad.push(ul.textContent.slice(0, 40));
        }
        return { n: VERSES.length + HADITH.length + WISDOM.length, bad, least: Math.round(least) };
      });
      check(`${size.join('x')}: all ${r.n} verses, hadith and picks fit, none smaller than ${r.least}`, !r.bad.length && r.least >= 20, r.bad.length + ' spill: ' + r.bad.slice(0, 3).join(' | '));
      await p.close();
    }
  },

  // ---- long names everywhere, a warning, a message, the adhan's words and the dua
  async longNames() {
    for (const size of SIZES) {
      const p = await open('teams=136013', { size });
      await p.until(loaded, 8000);
      await p.evaluate(() => {
        const now = Date.now(), day = 864e5;
        CTRL.screens = { list: ['عبدالرحمن', 'عبدالعزيز', 'لطيفة', 'نورة'].map((name, i) => ({ id: 'k' + i, name, kid: true, stars: 128 + i, face: ['shaheen', 'reem', 'photo', ''][i] })), now: null };
        CTRL.family = [{ name: 'زواج خالد بن عبدالله بن عبدالرحمن', date: new Date(now + 9 * day).toISOString().slice(0, 10), kind: 'wedding' }];
        SERIES = { tvm1: { name: 'المؤسس عثمان الموسم السادس', next: { t: now + 3 * day, code: 'م6 ح12' } }, tvm2: { name: 'Dune: Part Three', movie: true, next: { t: now + 40 * day, dateOnly: true } } };
        CTRL.series = [{ src: 'tvm', id: '1' }, { src: 'tvm', id: '2' }];
        TODAY_GAMES = [{ t: now - 2 * 36e5, ev: { idEvent: 'x', strHomeTeam: 'Wolverhampton Wanderers', strAwayTeam: 'Borussia Mönchengladbach', idHomeTeam: '1', idAwayTeam: '2',
          strLeague: 'دوري أبطال آسيا للنخبة', intHomeScore: 10, intAwayScore: 11, strStatus: 'FT', strTimestamp: new Date(now - 2 * 36e5).toISOString() } }];
        NCM = [{ lvl: 3, text: 'أمطار غزيرة مصحوبة بزخات من البرد ورياح شديدة السرعة وجريان السيول', from: 0, to: now + 4 * 36e5 }];
        loadControl = () => { }; FAM_CACHE.key = ''; tickFamily(); renderV2(); renderMatches(); renderAlerts(); tickDates();
      });
      await wait(500);
      const out = await p.evaluate(spills);
      check(`${size.join('x')}: long names and a warning stay inside`, !out.length && !p.errors.length, out.slice(0, 5).join(' | ') + p.errors.join('; '));
      const two = await p.evaluate(spillsText => {
        const spills = eval(spillsText), out = [];
        showDua('k'); if (!document.getElementById('dua').classList.contains('on')) out.push('no dua'); out.push(...spills().map(x => 'dua ' + x));
        navigateCard(1); if (document.getElementById('dua').classList.contains('on')) out.push('the arrow did not close the dua');
        // the turning card at a prayer's time: a test gives way to the real adhan; with none played here, the words, then the dua, then the cards
        DUA_DONE = ''; const up = () => ['adhan', 'dua'].filter(id => getComputedStyle(document.getElementById(id)).display !== 'none').join(), pr = PRAYERS.find(x => x.key === 'Maghrib'), at = pr.h * 60 + pr.mi, file = CTRL.adhanDefault;
        CTRL.adhanDefault = true; runSelfTest('adhan'); if (!ADHAN_ACTIVE || !/تجربة/.test(document.getElementById('adhan').textContent)) out.push('no test'); renderAdhan(at - .1); if (!/تجربة/.test(document.getElementById('adhan').textContent)) out.push('the test ended before the time');
        renderAdhan(at + .1); if (!ADHAN_ACTIVE || !/صلاة المغرب/.test(document.getElementById('adhan').textContent)) out.push('the real adhan did not take the test\'s place');
        ADHAN_STOP(); if (up() !== 'dua') out.push('after the adhan: ' + up()); closeDua(); renderAdhan(at + 3.2); if (up()) out.push('after its dua: ' + up());
        ADHAN_FINISHED = DUA_DONE = ''; CTRL.adhanDefault = file; renderAdhan(at + 1.5); if (up() !== 'adhan') out.push('no adhan here, the words: ' + up());
        renderAdhan(at + 2.6); if (up() !== 'dua') out.push('no adhan here, the dua: ' + up()); closeDua(); renderAdhan(at + 4); if (up()) out.push('no adhan here, after: ' + up());
        ADHAN_DONE = ADHAN_FINISHED = DUA_DONE = ''; CTRL.adhanDefault = false; renderAdhan(at + .1); if (up() !== 'adhan') out.push('no adhan here, its first minute: ' + up());
        CTRL.message = { text: 'موعد الطيارة الساعة تسع ونص، اللي يبي يروح معي للمطار يكون جاهز قبلها بساعة إن شاء الله', style: 'urgent', sender: 'أبو سلمان <b>', at: Date.now(), until: Date.now() + 6e4, sound: 'off' };
        renderMessage(); const m = document.getElementById('msgbox'), B = m.firstElementChild.getBoundingClientRect();
        if (!m.classList.contains('on') || !m.textContent.includes('تحذير') || !m.textContent.includes('أبو سلمان <b>')) out.push('message: ' + m.textContent);
        if (B.left < 0 || B.right > innerWidth || B.top < 0 || B.bottom > innerHeight) out.push('message off screen');
        CTRL.message.until = Date.now() - 1; renderMessage(); if (m.classList.contains('on')) out.push('a message past its time');
        return out;
      }, `(${spills})`);
      check(`${size.join('x')}: the adhan, the dua and a message, each in its turn, inside, and gone in time`, !two.length, two.slice(0, 4).join(' | '));
      await p.close();
    }
  },

  // ---- addresses with the settings of older versions, and the last panels back at once
  async links() {
    for (const [hash, panel, shown] of [['', 'shows', true], ['week=0', 'none', false], ['panel=none', 'none', false], ['panel=bogus', 'shows', true]]) {
      const p = await open(hash, { route: ownFiles });
      const r = await p.evaluate(() => [CONFIG.panel, getComputedStyle(document.querySelector('.week')).display !== 'none']);
      check(`#${hash || '(empty)'}: ${panel}, card ${shown ? 'shown' : 'hidden'}`, !p.errors.length && r[0] === panel && r[1] === shown, JSON.stringify(r) + p.errors.join('; '));
      await p.close();
    }
    const p = await open('panel=shows', { route: ownFiles });
    await p.evaluate(() => { document.getElementById('v2-forecast').innerHTML = '<div class="wx">SAVED</div>'; saveSnap(); window.__old = 1; setTimeout(() => location.reload(), 0); });
    await p.until(() => !window.__old && document.readyState === 'complete');
    check('the last panels are back at once on the next start', await p.evaluate(() => document.getElementById('v2-forecast').textContent.includes('SAVED')));
    await p.close();
  },

  // ---- two TVs switched on at different times agree on the card and the message's moment
  async together() {
    const a = await open('panel=verse'); await wait(1500);
    const b = await open('panel=verse', { at: AT + 1500 }), both = (f, ...x) => Promise.all([a.evaluate(f, ...x), b.evaluate(f, ...x)]);
    const off = await a.evaluate(() => { const t = Date.now(); window.setClockOffset(5000); const d = [Date.now() - t, new Date().getTime() - t]; window.setClockOffset(0); return d; });
    check('the household clock moves the page\'s clock', off.every(x => x >= 4990 && x < 5200), JSON.stringify(off));
    await Promise.all([a, b].map(p => p.until(loaded, 8000)));
    const [t0, t1] = await both(() => Date.now());
    await a.evaluate(() => { watchRev = () => { }; });   // no word from the TV's own server about the clock
    await b.evaluate(d => { watchRev = () => { }; window.setClockOffset(d); }, t0 - t1);
    const cards = await both(() => { turnCard(); return [CARD_TURN, rotatingCard().title]; });
    check('the same card on both', JSON.stringify(cards[0]) === JSON.stringify(cards[1]), JSON.stringify(cards));
    const at = await a.evaluate(() => Date.now()) + 1500;
    await both(at => { const message = { text: 'العشاء جاهز', style: 'info', at: at - 1500, showAt: at, until: at + 6e4, sound: 'off' }; const read = forThisTv; forThisTv = o => ({ ...read(o), message }); CTRL.message = message; renderMessage(); loadControl(); }, at);   // and the settings, read again meanwhile, still hold it
    const on = () => document.getElementById('msgbox').classList.contains('on'), early = await both(on);
    await wait(1600);
    const later = await Promise.all([a, b].map(x => x.until(() => document.getElementById('msgbox').classList.contains('on'), 4000)));   // a busy computer draws it a little late
    check('a message waits for its moment, then shows on both', !early[0] && !early[1] && later[0] && later[1], JSON.stringify([early, later]));
    check('two TVs: no script errors', !a.errors.length && !b.errors.length, a.errors.concat(b.errors).join('; '));
    await a.close(); await b.close();
  },

  // ---- games: the followed team's, a score kept for a day, both sources down, and the small things around them
  async games() {
    const p = await open('teams=136013&panel=verse', { route: ownFiles });
    const r = await p.evaluate(() => {
      const ev = (id, hrs, score, st) => ({ idEvent: id, strHomeTeam: 'Al-Hilal', strAwayTeam: 'Al-Nassr', idHomeTeam: '136013', idAwayTeam: '1', idLeague: '9999', strLeague: 'AFC Champions League Elite',
        strTimestamp: new Date(Date.now() + hrs * 36e5).toISOString(), intHomeScore: score ? score[0] : null, intAwayScore: score ? score[1] : null, strStatus: st });
      const card = () => { const d = document.createElement('div'); d.innerHTML = matchCard().join(' '); return d; }, text = () => card().textContent.replace(/\s+/g, ' '), out = {};
      MATCHES['136013'] = ev('own', 2, null, 'NS'); TODAY_BY = {}; buildToday(); out.own = TODAY_GAMES.some(x => x.ev.idEvent === 'own');
      TOP_LEAGUES.forEach(([id]) => TODAY_FAILED.add(id)); TODAY_GAMES = []; renderMatches(); out.failed = document.getElementById('match-row').textContent;
      MATCHES['136013'] = ev('g1', -1.8, [2, 1], 'FT'); const d = card(); out.done = text(); out.win = (d.querySelector('.win') || {}).textContent; out.lose = (d.querySelector('.lose') || {}).textContent;
      keepResult('136013', MATCHES['136013']); MATCHES['136013'] = ev('g2', 72, null, 'NS'); RESULTS = {}; out.next = text();
      KEPT['136013'] = [ev('g1', -27, [2, 1], 'FT')]; out.day = text();
      out.ep = seriesEp({ next: { code: 'م6 ح12' } }) + ' | ' + seriesEp({ movie: true });
      out.left = [1, 2, 5, 12, 100].map(daysLeft).join(' ');
      const at = Date.parse('2027-01-14T20:00:00+03:00'), film = { next: { t: Date.parse('2027-01-20T12:00:00+03:00'), dateOnly: true } };
      out.film = whenDates(film, at) + ' | ' + whenLeft(film, at) + ' | ' + whenLeft(film, film.next.t - 1);
      MATCHES['136013'] = ev('g3', 72, null, 'NS'); Object.assign(MATCHES['136013'], { strHomeTeamBadge: 'data:image/png;base64,AA', strAwayTeamBadge: 'data:image/png;base64,AA' });
      TODAY_FAILED.clear(); TOP_LEAGUES.forEach(([id]) => TODAY_DONE.add(id)); TODAY_GAMES = []; renderMatches();
      const none = document.querySelector('#match-row .nog');
      out.none = none ? [none.textContent.replace(/\s+/g, ' '), none.querySelectorAll('.crest').length, +getComputedStyle(none).opacity < 1].join(' | ') : 'none';
      renderOccasion({ label: 'ميلاد', ic: 'birthday', t: Date.UTC(2027, 0, 20), ord: 'العمر 8', o: {} }, document.getElementById('p-fam'));
      out.dates = [...document.querySelectorAll('#p-fam .occ .l span')].map(x => x.textContent).join(' | ') + ' | ' + document.querySelector('#p-fam .e').textContent.trim();
      document.querySelector('.bottom').classList.remove('nofam');
      const at1 = id => [...document.querySelectorAll('#' + id + ' :is(.m,.n48,.occ .l span)')].map(e => e.getBoundingClientRect()), A = at1('p-occ'), B = at1('p-fam'), mid = q => Math.round((q.top + q.bottom) / 2);
      const [P, F] = ['p-occ', 'p-fam'].map(id => document.getElementById(id).getBoundingClientRect()), ics = [...document.querySelectorAll('.occ .oc-ic')].map(e => mid(e.getBoundingClientRect()));
      out.lineAt = JSON.stringify([[P, F].map(q => [q.left, q.top, q.width, q.height].map(Math.round)), ics, [A, B].map(l => l.map(mid))]);
      out.line = Math.abs(P.width - F.width) < 1 && P.top === F.top && P.height === F.height && F.right < P.left && ics[0] === ics[1] && A.length === 5 && B.length === 5 && A.every((q, i) => Math.abs(mid(q) - mid(B[i])) <= 1) && [A, B].every(l => Math.abs(mid(l[0]) - mid(l[1])) <= 3 && mid(l[2]) === mid(l[3]) && mid(l[3]) === mid(l[4]) && mid(l[2]) > mid(l[1]) + 40 && l[2].left >= l[3].right - 1 && l[3].left >= l[4].right - 1 && l[0].left > l[1].right);
      const row = document.querySelector('#p-fam .occ .l'), kept = row.innerHTML;
      for (let d = 0; d < 390; d += 9) { const t = Date.UTC(2027, 0, 28 + d); renderOccasion({ o: {}, label: 'اختبار', t, days: d }, document.getElementById('p-fam')); const cut = [...row.querySelectorAll('span,b')].find(e => e.scrollWidth > e.clientWidth); if (cut) { out.line = false; out.lineAt += ' cut: ' + cut.textContent; } }
      // no word of any occasion of the year is cut, not by half a pixel at its end nor under the dots of its ي
      const fam = document.getElementById('p-fam'), nm = fam.querySelector('.m'), rg = document.createRange(); out.cut = [];
      const names = [...occasionDates(), ...['ميلاد عبدالرحمن', 'ذكرى زواج أمي وأبي', 'تخرّج ابن عمي من الجامعة'].map(label => ({ o: {}, label, t: 0 }))];
      for (const x of names) for (const d of [.3, 4, 47, 144, 265, 340]) { renderOccasion({ ...x, t: Date.now() + d * 864e5 + 108e5, school: null, label: x.label }, fam); rg.selectNodeContents(nm);
        const cs = getComputedStyle(nm), w = nm.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (rg.getBoundingClientRect().width > w + .1) out.cut.push(nm.textContent + ' ' + d); }
      for (const e of document.querySelectorAll('.bottom .m, .bottom .nm, .one, .cr')) { if (!e.offsetWidth || !e.textContent.trim() || getComputedStyle(e).overflowX === 'visible') continue; rg.selectNodeContents(e);
        const under = e.getBoundingClientRect().bottom - rg.getBoundingClientRect().bottom; if (under < (e.matches('.two') ? 3 : 6)) out.cut.push(e.className + ' has ' + under.toFixed(1) + ' under it'); }
      row.innerHTML = kept;
      // the longest names of films and series: whole, inside their card and in their own direction, wherever they are written
      const NAMES = ['Fanren Xiu Xian Chuan Zhi Fanren Feng Qi Tian Nan', 'Spare Me, Great Lord!', 'حكايات أهل البحر في الزمن القديم والرحلة الأخيرة'], old = [seriesItems, rotatingCard, WEEK_POOL, ALERTS, ALERT_PAGE], t0 = Date.now(); out.names = [];
      const look = (where, sel, n) => { const l = [...document.querySelectorAll(sel)]; if (l.length !== n) out.names.push(where + ': ' + l.length + ' names');
        l.forEach(e => { const q = e.getBoundingClientRect(), C = e.closest('.c').getBoundingClientRect(); if (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 2 || q.left < C.left || q.right > C.right || q.bottom > C.bottom) out.names.push(where + ': ' + e.textContent.slice(0, 40));
          if (/^Spare/.test(e.textContent) && getComputedStyle(e.querySelector('bdi') || e).direction !== 'ltr') out.names.push(where + ': !Spare Me'); }); };
      seriesItems = () => NAMES.map((name, i) => ({ name, tp: t0 - 36e5, prev: { code: 'م1 ح8' }, next: { t: t0 + (i + 1) * 864e5, code: 'م12 ح24' } }));
      WEEK_POOL = [...NAMES, 'That Time the Clockmaker Was Sent Back to the Old Harbour and Opened a Little Shop for Travellers', 'Q'].map(name => ({ name, date: '2027-01-14', ep: 'الموسم 12، الحلقة 24', rating: 8.4 }));
      rotatingCard = weekSlide; renderPanel(); look('this week', '#week-list .nm', 5);
      const [L, D] = ['.ep .l', '.l b'].map(q => document.querySelector('#week-list li ' + q).getBoundingClientRect()); if (Math.abs(L.top - D.bottom) > 1) out.names.push('this week: the two lines do not face each other');
      rotatingCard = seriesSlide; renderPanel(); look('my series', '#week-list .nm', 3); renderV2(); look('films', '#v2-series .nm', 2);
      // side by side: every line at one height, every name of one size, the columns equal and equally apart
      const even = (where, cols) => { const at = cols.map(l => l.map(e => { const q = e.getBoundingClientRect(); return Math.round((q.top + q.bottom) / 2); }).join()); if (new Set(at).size > 1) out.names.push(where + ': not level ' + at.join(' | '));
        cols.forEach(l => { const ink = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, m = ink(l[1]); if (m.top < l[0].getBoundingClientRect().bottom - 1 && where === 'my series' || [l[2], ...l[2].querySelectorAll('div')].some(e => { const q = ink(e); return q.width && m.bottom > q.top + 3 && where === 'my series'; })) out.names.push(where + ': a name over its neighbour, ' + l[1].textContent.slice(0, 20)); });
        if (new Set(cols.map(l => getComputedStyle(l[1]).fontSize)).size > 1) out.names.push(where + ': names of two sizes'); };
      even('my series', [...document.querySelectorAll('.posters>div')].map(d => [...d.children])); even('films', [...document.querySelectorAll('.show')].map(d => [...d.children, ...d.querySelectorAll('.rw>div')]));
      const cs = [...document.querySelectorAll('.posters>div')].map(d => d.getBoundingClientRect()), gaps = [cs[0].left - cs[1].right, cs[1].left - cs[2].right]; if (Math.abs(gaps[0] - gaps[1]) > 1 || cs.some(q => Math.abs(q.width - cs[0].width) > 1)) out.names.push('my series: columns not equal');
      ALERTS = seriesAlerts(t0); ALERT_PAGE = 0; showAlerts(); look('alerts', '#alerts .al .one', 3);
      // what an alert is stands on a light shade of its colour: all of one width, the word whole, 7 to 1 or more by day and by night
      const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      ALERTS = Object.keys(AL).map(k => pill(k, 'حلقة جديدة: نص')); out.chips = []; const wide = new Set();
      for (ALERT_PAGE = 0; ALERT_PAGE * 3 < ALERTS.length; ALERT_PAGE++) { showAlerts(); document.querySelectorAll('#alerts .ty').forEach(e => { const c = getComputedStyle(e), n = s => s.match(/[\d.]+/g).map(Number), t = n(c.backgroundColor);
        const k = Math.min(...[[8, 26, 44], [10, 23, 19]].map(p => (lum(c.color) + .05) / (lum(p.map((v, i) => v * (1 - t[3]) + t[i] * t[3]).join()) + .05))); if (!(t[3] > .1 && t[3] < .25)) out.chips.push('shade ' + t[3]); (out.least = out.least || []).push(e.parentNode.className + ' ' + k.toFixed(1)); wide.add(Math.round(e.getBoundingClientRect().width)); if (k < 7 || e.scrollWidth > e.clientWidth || !e.querySelector('svg')) out.chips.push(e.parentNode.className + ' ' + k.toFixed(1)); }); }
      if (wide.size !== 1) out.chips.push('widths ' + [...wide]);
      // a countdown keeps its place from second to second, whatever its digits
      const cd = document.createElement('div'); cd.innerHTML = 'بعد ' + cdn(Date.now() + 4e6, '') + ' <i>على</i>'; cd.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;text-align:center;width:500px'; document.body.append(cd); const c0 = cd.querySelector('.cdn');
      out.steady = ['1:11:11', '1:00:00', '1:48:06'].map(x => { c0.textContent = x; const q = c0.getBoundingClientRect(), n = cd.querySelector('i').getBoundingClientRect(); return [q.left, q.width, n.left].map(v => v.toFixed(1)).join(); }); out.inside = c0.scrollWidth - c0.clientWidth; cd.remove();
      [seriesItems, rotatingCard, WEEK_POOL, ALERTS, ALERT_PAGE] = old; renderPanel(); showAlerts();
      const was = seriesItems; seriesItems = () => [{ name: 'قصير', next: { t: Date.now() + 5 * 864e5, code: 'م1 ح2' } }, { name: 'A Very Long Name of a Series: The Animation', next: { t: Date.now() + 9 * 864e5, code: 'م2 ح3' } }]; renderV2(); seriesItems = was;
      const shows = [...document.querySelectorAll('.show')].map(o => [...o.querySelectorAll('.rw>div')]), tops = shows.map(l => l.map(e => Math.round(e.getBoundingClientRect().top)).join());
      out.filmsAt = tops.join(' | '); out.films = shows.length === 2 && tops[0] === tops[1] && shows.every(l => l.length === 3 && getComputedStyle(l[2].lastChild).color !== getComputedStyle(l[1].lastChild).color);
      const sand = (a, z) => { const d = document.createElement('div'); d.innerHTML = glass(Date.now() + a * 1000, Date.now() + z * 1000); document.body.append(d); tickGlass(); const s = d.firstChild; setTimeout(() => d.remove(), 5000); return s; };
      const has = s => s.children[1].getAttribute('d') ? s.children[2].getAttribute('d') ? 'half' : 'full' : 'empty';
      out.sand = [sand(0, 1000), sand(-500, 500), sand(-1000, 0)].map(s => s.__k + ' ' + has(s)).join(' | ');
      document.documentElement.classList.add('lowram'); const g0 = sand(-500, 500), fall = () => g0.children[3].getAttribute('stroke-dashoffset'), f0 = fall(), clock = Date.now; Date.now = () => clock() + 1000; tickGlass(); out.sand += f0 !== fall() ? ' | moves' : ' | still'; Date.now = clock;
      const S = (starSeasonName, starSeasonDay, farmerSeasonName, farmerSeasonDay) => { const d = document.createElement('div'); d.innerHTML = seasonsLeft({ starSeasonName, starSeasonDay, farmerSeasonName, farmerSeasonDay }); return [...d.children].map(x => x.textContent).join(' '); };
      out.stars = S('نوء القلب', 4, 'المربعانية', 17) + ' | ' + S('نوء الشولة', 13, 'المربعانية', 39) + ' | ' + S('نوء جديد', 1, 'اسم جديد', 1);
      const at0 = Date.now(), cup = (id, hrs, round) => Object.assign(ev(id, hrs, null, 'NS'), { idHomeTeam: '2' + id, intRound: round });
      TODAY_GAMES = [{ ev: cup('c1', 1, '0'), t: at0 + 36e5, lg: 'الكأس' }]; renderMatches(); out.fin = [document.querySelectorAll('.p-match .fin').length, document.querySelector('.p-match').classList.contains('final')];
      TODAY_GAMES = [{ ev: cup('c2', 1, '200'), t: at0 + 36e5, lg: 'الكأس' }]; renderMatches(); out.fin.push(document.querySelector('.p-match .fin').textContent, document.querySelector('.p-match').classList.contains('final'));
      out.semi = roundTag(cup('c3', 1, '150')).replace(/<[^>]+>/g, '');
      const color = (html, s) => { const d = document.createElement('div'); d.className = 'c week'; d.innerHTML = html; document.querySelector('.stage').append(d); const c = getComputedStyle(d.querySelector(s)).color; d.remove(); return c; };
      const h = hadithOfDay(0).rows.join(''); out.hadith = [color(h, '.nar.by'), color(h, '.quote')];
      out.seasons = [['الشولة', 'المربعانية'], ['المقدم', 'الذراعيين'], ['الهقعة', 'الجوزاء'], ['العواء', 'الوسم']].map(([s, f]) => starWeather('نوء ' + s) + ' ' + SEASONS.weather[f]).join('|');
      CTRL.picks = [{ id: 'p', k: 'nabati', text: 'شطر أول\nشطر ثان', who: 'شاعر', src: 'ديوانه' }]; const own = cardSlides().map(s => s()).find(s => /من اختياركم/.test(s.title)); out.own = own ? own.rows.join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
      return out;
    });
    const score = t => /الهلال\D*2 : 1\D*\d+\D*النصر/.test(t);
    check('a followed team\'s game today is among today\'s games, whatever its league', r.own);
    check('sources that do not answer say so', /تعذّر الوصول إلى مصدر المباريات/.test(r.failed), r.failed);
    check('the final score at once, the winner bright and the loser faded', score(r.done) && !/مباشر/.test(r.done) && /الهلال/.test(r.win) && /النصر/.test(r.lose), JSON.stringify(r));
    check('the score stays when the source moves on, and goes a day later', score(r.next) && !score(r.day) && /الهلال/.test(r.day), r.next + ' || ' + r.day);
    check('under a series: its part and episode', r.ep === 'الجزء 6، الحلقة 12 | فيلم', r.ep);
    check('days left in good Arabic', r.left === 'يوم واحد يومان 5 أيام 12 يومًا 100 يوم', r.left);
    check('a film: its day, its Gregorian date and the days between', r.film === 'الأربعاء 20 يناير 2027 | 6 أيام | اليوم', r.film);
    check('no game today: the followed teams\' next one, with both crests, paler', /لا مباريات اليوم.*الهلال.*النصر/.test(r.none) && /\| 2 \| true$/.test(r.none), r.none);
    check('an occasion: the day, then the Hijri date, then the Gregorian; the age in the panel\'s title', r.dates === 'الأربعاء | 12 شعبان 1448 هـ | 20 يناير 2027 م | العمر 8', r.dates);
    check('the two panels: equal squares side by side, the name and what is left on one line, the three dates on one, each facing its own in the other; every month fits', r.line, r.lineAt);
    check('no name in the lower cards is cut, at its end or under its last letter', !r.cut.length, r.cut.slice(0, 12).join(' | '));
    check('the longest film and series names: whole in every card and alert, in their own direction', !r.names.length, r.names.join(' | '));
    check('alerts: what each one is stands on a light shade of its colour, all of one width and easy to read', !r.chips.length, r.chips.join(' | '));
    check('a countdown stays in its place while its digits change', new Set(r.steady).size === 1 && r.inside <= 4, r.steady.join(' | ') + ' over by ' + r.inside);
    check('films and series: every line at one height in both columns, what is left in its own colour', r.films, r.filmsAt);
    check('the hourglass: its sand is the time left, by volume, and it moves each second on a TV with little memory', r.sand === '200 full | 100 half | 0 empty | moves', r.sand);
    check('what is left to the next star and to the end of the season', r.stars === 'متبقي على نجم الشولة 10 أيام وتنتهي المربعانية، وبعدها الشبط 23 يومًا | متبقي على نجم النعايم يوم واحد وتنتهي المربعانية، وبعدها الشبط يوم واحد | ', r.stars);
    check('a cup\'s final: its gold tag and frame, and only then', JSON.stringify(r.fin) === '[0,false,"النهائي",true]' && r.semi === 'نصف النهائي', JSON.stringify([r.fin, r.semi]));
    check('hadith: who narrates it in one colour, the hadith in white', r.hadith[0] !== r.hadith[1] && r.hadith[1] === 'rgb(255, 255, 255)', r.hadith.join(' '));
    check('each season and its stars in their weather', r.seasons === 'cold cold|spring spring|hot hot|rain rain', r.seasons);
    check('the household\'s own verse, with its poet and source', r.own === 'شطر أول شطر ثان شاعر المصدر: ديوانه', r.own);
    check('games: no script errors', !p.errors.length, p.errors.join('; '));
    await p.close();

    const live = await open('panel=verse', { route: url => ownFiles(url) || (/site\.api\.espn\.com/.test(url) ? json({ leagues: [{}], events: url.includes('/ksa.1/') ? [{ id: '1', date: new Date(AT - 50 * 6e4).toISOString(),
      status: { displayClock: "55'", type: { state: 'in', name: 'STATUS_SECOND_HALF' } }, competitions: [{ competitors: [{ homeAway: 'home', score: '2', team: { id: '9', displayName: 'Al Hilal', logo: 'https://a.espncdn.com/h.png' } },
        { homeAway: 'away', score: '1', team: { id: '8', displayName: 'Al Nassr', logo: 'https://a.espncdn.com/n.png' } }] }] }] : [] }) : null) });
    await live.until(() => TODAY_GAMES.length > 0, 15000); await wait(200);
    const l = await live.evaluate(() => [document.querySelector('.p-match').innerText.replace(/\s+/g, ' '), document.querySelector('#match-row').innerHTML]);
    check('today\'s games from the second source: names in Arabic, the score and the minute', /الهلال/.test(l[0]) && /النصر/.test(l[0]) && /2/.test(l[0]) && /1/.test(l[0]) && /55/.test(l[0]) && /espncdn\.com\/h\.png/.test(l[1]), l[0]);
    await live.close();

    const files = [], iso = t => new Date(t).toISOString().slice(0, 19);
    const game = (idEvent, t, h, a, hi, ai) => ({ idEvent, idLeague: '4668', strTimestamp: iso(t), strHomeTeam: h, strAwayTeam: a, idHomeTeam: hi, idAwayTeam: ai, strStatus: 'NS' });
    const f = await open('teams=136013&panel=verse', { route: url => {
      if (/lookupteam\.php\?id=136013/.test(url)) return json({ teams: [{ idTeam: '136013', strTeam: 'Al-Hilal', strTeamAlternate: 'Al Hilal SFC', idLeague: '4668' }] });
      if (!/data-fixtures\/fixtures\//.test(url)) return ownFiles(url);
      files.push(url);
      return json({ id: '4668', events: /\/4668\.json$/.test(url) ? [game('f1', AT + 2 * H, 'Al-Hilal', 'Al-Nassr', '136013', '136137'), game('f2', AT + 5 * DAY, 'Al-Ittihad', 'Al-Hilal', '136135', '136013'),
        game('espn7', AT + 9 * DAY, 'Al Hilal', 'Al Diriyah', 'espn929', 'espn131746')] : [] });
    } });
    await f.until(() => TODAY_GAMES.length > 0 && TEAM_FIX.length > 1, 15000);
    const t = await f.evaluate(() => [document.querySelector('.p-match').innerText, matchCard().join(' ').replace(/<[^>]+>/g, ' ')]);
    check('with both sources down, the games come from the project\'s own files', /الهلال/.test(t[0]) && /الاتحاد/.test(t[1]) && files.length >= 8, t.join(' || ').slice(0, 300) + ' ' + files.length);
    check('a game known by its team\'s name alone', await f.until(() => TEAM_FIX.some(ev => ev.idEvent === 'espn7'), 60000));
    await f.close();
  },

  // ---- every text stands out from its panel, by day and by night
  async contrast() {
    for (const [name, at] of [['day', AT], ['night', Date.parse('2027-01-14T20:30:00+03:00')]]) {
      const p = await browser.open(PAGE + '#teams=136013&panel=verse', { route: demo(at, { night: name === 'night' }), init: clockAt(at) });
      await p.until(loaded, 8000); await p.evaluate(still);
      const r = await p.evaluate(() => {
        const nums = c => c.match(/[\d.]+/g).map(Number), lum = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
        const low = []; let n = 0; turnCard = () => { }; document.documentElement.classList.add('lowram');   // nothing half faded in
        const panel = nums(getComputedStyle(document.querySelector('.stage .c')).backgroundColor);
        const look = where => document.querySelectorAll('.stage *').forEach(e => {
          const t = [...e.childNodes].filter(x => x.nodeType === 3 && x.textContent.trim()).map(x => x.textContent.trim()).join(' '), s = getComputedStyle(e);
          if (!t || !e.getClientRects().length || s.visibility === 'hidden') return;
          let o = 1, bg = panel; for (let x = e; x && x !== document.body; x = x.parentElement) { const y = getComputedStyle(x), c = nums(y.backgroundColor); o *= +y.opacity; if (bg === panel && c.length === 3) bg = c; }
          const m = nums(s.color), a = (m[3] ?? 1) * o, L = [lum([0, 1, 2].map(i => m[i] * a + bg[i] * (1 - a))), lum(bg)].sort((x, y) => y - x), k = (L[0] + .05) / (L[1] + .05);
          n++; if (k < 7) low.push(where + ' ' + k.toFixed(1) + ' ' + t.slice(0, 24));
        });
        for (let i = 0; i < cardSlides().length; i++) { CARD_TURN = i; renderPanel(); look(document.getElementById('week-hd').textContent); }
        return { n, low };
      });
      check(`${name}: every text at least 7 to 1 on its panel`, r.n > 200 && !r.low.length, r.n + ' texts; ' + [...new Set(r.low)].slice(0, 8).join(' | '));
      await p.close();
    }
  },

  // ---- private: the household's names, tasks, reminders, films, message and sender never leave the TV
  async private() {
    const answer = demo(AT), out = [];
    const p = await open('teams=136013&panel=verse&city=' + encodeURIComponent('الرياض') + '&lat=24.71355&lon=46.67529', { route: (url, q) => { if (!/^http:\/\/127\.0\.0\.1:8766\//.test(url)) out.push(url + ' ' + (q.postData || '')); return answer(url); } });
    await p.until(loaded, 8000);
    await p.evaluate(() => {
      CTRL.message = { text: 'رسالة خاصة بالعائلة', sender: 'أبو سلمان', style: 'info', at: Date.now(), until: Date.now() + 6e4, sound: 'off' }; renderMessage();
      for (let i = 0; i < cardSlides().length; i++) { CARD_TURN = i; renderPanel(); }
    });
    await wait(2500);
    const secret = ['سلمان', 'لجين', 'فيصل', 'العُلا', 'الصيانة', 'هدية', 'مكتبة', 'الزرع', 'حقائب', 'رسالة خاصة', 'مرافئ', 'بستان', '24.71355', '46.67529'];
    const plain = out.map(u => { try { return decodeURIComponent(u); } catch (e) { return u; } });
    const leaks = plain.filter(u => secret.some(s => u.includes(s)));
    check(`private: none of ${out.length} outside requests carries a name, a task, a message or the exact place`, out.length > 8 && !leaks.length, leaks.slice(0, 3).join(' | '));
    const known = ['umqserv.kacst.gov.sa', 'api.aladhan.com', 'www.ncm.gov.sa', 'api.open-meteo.com', 'site.api.espn.com', 'www.thesportsdb.com', 'r2.thesportsdb.com', 'www.wikidata.org',
      'api.tvmaze.com', 'static.tvmaze.com', 'api.themoviedb.org', 'image.tmdb.org', 'raw.githubusercontent.com', 'api.alquran.cloud', 'cdn.mp3quran.net', 'a.espncdn.com'];
    const hosts = [...new Set(out.map(u => new URL(u.split(' ')[0]).host))], odd = hosts.filter(h => !known.includes(h));
    check('private: only the public sources in the README are asked', !odd.length, odd.join(' '));
    await p.close();
  },

  // ---- a site that turned bad, or a name typed on the phone: text, whatever it holds
  async hostile() {
    const BAD = `"'><img src=x onerror="window.__ran=1"><b class=evil>`, good = demo(AT, { control: { message: { text: 'رسالة', sender: 'الوالد', style: 'alert', at: AT - 1000, until: AT + 6e5, sound: 'off' } } });
    const spoil = (v, k = '') => Array.isArray(v) ? v.map(x => spoil(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, spoil(b, a)]))
      : typeof v === 'string' && /name|text|title|summary|sender|icon|displayClock/i.test(k) ? v + BAD : v;
    const p = await open('teams=136013&k=0123456789abcdef', { route: (u, q) => { const a = good(u, q); return a && typeof a.body === 'string' && /^[[{]/.test(a.body) ? { ...a, body: JSON.stringify(spoil(JSON.parse(a.body))) } : a; } });
    await wait(1500);
    const seen = await p.evaluate(async () => {
      let evil = 0;
      for (let i = 0; i < 8; i++) { CARD_TURN = i; renderPanel(); renderV2(); await new Promise(r => setTimeout(r, 40)); evil += document.querySelectorAll('.evil').length; }
      const shown = document.body.innerText.includes('onerror=');   // the names did reach the screen, as text
      document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.__ran=1">');   // even one that got through
      await fetch('https://example.com/?x=1').catch(() => {});
      await new Promise(r => setTimeout(r, 300));
      return { evil, shown, ran: !!window.__ran };
    });
    check('hostile text: shown as text, and no script in it runs', seen.shown && !seen.evil && !seen.ran, JSON.stringify(seen));
    check('hostile text: nothing is sent to a site the page does not know', !p.requests.some(r => r.includes('example.com')));
    const own = p.requests.filter(r => r.includes('127.0.0.1:8766')), bare = own.filter(r => !r.includes('k=0123456789abcdef'));
    check("the TV's own server is asked with the page's key every time", own.length > 1 && !bare.length, bare.join(' ') || own.length);
    await p.close();
  },

  // ---- the Quran channel, the Friday broadcast, a clip and the adhan: in the cards' place only, each giving way to the adhan
  async live() {
    const java = readFileSync(new URL('../android/app/src/main/java/sa/yourtv/v2/screensaver/QuranWindow.java', import.meta.url), 'utf8');
    const CARD = java.match(/CARD = \{(\d+), (\d+), (\d+), (\d+)\}/).slice(1).map(Number), CLIP = +java.match(/CLIP_HIGH = (\d+)/)[1];
    for (const size of SIZES) {
      const p = await open('lat=21.5&lon=39.2', { size }); await p.until(loaded, 8000);
      const r = await p.evaluate(({ CARD, CLIP }) => {
        const out = [], asked = [], at = id => getComputedStyle(document.getElementById(id)), k = 1920 / innerWidth, say = (ok, what) => { if (!ok) out.push(what + ': ' + up()); };
        const up = () => ['adhan', 'dua', 'live-tv', 'kick'].filter(id => at(id).display !== 'none').join() || (at('wbody').visibility === 'visible' ? 'cards' : 'nothing');
        let shift = [0, 0], told = {}; quiet = o => { if ('hold' in o) asked.push(o.hold); if (o.shift) { shift = o.shift.map(x => x * 1920); told = o; } }; document.querySelector('.stage').style.transition = 'none'; loadControl = async () => { }; matchMoments = () => { };
        const turn = on => { CTRL.quran = on; renderLive(); }, pr = PRAYERS.find(x => x.key === 'Maghrib'), T = pr.h * 60 + pr.mi;
        say(up() === 'cards', 'before'); turn(true); say(up() === 'live-tv', 'turned on by hand');
        const box = s => document.querySelector(s).getBoundingClientRect();
        const apart = (high = CARD[3]) => { const v = box('#live-tv .v'), far = [v.left * k - CARD[0] - shift[0], v.top * k - CARD[1] - shift[1], v.width * k - CARD[2], v.height * k - high].map(x => +x.toFixed(1));
          if (far.some(x => Math.abs(x) > 1)) out.push("the app's window is not where the page leaves room: " + far); }, moves = new Set();
        apart(); for (let i = 0; i < SHIFT_SEQ.length; i++) { pixelShift(); apart(); moves.add(shift.join()); } if (moves.size < 3) out.push('the window is not told that the page moves');
        // its title, told to the app, which writes it over the picture's top: one line, inside the card
        const name = want => { const t = document.querySelector('#live-tv .over'), r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect(), c = box('.week');
          if (told.title !== want || t.textContent !== want || b.left < c.left + 20 / k || b.right > c.right - 20 / k || b.top < c.top || b.bottom * k > c.top * k + 110) out.push('the title: ' + JSON.stringify([told.title, t.textContent, b.width * k, b.bottom * k])); };
        name('القرآن الكريم'); HARAM_NOW = { name: 'خطبة الجمعة وصلاتها' }; renderLive(); name('خطبة الجمعة وصلاتها'); HARAM_NOW = null; renderLive(); name('القرآن الكريم');
        if (told.high !== CARD[3]) out.push('the height told: ' + told.high); document.documentElement.classList.add('nokids'); tellShift(); apart(told.high); if (told.high <= CARD[3]) out.push('a card without the children under it: ' + told.high); document.documentElement.classList.remove('nokids'); tellShift();
        // the adhan takes the place, then its dua, then the broadcast is back; OK in between does not turn it off
        CTRL.adhanDefault = true; ADHAN_DONE = ADHAN_FINISHED = DUA_DONE = ''; renderAdhan(T + .1);
        say(up() === 'adhan' && ADHAN_ACTIVE && asked.pop() === 660, 'the adhan'); say(cardAction() === true, 'OK in the adhan');
        ADHAN_STOP(); const h = asked.pop(); say(up() === 'dua' && h > 50 && h <= 60, 'its dua, held ' + h); say(cardAction() === true && asked.pop() === 0 && up() === 'live-tv', 'OK closes the dua only');
        renderAdhan(T + 3); say(up() === 'live-tv', 'after the dua'); say(cardAction() === false, 'OK is for the broadcast');
        // an adhan that does not sound here leaves the broadcast alone
        const n = asked.length; CTRL.adhanDefault = false; ADHAN_DONE = ADHAN_FINISHED = DUA_DONE = ''; [.1, 1.5, 2.6, 4].forEach(m => { renderAdhan(T + m); say(up() === 'live-tv', 'a silent adhan at ' + m); }); say(asked.length === n, 'held for a silent adhan');
        turn(false); say(up() === 'cards', 'turned off');
        // cut in the middle by a page that started again: the adhan goes on, once
        CTRL.adhanDefault = true; ADHAN_DONE = ADHAN_FINISHED = DUA_DONE = ''; localStorage.setItem('adhanOn', todayKey() + 'Maghrib'); renderAdhan(T + 2.7); say(up() === 'adhan' && ADHAN_ACTIVE, 'an adhan cut off');
        ADHAN_STOP(); closeDua(); renderAdhan(T + 3.5); say(up() === 'cards' && !localStorage.getItem('adhanOn'), 'after it');
        CTRL.clipUp = true; renderLive(); say(up() === 'live-tv' && /مقطع/.test(document.getElementById('live-tv').textContent) && cardAction() === false, 'a clip'); apart(CLIP);
        if (box('#live-tv .bt').top < box('#live-tv .v').bottom - 1 || box('#live-tv .bt').bottom > box('.week').bottom + 1) out.push("the clip's words are under it or out of the card"); CTRL.clipUp = false; renderLive(); say(up() === 'cards', 'after the clip');
        return out;
      }, { CARD, CLIP });
      check(`${size.join('x')}: the broadcast and a clip in the cards' place only, back by itself after the adhan and its dua`, !r.length && !p.errors.length, r.join(' | ') + p.errors.join('; '));
      if (size[0] === 1920) {
        const k = await p.evaluate(async () => {   // the recitation of al-Kahf: cut off, it goes on from its place; stopped, it stays so
          const all = [], st = window.setTimeout, si = window.setInterval; let time = Date.now(); const real = Date.now; Date.now = () => time;
          const ticks = []; window.setTimeout = (f, ms) => st(f, 0); window.setInterval = f => ticks.push(f);
          window.Audio = class { constructor(u) { this.currentTime = 0; all.push(this); } play() { return this.no ? Promise.reject(this.no) : Promise.resolve(); } pause() { this.off = true; } };
          const tick = ms => { time += ms; ticks.forEach(f => f()); }, soon = () => new Promise(r => st(r, 30)), out = [];
          kahfToggle(); all[0].currentTime = 300; tick(2000); all[0].onerror(); await soon(); if (all.length !== 2 || all[1].currentTime !== 300) out.push('an error: ' + all.length);
          all[1].currentTime = 400; tick(2000); tick(9000); if (all.length !== 2) out.push('too soon'); tick(12000); await soon(); if (all.length !== 3 || all[2].currentTime !== 400 || !all[1].off) out.push('it stood still: ' + all.length);
          CTRL.quran = true; renderLive(); if (KAHF_AUDIO || !all[2].off) out.push('on under the broadcast'); tick(30000); await soon(); if (all.length !== 3) out.push('back though stopped');
          Date.now = real; window.setTimeout = st; window.setInterval = si; return out;
        });
        check('Surat al-Kahf goes on from its place after a cut, and stops for the broadcast', !k.length, k.join(' | '));
      }
      await p.close();
    }
    const home = await open('home=1&lat=21.5&lon=39.2', { route: demo(AT, { now: { quran: true } }) }); await home.until(loaded, 8000);
    check("the launcher's page, which has no player, keeps its cards", await home.evaluate(() => { renderLive(); return CTRL.quran && getComputedStyle(document.getElementById('live-tv')).display === 'none'; }));
    await home.close();
  },

  // ---- the weather: the Center's own figures and words, another source only while it is silent, and no dust of our own
  async sky() {
    const seen = p => p.evaluate(() => { renderV2(); return document.getElementById('v2-forecast').innerText.replace(/\s+/g, ' '); });
    const show = async (sky, at = AT, fn) => {
      const p = await open('lat=26.42&lon=50.09', { at, route: demo(at, { sky }) }); await p.until(() => HOURS.length && FORECAST.length, 6000);
      const r = { text: await seen(p), asked: p.requests.filter(u => /open-meteo|point-query/.test(u)), errors: p.errors.join('; '), more: fn && await fn(p) }; await p.close(); return r;
    };
    // the Center's answers for Dammam on 24 December 2026, when the particles in the air alone had made it «dust» here
    const real = { hours: [[1, 17.1, 32.4, 13.9], [1, 18.9, 31, 13.9], [1, 20.1, 39, 13.1]], now: [101, 15, 45, 10], days: [[1, 21.7, 10.5], [1, 22, 11.5], [2, 21.9, 13.9], [3, 23, 14.2], [2, 23.1, 13.8]] };
    const HOUR = await show(real, AT, p => p.evaluate(() => { const now = Date.now; Date.now = () => now() + 36e5; renderV2(); Date.now = now; return document.querySelector('#v2-forecast .w0').innerText.trim(); }));
    check("sky: the Center's word, temperature, high and low, as in its app", /صحو/.test(HOUR.text) && /17°/.test(HOUR.text) && /من 10° إلى 22°/.test(HOUR.text) && /المحسوسة 12°/.test(HOUR.text) && !/غبار/.test(HOUR.text) && !HOUR.errors, HOUR.text + HOUR.errors);
    check('sky: only the Center is asked, twice', HOUR.asked.length === 2 && HOUR.asked.every(u => u.includes('www.ncm.gov.sa')), HOUR.asked.join(' '));
    check('sky: the next hour brings its own temperature without asking again', HOUR.more === '19°', HOUR.more);
    const hole = structuredClone(real); hole.days[2][1] = -999;
    for (const [name, sky] of [['an error', { down: { status: 503, body: 'no' } }], ['a page in its place', { down: { body: '<html>' } }], ['a refusal', { down: json({ success: false }) }], ['a day missing', hole]]) {
      const r = await show(sky);
      check(`sky: with ${name} from the Center, the other source, and still no dust`, /صحو/.test(r.text) && /17°/.test(r.text) && /من 8° إلى 20°/.test(r.text) && !/غبار/.test(r.text) && r.asked.some(u => u.includes('api.open-meteo.com')) && !r.asked.some(u => /air-quality/.test(u)) && !r.errors, r.text + r.errors);
    }
    const words = await show({ now: [16, 30, 20, 50] }, AT, p => p.evaluate(() => Array.from({ length: 16 }, (_, i) => NCM_SKY[i + 1]).filter(([c, w]) => !w || !I[wxIcon(c, false)]).length));
    check('sky: a sandstorm is said when the Center says it', /عاصفة رملية/.test(words.text) && words.more === 0 && !words.errors, words.text + words.more + words.errors);
    for (const [name, at, want] of [['الدمام', '26.4344,50.1033', '26.42,50.09'], ['الدمام', '24.1,47.2', '24.10,47.20'], ['قرية', '26.4344,50.1033', '26.43,50.10']]) {
      const p = await open(`city=${encodeURIComponent(name)}&lat=${at.split(',')[0]}&lon=${at.split(',')[1]}`, { route: demo(AT, { sky: real }) }); await p.until(() => HOURS.length, 6000);
      const got = p.requests.filter(u => u.includes('point-query')).map(u => new URL(u.split(' ')[1]).searchParams.get('coordinate')); await p.close();
      check(`sky: ${name} at ${at} is asked for at ${want}`, got.length === 2 && got.every(x => x === want), got.join(' '));
    }
    const night = await show({ now: [103, 12, 60, 5] }, AT + 6 * H);
    check('sky: its night figures too', /غائم جزئي/.test(night.text) && /12°/.test(night.text), night.text);
  },

  // ---- quick: shown at once, from nothing, on a processor six times slower
  async quick() {
    const p = await browser.open('about:blank', { route: demo(AT), init: clockAt(AT) });
    await p.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const t = Date.now();
    await p.send('Page.navigate', { url: PAGE + '#panel=verse' });
    await p.until(() => document.documentElement.classList.contains('ready') && document.getElementById('ck-h').textContent !== '--', 15000);
    const ms = Date.now() - t;
    check(`quick: shown in ${ms} ms on a processor six times slower`, ms < 6000);
    await p.close();
  },
};

const only = process.argv.slice(2), names = Object.keys(TESTS).filter(n => !only.length || only.includes(n));
await Promise.all(names.filter(n => n !== 'quick').map(n => TESTS[n]().catch(e => check(n, false, e.stack))));
if (names.includes('quick')) await TESTS.quick();   // alone: the others would slow it
await browser.close();
if (!ran) { console.log('no test has this name: ' + process.argv.slice(2).join(', ')); failed++; }
console.log(failed ? `\n${failed} failed` : '\nall screen tests passed');
process.exit(failed ? 1 : 0);
