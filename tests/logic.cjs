// The parts of the page that wait for a moment, run alone with a pretend clock and player: the salary's date, the
// adhan (its video, its sound, what happens when they fail) and the Haram's broadcast on Friday and in Ramadan.
const fs = require('fs'), vm = require('vm'), assert = require('assert'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/screen.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + 1); assert(i >= 0 && j > i, `not in screen.js: ${i < 0 ? a : b}`); return src.slice(i, j); };
const pass = s => console.log('PASS ' + s);

{ // ---- the salary: the 27th, or the working day nearest to it
  const c = vm.createContext({ Date });
  vm.runInContext(cut('function salaryDate(', 'function occasionDates()'), c);
  const at = (y, m, h) => new Date(c.salaryDate(y, m, h)).toISOString().slice(0, 10);
  assert.equal(at(2026, 1), '2026-02-26'); assert.equal(at(2026, 5), '2026-06-28'); assert.equal(at(2026, 9), '2026-10-27');
  assert.equal(at(2026, 9, [{ from: '2026-10-25', to: '2026-10-29' }]), '2026-10-22');
  pass('salary: a Friday, a Saturday, a working day, and inside a holiday');
}

{ // ---- the adhan
  const code = cut('function playAdhan(cur){', '// the adhan at the household');
  const f = { size: 2000, at: 1 };
  const tv = (files, mode = 'full', given = false) => {
    const tags = [], asked = [], none = { add() {}, remove() {}, toggle() {} };
    let back = 0;
    const host = { classList: none, replaceChildren() {}, prepend() {} }, week = { classList: none };
    const c = vm.createContext({ TV: p => p, kahfStop() {}, quiet: o => asked.push(o.hold), quietForDua: () => asked.push('dua'), ADHAN_CUT: () => '', adhanOn() {}, ADHAN_DONE: '', ADHAN_FINISHED: '', ADHAN_ACTIVE: false, ADHAN_STOP: null, Date, Math,
      todayKey: () => 'day', adhanMode: () => mode, adhanWords: () => '', adhanVolume() {}, CTRL: { files, adhanDefault: given }, renderPanel: () => back++, setTimeout: () => 1, clearTimeout() {},
      localStorage: { getItem: () => null, setItem() {} },
      document: { getElementById: () => host, querySelector: () => week, createElement: tag => { const m = { tag, currentTime: 0, setAttribute() {}, removeAttribute() {}, load() {}, pause() {}, play: () => Promise.resolve() }; tags.push(m); return m; } } });
    vm.runInContext(code, c);
    return { c, tags, asked, back: () => back, play: (key = 'Dhuhr') => c.playAdhan({ key }) };
  };
  let t = tv({ 'adhan-video-main': f, 'adhan-main': f });
  t.play(); assert.equal(t.tags[0].tag, 'video'); assert(t.c.ADHAN_ACTIVE);
  t.tags[0].onended(); assert(!t.c.ADHAN_ACTIVE); assert.equal(t.back(), 1);
  t.play(); assert.equal(t.tags.length, 1); assert.deepEqual(t.asked, [660, 'dua']);   // the broadcast waits for it, and is told when it is over
  pass('adhan: the video first, the card back after it, once for each prayer');
  t = tv({ 'adhan-video-main': f, 'adhan-main': f });
  t.play(); t.tags[0].onerror(); assert.equal(t.tags[1].tag, 'audio'); t.tags[1].onended(); assert.equal(t.back(), 1);
  t = tv({ 'adhan-video-main': f });
  t.play(); t.tags[0].onerror(); assert(!t.c.ADHAN_ACTIVE); assert.equal(t.back(), 1);
  t = tv({ 'adhan-video-main': f });
  t.play(); t.tags[0].currentTime = 60; t.tags[0].onerror(); assert(t.c.ADHAN_ACTIVE); assert.equal(t.tags.length, 2);
  pass('adhan: the sound when the video fails at its start, on from the same place when it stops in the middle');
  t = tv({ 'adhan-video-main': f }, 'takbir');
  t.play(); t.tags[0].currentTime = 30; t.tags[0].ontimeupdate(); assert(!t.c.ADHAN_ACTIVE);
  t = tv({ 'adhan-video-main': f }, 'off'); t.play(); assert.equal(t.tags.length, 0);
  t = tv({}); t.play(); assert(!t.c.ADHAN_ACTIVE);
  pass('adhan: the takbir alone, off, and no file');
  t = tv({}, 'full', true); t.play(); assert.equal(t.tags[0].tag, 'video'); assert(/\/file\/adhan-default/.test(t.tags[0].src)); t.tags[0].onended(); assert.equal(t.back(), 1);
  t = tv({}, 'full', true); t.play('Fajr'); assert.equal(t.tags.length, 0);
  t = tv({ 'adhan-main': f }, 'full', true); t.play(); assert.equal(t.tags[0].tag, 'audio'); assert(/adhan-main/.test(t.tags[0].src));
  t = tv({ 'adhan-video-main': f }, 'full', true); t.play(); assert(/adhan-video-main/.test(t.tags[0].src));
  t = tv({}, 'off', true); t.play(); assert.equal(t.tags.length, 0);
  pass("adhan: the project's own where the house has none, never at Fajr, and off stays off");
}

{ // ---- the Haram's broadcast by itself
  const code = cut('const LIVE = ', 'function renderLive(');
  const tv = (o = {}) => {
    const posts = [], store = {};
    const c = vm.createContext({ TV: p => p, fetch: (u, q) => { const b = JSON.parse(q.body); posts.push(b); c.CTRL.quran = b.on; return Promise.resolve(); }, loadControl() {}, Date, Math, JSON,
      kahfStop() {}, renderLive() {}, ADHAN_ACTIVE: false, DUA_UNTIL: 0, _Q: new URLSearchParams(o.home ? 'home=1' : ''), CTRL: { quran: false }, DISP: () => ({ autoQuran: !o.off }),
      computePrayers: () => ({ Dhuhr: '12:20', Isha: '19:00' }), hm2m: s => { const [a, b] = s.split(':'); return a * 60 + +b; }, now: [12, 0], weekdayOf: () => c.day || 'Fri',
      riyadhParts: () => ({ h: c.now[0], mi: c.now[1] }), todayKey: () => 'd1', hijriMonthNow: () => c.month || 7,
      localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } } });
    vm.runInContext(code + ';globalThis.go=autoQuran', c);
    return { c, posts, at(h, m) { c.now = [h, m]; c.go(); } };
  };
  let t = tv();
  t.at(12, 0); assert.equal(t.posts.length, 0);
  t.at(12, 5); assert.equal(t.posts.length, 1); assert(t.posts[0].on);
  t.at(12, 6); assert.equal(t.posts.length, 1); t.at(13, 10); assert.equal(t.posts.length, 2); assert(!t.posts[1].on);
  pass('Friday: on 15 minutes before the prayer, and off 50 minutes after it');
  t = tv(); t.at(12, 5); t.c.ADHAN_ACTIVE = true; t.at(12, 21); assert(t.c.CTRL.quran); t.c.ADHAN_ACTIVE = false; t.at(12, 26); assert.equal(t.posts.length, 1); t.at(13, 10); assert(!t.c.CTRL.quran);
  t = tv(); t.c.ADHAN_ACTIVE = true; t.at(12, 5); assert.equal(t.posts.length, 0); t.c.ADHAN_ACTIVE = false; t.at(12, 9); assert(t.c.CTRL.quran);
  pass('the broadcast is not turned off for an adhan (the app holds it), never starts in one, and ends on time');
  t = tv(); t.at(12, 5); t.c.CTRL.quran = false; t.at(12, 20); t.c.CTRL.quran = true; t.at(13, 10); assert(t.c.CTRL.quran); assert.equal(t.posts.length, 1);
  pass('turned on by hand after the Friday broadcast was closed, it is not turned off with it');
  t = tv(); t.at(12, 5); t.c.CTRL.quran = false; t.at(12, 30); assert.equal(t.posts.length, 1);
  t = tv(); t.c.CTRL.quran = true; t.at(12, 5); t.at(13, 10); assert.equal(t.posts.length, 0);
  pass('closed by hand it stays closed, and one already on by hand is left as it is');
  t = tv({ off: 1 }); t.at(12, 10); assert.equal(t.posts.length, 0);
  t = tv({ home: 1 }); t.at(12, 10); assert.equal(t.posts.length, 0);
  t = tv(); t.c.day = 'Sat'; t.at(12, 10); assert.equal(t.posts.length, 0); t.c.month = 9; t.at(19, 0); assert(t.c.CTRL.quran); t.at(21, 31); assert(!t.c.CTRL.quran);
  pass('nothing when it is off, on the home page, or on Saturday; Taraweeh in Ramadan on and off');
  let stopped = 0;
  t = tv(); t.c.kahfStop = () => stopped++; t.at(12, 5); assert.equal(stopped, 1);
  assert(Math.abs(t.posts[0].until - Date.now() - 65 * 60000) < 5000);   // it ends by itself at 13:10, page or no page
  pass('the recitation stops when the broadcast begins');
}
