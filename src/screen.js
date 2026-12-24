// The household's clock (ClockSync in the app): every TV of the house reads the same time, so the adhan, the alerts,
// the cards and the message change on all of them at once. Date.now() and new Date() follow it.
(function(){
  const Real = Date; let off = 0;
  class HouseDate extends Real {
    constructor(...a){ if(a.length) super(...a); else super(Real.now() + off); }
    static now(){ return Real.now() + off; }
  }
  window.Date = HouseDate;
  window.setClockOffset = ms => { if(typeof ms === 'number' && isFinite(ms) && Math.abs(ms) < 6 * 3600000) off = ms; };
})();
// Runs fn on the household clock's own beat: at every multiple of ms (and again if the TV slept through one), so
// two TVs running the same beat change at the same moment whenever each was switched on.
function onBeat(ms, fn){
  const next = () => setTimeout(() => { try{ fn(); }catch(e){} next(); }, ms - Date.now() % ms + 15);
  next();
}
// the two photos inside the app, one for the day and one for the night: shown until the hosted set answers
const BGS = __BG_SET__;
// the app passes the chosen city in the URL fragment: #city=..&lat=..&lon=..&tz=..
const _Q = new URLSearchParams((location.hash || '').replace(/^#/, ''));
const _list = k => (_Q.get(k) || '').split(',').map(x=>x.trim()).filter(Boolean);
const _num = (k, d) => { const v = parseFloat(_Q.get(k)); return isNaN(v) ? d : v; };
// this TV's own server answers the page by the key the app put in its address (ControlStore.pageKey)
const TV = path => 'http://127.0.0.1:8766' + path + (path.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(_Q.get('k') || '');
// a picture that cannot be had: a team's crest leaves its place empty, any other goes. No on…= attribute works in
// the page (its content policy, build.py)
document.addEventListener('error', e => { const t = e.target; if(t.tagName !== 'IMG') return; if(t.closest('.crest')) t.style.visibility = 'hidden'; else if(t.matches('.pst img, .lgo')) t.remove(); }, true);
const CONFIG = {
  city: _Q.get('city') || 'الرياض',
  latitude: _num('lat', 24.7136),
  longitude: _num('lon', 46.6753),
  timezone: _Q.get('tz') || 'Asia/Riyadh',
  prayerMethod: 4,
  // followed teams in priority order: #teams=id,id,... (up to 10); older builds send team1/team2
  teamIds: (_Q.has('teams') ? _Q.get('teams').split(',')
            : [_Q.has('team1') ? _Q.get('team1') : '136013', _Q.has('team2') ? _Q.get('team2') : '136137'])
    .map(x=>(x||'').trim()).filter(x=>/^\d+$/.test(x)).slice(0, 10),
  sportsKey: '123',
  // the turning card's first one: shows | prayers | forecast | matches | verse | home | none (#week=0 from older builds = none)
  panel: (p => ['shows','prayers','forecast','matches','verse','home','none'].includes(p) ? p : 'shows')
         (_Q.get('panel') || (_Q.get('week') === '0' ? 'none' : 'shows')),
  matchPageMs: 15000,
  ram: _num('ram', 0),   // this TV's memory, MB (the app adds it): under 2.6 GB the screen goes light
  // minutes from adhan to iqama (Ministry of Islamic Affairs defaults); Friday Dhuhr has none
  iqama: {Fajr:25, Dhuhr:20, Asr:20, Maghrib:10, Isha:20},
  // "new this week" filters from the app: TVMaze genres, languages, countries, picked show ids
  shows: {
    genres: _list('genres'),
    langs: _list('langs'),
    ids: _list('shows').filter(x=>/^\d+$/.test(x)).slice(0, 30),
    countries: _list('countries').length ? _list('countries') : ['US'],
    minRating: _num('minrating', 7),
  },
  weekWindowDays: 30,
};

// Intl.DateTimeFormat is slow to build and the clock asks for one several times a second: one per locale+options
const IDF_CACHE = {};
// every number on the screen in Western digits (0-9), as the household reads them: Arabic dates ask for latn
const toLatn = loc => /^ar/.test(loc) ? loc.replace(/-nu-[a-z]+/, '') + (/-u-/.test(loc) ? '-nu-latn' : '-u-nu-latn') : loc;
function IDF(loc, opt){ loc = toLatn(loc); const k = loc + JSON.stringify(opt || {}); return IDF_CACHE[k] || (IDF_CACHE[k] = new Intl.DateTimeFormat(loc, opt)); }
// write only what changed: no relayout every second for the same text
function setHTML(el, html){ if(el && el.__h !== html){ el.innerHTML = latn(html); el.__h = html; } }
// a box's new content fades in; a running countdown ticking alone is not new content
const softKey = h => h.replace(/(<span class="cdn"[^>]*>)[^<]*/g, '$1');
function softHTML(el, html, after = () => {}){
  if(!el) return;
  const k = softKey(html), first = el.__k === undefined, draw = () => { setHTML(el, html); after(); };
  if(el.__k === k) return;
  el.__k = k;
  if(first) draw(); else crossfade(el, draw);
}
// The old content fades out, the new is drawn and measured unseen, then fades in once its pictures are ready. Only the
// opacity moves, which the graphics chip does by itself: smooth on a TV with little memory too. `more` fades with it.
function crossfade(el, update, ...more){
  el.__u = update;   // asked again while it fades out: the last one is drawn
  if(el.__out) return;
  if(document.hidden || !el.animate) return update();
  const all = [el, ...more], fade = (from, to, duration, easing) => all.map(x => x.animate([{opacity: from}, {opacity: to}], {duration, easing, fill: 'both'}));
  const out = fade(getComputedStyle(el).opacity, 0, 200, 'ease-in');
  const turn = () => {
    if(el.__out !== late) return;
    clearTimeout(late); el.__out = 0; el.__u();
    const pics = [...el.querySelectorAll('img')].map(i => i.decode().catch(() => {}));
    Promise.race([Promise.all(pics), new Promise(r => setTimeout(r, 400))]).then(() => {
      if(el.__out) return;   // turned again meanwhile
      fade(0, 1, 420, 'ease-out').forEach(a => { a.onfinish = () => a.cancel(); });
      out.forEach(a => a.cancel());
    });
  }, late = el.__out = setTimeout(turn, 1500);   // should the fade never end
  out[0].finished.then(turn, () => {});          // its own end, not a clock's: a busy TV begins it late
}
// the small box round a number
const bx = (s, c) => `<u class="bx ${c || ''}">${s}</u>`;
// a live countdown: hh:mm:ss (and days), kept current by tickCountdowns every second
function cdText(ms){
  const t = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(t / 86400), h = Math.floor(t % 86400 / 3600), m = Math.floor(t % 3600 / 60), x = t % 60;
  const hms = (h ? h + ':' + pad(m) : m) + ':' + pad(x);
  return d ? (d === 1 ? 'يوم' : d === 2 ? 'يومين' : d + (d <= 10 ? ' أيام' : ' يومًا')) + ' و' + hms : hms;
}
// the font's digits are not of one width (a 1 is far narrower than a 0): a countdown keeps the room of its digits, so that
// neither it nor the words around it move with every second
const cdWide = s => /^[\d:]+$/.test(s) ? (s.replace(/:/g, '').length * .62 + (s.split(':').length - 1) * .33).toFixed(2) + 'em' : '';
const cdn = (t, done) => { const s = cdText(t - Date.now()); return `<span class="cdn" data-to="${t}" data-done="${done || 'الآن'}" style="width:${cdWide(s) || 'auto'}">${s}</span>`; };
// An hourglass beside a countdown, from `a` to `z`: the sand above is the part of that time still left and the sand below the
// part gone, by volume as in a real one, so it narrows and falls faster towards the end. Drawn again only when the sand has
// moved (200 steps in all); the falling grains move by themselves, once a second on a TV with little memory.
const HG = (() => {
  const N = 24, H = 25, wide = t => 1.3 + 14.7 * Math.pow(Math.sin(Math.PI / 2 * Math.min(1, t * 1.12)), 1.25), sum = [0];
  for(let i = 1; i <= N; i++) sum[i] = sum[i-1] + wide((i - .5) / N) ** 2;   // the volume from the neck up
  const high = v => { v *= sum[N]; let i = 1; while(i < N && sum[i] < v) i++; return (i - 1 + (v - sum[i-1]) / (sum[i] - sum[i-1])) / N; };
  const side = (t0, t1, s, dir) => { const p = []; for(let i = 0; i <= 12; i++){ const t = t0 + (t1 - t0) * i / 12; p.push((20 + s * wide(t)).toFixed(1) + ' ' + (31 + dir * t * H).toFixed(1)); } return p; };
  const shape = (t0, t1, dir, tip) => 'M' + [...side(t0, t1, 1, dir), ...(tip ? [tip] : []), ...side(t1, t0, -1, dir)].join('L') + 'z';
  return {
    glass: shape(0, 1, -1) + shape(0, 1, 1),
    above: f => { const t = high(f); return f <= 0 ? '' : shape(0, t, -1, '20 ' + (31 - t * H + Math.min(3, t * H * .4)).toFixed(1)); },   // hollowed where it runs out
    below: g => { const t = high(1 - g); return g <= 0 ? '' : 'M' + [...side(1, t, 1, 1), '20 ' + HG.top(g).toFixed(1), ...side(t, 1, -1, 1)].join('L') + 'z'; },   // heaped where it lands
    top: g => 31 + high(1 - g) * H - Math.min(4, g * 12) * Math.min(1, high(1 - g) * 3)
  };
})();
const glass = (a, z) => `<svg class="hg" viewBox="0 0 40 62" data-a="${a}" data-z="${z}" aria-hidden="true"><path class="g" d="${HG.glass}"/><path class="s"/><path class="s"/><path class="f"/><rect class="k" x="1" y="1" width="38" height="5" rx="2.5"/><rect class="k" x="1" y="56" width="38" height="5" rx="2.5"/></svg>`;
function tickGlass(){
  const now = Date.now(), slow = document.documentElement.classList.contains('lowram');
  document.querySelectorAll('.hg').forEach(el => {
    const a = +el.dataset.a, z = +el.dataset.z, k = Math.ceil(Math.max(0, Math.min(1, (z - now) / (z - a || 1))) * 200), [, up, down, fall] = el.children;
    if(el.__k !== k){
      el.__k = k;
      up.setAttribute('d', HG.above(k / 200)); down.setAttribute('d', HG.below(1 - k / 200));
      fall.setAttribute('d', k ? 'M20 30V' + HG.top(1 - k / 200).toFixed(1) : '');
    }
    if(slow && k) fall.setAttribute('stroke-dashoffset', -(Math.floor(now / 1000) % 5));
  });
}
function tickCountdowns(){
  const now = Date.now();
  tickGlass();
  document.querySelectorAll('[data-to]').forEach(el => {
    const left = +el.dataset.to - now, txt = left > 0 ? cdText(left) : el.dataset.done;
    if(el.textContent === txt) return;
    if(el.textContent.length !== txt.length) el.style.width = cdWide(txt);
    el.textContent = txt;
  });
}
const GREG = 'ar-SA-u-ca-gregory-nu-arab';
// ar() once turned digits into Arabic-Indic; now every digit, whatever wrote it, is Western
const latn = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const ar = latn;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
// the screen's icons: one hand, 24×24, drawn in the text's colour (.ic)
const I = {
  sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3L19 19M5 19l1.7-1.7M17.3 6.7L19 5"/>',
  moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  cloud:'<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 10.1 4.25 4.25 0 0 0 7 18.5z"/>',
  partly:'<path d="M9.5 19.5h8a3.6 3.6 0 0 0 .5-7.1 5.2 5.2 0 0 0-9.9-.4 3.8 3.8 0 0 0 1.4 7.5zM5.3 12.6A4 4 0 1 1 12 7.6M8 1.8v1.4M2 8.2h1.4M3.9 4l1 1M12.2 4l-1 1"/>',
  rain:'<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 6.1 4.25 4.25 0 0 0 7 14.5zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  storm:'<path d="M7 14h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 5.6 4.25 4.25 0 0 0 7 14zM12.8 14.5l-2.6 4h2.8l-1.6 3.5"/>',
  leaf:'<path d="M12 21v-8M12 13c0-4 2.6-6.6 7.5-7 .3 4.9-2.4 7.6-7.5 7zM12 16c0-3.2-2.2-5.2-6.5-5.5-.2 4 2.2 6 6.5 5.5z"/>',
  snow:'<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  fog:'<path d="M4 8h16M6 12h12M4 16h16"/>',
  dust:'<path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12.5h15a2.5 2.5 0 1 1-2.5 2.5M3 17h8"/>',
  coat:'<path d="M9 3.5L4.5 6 3 14h3v6.5h12V14h3l-1.5-8L15 3.5 12 6.5zM12 6.5v14"/>',
  star:'<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" fill="currentColor"/>',
  bell:'<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4"/>',
  tv:'<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M8 20.5h8"/>',
  cal:'<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  home:'<path d="M4 11l8-7 8 7v9h-5.5v-5.5h-5V20H4z"/>',
  ball:'<circle cx="12" cy="12" r="9"/><path d="M12 8l3.8 2.8-1.5 4.4H9.7l-1.5-4.4zM12 8V3.2M15.8 10.8l4.6-1.5M14.3 15.2l2.8 4M9.7 15.2l-2.8 4M8.2 10.8L3.6 9.3"/>',
  dome:'<path d="M4 20.5h16M6 20.5v-6a6 6 0 0 1 12 0v6M12 8.5V4M10 20.5V17a2 2 0 0 1 4 0v3.5"/>',
  check:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.2l2.8 2.8L16 9.5"/>',
  book:'<path d="M12 6.5C10 5 7 4.5 3.5 4.8v13c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7v-13C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
  pen:'<path d="M20 4c-7 1-12 6-13 14l-2 2M7 18c4-1 8-4 10-9M11 13l-3-1"/>',
  list:'<path d="M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>',
  gift:'<path d="M4.5 11.5h15V20h-15zM3.5 8h17v3.5h-17zM12 8v12M12 8C10.5 5 7 4.5 7 7s3.5 1 5 1c1.5 0 5 1.5 5-1s-3.5-2-5 1"/>',
  warn:'<path d="M12 4L2.8 19.5h18.4zM12 10v4.5M12 17v.2"/>',
  mail:'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
  time:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
  heart:'<path d="M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z"/>',
  horn:'<path d="M4 10v4h3.5l8.5 4.5v-13L7.5 10zM19 9.5a4 4 0 0 1 0 5M8 14l1.5 5.5"/>',
  cup:'<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4c0 3.5 1.2 5 3.8 5.3M16.5 5.5H20c0 3.5-1.2 5-3.8 5.3M12 14v3.5M8.5 20.5h7M10 17.5h4v3h-4z"/>',
  game:'<path d="M7.5 8h9a4.5 4.5 0 0 1 4.3 5.7c-.8 3.3-3 4-4.8 1.8l-.8-1H8.8l-.8 1c-1.8 2.2-4 1.5-4.8-1.8A4.5 4.5 0 0 1 7.5 8zM8 10v2.8M6.6 11.4h2.8M15.5 11.4h2"/>',
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[n] || ''}</svg>`;
const tl = (n, k) => `<span class="tl"${k ? ` style="--k:${k}"` : ''}>${ic(n)}</span>`;
// a panel's title: its icon, its name, and what stands at its end
const hd = (n, title, end, k) => `<div class="hd">${tl(n, k)}${title}${end ? `<span class="e l">${end}</span>` : ''}</div>`;
const cityName = () => CONFIG.city.split(/\s+[-–]\s+|،/)[0].trim();
// a moment as this city's 12-hour time, «3:30 م»
const fmtTime = t => { const [h, m] = IDF('en-GB', {timeZone: CONFIG.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(t).split(':').map(Number);
  return (h % 12 || 12) + ':' + pad(m) + ' ' + (h < 12 ? 'ص' : 'م'); };

function riyadhParts(d = new Date()){
  const f = IDF('en-GB',{
    timeZone: CONFIG.timezone, hour12:false,
    year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit'
  }).formatToParts(d).reduce((a,p)=>(a[p.type]=p.value,a),{});
  return { y:+f.year, mo:+f.month, d:+f.day, h:(+f.hour)%24, mi:+f.minute, s:+f.second };
}
function fmt12(h, mi){
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ar(h12)}:${ar(pad(mi))} ${h < 12 ? 'ص' : 'م'}`;
}

// The watch: the face of the Makkah Royal Clock itself, from photographs (King Eliot, Wikimedia Commons, CC BY-SA 4.0)
// with the photographed hands taken out; its own hands turn over it. By day the dial as the sun shows it, by night as
// the tower is lit: green, its numerals and hands white. The light follows the sun (watchLight).
function watchSVG(){
  const blade = (l, w, t) => `M${597-w} ${620+t}L${597-w*.72} ${650-l}L597 ${620-l}L${597+w*.72} ${650-l}L${597+w} ${620+t}Z`;
  const hand = (k, l, w, t) => `<g transform="translate(7 12)"><path class="${k}" d="${blade(l, w, t)}" fill="#0005"/></g>`
    + `<path class="${k} bl" d="${blade(l, w, t)}"/><path class="${k} ml" d="M597 ${626-l}V${620+t}"/>`;
  return `<svg viewBox="0 0 1200 1200" aria-hidden="true">${hand('hh', 300, 31, 84)}${hand('mh', 446, 22, 116)}`
    + '<circle cx="597" cy="620" r="27" fill="#b98a2b"/><circle cx="597" cy="620" r="12" fill="#5e4310"/></svg>';
}
function tickClock(){
  const p = riyadhParts(), sec = p.s - p.s % 5;   // the hands move every five seconds, half a degree at a time
  const turn = (k, deg) => document.querySelectorAll('.clock-face .' + k).forEach(el => el.setAttribute('transform', `rotate(${deg} 597 620)`));
  if(sec !== tickClock.sec){
    tickClock.sec = sec;
    turn('hh', (p.h % 12) * 30 + p.mi * .5);
    turn('mh', p.mi * 6 + sec * .1);
  }
  const key = p.h + ':' + p.mi;
  if(key === tickClock.last) return;   // ticks every second, redraws once a minute
  tickClock.last = key;
  document.getElementById('ck-h').textContent = p.h % 12 || 12;
  document.getElementById('ck-m').textContent = pad(p.mi);
  document.getElementById('w-24').textContent = pad(p.h) + ':' + pad(p.mi);
  const face = document.querySelector('.clock-face'), b = beamState(p);
  if(DAY_TIMES) watchLight(face, p.h * 60 + p.mi, DAY_TIMES);
  face.classList.toggle('beam', !!b); face.classList.toggle('beam-adhan', b === 'adhan');
  applyMode();
}
// how lit the face is: 0 by day, 1 at night; the change runs from 40 minutes before Maghrib to 20 after, and from
// Fajr to 20 minutes after sunrise
function watchLight(face, minutes, times){
  const m = s => { const [h, mi] = String(s).split(':').map(Number); return h * 60 + mi; };
  const ramp = (a, b) => Math.min(1, Math.max(0, (minutes - a) / (b - a)));
  const fajr = m(times.Fajr), rise = m(times.Sunrise), set = m(times.Maghrib);
  let night;
  if(minutes >= fajr && minutes < rise + 20) night = 1 - ramp(fajr, rise + 20);
  else if(minutes >= set - 40 && minutes < set + 20) night = ramp(set - 40, set + 20);
  else night = minutes > rise && minutes < set ? 0 : 1;
  const smooth = night * night * (3 - 2 * night);
  face.style.setProperty('--night', smooth.toFixed(3));
  face.classList.toggle('lit', smooth > .5);
}
// The tower's light, as the Makkah clock does: a strong light round the face for the first five minutes of each adhan,
// and a gentle one on the great days (the first of Ramadan and its last ten nights, Arafah, both Eids and the days
// of Tashreeq, the Hijri new year). Night lighting stays on while it shines.
function beamState(p){
  const mins = p.h * 60 + p.mi;
  if(PRAYERS.some(x => mins >= x.h * 60 + x.mi && mins < x.h * 60 + x.mi + 5)) return 'adhan';
  try{
    const h = hijriOf(new Date());
    if((h.m === 9 && h.d === 1) || (h.m === 10 && h.d === 1) || (h.m === 12 && h.d >= 9 && h.d <= 13) || (h.m === 1 && h.d === 1)) return 'feast';
    if(h.m === 9 && h.d >= 20 && isNight()) return 'feast';
  }catch(e){}
  return '';
}
// ---------- day and night: from sunrise to Maghrib is day; the look, the photos and the sign follow ----------
function wxIcon(code, night){
  if(code === 'dust') return 'dust';
  if(code === 0 || code === 1) return night ? 'moon' : 'sun';
  if(code === 2) return night ? 'cloud' : 'partly';
  if(code === 45 || code === 48) return 'fog';
  if(code >= 95) return 'storm';
  if((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return code >= 51 ? 'rain' : 'cloud';
}
function minutesOf(k, dflt){
  const v = DAY_TIMES && DAY_TIMES[k];
  if(!v) return dflt;
  const [h, mi] = String(v).split(':').map(Number);
  return h*60 + mi;
}
function isNight(){
  const p = riyadhParts(), m = p.h*60 + p.mi;
  return m < minutesOf('Sunrise', 6*60) || m >= minutesOf('Maghrib', 18*60);
}
let MODE = null;
function applyMode(){
  const night = isNight();
  if(night === MODE) return;
  const first = MODE === null;
  MODE = night;
  document.documentElement.classList.toggle('night', night);
  if(!first){ applyBackground(true); renderV2(); }
}

// one calendar's line: the day in a small box, the month's name, its number in a box, the year
const dateCells = (d, name, n, y) => `${bx(ar(d), 'd')}<span>${esc(name)}</span>${bx(ar(n))}<span>${ar(y)}</span>`;
function calLine(cal, now, era){
  const parts = IDF('ar-SA-u-ca-' + cal + '-nu-latn',{timeZone: CONFIG.timezone, day:'numeric', month:'long', year:'numeric'})
    .formatToParts(now).reduce((a,p)=>(a[p.type]=p.value,a),{});
  const num = s => String(s).replace(/[^0-9]/g,'');
  const mo = num(IDF('en-u-ca-' + cal,{timeZone: CONFIG.timezone, month:'numeric'}).format(now));
  return dateCells(num(parts.day), parts.month, mo, num(parts.year) + ' ' + era);
}
function tickDates(){
  const now = new Date(), u = umqToday(), put = (id, html) => setHTML(document.getElementById(id), html);
  put('day-name', esc(IDF(GREG,{timeZone:CONFIG.timezone,weekday:'long'}).format(now)));
  try{ put('hijri', u ? dateCells(u.hijriDate.day, u.hijriDate.nameAr, u.hijriDate.month, u.hijriDate.year + ' هـ') : calLine('islamic-umalqura', now, 'هـ')); }catch(e){}
  try{ put('greg', calLine('gregory', now, 'م')); }catch(e){}
  try{ put('shamsi', u && BURJ.includes(u.solarHijriDate.nameAr)
    ? dateCells(u.solarHijriDate.day, u.solarHijriDate.nameAr, BURJ.indexOf(u.solarHijriDate.nameAr) + 1, u.solarHijriDate.year + ' هـ.ش') : shamsiLine(now)); }catch(e){}
  // the star season (anwa') and the farmers' season, with the day of each: only from the official calendar
  const se = u && u.seasons;
  put('seasons', se && se.starSeasonName ? seasonsNow(se) : '');
  put('next-star', se && se.starSeasonName ? seasonsLeft(se) : '');
}
// what is left to the next star, and to the end of the farmers' season with the one after it. The calendar gives today's
// season and its day; how long each lasts is from the calendar's own year (assets/shared/seasons.json)
const SEASONS = __SEASONS__;
// each season in its weather's colour, and the weather's mark: cold blue, spring green, hot red, the rains amber. A star
// has the weather of the farmers' season its first day falls in.
const SEASON_IC = {cold: 'snow', spring: 'leaf', hot: 'sun', rain: 'rain'};
const sz = (w, name, mark) => `<b class="sz ${w || ''}">${mark && w ? ic(SEASON_IC[w]) : ''}${esc(name)}</b>`;
function starWeather(name){
  const s = SEASONS.stars.find(x => x[1].replace(/^نوء /, '') === String(name).replace(/^نوء /, ''));
  if(!s) return '';
  const f = SEASONS.farmers.filter(x => x[0] <= s[0]).pop() || SEASONS.farmers[SEASONS.farmers.length - 1];
  return SEASONS.weather[f[1]] || '';
}
// today's star and season, the day of each in its box («نوء سعد الاخبية» without its first word, or the line is too long)
const seasonsNow = se => `${sz(starWeather(se.starSeasonName), se.starSeasonName.replace(/^نوء (?=سعد )/, ''), 1)}${bx(ar(se.starSeasonDay))}<i>·</i>`
  + sz(SEASONS.weather[se.farmerSeasonName], se.farmerSeasonName) + bx(ar(se.farmerSeasonDay));
function seasonNext(list, name, day){
  const k = list.findIndex(x => x[1] === name), n = k < 0 ? null : list[(k + 1) % list.length];
  if(!n) return null;
  const at = md => Date.parse('2027-' + md) / 86400000, long = (at(n[0]) - at(list[k][0]) + 365) % 365;
  return {name: n[1].replace(/^نوء /, ''), left: Math.max(1, long - day + 1)};
}
function seasonsLeft(se){
  const star = seasonNext(SEASONS.stars, se.starSeasonName, +se.starSeasonDay), farm = seasonNext(SEASONS.farmers, se.farmerSeasonName, +se.farmerSeasonDay);
  const w = SEASONS.weather, row = (words, weather, left) => `<span>${words}</span>${bx(daysLeft(left), weather)}`;
  return (star ? row(`متبقي على نجم ${sz(starWeather(star.name), star.name)}`, starWeather(star.name), star.left) : '')
    + (farm ? row(`وتنتهي ${sz(w[se.farmerSeasonName], se.farmerSeasonName)}، وبعدها ${sz(w[farm.name], farm.name)}`, w[farm.name], farm.left) : '');
}
// ---------- the official Umm al-Qura calendar (umqserv.kacst.gov.sa, behind ummulqura.org.sa): the day's Hijri
// and solar Hijri dates, the star and farmers' seasons and this city's prayer times, one call a day, kept on the
// device; the local calculation stands in when it does not answer
let UMQ_DAY = (() => { try{ return JSON.parse(localStorage.getItem('umqDay') || 'null'); }catch(e){ return null; } })();
// outside the TV goes the city's place only, to a hundredth of a degree (about a kilometre)
const PLACE = {lat: CONFIG.latitude.toFixed(2), lon: CONFIG.longitude.toFixed(2)};
const umqKey = () => todayKey() + '|' + CONFIG.latitude + ',' + CONFIG.longitude;
const umqToday = () => UMQ_DAY && UMQ_DAY.key === umqKey() ? UMQ_DAY.d : null;
async function loadUmq(){
  if(umqToday()) return umqToday();
  const p = riyadhParts();
  const zone = Math.round((Date.UTC(p.y, p.mo-1, p.d, p.h, p.mi, p.s) - Date.now()) / 900000) / 4;   // this city's UTC offset, hours
  const j = await getJSON(`https://umqserv.kacst.gov.sa/api/v1/Prayer/GetPrayers?lang=ar&format=24&yg=${p.y}&mg=${p.mo}&dg=${p.d}`
    + `&lat=${PLACE.lat}&lon=${PLACE.lon}&zone=${zone}`, null);
  if(!j || !j.hijriDate || !j.prayerTimes || !j.gregorianDate || j.gregorianDate.day !== p.d) return null;
  UMQ_DAY = {key: umqKey(), d: j};
  try{ localStorage.setItem('umqDay', JSON.stringify(UMQ_DAY)); }catch(e){}
  tickDates();
  return j;
}
// the solar Hijri year (the Persian calendar's arithmetic) with the zodiac month names
const BURJ = ['الحمل','الثور','الجوزاء','السرطان','الأسد','السنبلة','الميزان','العقرب','القوس','الجدي','الدلو','الحوت'];
function shamsiLine(now){
  const p = IDF('en-u-ca-persian',{timeZone: CONFIG.timezone, day:'numeric', month:'numeric', year:'numeric'})
    .formatToParts(now).reduce((a, x) => (a[x.type] = x.value, a), {});
  const n = s => +String(s).replace(/[^0-9]/g, ''), m = n(p.month);
  return dateCells(n(p.day), BURJ[m - 1], m, n(p.year) + ' هـ.ش');
}

const PRAYER_KEYS = ['Fajr','Dhuhr','Asr','Maghrib','Isha'];
const PRAYER_NAMES = {Fajr:'الفجر',Dhuhr:'الظهر',Asr:'العصر',Maghrib:'المغرب',Isha:'العشاء'};
let PRAYERS = [];

let DAY_TIMES = null;
function buildPrayers(t){
  DAY_TIMES = t;
  tickClock.last = '';   // the watch's light follows these times: set it now, not at the next minute
  PRAYERS = PRAYER_KEYS.map(k=>{
    const [h,mi] = String(t[k]).split(':').map(Number);
    return {key:k, name:PRAYER_NAMES[k], h, mi};
  });
  tickClock();
}

// Umm al-Qura: Fajr at 18.5°, Maghrib at sunset, Isha 90 min after Maghrib (120 in Ramadan),
// Asr at shadow factor 1. Same method as Aladhan's method 4, so the offline times match to a minute or two.
function computePrayers(lat = CONFIG.latitude, lng = CONFIG.longitude){
  const p = riyadhParts();
  const tz = Math.round((Date.UTC(p.y,p.mo-1,p.d,p.h,p.mi,p.s) - Date.now()) / 60000) / 60;
  const rad = d => d*Math.PI/180, deg = r => r*180/Math.PI;
  const fix = (a,b) => { a = a - b*Math.floor(a/b); return a < 0 ? a + b : a; };
  const jd0 = Date.UTC(p.y,p.mo-1,p.d)/86400000 + 2440587.5 - lng/(15*24);
  const sun = t => {
    const D = jd0 + t - 2451545;
    const g = fix(357.529 + .98560028*D, 360), q = fix(280.459 + .98564736*D, 360);
    const L = fix(q + 1.915*Math.sin(rad(g)) + .020*Math.sin(rad(2*g)), 360);
    const e = 23.439 - .00000036*D;
    const RA = fix(deg(Math.atan2(Math.cos(rad(e))*Math.sin(rad(L)), Math.cos(rad(L))))/15, 24);
    return {decl: deg(Math.asin(Math.sin(rad(e))*Math.sin(rad(L)))), eqt: q/15 - RA};
  };
  const noon = t => fix(12 - sun(t/24).eqt, 24);
  const angleTime = (angle, t, ccw) => {
    const d = sun(t/24).decl, n = noon(t);
    const T = deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(d))*Math.sin(rad(lat))) /
                            (Math.cos(rad(d))*Math.cos(rad(lat)))))/15;
    return n + (ccw ? -T : T);
  };
  const asrTime = t => {
    const d = sun(t/24).decl;
    const a = -deg(Math.atan(1/(1 + Math.tan(rad(Math.abs(lat - d))))));
    return angleTime(a, t, false);
  };
  const adj = h => h + tz - lng/15;
  const fajr = adj(angleTime(18.5, 5, true)), dhuhr = adj(noon(12)), asr = adj(asrTime(13));
  const sunrise = adj(angleTime(.833, 6, true));
  const maghrib = adj(angleTime(.833, 18, false));
  const isha = maghrib + (hijriMonthNow() === 9 ? 120 : 90)/60;
  const hm = h => { const m = Math.round(fix(h, 24)*60) % 1440; return pad(Math.floor(m/60)) + ':' + pad(m%60); };
  return {Fajr:hm(fajr), Sunrise:hm(sunrise), Dhuhr:hm(dhuhr), Asr:hm(asr), Maghrib:hm(maghrib), Isha:hm(isha)};
}

async function loadPrayers(){
  const u = await loadUmq().catch(() => null), t = u && u.prayerTimes;
  const hm = s => /^\d{2}:\d{2}$/.test(String(s || '')) ? s : null;
  if(t && ['fajr','sunrise','dhuhr','asr','maghrib','isha'].every(k => hm(t[k])))
    buildPrayers({Fajr: t.fajr, Sunrise: t.sunrise, Dhuhr: t.dhuhr, Asr: t.asr, Maghrib: t.maghrib, Isha: t.isha});
  else await loadPrayersElsewhere();
  tickPrayer();
  armAdhan();      // the next adhan to the second
  applyMode();     // day and night follow the real sunrise and Maghrib as soon as they are known
  tickRamadan();   // Ramadan mode needs the prayer times
  if(CONFIG.panel === 'prayers' || CONFIG.panel === 'home') renderPanel();
}
// when the official calendar has not answered: Aladhan (same method), then today's kept answer, then the reckoning
async function loadPrayersElsewhere(){
  const p = riyadhParts();
  const url = `https://api.aladhan.com/v1/timings/${pad(p.d)}-${pad(p.mo)}-${p.y}`
            + `?latitude=${PLACE.lat}&longitude=${PLACE.lon}`
            + `&method=${CONFIG.prayerMethod}&timezonestring=${encodeURIComponent(CONFIG.timezone)}`;
  try{
    const r = await fetchT(url, 12000);
    const j = await r.json();
    if(!j?.data?.timings?.Fajr) throw 0;
    buildPrayers(j.data.timings);
    try{ localStorage.setItem('prayers:' + url, JSON.stringify(j.data.timings)); }catch(_){}
  }catch(e){
    // the same times as the other TV: today's answer kept from earlier, and only then this TV's own reckoning
    let kept = null; try{ kept = JSON.parse(localStorage.getItem('prayers:' + url) || 'null'); }catch(_){}
    try{ buildPrayers(kept && kept.Fajr ? kept : computePrayers()); }catch(_){}
  }
}

const UNIT = {
  hour:{one:'ساعة', two:'ساعتين', few:'ساعات', many:'ساعة'},
  min: {one:'دقيقة', two:'دقيقتين', few:'دقائق', many:'دقيقة'}
};
function qty(n,u){
  if(n === 1) return u.one;
  if(n === 2) return u.two;
  if(n >= 3 && n <= 10) return `${ar(n)} ${u.few}`;
  return `${ar(n)} ${u.many}`;
}
function humanRemaining(sec){
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60), out = [];
  if(h) out.push(qty(h,UNIT.hour));
  if(m || !h) out.push(qty(m,UNIT.min));
  return out.join(' و');
}
// what is left to a prayer, in whole minutes as the clock's face counts them: at 11:47 and some seconds, 11:49 is two minutes
// away. One reckoning for the clock's card, the alerts and the cards, so no two of them ever differ.
const leftTo = mins => humanRemaining(Math.max(1, Math.ceil(mins - 1e-6)) * 60);
function isFriday(){
  return IDF('en-US',{timeZone:CONFIG.timezone,weekday:'short'}).format(new Date()) === 'Fri';
}
function prayerName(x){ return x.key === 'Dhuhr' && isFriday() ? 'الجمعة' : x.name; }

// The day's prayers with sunrise and the middle of the night, and the one in force: between adhan and iqama the prayer
// that has come, else the next of them all, across midnight; `left` is the minutes to it (or to its iqama).
const atMin = x => x.h*60 + x.mi;
function prayerNow(mins){
  const items = PRAYERS.slice(), sr = minutesOf('Sunrise', null);
  if(sr != null) items.splice(1, 0, {aux:true, name:'الشروق', h:Math.floor(sr/60), mi:sr%60});
  const mg = PRAYERS.find(x => x.key === 'Maghrib'), mid = Math.round(atMin(mg) + (atMin(PRAYERS[0]) + 1440 - atMin(mg)) / 2) % 1440;
  items.push({aux:true, name:'منتصف الليل', h:Math.floor(mid/60), mi:mid%60});
  const wait = x => (x.key === 'Dhuhr' && isFriday()) ? 0 : (CONFIG.iqama[x.key] || 0);
  const cur = PRAYERS.find(x => mins >= atMin(x) && mins < atMin(x) + wait(x));
  const ahead = x => ((atMin(x) - mins) % 1440 + 1440) % 1440 || 1440;
  const lit = cur || items.reduce((a, x) => ahead(x) < ahead(a) ? x : a, items[0]);
  return {items, cur, lit, left: cur ? atMin(cur) + wait(cur) - mins : ahead(lit)};
}
function tickPrayer(){
  if(!PRAYERS.length) return;
  const p = riyadhParts(), mins = p.h*60 + p.mi + p.s/60, {items, cur, lit, left} = prayerNow(mins);
  setHTML(document.getElementById('prayer-name'), prayerName(lit));
  setHTML(document.getElementById('prayer-count'), (cur ? 'الإقامة بعد ' : 'بعد ') + bx(leftTo(left)));
  // its hourglass: from the time before this one (the adhan itself, for the iqama)
  const gone = Math.min(...items.map(x => ((mins - atMin(x)) % 1440 + 1440) % 1440)), at = m => Math.round(Date.now() / 60000 + m) * 60000;
  setHTML(document.getElementById('prayer-glass'), glass(at(-gone), at(left)));
  tickGlass();
  setHTML(document.getElementById('pt-strip'), items.map(x => `<div class="${x === lit ? 'on' : atMin(x) <= mins ? 'p' : ''}">${prayerName(x)}`
    + `<b>${x.h % 12 || 12}:${pad(x.mi)}<small>${x.h < 12 ? 'ص' : 'م'}</small></b></div>`).join(''));
  renderAlerts();
}

// ---------- low-RAM mode: no animations, no blurs or shadows, slower redraws ----------
const lowRam = () => { const m = (typeof CTRL !== 'undefined' && CTRL.display && CTRL.display.lowRam) || 'auto';
  return m === 'on' || (m !== 'off' && CONFIG.ram > 0 && CONFIG.ram < 2600); };
const applyLowRam = () => document.documentElement.classList.toggle('lowram', lowRam());

// ---------- alerts: the panel under the weather, three at a time ----------
const AL = {prayer: ['dome', '#f3c969'], fast: ['moon', '#72d3dd'], fri: ['star', '#97d6a5'], sleepy: ['moon', '#b6c3ef'], rem: ['bell', '#d3b6fa'],
  wird: ['book', '#97d6a5'], match: ['ball', '#acc6fb'], live: ['ball', '#ffada1'], series: ['tv', '#f3b985'], game: ['game', '#acc6fb']};
// one alert: its icon, the word before the colon in its colour, the rest in white
const pill = (k, text) => { const m = text.match(/^([^<:]{1,14}):\s*/) || ['', ''];
  return `<div class="al-${k}" style="--k:${AL[k][1]};--t:${AL[k][1]}22"><b class="ty">${ic(AL[k][0])}${m[1]}</b><span class="one">${text.slice(m[0].length)}</span></div>`; };
const digitsOf = s => +String(s).replace(/[^0-9]/g, '');
function hijriOf(d){
  const p = IDF('en-u-ca-islamic-umalqura',{timeZone:CONFIG.timezone,day:'numeric',month:'numeric'})
    .formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
  return {m: digitsOf(p.month), d: digitsOf(p.day)};
}
const weekdayOf = d => IDF('en-US',{timeZone:CONFIG.timezone,weekday:'short'}).format(d);
// why a day is a fasting day (Umm al-Qura); none on the Eids, the days of Tashreeq and in Ramadan
function fastReasons(d){
  const h = hijriOf(d), wd = weekdayOf(d), out = [];
  if(h.m === 9 || (h.m === 10 && h.d === 1) || (h.m === 12 && h.d >= 10 && h.d <= 13)) return out;
  if(h.m === 12 && h.d === 9) out.push('يوم عرفة');
  if(h.m === 1 && h.d === 9) out.push('تاسوعاء');
  if(h.m === 1 && h.d === 10) out.push('عاشوراء');
  if(h.m === 10 && h.d >= 2) out.push('الست من شوال');
  if(h.d >= 13 && h.d <= 15) out.push('الأيام البيض');
  if(wd === 'Mon') out.push('الاثنين');
  if(wd === 'Thu') out.push('الخميس');
  return out;
}
// The National Center for Meteorology's early warnings for this city (www.ncm.gov.sa; new.ncm.gov.sa now answers a
// POST with a redirect that loses the body) (its governorate by name, else the nearest one
// within 40 km), every 30 minutes; while they answer they replace the forecast's own guesses at dust, rain and fog.
let NCM = null;   // null: not answered yet; [] none in force
const NCM_LVL = {yellow: 1, orange: 2, red: 3}, NCM_WORD = {1: 'أصفر', 2: 'برتقالي', 3: 'أحمر'};
async function loadNcm(){
  const day = d => IDF('en-CA', {timeZone: CONFIG.timezone}).format(d);
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 20000);
  try{
    const r = await fetch('https://www.ncm.gov.sa/manned-alerts', {method: 'POST', signal: c.signal, cache: 'no-store',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      body: JSON.stringify({from_date: day(new Date()), to_date: day(new Date(Date.now() + 2*86400000)), lang: 'ar'})});
    const j = await r.json();
    if(!j || !j.success || !Array.isArray(j.data)) return;
    const city = cityName(), km = (a, b, c2, d) => {
      const r2 = Math.PI / 180, x = (d - b) * r2 * Math.cos((a + c2) / 2 * r2), y = (c2 - a) * r2; return Math.hypot(x, y) * 6371; };
    const here = a => (a.governorates || []).some(g => g.name_ar === city
      || km(CONFIG.latitude, CONFIG.longitude, +g.latitude, +g.longitude) <= 40);
    const t = s => Date.parse(String(s).replace(' ', 'T') + '+03:00'), now = Date.now();
    NCM = j.data.filter(a => here(a) && t(a.toDate) > now && t(a.fromDate) <= now + 6*3600000)
      .map(a => ({lvl: NCM_LVL[(a.alert_type && a.alert_type.color || '').toLowerCase()] || 1,
        text: (a.alert_status && a.alert_status.ar) || '', from: t(a.fromDate), to: t(a.toDate)}))
      .filter(a => a.text).sort((a, b) => b.lvl - a.lvl);
    renderAlerts();
  }catch(e){}   // not answering: no weather alert at all (the household wants the Center's word only)
  finally{ clearTimeout(timer); }
}
function matchAlerts(now){
  const out = [], seen = new Set();
  CONFIG.teamIds.forEach(id => {
    const ev = MATCHES[id];
    if(!ev || !ev.idEvent || seen.has(ev.idEvent)) return;
    seen.add(ev.idEvent);
    const t = toDate(ev).getTime();
    const both = `${esc(shortTeam(teamAr(ev.strHomeTeam, ev.idHomeTeam)))} و${esc(shortTeam(teamAr(ev.strAwayTeam, ev.idAwayTeam)))}`;
    const scored = ev.intHomeScore != null && ev.intAwayScore != null;
    if(now >= t && now < t + 2.5*3600000 && !FINAL.includes((ev.strStatus || '').toUpperCase()))
      out.push(pill('live', `مباشر: ${both}${scored ? ` <bdi dir="rtl">${+ev.intHomeScore} : ${+ev.intAwayScore}</bdi>` : ''}`));
    else if(t > now && t - now <= 3*3600000)
      out.push(pill('match', `مباراة: ${both} بعد ${cdn(t, 'الآن')}${channelOf(ev) ? ' <small>على ' + esc(channelOf(ev)) + '</small>' : ''}`));
  });
  return out;
}
function renderAlerts(){
  const box = document.getElementById('alerts');
  if(!box) return;
  const now = Date.now(), p = riyadhParts(), mins = p.h*60 + p.mi + p.s/60, out = [];
  const at = atMin, maghrib = minutesOf('Maghrib', 18*60);
  // prayer: 10 minutes before the adhan
  const next = PRAYERS.find(x => at(x) > mins && at(x) - mins <= 10);
  if(next) out.push(pill('prayer', `${prayerName(next)}: بعد ${leftTo(at(next) - mins)}`));
  // Friday: from Thursday's Maghrib to Friday's Maghrib, and the hour and a half before the Friday prayer
  const wd = weekdayOf(new Date());
  if((wd === 'Thu' && mins >= maghrib) || (wd === 'Fri' && mins < maghrib)){
    out.push(pill('fri', 'الجمعة: قراءة سورة الكهف'));
    out.push(pill('fri', 'الجمعة: أكثروا من الصلاة على النبي <span class="saw">ﷺ</span>'));
  }
  const dh = PRAYERS.find(x => x.key === 'Dhuhr');
  if(wd === 'Fri' && dh && at(dh) - mins > 10 && at(dh) - mins <= 90)
    out.push(pill('fri', `الجمعة: الصلاة بعد ${leftTo(at(dh) - mins)}، بكّر إليها`));
  // Ramadan: suhoor in the hour before the imsak (Fajr)
  const fj = PRAYERS.find(x => x.key === 'Fajr');
  if(hijriMonthNow() === 9 && fj && at(fj) - mins > 0 && at(fj) - mins <= 60)
    out.push(pill('fast', `السحور: الإمساك بعد ${leftTo(at(fj) - mins)}`));
  // fasting: today until Maghrib, then tomorrow
  const day = mins < maghrib ? new Date() : new Date(now + 86400000);
  const why = fastReasons(day);
  if(why.length) out.push(pill('fast', `صيام: ${mins < maghrib ? 'اليوم' : 'غدًا'}، ${why.join('، ')}`));
  if(!GUEST()) out.push(...bedtimeAlerts(now), ...gameAlerts(now), ...wirdAlerts(), ...reminderAlerts(), ...taskAlerts(), ...seriesAlerts(now));
  out.push(...matchAlerts(now));
  ALERTS = out;
  showAlerts(false);
  renderAdhan(mins);
}
// Three at a time, the rest in their turn. While a warning of the National Center for Meteorology is in force the whole
// panel is its own: the Center's colour, its words large, until when; the other alerts take turns in the last line.
let ALERTS = [], ALERT_PAGE = 0;
function showAlerts(turn){
  const box = document.getElementById('alerts'), warn = NCM || [];
  if(!box) return;
  if(turn) ALERT_PAGE++;
  box.hidden = !warn.length && !panelOn('alerts');   // an official warning shows even where the alerts are off
  const per = Math.max(3, Math.floor((box.offsetHeight / innerWidth * 1920 - 79) / 54));   // three; more where the panel is taller
  const w = warn[ALERT_PAGE % (warn.length || 1)], n = Math.ceil(ALERTS.length / per), k = ALERT_PAGE % (n || 1);
  const dress = () => { box.className = 'c alerts' + (w ? ' warn warn' + w.lvl : ''); box.querySelectorAll('.al .one').forEach(el => fitName(el, 19, true)); };
  if(w){
    const other = ALERTS.length ? ALERTS[ALERT_PAGE % ALERTS.length].replace(/^<div[^>]*>|<\/div>$|<span class="tl".*?<\/svg><\/span>/g, '') : '';
    softHTML(box, hd('warn', 'إنذار ' + NCM_WORD[w.lvl], w.from > Date.now() ? 'من ' + fmtTime(w.from) : 'حتى ' + fmtTime(w.to))
      + `<div class="tx${w.text.length > 34 ? ' two' : ''}">${esc(w.text)}</div><div class="l">المركز الوطني للأرصاد</div>` + (other ? `<div class="ot one">${other}</div>` : ''), dress);
    return;
  }
  const dots = n > 1 ? `<span class="dots">${Array.from({length: n}, (_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</span>` : '';
  softHTML(box, hd('bell', 'التنبيهات', dots) + `<div class="al">${ALERTS.slice(k * per, k * per + per).join('') || '<div class="l">لا تنبيهات الآن</div>'}</div>`, dress);
}
// Every second: has anything changed on this TV (the phone, the other TV)? Then take it now, not at the next 10 s.
// The answer also carries the household clock's offset (ClockSync).
let REV = -1;
async function watchRev(){
  try{
    const r = await fetchT(TV('/api/rev'), 900);
    if(!r.ok) return;
    const j = await r.json();
    window.setClockOffset(+j.offset || 0);
    if(REV !== -1 && j.rev !== REV) loadControl();
    REV = j.rev;
  }catch(e){}
}
// The adhan to the second: a timer for the next prayer's exact moment on the household clock, set again each minute
// (and when the times load), so every TV starts it together instead of at its next 15-second check.
let ADHAN_TIMER = null;
function armAdhan(){
  clearTimeout(ADHAN_TIMER);
  if(!PRAYERS.length) return;
  const p = riyadhParts(), msNow = ((p.h * 60 + p.mi) * 60 + p.s) * 1000 + Date.now() % 1000;
  const ahead = PRAYERS.map(x => (x.h * 60 + x.mi) * 60000 - msNow).filter(d => d > 0 && d <= 61000);
  if(ahead.length) ADHAN_TIMER = setTimeout(() => { tickPrayer(); renderAlerts(); }, Math.min(...ahead) + 20);
}
// when this prayer's adhan began, on the household clock (ms)
function prayerStart(cur){
  const p = riyadhParts();
  return Date.now() - Date.now() % 1000 - ((p.h * 60 + p.mi) * 60 + p.s) * 1000 + (cur.h * 60 + cur.mi) * 60000;
}
// The dua after the adhan (al-Bukhari 614), on the card for a minute once the adhan has finished, or two and a half
// minutes after its time when no adhan plays here. The remote's left or right closes it.
let DUA_UNTIL = 0, DUA_DONE = '';
function showDua(key){
  if(DUA_DONE === key) return;
  DUA_DONE = key; DUA_UNTIL = Date.now() + 60000;
  renderDua();
}
function renderDua(){
  const el = document.getElementById('dua');
  if(!el) return;
  const on = Date.now() < DUA_UNTIL;
  el.classList.toggle('on', on);
  if(!on) return;
  setHTML(el, hd('book', 'الدعاء بعد الأذان', cdn(DUA_UNTIL, ''))
    + '<p>اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ</p>'
    + '<div class="l">رواه البخاري</div>');
  clearTimeout(renderDua.t); renderDua.t = setTimeout(renderDua, DUA_UNTIL - Date.now() + 50);
}
function closeDua(){ if(Date.now() >= DUA_UNTIL) return false; DUA_UNTIL = 0; renderDua(); quiet({hold: 0}); return true; }
// the first five minutes of an adhan, in the turning card's place: the prayer, its time and the iqama's countdown;
// under the picture when a video plays (pic), else alone
function adhanWords(cur, pic){
  const gap = (cur.key === 'Dhuhr' && isFriday()) ? 0 : (CONFIG.iqama[cur.key] || 0);
  const when = cur.h == null ? '' : `${fmt12(cur.h, cur.mi)}، ${esc(cityName())}`, name = cur.key === 'Test' ? cur.name : 'صلاة ' + prayerName(cur);
  const from = cur.h == null ? 0 : prayerStart(cur), iqama = gap && from ? cdn(from + gap * 60000, 'أقيمت') : '', sand = iqama && glass(from, from + gap * 60000);
  return pic ? `<div class="bt"><div><div class="l">حان الآن وقت</div><div class="big">${name}</div><div class="l">${when}</div></div><div class="iqb">${iqama ? `${sand}<div><div class="l">الإقامة بعد</div><div class="n48">${iqama}</div></div>` : ''}</div></div>`
    : `<div class="l">حان الآن وقت</div><div class="big0">${name}</div><div class="l">${when}</div>${iqama ? `<div class="iq">${sand}<span class="l">الإقامة بعد</span><span class="n48">${iqama}</span></div>` : ''}`;
}
function renderAdhan(mins){
  const el = document.getElementById('adhan');
  if(!el) return;
  const cur = PRAYERS.find(x => mins >= x.h*60 + x.mi && mins < x.h*60 + x.mi + 5);
  if(ADHAN_ACTIVE && !(cur && mins < cur.h*60 + cur.mi + 1 && ADHAN_DONE.endsWith('Test'))) return;
  if(ADHAN_ACTIVE) ADHAN_STOP(true);   // a test still playing when a prayer's time comes: the real adhan takes its place
  const cut = cur && ADHAN_CUT() === todayKey() + cur.key && ADHAN_DONE !== todayKey() + cur.key;
  if(cur && !cut && ADHAN_FINISHED !== todayKey() + cur.key && mins >= cur.h*60 + cur.mi + 2.5){   // no adhan played here: its words give way to the dua
    ADHAN_FINISHED = todayKey() + cur.key; if(!LIVE()) showDua(ADHAN_FINISHED);
  }
  if(!cur || ADHAN_FINISHED===todayKey()+cur.key){ el.classList.remove('on'); return; }
  setHTML(el, adhanWords(cur));
  el.classList.add('on');
  if(mins < cur.h*60 + cur.mi + 1 || cut) playAdhan(cur);
  if(LIVE() && !ADHAN_ACTIVE) el.classList.remove('on');   // it does not sound here: the broadcast goes on, in the same place
}
// the adhan that was playing when the page was closed or started again: it goes on from its place in time
const ADHAN_CUT = () => { try{ return localStorage.getItem('adhanOn') || ''; }catch(e){ return ''; } };
const adhanOn = k => { try{ k ? localStorage.setItem('adhanOn', k) : localStorage.removeItem('adhanOn'); }catch(e){} };
// The adhan, once per prayer in its first minute: the household's own file (video or sound), or the project's where it
// has sent none (not at Fajr, whose adhan has a line more), in the cards' place,
// in full or the opening takbirs only (its first 30 s). Chosen on the phone page, Fajr apart: full | takbir | off.
let ADHAN_DONE = '', ADHAN_FINISHED = '', ADHAN_ACTIVE = false, ADHAN_STOP = null;
function adhanMode(fajr){
  const d = DISP(), ok = m => ['full', 'takbir', 'off'].includes(m) ? m : null;
  if(d.adhanSound === false) return 'off';                        // older phone pages
  if(fajr) return ok(d.adhanFajrMode) || (d.adhanFajr === false ? 'off' : ok(d.adhanMode) || 'full');
  return ok(d.adhanMode) || 'full';
}
function playAdhan(cur){
  kahfStop();   // the adhan stops the recitation
  const key=todayKey()+cur.key;
  if(ADHAN_DONE===key)return;
  const mode=adhanMode(cur.key==='Fajr'),cut=ADHAN_CUT()===key;ADHAN_DONE=key;
  if(mode==='off')return;
  const files=CTRL.files || {}, own=n=>files[n] && files[n].size>0;
  const video=cur.key==='Fajr' && own('adhan-video-fajr') ? 'adhan-video-fajr' : own('adhan-video-main') ? 'adhan-video-main' : null;
  const audio=cur.key==='Fajr' && own('adhan-fajr') ? 'adhan-fajr' : own('adhan-main') ? 'adhan-main' : null;
  const given=!video && !audio && cur.key!=='Fajr' && CTRL.adhanDefault ? 'adhan-default' : null;
  if(!video && !audio && !given)return;   // its words alone
  const host=document.getElementById('adhan'), week=document.querySelector('.week');
  let media=null, timer=null, finished=false;
  const stopMedia=()=>{clearTimeout(timer);if(media){media.onended=media.onerror=media.onplaying=media.ontimeupdate=null;media.pause();media.removeAttribute('src');media.load();media=null;}};
  const finish=over=>{if(finished)return;finished=true;stopMedia();adhanOn('');ADHAN_ACTIVE=false;if(over!==true){adhanVolume(false);if(cur.key!=='Test')ADHAN_FINISHED=key;if(typeof showDua==='function')showDua(key);}week.classList.remove('adhan-playing');host.classList.remove('on','pic');host.replaceChildren();host.__h=null;if(over!==true)quietForDua();renderPanel();};
  ADHAN_STOP=finish;   // «إيقاف الاختبار» on the phone
  // Whole, and together with the other TVs: every TV fetches the file first and starts it 2.5 s after the prayer's
  // moment, a slow one earlier by what starting cost it last time. Only a screen opened in the middle of the adhan is
  // put in its place, twice at most and as it starts. After that nothing moves it: it used to jump whenever it was a
  // quarter second off, and a weak TV (the Haier) needs longer than that for one jump, so it never stopped jumping.
  const t0=cur.t0 || (cur.h!=null && typeof prayerStart==='function' ? prayerStart(cur)+2500 : Date.now());
  let lead=0;try{lead=Math.min(2,+localStorage.getItem('adhanLead') || 0);}catch(e){}
  const start=(name,isVideo,from,left)=>{
    stopMedia();
    if(!name){finish();return;}
    ADHAN_ACTIVE=true;week.classList.add('adhan-playing');host.classList.add('on');host.replaceChildren();host.__h=null;
    media=document.createElement(isVideo?'video':'audio');media.preload='auto';media.muted=false;media.setAttribute('playsinline','');
    media.src=TV(`/file/${name}?v=${(files[name] || {}).at || 0}`);
    host.classList.toggle('pic',isVideo);
    host.innerHTML=adhanWords(cur,isVideo);host.prepend(media);
    const current=media, late=()=>(Date.now()-t0)/1000;
    let jumps=from?2:0, cost=.3, seen=from;
    const wait=from?0:Math.max(0,t0-lead*1000-Date.now());
    // stopped in the middle: on from the same place, not the end of it
    const fail=()=>{if(finished || media!==current)return;const at=current.currentTime;if(at>1 && left)start(name,isVideo,at,left-1);else if(isVideo && audio)start(audio,false,0,3);else finish();};
    const watch=ms=>{clearTimeout(timer);timer=setTimeout(fail,ms);};
    media.onended=finish;media.onerror=fail;
    media.onplaying=()=>{
      const off=late()-current.currentTime;
      if(!jumps && wait)try{localStorage.setItem('adhanLead',Math.max(0,Math.min(2,lead+off)).toFixed(2));}catch(e){}
      if(jumps>1 || !(Math.abs(off)>=(jumps?.5:3))){jumps=2;return;}
      if(jumps++)cost+=off;
      const to=Math.max(0,late()+cost);
      if(current.duration && to>current.duration-1){jumps=2;if(cut)finish();return;}
      seen=current.currentTime=to;
    };
    media.ontimeupdate=()=>{if(mode==='takbir' && current.currentTime>=(given?35:30)){finish();return;}if(current.currentTime>seen+.2){seen=current.currentTime;watch(15000);}};
    const go=()=>{if(media!==current)return;try{if(from)current.currentTime=from;const play=current.play();if(play)play.catch(e=>{if(e.name!=='AbortError')fail();});}catch(e){fail();}};
    watch(wait+20000);
    if(wait)setTimeout(go,wait);else go();
  };
  adhanVolume(true); quiet({hold: 660});   // the broadcast gives it the sound and the place, and is back after its dua
  if(cur.key!=='Test')adhanOn(key);
  start(video || audio || given,!!(video || given),0,3);
}
// the adhan at the household's level (20 of 100 unless the phone page says otherwise), the TV's own volume after
function adhanVolume(on){
  try{ fetch(TV('/api/adhanvolume'), {method:'POST', body: JSON.stringify({on})}).catch(()=>{}); }catch(e){}
}
// the Quran channel's window is the app's own player, which no sound here stops: it is asked to wait (hold: seconds at
// most, 0 when over) for the adhan with its dua and Surat al-Kahf, and to be lower (duck: ms) for a chime. It comes back
// by itself.
function quiet(o){
  try{ fetch(TV('/api/quiet'), {method:'POST', body: JSON.stringify(o)}).catch(()=>{}); }catch(e){}
}
const quietForDua = () => quiet({hold: Math.max(0, Math.ceil((DUA_UNTIL - Date.now()) / 1000))});
// short sounds made here (no files): a soft chime, and a referee's whistle for kick-off
let ACTX = null;
function actx(){ try{ ACTX = ACTX || new (window.AudioContext || window.webkitAudioContext)(); if(ACTX.state === 'suspended') ACTX.resume(); }catch(e){} quiet({duck: 3500}); return ACTX; }
function chime(){
  const A = actx(); if(!A) return;
  [[880, 0], [1318.5, .38], [1760, .76]].forEach(([f, at]) => {
    const o = A.createOscillator(), g = A.createGain(), t = A.currentTime + .05 + at;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.28, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + 1.4);
    o.connect(g); g.connect(A.destination); o.start(t); o.stop(t + 1.5);
  });
}
function softChime(){
  const A = actx(); if(!A) return;
  [[784, 0], [1046.5, .22]].forEach(([f, at]) => {
    const o = A.createOscillator(), g = A.createGain(), t = A.currentTime + .05 + at;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .9);
    o.connect(g); g.connect(A.destination); o.start(t); o.stop(t + 1);
  });
}
// tasks and reminders at their time (every person's, the sound is for the house); off on the phone page
let CHIMED = (()=>{ try{ return JSON.parse(localStorage.getItem('chimed') || '{}'); }catch(e){ return {}; } })();
function taskMoments(){
  if(DISP().taskSound === false) return;
  const now = Date.now(), p = riyadhParts(), mins = p.h*60 + p.mi, wd = new Date(Date.UTC(p.y, p.mo-1, p.d)).getUTCDay();
  let ring = false;
  (CTRL.tasks || []).forEach(t => {
    if(t.done || !t.due) return;
    const due = new Date(t.due).getTime(), k = 't' + (t.id || t.text) + t.due;
    if(now >= due && now - due < 90000 && !CHIMED[k]){ CHIMED[k] = now; ring = true; }
  });
  (CTRL.reminders || []).forEach(r => {
    const [h, mi] = String(r.time || '0:0').split(':').map(Number), k = 'r' + (r.id || r.text) + todayKey();
    if((r.days || []).includes(wd) && mins === h*60 + mi && r.doneOn !== todayKey() && !CHIMED[k]){ CHIMED[k] = now; ring = true; }
  });
  for(const k in CHIMED) if(now - CHIMED[k] > 3*86400000) delete CHIMED[k];
  try{ localStorage.setItem('chimed', JSON.stringify(CHIMED)); }catch(e){}
  if(ring) softChime();
}
function whistle(){
  if(DISP().whistle === '1') return whistle1();
  const A = actx(); if(!A) return;
  // a pea whistle: the tone with its trill, and the breath through it
  const noise = A.createBuffer(1, A.sampleRate * 2.6, A.sampleRate), d = noise.getChannelData(0);
  for(let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  [[0, .32], [.48, .32], [.96, 1.2]].forEach(([at, dur]) => {
    const t = A.currentTime + .05 + at;
    const o = A.createOscillator(), g = A.createGain(), lfo = A.createOscillator(), lg = A.createGain();
    o.type = 'sine'; o.frequency.value = 3050; lfo.frequency.value = 40; lg.gain.value = 300;
    lfo.connect(lg); lg.connect(o.frequency);
    const n = A.createBufferSource(), bp = A.createBiquadFilter(), ng = A.createGain();
    n.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 3100; bp.Q.value = 6;
    n.connect(bp); bp.connect(ng); ng.connect(g); o.connect(g); g.connect(A.destination);
    ng.gain.value = .9;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .025); g.gain.setValueAtTime(.3, t + dur - .06); g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t); lfo.start(t); n.start(t, at); o.stop(t + dur + .05); lfo.stop(t + dur + .05); n.stop(t + dur + .05);
  });
}
function whistle1(){
  const A = actx(); if(!A) return;
  [[0, .32], [.48, .32], [.96, 1.2]].forEach(([at, d]) => {
    const o = A.createOscillator(), g = A.createGain(), lfo = A.createOscillator(), lg = A.createGain(), t = A.currentTime + .05 + at;
    o.type = 'sine'; o.frequency.value = 3050; lfo.frequency.value = 34; lg.gain.value = 220;   // the pea's trill
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .025); g.gain.setValueAtTime(.3, t + d - .06); g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(g); g.connect(A.destination); o.start(t); lfo.start(t); o.stop(t + d + .05); lfo.stop(t + d + .05);
  });
}
// the live Makkah stream by itself for the Friday prayer and for Taraweeh in Ramadan (Makkah's own times),
// switched off again at the end unless it was already on; only when turned on from the phone page (it was on by
// default, and the household found the stream playing «without being asked»)
// The app lays its player over the page, in the cards' place (QuranWindow), whoever started it. The launcher's own page
// has no player.
const LIVE = () => !!CTRL.quran && _Q.get('home') !== '1';
let HARAM_NOW = null;   // the prayer it is on for, and until when
function haramLive(on, mins){   // mins: it ends by then, even if no page is open to end it
  if(on) kahfStop();
  return fetch(TV('/api/autoquran'), {method: 'POST', body: JSON.stringify({on, until: Date.now() + (mins || 180) * 60000})}).then(loadControl).catch(() => {});
}
function autoQuran(){
  // the launcher's own page has no player to show it in: the screensaver starts it when it is up
  if(_Q.get('home') === '1' || DISP().autoQuran !== true || ADHAN_ACTIVE || Date.now() < DUA_UNTIL) return;
  let w = null;
  try{
    const mk = computePrayers(21.4225, 39.8262), m = s => hm2m(s, null), p = riyadhParts(), now = p.h*60 + p.mi;
    if(weekdayOf(new Date()) === 'Fri' && m(mk.Dhuhr) != null) w = {k: todayKey() + ':fri', name: 'خطبة الجمعة وصلاتها', from: m(mk.Dhuhr) - 15, to: m(mk.Dhuhr) + 50};
    else if(hijriMonthNow() === 9 && m(mk.Isha) != null) w = {k: todayKey() + ':tar', name: 'صلاة التراويح', from: m(mk.Isha) - 5, to: m(mk.Isha) + 150};
    if(w && !(now >= w.from && now < w.to)) w = null;
  }catch(e){ return; }
  HARAM_NOW = w; renderLive();
  let st = {};
  try{ st = JSON.parse(localStorage.getItem('autoQ') || '{}'); }catch(e){}
  if(w && st.k !== w.k){
    st = {k: w.k, mine: !CTRL.quran};
    if(!CTRL.quran) haramLive(true, w.to - (riyadhParts().h*60 + riyadhParts().mi));
  }else if(w && !CTRL.quran) st.mine = false;   // closed by hand: what is turned on after that is the household's
  else if(!w && st.mine){ haramLive(false); st.mine = false; }
  try{ localStorage.setItem('autoQ', JSON.stringify(st)); }catch(e){}
}

const liveTitle = () => HARAM_NOW ? HARAM_NOW.name : 'القرآن الكريم';
// the page moves a little now and then (no text burns into the panel): the app's window moves with it, as shares of the
// width; it is as high as the card, and writes the broadcast's title over its picture
const tellShift = () => { if(LIVE() || CTRL.clipUp) quiet({shift: SHIFT_SEQ[shiftTick].map(v => +(v / innerWidth).toFixed(5)), title: liveTitle(),
  high: Math.round(document.querySelector('.lt').getBoundingClientRect().height * 1920 / innerWidth)}); };
// what is under the app's window while it shows the broadcast (its title, in the same place) or a clip (its words)
function renderLive(){
  const el = document.getElementById('live-tv'), live = LIVE(), on = live || (!!CTRL.clipUp && _Q.get('home') !== '1');
  if(live && !el.classList.contains('on')){ kahfStop(); if(Date.now() < DUA_UNTIL) quietForDua(); }   // just turned on
  if(!on) el.__t = ''; else if(el.__t !== liveTitle()){ el.__t = liveTitle(); tellShift(); }
  document.documentElement.classList.toggle('qcard', on);   // a message steps to its side
  el.classList.toggle('on', on); el.classList.toggle('pic', !!CTRL.clipUp); el.classList.toggle('full', !CTRL.clipUp);
  if(!on) return;
  if(CTRL.clipUp){ setHTML(el, '<div class="v"></div><div class="bt"><div><div class="big">مقطع فيديو</div><div class="l">زر OK يغلقه</div></div><div><div class="l">من</div><div class="n48">YouTube</div></div></div>'); return; }
  setHTML(el, `<div class="v"><div>يفتح البث…</div><div class="l">زر OK يغلقه</div></div><div class="over">${liveTitle()}</div>`);
}

function hijriMonthNow(){
  try{
    return +IDF('en-u-ca-islamic-umalqura',{timeZone:CONFIG.timezone,month:'numeric'})
      .format(new Date()).replace(/[^0-9]/g,'');
  }catch(e){ return 0; }
}
// ---------- occasions: Ramadan, the two Eids (Umm al-Qura), National Day and Founding Day ----------
// One at a time in the centre panel, the next one every 15 seconds, nearest first. Days only; the day before,
// a live countdown to midnight and the greeting; on the day itself, the greeting.
// The Hijri ones are the official calendar's list (assets/shared/umq-occasions.json, from ummulqura.org.sa), as
// named and greeted here; on the day itself the card tells what the day is and its virtue (umqOccasionToday).
const UMQ_OCC = __UMQ_OCC__;
const UMQ_SHOW = {
  'hijri-new-year': {name:'العام الهجري',  greet:'كل عام وأنتم بخير',          ic:'fitr'},
  'ashura':         {name:'يوم عاشوراء',   greet:'صيام يوم عاشوراء',            ic:'fitr'},
  'ramadan-start':  {name:'رمضان',         greet:'رمضان مبارك',                 ic:'ramadan'},
  'eid-al-fitr':    {name:'عيد الفطر',     greet:'عيد فطر مبارك',               ic:'fitr'},
  'tarwiyah':       {name:'يوم التروية',   greet:'يوم التروية',                 ic:'adha'},
  'arafah':         {name:'يوم عرفة',      greet:'صيام يوم عرفة',               ic:'adha'},
  'eid-al-adha':    {name:'عيد الأضحى',    greet:'عيد أضحى مبارك',              ic:'adha'},
  'tashreeq-day-1': {name:'أيام التشريق',  greet:'أيام أكل وشرب وذكر لله',      ic:'adha'},
};
const OCCASIONS = [
  ...UMQ_OCC.filter(x => UMQ_SHOW[x.id]).map(x => Object.assign({hijri: [x.month, x.day], year: 'hijri', umq: x}, UMQ_SHOW[x.id])),
  {name:'اليوم الوطني', greg:[9,23],   greet:'دام عزك يا وطن',    year:'national', ic:'national'},
  {name:'يوم التأسيس',  greg:[2,22],   greet:'يوم بدينا',          year:'founding', ic:'founding'},
];
// an icon for every occasion, in colour
const OCC_SVG = {
  ramadan:'<path d="M14.5 3.2a8.6 8.6 0 1 0 6.3 14.6A7.2 7.2 0 0 1 14.5 3.2z" fill="#F3C969"/><path d="M18 2.5v2.3" stroke="#E7D3A0" stroke-width="1.1"/><path d="M16.6 4.8h2.8l.6 1.3v3.6l-.6 1.1h-2.8l-.6-1.1V6.1z" fill="#E6A64B"/><path d="M17.4 6.5h1.2v2.6h-1.2z" fill="#FFF3C8"/>',
  fitr:'<path d="M13.5 3a9 9 0 1 0 7.5 13.9A7.4 7.4 0 0 1 13.5 3z" fill="#F3C969"/><path d="M17.6 5.2l.8 1.7 1.9.3-1.4 1.3.3 1.9-1.6-.9-1.7.9.3-1.9-1.4-1.3 1.9-.3z" fill="#FFF0BE"/>',
  adha:'<path d="M5 8.5 12 5l7 3.5v10L12 22l-7-3.5z" fill="#2A2622" stroke="#DCB86F" stroke-width="1.1" stroke-linejoin="round"/><path d="M5 11.3 12 14.6l7-3.3" fill="none" stroke="#E8C46F" stroke-width="1.6"/><path d="M12 14.6V22" stroke="#6B5A3A" stroke-width=".9"/><path d="M14.6 16.8l1.9-.9v3l-1.9.9z" fill="#C79B46"/>',
  national:'<path d="M4.5 3v18.5" stroke="#D8D8D8" stroke-width="1.5" stroke-linecap="round"/><path d="M5.3 4h14.4v10.2H5.3z" fill="#1E9E5A"/><path d="M8 7.2c1.2-.6 2.2.6 3.3 0s2.2.6 3.3 0 1.9.4 2.6.2" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round"/><path d="M8 11.4h8.4M15.6 10.7l1.2.7-1.2.7" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round"/>',
  founding:'<path d="M12.3 21.5c.4-4 .3-8.1-.4-11.4" stroke="#B88A4E" stroke-width="1.7" stroke-linecap="round" fill="none"/><path d="M12 10C9.8 7 6.6 6.6 3.8 8.4c3-.2 5.5.6 8.2 1.6zM12 10c1.8-3.3 5-4.6 8.2-3.4-3 .4-5.3 1.7-8.2 3.4zM12 10c-.6-3.4-2.7-5.9-6-6.6 2.3 1.6 3.8 3.8 6 6.6zM12 10c1.4-2.8 1.7-5.4.6-7.6-.1 2.6-.4 4.8-.6 7.6zM12 10c2.6-.6 5.4.3 7.2 2.7-2.6-1.3-4.8-1.9-7.2-2.7z" fill="#57B97E"/><path d="M8 21.5h8.6" stroke="#DCB86F" stroke-width="1.4" stroke-linecap="round"/>',
  school:'<rect x="5" y="7.5" width="14" height="13" rx="3.2" fill="#3F7FD0"/><path d="M9 7.5V6a3 3 0 0 1 6 0v1.5" fill="none" stroke="#9DC3F0" stroke-width="1.6"/><rect x="8" y="12" width="8" height="5" rx="1.2" fill="#9DC3F0"/><path d="M8 14.2h8" stroke="#3F7FD0" stroke-width="1"/>',
  birthday:'<rect x="4.5" y="12" width="15" height="8.5" rx="1.8" fill="#E98AA8"/><path d="M4.5 15.2c1.3 1 2.5 1 3.8 0s2.5-1 3.7 0 2.5 1 3.7 0 2.5-1 3.8 0" fill="none" stroke="#FFE1EA" stroke-width="1.2"/><rect x="11.2" y="7.5" width="1.6" height="4.5" rx=".6" fill="#9DC3F0"/><path d="M12 3.2c1.4 1.6 1.4 2.9 0 3.6-1.4-.7-1.4-2 0-3.6z" fill="#F3C969"/>',
  anniv:'<circle cx="9" cy="14" r="5.2" fill="none" stroke="#F3C969" stroke-width="1.8"/><circle cx="15" cy="14" r="5.2" fill="none" stroke="#E7E1D4" stroke-width="1.8"/><path d="M13.6 4.6l1.4-1.6 1.4 1.6-1.4 1.6z" fill="#BFE6F5"/>',
  travel:'<path d="M21 4.2c-.8-.8-2.3-.5-3.3.5l-3.3 3.3-8.6-2.4-1.6 1.6 7 4-3.5 3.5-2.4-.4-1.2 1.2 3.1 1.8 1.8 3.1 1.2-1.2-.4-2.4 3.5-3.5 4 7 1.6-1.6-2.4-8.6 3.3-3.3c1-1 1.3-2.5.5-3.3z" fill="#9DC3F0"/>',
  appt:'<rect x="4" y="5.5" width="16" height="15" rx="2.2" fill="none" stroke="#DCB86F" stroke-width="1.6"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" stroke="#DCB86F" stroke-width="1.6" stroke-linecap="round"/><rect x="13.4" y="13" width="3.6" height="3.6" rx=".7" fill="#EE8B70"/>',
  grad:'<path d="M12 4 2 9l10 5 10-5z" fill="#2F3A52" stroke="#DCB86F" stroke-width="1"/><path d="M6.5 11.3v4.5c3.3 2.4 7.7 2.4 11 0v-4.5L12 14z" fill="#3D4A66"/><path d="M20 9.5v5.5" stroke="#F3C969" stroke-width="1.3"/><circle cx="20" cy="15.6" r="1" fill="#F3C969"/>',
  baby:'<circle cx="12" cy="11" r="6.5" fill="#F6D7B0"/><path d="M8.6 5.4c1.3-1.4 3.3-1.6 4.6-.3" fill="none" stroke="#B88A4E" stroke-width="1.2" stroke-linecap="round"/><circle cx="9.8" cy="10.8" r=".9" fill="#5A4636"/><circle cx="14.2" cy="10.8" r=".9" fill="#5A4636"/><path d="M10.4 13.6c1 .8 2.2.8 3.2 0" fill="none" stroke="#C9725E" stroke-width="1" stroke-linecap="round"/><path d="M8.5 19.5h7" stroke="#9DC3F0" stroke-width="2.2" stroke-linecap="round"/>',
  wedding:'<path d="M12 20.5s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 8a4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z" fill="#E98AA8"/><path d="M18.5 3.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="#FFF0BE"/>',
  health:'<rect x="4" y="4" width="16" height="16" rx="4" fill="#EAF2F4"/><path d="M12 8v8M8 12h8" stroke="#E2574C" stroke-width="2.6" stroke-linecap="round"/>',
  salary:'<rect x="2.5" y="6" width="19" height="12" rx="2" fill="#2F8F62"/><rect x="4.4" y="7.9" width="15.2" height="8.2" rx="1" fill="none" stroke="#BFE8CF" stroke-width=".9"/><circle cx="12" cy="12" r="2.7" fill="#BFE8CF"/>',
  home:'<path d="M3.5 11.5 12 4l8.5 7.5" fill="none" stroke="#DCB86F" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 10v10h12V10" fill="#3A4A3F"/><rect x="10.2" y="14" width="3.6" height="6" fill="#DCB86F"/>',
  other:'<path d="M12 3l2.4 5.6 6.1.5-4.6 4 1.4 6-5.3-3.2-5.3 3.2 1.4-6-4.6-4 6.1-.5z" fill="#F3C969"/>',
};
// the phone page's family kinds (their emoji) to the icons
const FAM_IC = {'🎂':'birthday','💍':'anniv','✈️':'travel','📅':'appt','🎓':'grad','👶':'baby','💒':'wedding','🏥':'health','🏠':'home','🎉':'other'};
// Founding Day's official logo (foundingday.sa) and the Kingdom's emblem, inside the page (assets/logos)
const occIcon = k => k === 'founding' ? '<img src="__LOGO_FOUNDING__" alt="">'
  : k === 'national' ? '<img src="__LOGO_NATIONAL__" alt="">'
  : `<svg viewBox="0 0 24 24">${OCC_SVG[k] || OCC_SVG.other}</svg>`;
const OCC_SLIDE_MS = 15000;
let OCC_CACHE = {day:'', list:[]};
function salaryDate(y,m,holidays=[]){
  const d=new Date(Date.UTC(y,m,27));
  if(d.getUTCDay()===5)d.setUTCDate(26);
  if(d.getUTCDay()===6)d.setUTCDate(28);
  const base=d.getTime();
  const blocked=t=>{const w=new Date(t).getUTCDay();return w===5||w===6||holidays.some(h=>h.from&&h.to&&t>=Date.parse(h.from+'T00:00:00Z')&&t<=Date.parse(h.to+'T00:00:00Z'));};
  if(!blocked(base))return base;
  for(let i=1;i<=366;i++){const before=base-i*86400000,after=base+i*86400000;if(!blocked(before))return before;if(!blocked(after))return after;}
  return base;
}
function occasionDates(){
  const dayKey = IDF('en-CA',{timeZone:CONFIG.timezone}).format(new Date());
  const salaryOverride=DISP().salaryDate||'',salaryHolidays=DISP().salaryHolidays||[],salaryKey=JSON.stringify(salaryHolidays);
  if(OCC_CACHE.day === dayKey && OCC_CACHE.salaryOverride===salaryOverride && OCC_CACHE.salaryKey===salaryKey) return OCC_CACHE.list;
  const today = riyadhParts(), t0 = Date.UTC(today.y, today.mo-1, today.d);
  const hf = IDF('en-u-ca-islamic-umalqura',{timeZone:CONFIG.timezone,day:'numeric',month:'numeric',year:'numeric'});
  const found = {};
  for(let i = 0; i < 400; i++){       // the next date of each Hijri occasion, today included
    const d = new Date(Date.now() + i*86400000);
    const hp = hf.formatToParts(d).reduce((a,p)=>(a[p.type]=p.value,a),{});
    const hm = +String(hp.month).replace(/[^0-9]/g,''), hd = +String(hp.day).replace(/[^0-9]/g,'');
    OCCASIONS.forEach((o, k) => {
      if(o.hijri && found[k] === undefined && o.hijri[0] === hm && o.hijri[1] === hd){
        const p = riyadhParts(d);
        found[k] = {t: Date.UTC(p.y, p.mo-1, p.d), hy: +String(hp.year).replace(/[^0-9]/g,'')};
      }
    });
  }
  const list = OCCASIONS.map((o, k) => {
    let t, label, sub;
    if(o.hijri){
      if(!found[k]) return null;
      t = found[k].t; label = o.name + ' ' + ar(found[k].hy); sub = found[k].hy + ' هـ';
    }else{
      let y = today.y;
      t = Date.UTC(y, o.greg[0]-1, o.greg[1]);
      if(t < t0){ y++; t = Date.UTC(y, o.greg[0]-1, o.greg[1]); }
      label = o.year === 'national' ? o.name + ' ' + ar(y - 1930) : o.name; sub = y + ' م';
    }
    return {o, t, label, sub, ic: o.ic, days: Math.round((t - t0) / 86400000)};
  }).filter(Boolean);
  // the next (or current) school holiday, from assets/shared/school-holidays.json
  const ymd = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m-1, d); };
  const hol = SCHOOL.holidays.map(h => ({h, from: ymd(h.from), to: ymd(h.to)})).find(x => x.to >= t0);
  if(hol){
    const len = Math.round((hol.to - hol.from) / 86400000) + 1;   // both ends included
    const lenWord = (len === 2 ? 'يومان' : len >= 3 && len <= 10 ? ar(len) + ' أيام' : ar(len) + ' يوماً').replace(' ', '\u00a0');
    list.push({o: {name: hol.h.name, greet: 'إجازة سعيدة'}, sub: 'مدتها ' + lenWord, school: hol, t: hol.from, ic: 'school',
      label: 'الإجازة القادمة · ' + hol.h.name + ' (' + lenWord + ')', days: Math.max(0, Math.round((hol.from - t0) / 86400000))});
  }
  let pay=salaryDate(today.y,today.mo-1,salaryHolidays);
  const override=/^\d{4}-\d{2}-\d{2}$/.test(salaryOverride)?Date.parse(salaryOverride+'T00:00:00Z'):NaN;
  if(Number.isFinite(override) && override>=t0)pay=override;
  else if(pay<t0)pay=salaryDate(today.y,today.mo,salaryHolidays);
  list.push({o:{name:'نزول الرواتب',greet:'موعد صرف الرواتب اليوم'},t:pay,label:'نزول الرواتب',sub:'راتب '+IDF(GREG,{timeZone:'UTC',month:'long'}).format(new Date(pay)),ic:'salary',days:Math.round((pay-t0)/86400000)});
  list.sort((a, b) => a.t - b.t);
  OCC_CACHE = {day: dayKey, list, salaryOverride, salaryKey};
  return list;
}
const SCHOOL = __SCHOOL__;   // assets/shared/school-holidays.json
const hijriDate = t => IDF('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'})
  .format(new Date(t + 12*3600000)).replace(/\s*هـ\s*$/, '') + ' هـ';
const gregDay = t => IDF(GREG, {timeZone: 'UTC', weekday: 'long'}).format(new Date(t + 12*3600000));
const gregDate = t => IDF(GREG, {timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(t + 12*3600000)).replace('،', '');
// what is left to a day: 9 أيام, 48 يومًا
function daysLeft(n){
  const r = n % 100;
  return n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n + (r >= 3 && r <= 10 ? ' أيام' : r > 10 ? ' يومًا' : ' يوم');
}
// One occasion in its panel, across: its picture, its name with its year under it, and what is left, the number over the
// word; under them the day, the Hijri date and the Gregorian. In the panel's title the age, for a birthday or an anniversary,
// and on the day its greeting. From the day before, a live countdown.
const ageBox = ord => esc(ord || '').replace(/\d+/, n => bx(n));
function renderOccasion(x, panel){
  const put = (k, html) => setHTML(panel.querySelector(k), html), [name, left, dates] = ['.m', '.n48', '.occ .l'];
  put('.oc-ic', occIcon(x.ic));
  put(name, x.sub ? `${esc(x.o.name)} <small>${esc(x.sub)}</small>` : esc(x.label));
  const target = x.school && x.days <= 0 ? x.school.to + 86400000 : x.t, at = target - 3*3600000, ms = at - Date.now();
  put(dates, `<span><b>${esc(gregDay(target))}</b></span>` + [hijriDate(target), gregDate(target) + ' م'].map(d => `<span>${esc(d).replace(/^(.*?)(?= \S+ \S+$)/, '<b>$1</b>')}</span>`).join(''));
  put('.e', ms <= 0 && x.o.greet ? `<b class="gr">${esc(x.o.greet)}</b>` : ageBox(x.ord));
  put(left, ms <= 0 ? 'اليوم' : ms <= 86400000 ? cdn(at, 'حان الموعد') : daysLeft(Math.ceil(ms / 86400000)).replace(/ (.+)/, ' <small>$1</small>'));
  panel.querySelector('.occ').classList.remove('ram');
  fitName(panel.querySelector('.e'), 14); fitName(panel.querySelector(name), 19, true);
  panel.querySelectorAll('.occ .l b').forEach(b => fitName(b, 16));   // «28 جمادى الآخرة»
}

let FAM_CACHE = {key:'', list:[]}, FAM_K = -1;
function familyList(evenForGuests){
  if(GUEST() && !evenForGuests) return [];
  const key = todayKey() + JSON.stringify(CTRL.family || []);
  if(FAM_CACHE.key !== key){ const p = riyadhParts(); FAM_CACHE = {key, list: familyOccasions(Date.UTC(p.y, p.mo-1, p.d)).sort((a, b) => a.t - b.t)}; }
  return FAM_CACHE.list;
}
function tickFamily(){
  const list = familyList(true), panel = document.getElementById('p-fam');
  // guests: the panel keeps its place, empty, so the screen keeps its layout
  panel.style.visibility = GUEST() ? 'hidden' : '';
  document.querySelector('.bottom').classList.toggle('nofam', !list.length);
  if(!list.length || GUEST()){ FAM_K = -1; return; }
  const k = Math.floor((Date.now() + OCC_SLIDE_MS / 2) / OCC_SLIDE_MS) % list.length;
  if(k !== FAM_K && FAM_K !== -1 && list.length > 1) crossfade(panel.querySelector('.occ'), () => renderOccasion(list[k], panel), panel.querySelector('.e'));
  else renderOccasion(list[k], panel);
  FAM_K = k;
}

function tickRamadan(){
  const slides = occasionDates(), panel = document.getElementById('p-occ');
  const fasting = hijriMonthNow() === 9 && PRAYERS.length ? 1 : 0, n = slides.length + fasting;
  if(!n) return;
  const k = Math.floor(Date.now() / OCC_SLIDE_MS) % n;
  const turned = tickRamadan.k !== undefined && tickRamadan.k !== k && n > 1;
  tickRamadan.k = k;
  const draw = () => fasting && k === 0 ? ramadanDay(panel) : renderOccasion(slides[k - fasting], panel);
  if(turned) crossfade(panel.querySelector('.occ'), draw, panel.querySelector('.e')); else draw();
}
// in Ramadan, one of the slides: the iftar or the imsak, its time, what is left to it, and how much of the fast is over
function ramadanDay(panel){
  const rp = riyadhParts(), mins = rp.h*60 + rp.mi + rp.s/60, of = k => atMin(PRAYERS.find(p => p.key === k));
  const fajr = of('Fajr'), maghrib = of('Maghrib'), day = mins >= fajr && mins < maghrib;
  const at = day ? maghrib : mins < fajr ? fajr : fajr + 1440, put = (k, html) => setHTML(panel.querySelector(k), html);
  panel.querySelector('.occ').classList.add('ram');
  put('.oc-ic', occIcon('ramadan')); put('.e', '');
  put('.m', day ? 'الإفطار' : 'الإمساك');
  put('.n48', fmt12(Math.floor(at % 1440 / 60), at % 60));
  put('.occ .l', `<span>بعد <b>${leftTo(at - mins)}</b></span>`
    + (day ? `<span>مضى من الصيام <b>${Math.floor((mins - fajr) / (maghrib - fajr) * 100)}%</b></span>` : ''));
}

const TEAM_AR = __TEAMS_AR__;   // assets/shared/teams-ar.json
// match "Al-Adalah", "Al Adalah", "Al-Adalah FC" and "AL ADALAH" to the same entry
const teamKey = s => String(s).toLowerCase().replace(/\b(fc|sc|cf|afc|club|saudi club)\b/g,'')
  .replace(/[^a-z0-9]+/g,' ').trim().replace(/^al /,'al');
const TEAM_KEYS = {};
for(const [en, arName] of Object.entries(TEAM_AR)) TEAM_KEYS[teamKey(en)] = arName;
let MATCHES = {};   // team id -> next event
let RESULTS = {};   // team id -> recent events
let NEXT_LIST = {};   // team id -> upcoming events

// ---------- team names in Arabic ----------
// 1) built-in table, 2) the Arabic label on Wikidata (cached on the device), 3) transliteration meanwhile
const AR_NAMES = (()=>{ try{ return JSON.parse(localStorage.getItem('arNames') || '{}'); }catch(e){ return {}; } })();
const AR_PENDING = new Set();
const AR_KIND = {team:/football|soccer|club|team|منتخب|نادي/i, show:/television|series|sitcom|anime|miniseries|show|مسلسل/i};
const hasArabic = s => /[؀-ۿ]/.test(s);

const TL_WORDS = {the:'ذا',of:'أوف',and:'آند',a:'إيه',in:'إن',on:'أون',to:'تو',us:'أس',fc:'',cf:'',sc:'',afc:'',
  united:'يونايتد',city:'سيتي',real:'ريال',club:'كلوب',sporting:'سبورتنغ',saint:'سانت',st:'سانت'};
const TL_LETTERS = {a:'إيه',b:'بي',c:'سي',d:'دي',e:'إي',f:'إف',g:'جي',h:'إتش',i:'آي',j:'جيه',k:'كيه',l:'إل',m:'إم',
  n:'إن',o:'أو',p:'بي',q:'كيو',r:'آر',s:'إس',t:'تي',u:'يو',v:'في',w:'دبليو',x:'إكس',y:'واي',z:'زد'};
function translit(en){
  const map = {sh:'ش',kh:'خ',th:'ث',dh:'ذ',gh:'غ',ch:'تش',ph:'ف',ck:'ك',qu:'كو',ou:'و',oo:'و',ee:'ي',
    a:'ا',b:'ب',c:'ك',d:'د',e:'ي',f:'ف',g:'ج',h:'ه',i:'ي',j:'ج',k:'ك',l:'ل',m:'م',n:'ن',o:'و',p:'ب',
    q:'ق',r:'ر',s:'س',t:'ت',u:'و',v:'ف',w:'و',x:'كس',y:'ي',z:'ز'};
  const start = {a:'أ',e:'إ',i:'إ',o:'أو',u:'أ'};
  const word = w => {
    if(hasArabic(w) || !/[A-Za-z0-9]/.test(w)) return w;
    const lw = w.toLowerCase();
    if(TL_WORDS[lw] !== undefined) return TL_WORDS[lw];
    if(/^[A-Z]{2,4}$/.test(w)) return lw.split('').map(c=>TL_LETTERS[c]).join(' ');   // CP, PSG
    if(/^al-/.test(lw)) return 'ال' + word(w.slice(3));
    let out = '', x = lw.replace(/(.)\1/g,'$1');
    for(let i = 0; i < x.length;){
      const two = i+1 < x.length ? map[x.slice(i,i+2)] : undefined;
      if(i === 0 && start[x[0]] && !two){ out += start[x[0]]; i++; continue; }
      if(two){ out += two; i += 2; continue; }
      const ch = x[i];
      if(ch === 'e' && i > 0){ i++; continue; }                         // short or silent e
      if(ch === 'c' && /[eiy]/.test(x[i+1] || '')){ out += 'س'; i++; continue; }
      out += /[0-9]/.test(ch) ? ar(ch) : (map[ch] || '');
      i++;
    }
    return out;
  };
  return String(en).replace(/&/g,' و ').replace(/\bAl (?=[A-Z])/g,'Al-')
    .split(/(\s+)/).map(word).join('').replace(/\s{2,}/g,' ').trim();
}

async function wikidataArabic(en, kind){
  const api = 'https://www.wikidata.org/w/api.php?format=json&origin=*';
  const r = await fetchT(`${api}&action=wbsearchentities&type=item&limit=7&language=en&search=${encodeURIComponent(en)}`, 10000);
  const hits = ((await r.json()).search || []).filter(h => AR_KIND[kind].test(h.description || ''));
  if(!hits.length) return '';
  const r2 = await fetchT(`${api}&action=wbgetentities&props=labels&languages=ar&ids=${hits.slice(0,3).map(h=>h.id).join('|')}`, 10000);
  const ents = (await r2.json()).entities || {};
  for(const h of hits.slice(0,3)){
    const l = ents[h.id] && ents[h.id].labels && ents[h.id].labels.ar;
    if(l && l.value) return l.value.replace(/\s*\([^)]*\)\s*/g,' ').replace(/^(نادي|فريق)\s+/,'').trim();
  }
  return '';
}

let arQueue = Promise.resolve();
function arName(en, kind){
  en = String(en || '').trim();
  if(!en || hasArabic(en)) return en;
  if(kind === 'team'){
    const k = TEAM_KEYS[teamKey(en)];
    if(k) return k;
  }
  const key = kind + ':' + en;
  if(AR_NAMES[key] !== undefined) return AR_NAMES[key] || translit(en);
  if(!AR_PENDING.has(key)){
    AR_PENDING.add(key);
    arQueue = arQueue.then(async ()=>{            // one lookup at a time
      try{
        AR_NAMES[key] = await wikidataArabic(en, kind);   // '' = Wikidata has none: keep the transliteration
        try{ localStorage.setItem('arNames', JSON.stringify(AR_NAMES)); }catch(e){}
        if(AR_NAMES[key]){ renderMatches(); renderPanel(); }
      }catch(e){}                                    // offline: try again next time
      AR_PENDING.delete(key);
    });
  }
  return translit(en);
}
function teamAr(s, id){
  // Provider identity wins over punctuation-normalized names and cached translations.
  if(String(id) === '136021') return 'الفيصلي السعودي';
  if(String(id) === '139529') return 'الفيصلي الأردني';
  return arName(s, 'team');
}

async function fetchNext(id){
  const r = await fetch(`https://www.thesportsdb.com/api/v1/json/${CONFIG.sportsKey}/eventsnext.php?id=${id}`,{cache:'no-store'});
  if(!r.ok) throw 0;
  const j = await r.json();
  if(j?.events) NEXT_LIST[id] = j.events;
  return (j?.events || [])[0] || null;
}
function toDate(ev){
  const s = ev.strTimestamp || `${ev.dateEvent}T${ev.strTime || '00:00:00'}`;
  return new Date(s.endsWith('Z') ? s : s+'Z');
}

// one slot per picked team: a result from the last 24h, else a fixture this week, else hidden
// A game is over once its status says so, or 2.5 h after kick-off; its score stays up for a day after that.
const FINAL = ['FT','AET','PEN','MATCH FINISHED'];
function finishedRecently(ev, now){
  if(!ev || ev.intHomeScore == null || ev.intAwayScore == null) return false;
  const k = toDate(ev).getTime(), end = k + 2.5*3600000;
  const over = FINAL.includes((ev.strStatus || '').toUpperCase()) ? now >= k : now >= end;
  return over && now - end < 86400000;
}
// Keep a score seen at the final whistle: the free API's "last games" list can lag, and "next game"
// moves on to the following fixture right away. Saved, so a restart within the day still shows it.
const KEPT = (()=>{ try{ return JSON.parse(localStorage.getItem('keptResults') || '{}'); }catch(e){ return {}; } })();
function keepResult(id, ev){
  if(!finishedRecently(ev, Date.now())) return;
  KEPT[id] = [ev, ...(KEPT[id] || []).filter(x => x.idEvent !== ev.idEvent && finishedRecently(x, Date.now()))];
  try{ localStorage.setItem('keptResults', JSON.stringify(KEPT)); }catch(e){}
}
function resultsFor(id){
  const seen = new Set();
  return [...(RESULTS[id] || []), ...(KEPT[id] || []), MATCHES[id]]
    .filter(ev => ev && ev.idEvent && !seen.has(ev.idEvent) && seen.add(ev.idEvent));
}

// ---------- full rounds: the free API lists only 3 games for a day, but a whole round (all its games) ----------
const SDB = () => `https://www.thesportsdb.com/api/v1/json/${CONFIG.sportsKey}`;
const ROUND_CACHE = {}, NEXT_CACHE = {};   // "league|round|season" / league -> {at, ...}
// the free API allows about 30 calls a minute for the whole home (both TVs share one address): one at a time, 4 s apart
// Two lines: today's games and live scores go first; the followed teams' month ahead and the channels wait behind.
const SDB_Q = [[], []];
let SDB_BUSY = false;
function sdbGet(path, low){
  return new Promise(res => { SDB_Q[low ? 1 : 0].push({path, res}); sdbPump(); });
}
async function sdbPump(){
  if(SDB_BUSY) return;
  SDB_BUSY = true;
  // today's games first, but the second line gets a turn after every three (it held the followed teams' lookups
  // for minutes while today's calls kept failing)
  for(let run = 0; ; ){
    const low = run >= 3 && SDB_Q[1].length > 0;
    const job = low ? SDB_Q[1].shift() : (SDB_Q[0].shift() || SDB_Q[1].shift());
    if(!job) break;
    run = low ? 0 : run + 1;
    const t0 = Date.now();
    job.res(await getJSON(`${SDB()}/${job.path}`, null));
    const wait = 4000 - (Date.now() - t0);
    if(wait > 0) await new Promise(r => setTimeout(r, wait));
  }
  SDB_BUSY = false;
}
async function roundEvents(league, round, season, maxAgeMs, low){
  const key = league + '|' + round + '|' + season, c = ROUND_CACHE[key];
  if(c && Date.now() - c.at < maxAgeMs) return c.events;
  const path = `eventsround.php?id=${league}&r=${round}&s=${encodeURIComponent(season)}`;
  const j = await sdbGet(path, low) || await sdbGet(path, low);   // one retry
  if(!j) return c ? c.events : null;                     // failed: null, not "no games"
  const events = j.events || [];
  ROUND_CACHE[key] = {at: Date.now(), events};
  return events;
}
const SDB_FAIL = {};   // a call that got no answer: not the same as "no games"
async function nextOfLeague(league, low){
  const c = NEXT_CACHE[league];
  if(c && Date.now() - c.at < 10*60000) return c.ev;
  const path = `eventsnextleague.php?id=${league}`;
  const j = await sdbGet(path, low) || await sdbGet(path, low);
  if(!j) return c ? c.ev : SDB_FAIL;
  const ev = j.events && j.events[0] || null;
  NEXT_CACHE[league] = {at: Date.now(), ev};
  return ev;
}
// a league's games between `fromMs` and `toMs`, round by round. The API's "next" game can be an old postponed
// one, so rounds that are wholly past are skipped until the upcoming ones; a past round is kept for a day.
async function leagueGames(league, fromMs, toMs, maxAgeMs, low){
  const nx = await nextOfLeague(league, low);
  if(nx === SDB_FAIL) return null;
  if(!nx) return [];
  const r = parseInt(nx.intRound, 10);
  if(!r || r > 500){   // cups name their rounds oddly: just the next game
    const t = toDate(nx).getTime();
    return t >= fromMs && t <= toMs ? [nx] : [];
  }
  const out = [];
  for(let i = -1; i < 14 && r + i > 0; i++){
    const evs = await roundEvents(league, r + i, nx.strSeason, maxAgeMs, low);
    if(evs === null) return null;   // a round that did not answer: the caller keeps what it had
    if(!evs.length) break;
    const ts = evs.map(e => toDate(e).getTime());
    if(Math.max(...ts) < fromMs){ ROUND_CACHE[league + '|' + (r + i) + '|' + nx.strSeason].at = Date.now() + 18*3600000; continue; }
    evs.forEach((e, k) => { if(ts[k] >= fromMs && ts[k] <= toMs) out.push(e); });
    if(Math.min(...ts) > toMs) break;
  }
  return out;
}
const riyadhDay = d => IDF('en-CA', {timeZone: CONFIG.timezone}).format(d);

// followed teams: every game in the next 30 days, from all their competitions (league, cups, continental)
let TEAM_FIX = [];
async function teamLeagues(){
  let cache = {};
  try{ cache = JSON.parse(localStorage.getItem('teamLeagues') || '{}'); }catch(e){}
  const named = teamNamesSaved();
  for(const id of CONFIG.teamIds){
    if(cache[id] && (named[id] || []).length) continue;
    const j = await sdbGet(`lookupteam.php?id=${id}`, true);
    const t = j && j.teams && j.teams[0];
    if(!t) continue;
    // its names too, so a game from ESPN alone is known as this team's
    saveTeamNames(id, [t.strTeam, t.strTeamShort, ...String(t.strTeamAlternate || '').split(',')]);
    cache[id] = ['idLeague','idLeague2','idLeague3','idLeague4','idLeague5','idLeague6','idLeague7']
      .map(k => t[k]).filter(x => x && /^\d+$/.test(x));
  }
  try{ localStorage.setItem('teamLeagues', JSON.stringify(cache)); }catch(e){}
  return [...new Set(CONFIG.teamIds.flatMap(id => cache[id] || []))];
}
// the followed teams' games in the screen's leagues from the match files, at once (TheSportsDB's rounds come slowly)
async function teamFromFiles(){
  const mine = new Set(CONFIG.teamIds), now = Date.now();
  const inWindow = ev => { const t = toDate(ev).getTime(); return t >= now - 86400000 && t <= now + 30*86400000; };
  const names = followedKeys(), ours = ev => mine.has(String(ev.idHomeTeam)) || mine.has(String(ev.idAwayTeam))
    || names.has(teamKey(ev.strHomeTeam)) || names.has(teamKey(ev.strAwayTeam));
  const filed = (await Promise.all(TOP_LEAGUES.map(([id]) => fixtureFile(id)))).flat()
    .filter(ev => ev && ev.idEvent && ours(ev) && inWindow(ev));
  const add = filed.filter(f => !TEAM_FIX.some(ev => ev.idEvent === f.idEvent || sameGame(ev, f)));
  if(add.length){ TEAM_FIX = [...TEAM_FIX, ...add]; buildToday(); if(CONFIG.panel === 'matches') renderPanel(); }
  return filed;
}
async function loadTeamFixtures(){
  const mine = new Set(CONFIG.teamIds), now = Date.now(), seen = new Set(), out = [];
  const leagues = await teamLeagues();   // also learns the teams' names
  const filed = await teamFromFiles();
  for(const league of leagues){
    for(const ev of (await leagueGames(league, now - 86400000, now + 30*86400000, 6*3600000, true)) || []){
      if(!ev || seen.has(ev.idEvent) || !(mine.has(String(ev.idHomeTeam)) || mine.has(String(ev.idAwayTeam)))) continue;
      const t = toDate(ev).getTime();
      if(t < now - 86400000 || t > now + 30*86400000) continue;
      seen.add(ev.idEvent); out.push(ev);
    }
  }
  filed.forEach(f => { if(!out.some(ev => ev.idEvent === f.idEvent || sameGame(ev, f))) out.push(f); });
  if(out.length) TEAM_FIX = out;
  buildToday();
}

// ---------- the phone page's settings, read from this TV (ControlServer, 127.0.0.1:8766) every 10 s ----------
let CTRL = {};
// The household's TVs share one set of data; an item marked with a TV's id is for that TV only, and the screen
// options may have this TV's own copy (display.perTv[id]) over the shared ones.
function forThisTv(o){
  const me = (o.me && o.me.id) || '', mine = x => !x || !x.tv || x.tv === me;
  ['tasks', 'reminders', 'family'].forEach(k => { if(Array.isArray(o[k])) o[k] = o[k].filter(mine); });
  if(o.display){ const own = me && o.display.perTv && o.display.perTv[me]; o.display = Object.assign({}, o.display, own || {}); delete o.display.perTv; }
  return o;
}
async function loadControl(){
  try{
    const r = await fetchT(TV('/api/public'), 4000);
    if(!r.ok) return;
    const next = forThisTv(await r.json());
    const changed = JSON.stringify(next.family || []) !== JSON.stringify(CTRL.family || []);
    const mine = o => JSON.stringify([o.tasks || [], o.reminders || []]);
    const todo = Object.keys(CTRL).length && mine(next) !== mine(CTRL);
    const nowAsk = (next.screens || {}).now, oldAsk = (CTRL.screens || {}).now;
    const guestWas = GUEST();
    CTRL = next;
    applyLowRam();   // the phone page may switch it
    const t = next.selftest;   // a test sent from the computer (SaverReceiver TEST)
    if(t && t.at && t.at !== SELFTEST_AT && Date.now() - t.at < 60000){ SELFTEST_AT = t.at; runSelfTest(t.what); }
    // «اعرض الحين» on the phone: that screen at once
    if(nowAsk && nowAsk.at && (!oldAsk || oldAsk.at !== nowAsk.at) && Date.now() - nowAsk.at < 60000){
      const k = SCREENS().findIndex(x => x.id === nowAsk.id);
      if(k >= 0 && k !== SCREEN_K % SCREENS().length){ SCREEN_K = k; SCREEN_AT = Date.now(); CARD_TURN = 0; crossfade(document.getElementById('wbody'), () => { renderWho(); renderPanel(); renderV2(); }); }
    }
    if(guestWas !== GUEST()){ CARD_TURN = 0; FAM_CACHE.key = ''; tickFamily(); crossfade(document.getElementById('wbody'), renderPanel); }
    renderWho();
    if(changed){ OCC_CACHE.day = ''; tickFamily(); }   // family occasions changed: recount
    loadSeries(false);
    renderMessage(); renderAlerts(); applySleep(); renderV2();
    renderLive();
    if(todo && ROTATES()){   // just edited on the phone: show the list now
      const k = cardSlides().findIndex(f => /^(مهامي|تذكيراتي)/.test(f().title));
      if(k >= 0){ CARD_TURN = k; renderPanel(); }
    }
  }catch(e){}   // a browser, or the app without the server: nothing to read
}
// ---- tests from the computer: each thing that waits for its moment, now ----
let SELFTEST_AT = 0, TEST_SERIES = [], LIVE_TEST = false;
function runSelfTest(what){
  const id = CONFIG.teamIds[0] || '0';
  const fake = ms => ({idEvent: 'selftest' + what, idLeague: '4668', idHomeTeam: id, strHomeTeam: 'Al-Hilal', strAwayTeam: 'Al-Nassr',
    strLeague: 'Saudi Pro League', strTimestamp: new Date(Date.now() + ms).toISOString()});
  const tryEv = (ev, back) => { TEAM_FIX = TEAM_FIX.filter(e => !/^selftest/.test(e.idEvent)).concat(ev);
    for(const k in KICK_SHOWN) if(/^selftest/.test(k)) delete KICK_SHOWN[k];
    matchMoments(); renderAlerts();
    setTimeout(() => { TEAM_FIX = TEAM_FIX.filter(e => !/^selftest/.test(e.idEvent)); matchMoments(); renderAlerts(); }, back); };
  if(what === 'whistle') whistle();
  else if(what === 'chime') chime();
  else if(what === 'soft') softChime();
  else if(what === 'kickoff') tryEv(fake(-20000), 60000);
  else if(what === 'hour') tryEv(fake(59.5 * 60000), 60000);
  else if(what === 'adhan'){
    if(!ADHAN_ACTIVE){ADHAN_DONE='';playAdhan({key:'Test',name:'تجربة الأذان'});}
  }
  else if(what === 'stop'){   // «إيقاف الاختبار»: whatever a test started, ended now
    if(ADHAN_ACTIVE && ADHAN_STOP) ADHAN_STOP();
    TEAM_FIX = TEAM_FIX.filter(e => !/^selftest/.test(e.idEvent)); matchMoments();
    TEST_SERIES = []; delete SERIES.test1; NCM = NCM && NCM.filter(a => !a.test);
    if(LIVE_TEST){ LIVE_TEST = false; haramLive(false); } renderAlerts();
  }
  else if(what === 'weather'){ const was = NCM; NCM = [{lvl: 3, text: 'غبار (اختبار)', from: 0, to: Date.now() + 6e4, test: true}]; renderAlerts(); setTimeout(() => { NCM = was; renderAlerts(); }, 6e4); }
  else if(what === 'friday'){
    if(!CTRL.quran){ LIVE_TEST = true; haramLive(true, 1); setTimeout(() => { if(LIVE_TEST){ LIVE_TEST = false; haramLive(false); } }, 45000); }   // one already on is left as it is
  }
  else if(what === 'series'){
    TEST_SERIES = [{src: 'test', id: '1'}];
    SERIES.test1 = {name: 'مسلسل تجريبي', poster: '', kind: 'مسلسل', prev: {t: Date.now() - 60000, code: 'م1 ح3'}, next: {t: Date.now() + 2*86400000, code: 'م1 ح4', dateOnly: true}};
    renderAlerts(); const k = cardSlides().findIndex(f => /مسلسلاتي/.test(f().title)); if(k >= 0){ CARD_TURN = k; renderPanel(); }
    setTimeout(() => { TEST_SERIES = []; delete SERIES.test1; renderAlerts(); }, 60000);
  }
}
// the phone page's screen options, with their defaults
const DISP = () => (typeof CTRL !== 'undefined' && CTRL.display) || {};
// Screens: the family's (the default) and one per person, picked and filled on the phone page; they take turns
// every few minutes (or by the remote's left/right). A person's screen shows their own tasks and reminders and
// the cards chosen for them; a child's screen also their stars. Guest mode keeps to the family screen and hides
// everything personal.
const GUEST = () => !!(typeof CTRL !== 'undefined' && CTRL.guest && CTRL.guest.on);
const PERSONAL = ['tasks', 'bedtime', 'series', 'wird', 'stars'];
function SCREENS(){
  const l = (typeof CTRL !== 'undefined' && CTRL.screens && Array.isArray(CTRL.screens.list)) ? CTRL.screens.list : [];
  return [{id: 'family', name: 'العائلة'}, ...l.filter(x => x && x.id && x.id !== 'family' && x.on !== false)];
}
let SCREEN_K = 0;
const SCREEN = () => { const l = SCREENS(); return GUEST() ? l[0] : l[SCREEN_K % l.length]; };
const cardOn = k => {
  if(GUEST() && PERSONAL.includes(k)) return false;
  const sc = SCREEN();
  if(sc.id !== 'family' && sc.cards) return sc.cards[k] !== false && (k !== 'stars' || !!sc.kid);
  if(k === 'stars') return !(DISP().cards && DISP().cards.stars === false);
  return !(DISP().cards && DISP().cards[k] === false);
};
// The fixed panels, each on or off from the phone page; those left share its room. Until «shows» is set by itself, the films'
// panel goes with their card.
const PANELS = {prayers: '.v2-prayers', weather: '#v2-forecast', occ: '#p-occ', fam: '#p-fam', shows: '.v2-series', games: '.p-match'};
function panelOn(k){
  const c = DISP().cards || {}, own = SCREEN().id !== 'family';
  return c[k] !== false && (k === 'weather' ? cardOn(k) : k !== 'shows' || (c.shows !== undefined && !own) || cardOn('series'));
}
function applyPanels(){
  for(const k in PANELS) document.querySelector(PANELS[k]).hidden = !panelOn(k);
  const md = document.querySelector('.md');
  md.classList.toggle('few', [...md.children].some(x => x.hidden));
}
// on a person's screen, only their own tasks and reminders; none for guests
const mine = list => { if(GUEST()) return []; const sc = SCREEN(); return sc.id === 'family' ? list : list.filter(x => x && x.who === sc.id); };
const myTasks = () => mine(CTRL.tasks || []);
const myRems = () => mine(CTRL.reminders || []);
function renderWho(){
  const l = SCREENS(), sc = SCREEN();   // whose screen it is, once there is more than one
  setHTML(document.getElementById('who'), GUEST() || l.length < 2 ? '' : sc.id === 'family' ? 'شاشة العائلة' : `شاشة ${esc(sc.name)}${sc.kid ? ' · ' + (+sc.stars || 0) + ' نجمة' : ''}`);
}
let SCREEN_AT = Date.now();
function switchScreen(d){
  const n = SCREENS().length;
  if(n < 2 || GUEST()) return;
  SCREEN_K = ((SCREEN_K + d) % n + n) % n; SCREEN_AT = Date.now(); CARD_TURN = 0;
  crossfade(document.getElementById('wbody'), () => { renderWho(); renderPanel(); renderAlerts(); renderV2(); });
}
function rotateScreens(){
  const min = +((CTRL.screens || {}).rotate) || 0, n = SCREENS().length;
  if(min <= 0 || n < 2 || GUEST()) return;
  const k = Math.floor(Date.now() / (min * 60000)) % n;   // the same screen on every TV
  if(k !== ((SCREEN_K % n) + n) % n) switchScreen(k - SCREEN_K);
}
// a child's face next to their stars, chosen on the phone page: a photo of theirs (kept on the TV), or one of the
// project's own characters (assets/shared/faces.json, drawn for it)
const FACES = __FACES__;
function kidFace(k){
  const f = (CTRL.files || {})['kid-' + k.id];
  if(k.face === 'photo' && f && f.size > 0) return `<span class="face" style="background-image:url('${esc(TV(`/file/kid-${k.id}?v=${f.at}`))}')"></span>`;
  return FACES[k.face] ? `<span class="face"><svg viewBox="0 0 100 100">${FACES[k.face].svg}</svg></span>` : '';
}
// «النجوم»: a child's stars, given on the phone page (and one for each of their tasks marked done)
const KIDS = () => ((CTRL.screens || {}).list || []).filter(x => x && x.kid && x.on !== false);
function starsSlide(kid){
  const n = Math.max(0, +kid.stars || 0), daily = kid.daily || {};
  const DAYN = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const days = Array.from({length: 7}, (_, i) => { const d = new Date(Date.now() - (6 - i) * 86400000);
    return {k: IDF('en-CA', {timeZone: CONFIG.timezone}).format(d), wd: new Date(d.toLocaleString('en-US', {timeZone: CONFIG.timezone})).getDay()}; });
  const max = Math.max(1, ...days.map(d => +daily[d.k] || 0));
  const week = days.map((d, i) => { const v = +daily[d.k] || 0;   // up to four in a day: the stars themselves, one over another; more: columns
    return `<span>${max > 4 ? `${v ? `<b>${v}</b>` : ''}<i style="height:${Math.round(v / max * 60)}%"></i>` : `<em class="${v ? 'on' : ''}${max > 1 ? ' many' : ''}">${ic('star').repeat(v || 1)}</em>`}${i === 6 ? 'اليوم' : DAYN[d.wd]}</span>`; }).join('');
  const today = +daily[days[6].k] || 0;
  return {ic: 'star', title: `نجوم ${kid.name}`, rows: [`<li class="mid">${kidFace(kid)}<b class="big gold">${n}</b><span class="l">${today ? `نجوم اليوم ${today}` : 'ابدأ جمع نجوم اليوم'}</span></li>`, `<li class="wk">${week}</li>`]};
}
// guest mode: a welcome on the card, first
const guestSlide = () => ({ic: 'home', title: 'أهلًا وسهلًا', rows: [`<li class="mid"><b class="big gold">${esc((CTRL.guest || {}).text || 'حياكم الله')}</b><span>نوّرتونا</span></li>`]});
const cardMs = () => Math.min(120, Math.max(10, +DISP().cardSec || 30)) * 1000;
const photoMin = () => [15, 30, 60, 120].includes(+DISP().photoMin) ? +DISP().photoMin : 15;
const todayKey = () => IDF('en-CA', {timeZone: CONFIG.timezone}).format(new Date());
// the message: large, in the middle of the screen, until its time is up or it is cleared
function renderMessage(){
  const el = document.getElementById('msgbox');
  if(!el) return;
  const m = CTRL.message;
  // shown from its moment on the household clock (showAt, set by the TV that took it), so on every TV together
  const wait = m && m.showAt ? m.showAt - Date.now() : 0;
  if(wait > 0){ el.classList.remove('on'); clearTimeout(renderMessage.t); renderMessage.t = setTimeout(renderMessage, Math.min(wait, 10000)); return; }
  const until = m ? m.until || (m.at || 0) + 300000 : 0, on = m && m.text && until > Date.now() && MSG_HIDDEN !== m.at;
  el.classList.toggle('on', !!on);
  if(on){
    const kind = MSG_TYPES[m.style] ? m.style : 'info', [icon, name, col] = MSG_TYPES[kind];
    el.dataset.kind = kind;
    setHTML(el, `<div class="c ms${m.text.length > 70 ? ' long' : ''}" style="--k:${col}">${hd(icon, name, m.at ? fmtTime(m.at) : '', col)}<div class="m-tx">${esc(m.text)}</div>`
      + `<div class="ft l"><span>المرسل: ${esc(m.sender || 'النظام')}${m.clip ? '، ومعها مقطع' : ''}</span><span>زر OK يخفيها</span></div><div class="br"><i></i></div></div>`);
    const from = m.showAt || m.at || Date.now();   // the bar shortens until the message goes
    const bar = el.querySelector('.br i'); if(bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, (until - Date.now()) / Math.max(1, until - from))).toFixed(3)})`;
    // once per message: its sound, then its clip (the app plays YouTube in the screen's window)
    if(MSG_DONE !== String(m.at)){
      MSG_DONE = String(m.at);
      try{ localStorage.setItem('msgDone', MSG_DONE); }catch(e){}
      // the message's own volume (0..100, chosen on the phone) for its sound and its clip, the TV's own after
      const lv = m.volume == null || m.volume === '' ? null : Math.max(0, Math.min(100, +m.volume));
      const vol = on => { try{ fetch(TV('/api/adhanvolume'), {method:'POST', body: JSON.stringify(on ? {on, level: lv} : {on})}).catch(()=>{}); }catch(e){} };
      if(lv !== null && (m.sound !== 'off' || (m.clip && m.clip.id))){
        vol(true);
        const clipMs = m.clip && m.clip.id ? ((m.clip.end || m.clip.start + 240) - (m.clip.start || 0)) * 1000 + 9000 : 0;
        setTimeout(() => vol(false), Math.max(4000, clipMs));
      }
      try{ if(m.sound !== 'off') setTimeout(() => messageTone(kind), lv !== null ? 300 : 0); }catch(e){}
      const clip = () => { if(ADHAN_ACTIVE || Date.now() < DUA_UNTIL) setTimeout(clip, 3000); else try{ fetch(TV('/api/clip'), {method:'POST', body: JSON.stringify(m.clip)}).catch(()=>{}); }catch(e){} };   // the adhan has the place first
      if(m.clip && m.clip.id) setTimeout(clip, m.sound !== 'off' ? 1800 : 0);
    }
  }
}
// each kind of message: its icon, its name, its colour
const MSG_TYPES = {info: ['mail', 'رسالة', '#f3c969'], alert: ['bell', 'تنبيه', '#c39bf5'], welcome: ['home', 'ترحيب', '#8fd19e'], urgent: ['warn', 'تحذير', '#ff7a6b'],
  reminder: ['time', 'تذكير', '#c39bf5'], congrats: ['star', 'تهنئة', '#f3c969'], announcement: ['horn', 'إعلان', '#8fb0f5'], thanks: ['heart', 'شكر وتقدير', '#f0a3bd']};
let MSG_HIDDEN = null;   // hidden by OK on this TV's remote
let MSG_DONE = (()=>{ try{ return localStorage.getItem('msgDone') || ''; }catch(e){ return ''; } })();
// a sound to suit the message: a bell for an alert, three short beeps for a warning, a rising chord for
// congratulations, a ding-dong for an announcement, a soft two-note for the rest
const MSG_TONES = {
  info: [[784, 0], [1046.5, .22]],
  alert: [[880, 0], [1318.5, .38], [1760, .76]],
  welcome: [[659.3, 0], [784, .18], [987.8, .36]],
  urgent: [[987.8, 0, 'square'], [987.8, .3, 'square'], [987.8, .6, 'square'], [1318.5, .9, 'square']],
  reminder: [[1046.5, 0], [784, .3], [1046.5, .6]],
  congrats: [[523.3, 0], [659.3, .13], [784, .26], [1046.5, .39], [1318.5, .52]],
  announcement: [[784, 0], [622.3, .5]],
  thanks: [[698.5, 0], [880, .25], [1046.5, .5]],
};
function messageTone(kind){
  const A = actx(); if(!A) return;
  (MSG_TONES[kind] || MSG_TONES.info).forEach(([f, at, type]) => {
    const o = A.createOscillator(), g = A.createGain(), t = A.currentTime + .05 + at, sq = type === 'square';
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(sq ? .08 : .24, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + (sq ? .25 : 1.2));
    o.connect(g); g.connect(A.destination); o.start(t); o.stop(t + 1.3);
  });
}
// «مهامي»: the open tasks, the late ones first and marked
function todaysReminders(){
  const p = riyadhParts(), wd = new Date(Date.UTC(p.y, p.mo-1, p.d)).getUTCDay(), mins = p.h*60 + p.mi;
  return myRems().filter(r => (r.days || []).includes(wd)).map(r => {
    const [h, mi] = String(r.time || '0:0').split(':').map(Number), at = h*60 + mi;
    const done = r.doneOn === todayKey();
    return {r, h, mi, at, done, now: !done && mins >= at && mins < at + 60, past: done || mins >= at + 60};
  }).sort((a, b) => a.at - b.at);
}
const TASKS_PAGE = 6;
function tasksSlide(){
  const now = Date.now(), rems = todaysReminders();
  const open = myTasks().filter(t => !t.done).map(t => ({t, due: t.due ? new Date(t.due).getTime() : 0}))
    .sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
  const row = (cls, icon, text, end) => `<li class="tk ${cls}">${icon}<span class="one">${esc(text)}</span><span class="l">${end}</span></li>`;
  const rows = open.map(({t, due}) => {
    const day = due ? esc(IDF(GREG, {timeZone: CONFIG.timezone, weekday:'long', hour:'numeric', minute:'2-digit'}).format(new Date(due))) : '';
    return row(due && due < now ? 'late' : '', '<i></i>', t.text, !due ? '' : due < now ? 'متأخرة' : due - now > 86400000 ? day : `<b>${cdn(due, 'حان الوقت')}</b>${day}`);
  });
  const p = riyadhParts(), mid = now - ((p.h*60 + p.mi)*60 + p.s)*1000;
  rems.forEach(x => rows.push(row(x.now ? 'go' : x.past ? 'ok' : '', x.done ? '<i></i>' : ic(x.now ? 'bell' : 'time'), x.r.text,
    !x.done && !x.now && !x.past ? `<b>${cdn(mid + x.at*60000, 'الآن')}</b>${fmt12(x.h, x.mi)}` : fmt12(x.h, x.mi))));
  const pages = Math.ceil(rows.length / TASKS_PAGE), k = ROUND % (pages || 1);   // six at a time, the rest on the card's next round
  return {ic: 'check', title: (rems.length && !open.length ? 'تذكيراتي' : rems.length ? 'مهامي وتذكيراتي' : 'مهامي') + (pages > 1 ? ` · ${k + 1}/${pages}` : ''),
    rows: rows.slice(k * TASKS_PAGE, (k + 1) * TASKS_PAGE)};
}
// reminders: from their time, for an hour, on their days
function reminderAlerts(){
  const p = riyadhParts(), mins = p.h*60 + p.mi, wd = new Date(Date.UTC(p.y, p.mo-1, p.d)).getUTCDay();
  return myRems().filter(r => {
    const [h, mi] = String(r.time || '0:0').split(':').map(Number), at = h*60 + mi;
    return (r.days || []).includes(wd) && mins >= at && mins < at + 60 && r.doneOn !== todayKey();
  }).map(r => { const [h, mi] = r.time.split(':').map(Number); return pill('rem', `تذكير: ${esc(r.text)} <small>${fmt12(h, mi)}</small>`); });
}
// tasks with a time: from 30 minutes before it, and once it is late (that day)
function taskAlerts(){
  const now = Date.now(), today = todayKey();
  return myTasks().filter(t => !t.done && t.due).map(t => ({t, due: new Date(t.due).getTime()}))
    .filter(x => x.due - now <= 30*60000 && x.t.due.slice(0, 10) === today)
    .map(x => pill('rem', x.due > now ? `مهمة: ${esc(x.t.text)} <small>بعد ${cdn(x.due, 'الآن')}</small>` : `متأخرة: ${esc(x.t.text)}`));
}
// bedtime, set per weekday on the phone page: a time before noon belongs to the night before (after midnight)
function nextBedtime(){
  const b = CTRL.bedtime;
  if(!b || b.on === false || !Array.isArray(b.times)) return null;
  const p = riyadhParts(), now = Date.now(), mid = now - ((p.h*60 + p.mi)*60 + p.s)*1000;
  const wd0 = new Date(Date.UTC(p.y, p.mo-1, p.d)).getUTCDay();
  let best = null;
  for(let k = -1; k <= 1; k++){
    const wd = (wd0 + k + 7) % 7, m = hm2m(b.times[wd], null);
    if(m == null) continue;
    const t = mid + k*86400000 + m*60000 + (m < 12*60 ? 86400000 : 0);
    if(t >= now - 30*60000 && (!best || t < best.t)) best = {t, wd, m};
  }
  return best;
}
// the bedtime card: from 3 hours before, the countdown large; from bedtime, for half an hour, good night
function bedtimeSlide(){
  const b = nextBedtime(), now = Date.now();
  if(!b) return {ic: 'moon', title: 'وقت النوم', rows: []};
  const days = ['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'];
  const week = (CTRL.bedtime.times || []).map((s, i) => { const m = hm2m(s, null);
    return `<span class="${b && b.wd === i ? 'on' : ''}"><b>${days[i]}</b>${m == null ? '—' : fmt12(Math.floor(m/60), m%60)}</span>`; }).join('');
  const at = fmt12(Math.floor(b.m/60), b.m%60);
  const top = b.t > now ? `<li class="mid"><b class="big gold">${cdn(b.t, 'حان وقت النوم')}</b><span class="l">موعد النوم ${at}</span></li>`
    : '<li class="mid"><b class="big gold">حان وقت النوم</b><span>تصبحون على خير</span></li>';
  return {ic: 'moon', title: 'وقت النوم', rows: [top, `<li class="bt2">${week}</li>`]};
}
function bedtimeAlerts(now){
  const b = nextBedtime();
  if(!b) return [];
  if(b.t > now && b.t - now <= 3600000) return [pill('sleepy', `وقت النوم: بعد ${cdn(b.t, 'الآن')}`)];
  if(b.t <= now) return [pill('sleepy', 'وقت النوم: حان الآن')];
  return [];
}
// game time (PlayStation): started from the phone; the TV app shows it over any input, the page here too
function gameAlerts(now){
  const g = CTRL.game;
  if(!g || !g.until) return [];
  if(g.until > now) return [pill('game', `وقت اللعب: باقي ${cdn(g.until, 'انتهى')}`)];
  if(now - g.until < 10*60000) return [pill('game', 'وقت اللعب: انتهى')];
  return [];
}
// «مسلسلاتي»: series and films picked on the phone page, from TMDB (Arabic, Turkish, Korean, anime…, with the
// household's key) or TVmaze (older picks). Each becomes {name, poster, kind, next, prev, ended}; the card shows
// three posters at a time with the next episode's countdown, and «جديد» on what just came out.
let SERIES = {}, SERIES_KEY = '';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
async function tmdbGet(path){
  const t = String((CTRL.tmdb || {}).token || '').trim();
  if(t.length < 32) return null;
  const v3 = /^[0-9a-f]{32}$/.test(t);
  try{
    const r = await fetch(`https://api.themoviedb.org/3${path}${v3 ? (path.includes('?') ? '&' : '?') + 'api_key=' + t : ''}`,
      {cache: 'no-store', headers: v3 ? {} : {Authorization: 'Bearer ' + t}});
    return r.ok ? await r.json() : null;
  }catch(e){ return null; }
}
const noonOf = d => d ? new Date(d + 'T12:00:00+03:00').getTime() : 0;
const epCode = (season, ep) => season ? `م${ar(season)} ح${ar(ep || 0)}` : '';
async function loadOne(x){
  if(x.src === 'tmdb'){
    const j = await tmdbGet(`/${x.type === 'movie' ? 'movie' : 'tv'}/${x.id}?language=ar-SA`);
    if(!j) return null;
    const poster = j.poster_path ? TMDB_IMG + j.poster_path : (x.img || '');
    if(x.type === 'movie'){
      const t = noonOf(j.release_date);
      return {name: j.title || x.name, poster, kind: 'فيلم', next: t > Date.now() ? {t, code: 'العرض'} : null,
              prev: t && t <= Date.now() ? {t, code: 'العرض'} : null, ended: false, movie: true};
    }
    const n = j.next_episode_to_air, pv = j.last_episode_to_air;
    return {name: j.name || x.name, poster, kind: 'مسلسل',
            next: n ? {t: noonOf(n.air_date), code: epCode(n.season_number, n.episode_number), dateOnly: true} : null,
            prev: pv ? {t: noonOf(pv.air_date), code: epCode(pv.season_number, pv.episode_number), dateOnly: true} : null,
            ended: ['Ended', 'Canceled'].includes(j.status)};
  }
  const s = await getJSON(`https://api.tvmaze.com/shows/${x.id}?embed[]=nextepisode&embed[]=previousepisode`, null);
  if(!s || !s.id) return null;
  const t = e => e && (e.airstamp ? new Date(e.airstamp).getTime() : noonOf(e.airdate));
  const n = s._embedded && s._embedded.nextepisode, pv = s._embedded && s._embedded.previousepisode;
  return {name: arName(s.name, 'show'), poster: (s.image && (s.image.medium || s.image.original)) || x.img || '', kind: 'مسلسل',
          next: n ? {t: t(n), code: epCode(n.season, n.number), dateOnly: !n.airtime} : null,
          prev: pv ? {t: t(pv), code: epCode(pv.season, pv.number)} : null, ended: s.status === 'Ended'};
}
async function loadSeries(force){
  const list = (CTRL.series || []).filter(x => x && x.id).slice(0, 12);
  const key = list.map(x => (x.src || 'tvm') + x.id).join(',') + '|' + ((CTRL.tmdb || {}).token || '').length;
  if(!force && key === SERIES_KEY) return;
  SERIES_KEY = key;
  const got = await Promise.all(list.map(loadOne));
  const next = {};
  list.forEach((x, i) => { const k = (x.src || 'tvm') + x.id; next[k] = got[i] || SERIES[k]; if(!next[k]) delete next[k]; });
  SERIES = next;
  renderAlerts(); renderV2();
}
function seriesItems(){
  const now = Date.now();
  return [...(CTRL.series || []), ...TEST_SERIES].map(x => SERIES[(x.src || 'tvm') + x.id]).filter(Boolean).map(it => {
    const tp = it.prev && it.prev.t, tn = it.next && it.next.t;
    return Object.assign({}, it, {tp, tn, fresh: !!tp && tp <= now && now - tp < 3*86400000});
  }).filter(it => (it.tn && it.tn > now) || !it.tp || now - it.tp <= 30*86400000).sort((a, b) => (b.fresh - a.fresh) || ((a.tn || 9e15) - (b.tn || 9e15)));
}
// what is left to its next episode, or that it is out; and the day and the Gregorian date it is shown
const seriesNext = (it, now) => (it.next && it.next.t > now ? it.next : it.prev) || null;
function whenLeft(it, now){
  const e = seriesNext(it, now);
  if(!e || !e.t) return 'لم يُعلن';
  const left = e.t - now;
  if(left <= 0) return 'تم العرض';
  if(left <= 86400000 && !e.dateOnly) return cdn(e.t, 'بدأ العرض');
  const day = t => { const p = riyadhParts(new Date(t)); return Date.UTC(p.y, p.mo - 1, p.d) / 86400000; };   // from date to date, as the line above it shows
  const n = day(e.t) - day(now);
  return n < 1 ? 'اليوم' : daysLeft(n);
}
const leftColor = (it, now) => { const e = seriesNext(it, now); return !e || !e.t ? '' : e.t > now ? 'lf' : 'out'; };   // still to come, or out
function whenDates(it, now){
  const e = seriesNext(it, now);
  if(!e || !e.t) return '';
  return esc(IDF(GREG,{timeZone:CONFIG.timezone,weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(e.t)).replace(/،/g,''));
}
// a name too long for its line: smaller letters down to `min`, then two lines (`two`) or cut short. Measured only when it changes
function fitName(el, min, two){
  const key = () => el.textContent + el.getBoundingClientRect().width.toFixed(1);
  if(!el || el.__fit === key()) return;
  el.style.fontSize = ''; el.classList.remove('two', 'three');
  // measured to the fraction: half a pixel too wide is already «يوم التروية 48…»
  const css = getComputedStyle(el), pad = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight), text = document.createRange();
  text.selectNodeContents(el);
  const over = () => el.scrollWidth > el.clientWidth || text.getBoundingClientRect().width > el.getBoundingClientRect().width - pad + .05;
  for(let s = parseFloat(css.fontSize); s > min && over(); ) el.style.fontSize = --s + 'px';
  if(two && over()){
    el.style.fontSize = ''; el.classList.add('two');
    if(el.scrollHeight > el.clientHeight + 2) el.classList.add('three');
  }
  el.__fit = key();
}
// names that stand side by side: one size for all of them, the largest that suits the longest
function fitNames(list, min){
  const l = [...list], has = c => l.some(el => el.classList.contains(c));
  l.forEach(el => fitName(el, min, true));
  const size = Math.min(...l.map(el => parseFloat(getComputedStyle(el).fontSize))), two = has('two'), three = has('three');
  l.forEach(el => { el.style.fontSize = two ? '' : size + 'px'; el.classList.toggle('two', two); el.classList.toggle('three', three); });
}
// a film's or a series' poster, nothing written on it but «جديد»; its first letter when it has none
const poster = it => `<div class="pst">${esc(String(it.name || '').trim().charAt(0))}`
  + (it.poster ? `<img src="${esc(it.poster)}" alt="">` : '') + (it.fresh ? '<span class="new">جديد</span>' : '') + '</div>';
// under the name: «الجزء 6، الحلقة 12» for a series, «فيلم» for a film
function seriesEp(it){
  if(it.movie) return 'فيلم';
  return epWords((it.next || it.prev || {}).code) || 'مسلسل';
}
function epWords(code){
  const m = String(code || '').match(/^م(\S+) ح(\S+)$/);
  return m ? `الجزء ${m[1]}، الحلقة ${m[2]}` : esc(code || '');
}
// «الجزء 6»: the number in its box
const epBox = s => s.replace(/^(\S+) (\d+)$/, (_, w, n) => w + ' ' + bx(n));
function seriesSlide(){
  const now = Date.now(), all = seriesItems(), pages = Math.max(1, Math.ceil(all.length / 3)), k = ROUND % pages;
  const some = all.length > 3 ? all.slice(k * 3).concat(all).slice(0, 3) : all;   // never half empty
  const cards = some.map(it => `<div>${poster(it)}<b class="nm" dir="auto">${esc(it.name)}</b><div class="l ep">${seriesEp(it).split('، ').map(epBox).join('<i></i>')}</div><div class="l">${whenDates(it, now).replace(' ', ' <b>') + '</b>'}</div><div class="n36 ${leftColor(it, now)}">${whenLeft(it, now)}</div></div>`);
  return {ic: 'tv', title: 'مسلسلاتي' + (pages > 1 ? ` · ${k + 1}/${pages}` : ''), rows: [`<li class="posters${cards.length < 3 ? ' few' : ''}">${cards.join('')}</li>`]};
}
function seriesAlerts(now){
  return seriesItems().filter(x => x.tp && x.tp <= now && now - x.tp < 86400000)
    .map(x => pill('series', `${x.movie ? 'فيلم جديد' : 'حلقة جديدة'}: <bdi>${esc(x.name)}</bdi> <small>${x.movie ? '' : epWords(x.prev.code)}</small>`));
}
// family occasions for the occasions panel: a yearly one counts to its next date, a one-off to its day
function familyOccasions(t0){
  return (CTRL.family || []).map(f => {
    const [y, m, d] = String(f.date).split('-').map(Number);
    if(!y || !m || !d) return null;
    let t = Date.UTC(y, m-1, d);
    if(f.yearly){ const ty = new Date(t0).getUTCFullYear(); t = Date.UTC(ty, m-1, d); if(t < t0) t = Date.UTC(ty + 1, m-1, d); }
    if(t < t0) return null;
    // older entries have no kind: guess it from the name
    const nm = String(f.name || ''), guess = /ميلاد/.test(nm) ? 'birthday' : /سفر|رحل|طيار/.test(nm) ? 'travel' : /تخرج/.test(nm) ? 'grad'
      : /زواج|عرس|زفاف|ملكة/.test(nm) ? 'wedding' : /ذكرى/.test(nm) ? 'anniv' : /مستشفى|طبيب|دكتور|عيادة/.test(nm) ? 'health' : /موعد/.test(nm) ? 'appt' : 'other';
    const ic = FAM_IC[String(f.icon || '').replace(/️/g, '') + (f.icon && /✈/.test(f.icon) ? '️' : '')] || FAM_IC[f.icon] || guess;
    const greet = ic === 'travel' ? 'رحلة سعيدة' : ic === 'birthday' ? 'كل عام وأنت بخير' : ic === 'grad' ? 'مبروك التخرج' : ic === 'wedding' ? 'بارك الله لهما' : f.yearly ? 'كل عام وأنتم بخير' : 'اليوم';
    // a yearly one with its real first year: which one this is (عيد الميلاد السابع، الذكرى الثانية عشرة)
    const n = f.yearly ? new Date(t).getUTCFullYear() - y : 0;
    const ord = n < 1 ? '' : ic === 'birthday' ? `العمر ${ar(n)}` : `الذكرى ${ar(n)}`;
    return {o: {name: f.name, greet}, t, label: f.name, ic, ord, f, days: Math.round((t - t0) / 86400000), family: true};
  }).filter(Boolean);
}

// ---------- live scores every 60 s: only the games being played now (one call each) ----------
async function refreshLive(){
  const now = Date.now(), seen = new Set(), live = [];
  const consider = ev => { if(!ev || !ev.idEvent || seen.has(ev.idEvent)) return; seen.add(ev.idEvent);
    const t = toDate(ev).getTime();
    if(now >= t - 5*60000 && now <= t + 2.5*3600000 && !FINAL.includes((ev.strStatus || '').toUpperCase())) live.push(ev); };
  TODAY_GAMES.forEach(x => consider(x.ev)); Object.values(MATCHES).forEach(consider); TEAM_FIX.forEach(consider);
  // today's leagues, every minute while any of their games is still to finish: one call each for all their games,
  // so scores, the minute, a postponement or a cancellation show within a minute; a followed team elsewhere one by one
  const todays = new Set(TODAY_GAMES.map(x => x.ev.idEvent));
  let fresh = false;
  for(const [rank, [lg, name]] of TOP_LEAGUES.entries()){
    const mine = TODAY_BY[lg] || [];
    if(!mine.some(x => gameState(Object.assign(x, {t: x.t || toDate(x.ev).getTime()}), now) !== 'done')) continue;
    const evs = await dayGames(lg, mine.some(x => riyadhParts(new Date(x.t)).h < 3));
    if(!evs) continue;
    evs.filter(f => riyadhDay(toDate(f)) === TODAY_DAY).forEach(f => {
      const x = mine.find(y => y.ev.idEvent === f.idEvent) || mine.find(y => sameFixture(y.ev, f));
      if(x) Object.assign(x.ev, f); else mine.push({ev: f, rank, lg: name});   // the same object everywhere it is shown
    });
    TODAY_BY[lg] = mine; fresh = true;
  }
  if(fresh) buildToday();
  for(const ev of live.filter(ev => !todays.has(ev.idEvent))){
    const j = await sdbGet(`lookupevent.php?id=${ev.idEvent}`);
    const fresh = j && j.events && j.events[0];
    if(fresh && fresh.idEvent === ev.idEvent) Object.assign(ev, fresh);   // the same object everywhere it is shown
  }
  if(live.length){ Object.keys(MATCHES).forEach(id => keepResult(id, MATCHES[id])); renderMatches(); renderAlerts(); renderPanel(); }
}

// Where to watch, in Saudi Arabia: TheSportsDB's listing when it names an Arab channel, else the competition's usual
// broadcaster (edit here when rights change)
const CHANNELS = {'4668': 'ثمانية', '4480': 'beIN SPORTS', '4328': 'beIN SPORTS'};
const ARAB_TV = /saudi|arab|mena|middle east|qatar|emirates|uae|kuwait|bahrain|oman/i;
const TV_CACHE = (()=>{ try{ return JSON.parse(localStorage.getItem('tvCh') || '{}'); }catch(e){ return {}; } })();
function channelOf(ev){
  const c = TV_CACHE[ev.idEvent];
  return (c && c.length ? c.join(' · ') : '') || CHANNELS[String(ev.idLeague)] || '';
}
async function loadChannels(ev){
  if(!ev || !ev.idEvent || TV_CACHE[ev.idEvent]) return;
  const j = await sdbGet(`lookuptv.php?id=${ev.idEvent}`, true);
  if(!j) return;
  TV_CACHE[ev.idEvent] = [...new Set((j.tvevent || []).filter(x => ARAB_TV.test(x.strCountry || '') || ARAB_TV.test(x.strChannel || '')).map(x => x.strChannel))].slice(0, 2);
  try{ localStorage.setItem('tvCh', JSON.stringify(TV_CACHE)); }catch(e){}
}
// the followed teams' games, one list
function teamEvents(){
  const seen = new Set(), out = [];
  const add = ev => { if(ev && ev.idEvent && !seen.has(ev.idEvent) && !out.some(o => sameFixture(o, ev))){ seen.add(ev.idEvent); out.push(ev); } };
  CONFIG.teamIds.forEach(id => { add(MATCHES[id]); (NEXT_LIST[id] || []).forEach(add); });
  TEAM_FIX.forEach(add);
  return out;
}
let KICK_SHOWN = (()=>{ try{ return JSON.parse(localStorage.getItem('kick') || '{}'); }catch(e){ return {}; } })();
function matchMoments(){
  const now = Date.now(), el = document.getElementById('kick'), sound = DISP().matchSound !== false;
  let live = null;
  teamEvents().filter(ev => !offLabel(ev)).forEach(ev => {   // a postponed game: no chime, no whistle
    const t = toDate(ev).getTime(), id = ev.idEvent;
    if(t - now <= 3*3600000 && t - now > 0) loadChannels(ev);
    if(t - now <= 60*60000 && t - now > 50*60000 && !KICK_SHOWN[id + 'h']){ KICK_SHOWN[id + 'h'] = now; if(sound) chime(); }
    if(now >= t && now < t + 3*60000){
      live = ev;
      if(!KICK_SHOWN[id + 'k']){ KICK_SHOWN[id + 'k'] = now; if(sound) whistle(); }
    }
  });
  for(const k in KICK_SHOWN) if(now - KICK_SHOWN[k] > 3*86400000) delete KICK_SHOWN[k];
  try{ localStorage.setItem('kick', JSON.stringify(KICK_SHOWN)); }catch(e){}
  if(!el) return;
  if(!live){ el.classList.remove('on'); return; }
  const tv = channelOf(live), side = (n, id, b) => `<div>${teamCrest(b)}<div class="big">${esc(shortTeam(teamAr(n, id)))}</div></div>`;
  setHTML(el, `<div class="hd">${tl('ball')}بدأت المباراة</div><div class="gm">${side(live.strHomeTeam, live.idHomeTeam, live.strHomeTeamBadge || live.strHomeBadge)}`
    + `<div class="cp">${leagueLogo(live)}${roundTag(live)}</div>${side(live.strAwayTeam, live.idAwayTeam, live.strAwayTeamBadge || live.strAwayBadge)}</div>`
    + `<div class="l">${esc(live.strLeague ? leagueAr(live) : '')}${tv ? ` · على ${esc(tv)}` : ''}</div>`);
  el.classList.add('on');
}
const leagueAr = ev => (TOP_LEAGUES.find(([id]) => id === String(ev.idLeague)) || [0, ev.strLeague || ''])[1];
// The bottom panel: today's biggest games from the leagues that matter here, two at a time, a new pair every
// 15 s. Live games first, then the followed teams', then by league (Roshn first), then by kick-off.
const TOP_LEAGUES = [['4668','دوري روشن'], ['5649','كأس الملك'], ['5650','كأس السوبر السعودي'],
  ['4719','أبطال آسيا للنخبة'], ['4480','دوري أبطال أوروبا'],
  ['4328','الدوري الإنجليزي'], ['4335','الدوري الإسباني'], ['4332','الدوري الإيطالي']];
// Each league's list is replaced only by an answer: a league that failed keeps its games, and «لا مباريات اليوم»
// shows only once every league has answered today. The day's list is kept on the device for a restart.
let TODAY_GAMES = [], TODAY_BY = {}, TODAY_DONE = new Set(), TODAY_DAY = '';
(() => { try{ const v = JSON.parse(localStorage.getItem('todayGames') || 'null');
  if(v && v.day === IDF('en-CA',{timeZone:CONFIG.timezone}).format(new Date())){ TODAY_DAY = v.day; TODAY_BY = v.by || {}; }
}catch(e){} })();
// The match files GitHub makes every three hours (.github/workflows/fixtures.yml, branch data-fixtures): every game of
// the screen's leagues from yesterday to a month ahead. Read at once on start (today's games and the followed teams'
// next ones show before any API answers), and for a day neither ESPN nor TheSportsDB answered.
const FIX_BASE = 'https://raw.githubusercontent.com/jolyan20/YorTvNew/data-fixtures/fixtures/';
const FIX_CACHE = {};
async function fixtureFile(league){
  const c = FIX_CACHE[league];
  if(c && Date.now() - c.at < 30*60000) return c.events;
  const j = await getJSON(FIX_BASE + league + '.json', null);
  if(!j || !Array.isArray(j.events)) return c ? c.events : null;
  FIX_CACHE[league] = {at: Date.now(), events: j.events};
  return j.events;
}
// one call per league and day (walking the rounds took dozens and got the household's address blocked). The API
// files games by their UTC date, the screen by Riyadh's: a Riyadh day also holds the UTC day before from 21:00
// (the games after midnight here), so that day is asked too when `early` (once a day, and while such a game is on).
// ESPN's public scoreboard first (a whole day's games in one answer, live minute and score, no key, no limit);
// TheSportsDB when ESPN does not answer or does not carry the competition. ESPN's games are given TheSportsDB's
// shape here, so everything after reads one kind of game.
// (the names the match files' run found answering, fixtures/report.json; ESPN has no Saudi Super Cup, and TheSportsDB
// lists it late: its match file, made from the cup's own page too, is read along with TheSportsDB)
const ESPN_SLUG = {'4668': 'ksa.1', '5649': 'ksa.kings.cup', '4719': 'afc.champions',
  '4480': 'uefa.champions', '4328': 'eng.1', '4335': 'esp.1', '4332': 'ita.1'};
function espnEvent(e, league, lgLogo){
  const c = (e.competitions || [])[0] || {}, st = (e.status || c.status || {}), ty = st.type || {};
  const side = h => (c.competitors || []).find(x => x.homeAway === h) || {};
  const home = side('home'), away = side('away'), pre = ty.state === 'pre';
  const name = String(ty.name || '');
  const status = /POSTPONED/.test(name) ? 'Postponed' : /CANCELED|CANCELLED/.test(name) ? 'Cancelled' : /ABANDONED/.test(name) ? 'Abandoned'
    : /SUSPENDED|DELAYED/.test(name) ? 'Suspended' : /HALFTIME/.test(name) ? 'HT' : ty.state === 'post' ? (/PEN/.test(name) ? 'PEN' : /AET|EXTRA/.test(name) ? 'AET' : 'FT')
    : ty.state === 'in' ? 'LIVE' : 'NS';
  const score = x => pre || x.score == null || x.score === '' ? null : String(typeof x.score === 'object' ? x.score.value : x.score).replace(/\.0$/, '');
  const logo = x => (x.team || {}).logo || ((x.team || {}).logos || [{}])[0].href || '';
  const minute = String(st.displayClock || '').replace(/[^0-9+]/g, '');
  return {idEvent: 'espn' + e.id, idLeague: league, strLeagueBadge: lgLogo || '', strTimestamp: new Date(e.date).toISOString(),
    strHomeTeam: (home.team || {}).displayName || '', strAwayTeam: (away.team || {}).displayName || '',
    idHomeTeam: 'espn' + (home.team || {}).id, idAwayTeam: 'espn' + (away.team || {}).id,
    strHomeTeamBadge: logo(home), strAwayTeamBadge: logo(away), intRound: {final: '200', semifinals: '150'}[(e.season || {}).slug] || '',
    intHomeScore: score(home), intAwayScore: score(away), strStatus: status, strProgress: ty.state === 'in' && minute ? minute : ''};
}
async function espnDay(league, d){
  const slug = ESPN_SLUG[league];
  if(!slug) return null;
  const j = await getJSON(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${d.replace(/-/g, '')}`, null);
  if(!j || !Array.isArray(j.events)) return null;
  const lg = (j.leagues || [])[0] || {}, logo = ((lg.logos || [])[0] || {}).href || '';
  return j.events.map(e => espnEvent(e, league, logo)).filter(ev => ev.strHomeTeam && ev.strAwayTeam);
}
// one call per league and day (walking the rounds took dozens and got the household's address blocked). The APIs
// file games by their own day, the screen by Riyadh's: a Riyadh day also holds the UTC day before from 21:00
// (the games after midnight here), so that day is asked too when `early` (once a day, and while such a game is on).
async function dayGames(league, early){
  const p = riyadhParts(), day = Date.UTC(p.y, p.mo - 1, p.d), iso = t => new Date(t).toISOString().slice(0, 10);
  const sdb = async d => { const j = await sdbGet(`eventsday.php?d=${d}&l=${league}`) || await sdbGet(`eventsday.php?d=${d}&l=${league}`); return j ? (j.events || []) : null; };
  const file = async d => { const f = await fixtureFile(league); return f && f.filter(ev => toDate(ev).toISOString().slice(0, 10) === d); };
  const one = async d => {
    const e = await espnDay(league, d);
    if(e !== null) return e;
    const g = await sdb(d);
    if(g !== null && ESPN_SLUG[league]) return g;
    const f = await file(d);
    return g || f ? uniqueFixtures([...(g || []), ...(f || [])]) : null;
  };
  // ESPN files a day by US time: the day after is asked too, so the evening games here are never missed
  const days = early ? [day - 86400000, day, day + 86400000] : [day, day + 86400000];
  const got = await Promise.all(days.map(t => one(iso(t))));
  if(got.every(g => g === null)) return null;   // failed: null, not "no games"
  const seen = new Set();
  return got.flat().filter(ev => ev && ev.idEvent && !seen.has(ev.idEvent) && seen.add(ev.idEvent));
}
// two providers' names for one team: «Al Hilal» and «Al-Hilal SFC», «Man City» and «Manchester City»
function nameLike(a, b){
  const w = n => teamKey(n).split(' ').filter(x => x.length > 2 && !/^(al|fc|sc|sfc|club|cf|de|the|united|city)$/.test(x));
  const A = w(a), B = w(b);
  return teamKey(a) === teamKey(b) || A.some(x => B.includes(x));
}
// one game listed by two sources: the same kick-off (within 20 minutes) and both teams alike (home and away may be
// named the other way round); one team alone is not enough («Real Madrid» and «Real Sociedad» kick off together)
function sameFixture(a, b){
  if(!a || !b) return false;
  const ids = e => [String(e.idHomeTeam || ''), String(e.idAwayTeam || '')].sort().join('|');
  if(ids(a) !== '|' && ids(a) === ids(b) && Math.abs(toDate(a) - toDate(b)) < 12*3600000) return true;
  return sameGame(a, b);
}
function uniqueFixtures(evs){
  const out = [];
  evs.forEach(ev => {
    const k = out.findIndex(o => sameFixture(o, ev));
    if(k < 0){ out.push(ev); return; }
    const round = [ev, out[k]].find(e => ROUND_AR[e.intRound]);   // whichever of the two sources says it is a final
    if(/^espn/.test(ev.idEvent) && !/^espn/.test(out[k].idEvent)) out[k] = Object.assign({}, out[k], ev);
    if(round) out[k] = Object.assign({}, out[k], {intRound: round.intRound});
  });
  return out;
}
// a cup's last games, by TheSportsDB's numbers for them (a league's rounds never reach 150)
const ROUND_AR = {'150': 'نصف النهائي', '200': 'النهائي'};
const isFinal = ev => String(ev.intRound) === '200';
const roundTag = ev => isFinal(ev) ? `<span class="fin">${ic('cup')}النهائي</span>` : ROUND_AR[ev.intRound] ? `<span class="semi">${ROUND_AR[ev.intRound]}</span>` : '';
function sameGame(a, b){
  if(Math.abs(toDate(a) - toDate(b)) >= 20*60000) return false;
  const [h, w] = [a.strHomeTeam, a.strAwayTeam], [x, y] = [b.strHomeTeam, b.strAwayTeam];
  return (nameLike(h, x) && nameLike(w, y)) || (nameLike(h, y) && nameLike(w, x));
}
let TODAY_FAILED = new Set();
async function loadToday(){
  const day = IDF('en-CA',{timeZone:CONFIG.timezone}).format(new Date());
  if(day !== TODAY_DAY){ TODAY_DAY = day; TODAY_BY = {}; TODAY_DONE = new Set(); }
  // the match files at once (all leagues together), then each league's own answer replaces its file's games
  await Promise.all(TOP_LEAGUES.map(async ([id, name], rank) => {
    const f = await fixtureFile(id);
    if(f && !TODAY_DONE.has(id) && !(TODAY_BY[id] || []).length)
      TODAY_BY[id] = f.filter(ev => riyadhDay(toDate(ev)) === day).map(ev => ({ev, rank, lg: name}));
  }));
  buildToday();
  teamFromFiles();   // the followed teams' next games too, before the slow lookups
  // the followed teams' month now, not after every league: its TheSportsDB calls wait behind today's in the queue
  if(!loadToday.once){ loadToday.once = true; loadTeamFixtures(); }
  for(const [rank, [id, name]] of TOP_LEAGUES.entries()){
    const games = await dayGames(id, true);   // live scores: refreshLive
    if(games === null){ TODAY_FAILED.add(id); renderMatches(); continue; }
    TODAY_FAILED.delete(id);
    TODAY_BY[id] = games.filter(ev => riyadhDay(toDate(ev)) === day).map(ev => ({ev, rank, lg: name}));
    TODAY_DONE.add(id);
    buildToday();   // each league as it arrives
  }
  try{ localStorage.setItem('todayGames', JSON.stringify({day, by: TODAY_BY})); }catch(e){}
}
// the followed teams' names as the providers spell them, kept on the device: a game from ESPN alone (or a match file
// made while TheSportsDB was down) carries ESPN's ids, so it is known as theirs by the name
function teamNamesSaved(){
  let saved = {};
  try{ saved = JSON.parse(localStorage.getItem('teamNames') || '{}') || {}; }catch(e){}
  Object.keys(saved).forEach(id => { if(!Array.isArray(saved[id])) saved[id] = [saved[id]].filter(Boolean); });
  return saved;
}
function saveTeamNames(id, names){
  const saved = teamNamesSaved(), had = (saved[id] || []).join('|');
  saved[id] = [...new Set([...(saved[id] || []), ...names.map(n => String(n || '').trim()).filter(Boolean)])].slice(0, 8);
  if(saved[id].join('|') !== had) try{ localStorage.setItem('teamNames', JSON.stringify(saved)); }catch(e){}
}
function followedKeys(){
  const mine = new Set(CONFIG.teamIds);
  [...Object.values(MATCHES), ...Object.values(NEXT_LIST).flat(), ...Object.values(RESULTS).flat(), ...TEAM_FIX].forEach(ev => {
    if(!ev) return;
    if(mine.has(String(ev.idHomeTeam)) && ev.strHomeTeam) saveTeamNames(String(ev.idHomeTeam), [ev.strHomeTeam]);
    if(mine.has(String(ev.idAwayTeam)) && ev.strAwayTeam) saveTeamNames(String(ev.idAwayTeam), [ev.strAwayTeam]);
  });
  const saved = teamNamesSaved();
  return new Set(CONFIG.teamIds.flatMap(id => saved[id] || []).map(teamKey));
}
function buildToday(){
  const got = TOP_LEAGUES.map(([id]) => TODAY_BY[id] || []);
  const mine = new Set(CONFIG.teamIds);
  const now = Date.now();
  // the followed teams' own games today too, whatever their competition (their fixtures are loaded anyway)
  const seen = new Set(got.flat().map(x => x.ev.idEvent)), day = IDF('en-CA',{timeZone:CONFIG.timezone}).format(new Date());
  // the followed teams by name too (ESPN's games carry ESPN's ids), and a game both sources list shown once
  const ownAll = [...Object.values(MATCHES), ...Object.values(NEXT_LIST).flat(), ...TEAM_FIX].filter(ev => ev && ev.idEvent);
  const mineNames = followedKeys();
  const listed = got.flat().map(x => x.ev);
  const own = ownAll
    .filter(ev => !seen.has(ev.idEvent) && seen.add(ev.idEvent) && riyadhDay(toDate(ev)) === day && !listed.some(l => sameGame(l, ev)))
    .map(ev => ({ev, rank: TOP_LEAGUES.length, lg: leagueAr(ev) || ev.strLeague || ''}));
  const isMine = ev => mine.has(String(ev.idHomeTeam)) || mine.has(String(ev.idAwayTeam)) || mineNames.has(teamKey(ev.strHomeTeam)) || mineNames.has(teamKey(ev.strAwayTeam));
  TODAY_GAMES = [...got.flat(), ...own].filter(Boolean).map(x => Object.assign(x, {t: toDate(x.ev).getTime(), mine: isMine(x.ev)}))
    .sort((a, b) => (gameState(b, now) === 'live') - (gameState(a, now) === 'live') || isFinal(b.ev) - isFinal(a.ev) || b.mine - a.mine || a.rank - b.rank || a.t - b.t);
  renderMatches();
}
// short names for the bottom row (the full ones are in the followed teams' card)
const SHORT_TEAM = {'مانشستر يونايتد': 'مان يونايتد', 'مانشستر سيتي': 'مان سيتي', 'توتنهام هوتسبير': 'توتنهام', 'باريس سان جيرمان': 'باريس',
  'بايرن ميونخ': 'بايرن', 'بوروسيا دورتموند': 'دورتموند', 'أتلتيكو مدريد': 'أتلتيكو', 'نيوكاسل يونايتد': 'نيوكاسل', 'وست هام يونايتد': 'وست هام',
  'برايتون آند هوف ألبيون': 'برايتون', 'ولفرهامبتون واندررز': 'وولفز', 'نوتنغهام فورست': 'نوتنغهام', 'كريستال بالاس': 'كريستال بالاس',
  'إنتر ميلان': 'الإنتر', 'إيه سي ميلان': 'ميلان', 'ريال سوسيداد': 'سوسيداد', 'ريال بيتيس': 'بيتيس', 'أتلتيك بلباو': 'بلباو',
  'سبورتينغ لشبونة': 'سبورتينغ', 'آر بي لايبزيغ': 'لايبزيغ', 'باير ليفركوزن': 'ليفركوزن', 'أولمبيك مارسيليا': 'مارسيليا', 'أولمبيك ليون': 'ليون'};
const shortTeam = n => { n = String(n || '').replace(/^نادي\s+/, '').trim(); if(SHORT_TEAM[n]) return SHORT_TEAM[n];
  const w = n.split(/\s+/); return n.length > 13 && w.length > 2 ? w.slice(0, 2).join(' ') : n; };
// a game that will not be played (or not finished) today, and what to call it
const OFF_STATUS = [[/postpon|^PST$|delay/i, 'تأجلت المباراة'], [/cancel|^CANC$/i, 'أُلغيت المباراة'],
  [/abandon|^ABD$/i, 'أُوقفت المباراة'], [/suspend|interrupt|^SUSP$|^INT$/i, 'متوقفة مؤقتاً']];
const offLabel = ev => { const s = String(ev.strStatus || '').trim(), m = s && OFF_STATUS.find(([re]) => re.test(s)); return m ? m[1] : ''; };
function gameState(x, now){
  const ev = x.ev, scored = ev.intHomeScore != null && ev.intAwayScore != null;
  if(offLabel(ev)) return 'off';
  if(FINAL.includes((ev.strStatus || '').toUpperCase()) || (scored && now > x.t + 2.5*3600000)) return 'done';
  if(now >= x.t) return now < x.t + 3*3600000 ? 'live' : 'done';   // no source gave its end: over by then, even after penalties
  return 'next';
}
// a competition's own logo, kept once found
const LEAGUE_ART=(()=>{try{return JSON.parse(localStorage.getItem('league-art')||'{}');}catch(e){return {};}})();
const LEAGUE_ART_PENDING=new Set();
function leagueLogo(ev){
 const id=String(ev.idLeague||'');
 const img=u=>u ? `<img class="lgo" src="${esc(tiny(u))}" alt="">` : '';
 if(ev.strLeagueBadge)return img(ev.strLeagueBadge);
 if(id && !LEAGUE_ART[id] && !LEAGUE_ART_PENDING.has(id)){
  LEAGUE_ART_PENDING.add(id);
  sdbGet('lookupleague.php?id='+encodeURIComponent(id),true).then(j=>{const l=j&&j.leagues&&j.leagues[0];if(l&&l.strBadge){LEAGUE_ART[id]=l.strBadge;try{localStorage.setItem('league-art',JSON.stringify(LEAGUE_ART));}catch(e){}renderMatches();}}).catch(()=>{});
 }
 return img(LEAGUE_ART[id]);
}
// when it is played, in the small box: the day and the date, then the time of kick-off, or what it has come to
const whenBox = (x, said) => bx(offLabel(x.ev) || `${esc(IDF(GREG,{timeZone:CONFIG.timezone,weekday:'long',day:'numeric',month:'long'}).format(x.t).replace('،',''))}<i>|</i>${said || fmtTime(x.t)}`, 'at');
// a game's state in words: «الدقيقة 55», «انتهت»
function gameWhen(x, now){
 const st=gameState(x,now);
 if(st==='off') return offLabel(x.ev);
 if(st==='live') return `<span class="nowlive">${matchMinute(x.ev)}</span>`;
 return st==='done' ? 'انتهت' : '';
}
// who is ahead: «win» and «lose» once the game is over; nothing for a draw, before kick-off or while it is on
function sides(ev, st, scored){
 const h=+ev.intHomeScore, a=+ev.intAwayScore;
 return !scored || st!=='done' || h===a ? ['',''] : h>a ? [' win',' lose'] : [' lose',' win'];
}
const tiny=u=>/thesportsdb/.test(u) ? u+'/tiny' : u;
const teamCrest=b=>`<span class="crest">${b?`<img src="${esc(tiny(b))}" alt="">`:ic('ball')}</span>`;
// the score, once it has begun
const score=x=>`<bdi dir="rtl">${+x.ev.intHomeScore} : ${+x.ev.intAwayScore}</bdi>`;
const isScored=(ev,st)=>ev.intHomeScore!=null && ev.intAwayScore!=null && (st==='live' || st==='done');
// today's game in its panel: the crests over the names, the competition between them, then the day, the date and the time
function todaySlot(x, now){
 const ev=x.ev, st=gameState(x,now), scored=isScored(ev,st), [hs,as]=sides(ev,st,scored);
 const side=(n,id,b,c)=>`<div>${teamCrest(b)}<div class="m${c}">${esc(shortTeam(teamAr(n,id)))}</div></div>`;
 return `<div class="gm ${st}">${side(ev.strHomeTeam,ev.idHomeTeam,ev.strHomeTeamBadge,hs)}<div class="cp">${isFinal(ev) ? '' : leagueLogo(ev)}${roundTag(ev)}<span class="l">${esc(x.lg || ev.strLeague || '')}</span>${scored ? `<div class="n48">${score(x)}</div>` : ''}</div>${side(ev.strAwayTeam,ev.idAwayTeam,ev.strAwayTeamBadge,as)}${whenBox(x)}</div>`;
}
// one of the followed teams' games on the turning card, in the same order
function fixtureRow(x, now){
 const ev=x.ev, st=gameState(x,now), scored=isScored(ev,st), [hs,as]=sides(ev,st,scored);
 const side=(n,id,b,c)=>`<div>${teamCrest(b)}<div class="one${c}">${esc(shortTeam(teamAr(n,id)))}</div></div>`;
 return `<li class="fx ${st}">${side(ev.strHomeTeam,ev.idHomeTeam,ev.strHomeTeamBadge,hs)}<div><div class="cp">${leagueLogo(ev)}${esc(x.lg || ev.strLeague || '')}${roundTag(ev)}</div>${scored ? `<div class="n36">${score(x)}</div>` : ''}${whenBox(x,gameWhen(x,now))}</div>${side(ev.strAwayTeam,ev.idAwayTeam,ev.strAwayTeamBadge,as)}</li>`;
}
let MATCH_PAGE = 0;
function matchMinute(ev){
  const progress=String(ev.strProgress || '').trim();
  if(/^(HT|HALF TIME)$/i.test(ev.strStatus || progress))return 'بين الشوطين';
  return /^\d{1,3}(?:\+\d{1,2})?(?:['′]|\s*min)?$/.test(progress) ? `الدقيقة ${progress.replace(/['′]|\s*min/g,'')}` : 'مباشرة';
}
// no game today: the words, and the followed teams' next game so the panel still says something
function noGamesToday(now){
  const next = uniqueFixtures([...teamEvents(), ...TEAM_FIX]).filter(ev => !offLabel(ev) && toDate(ev).getTime() > now).sort((a, b) => toDate(a) - toDate(b))[0];
  const x = next && {ev: next, t: toDate(next).getTime()};
  if(!x) return '<div class="none"><b>لا مباريات اليوم</b></div>';
  const side = (n, id, b) => `<div>${teamCrest(b)}<div class="one">${esc(shortTeam(teamAr(n, id)))}</div></div>`;
  return `<div class="nog"><span>لا مباريات اليوم، وهذه القادمة لفرقك</span><div class="ng">${side(next.strHomeTeam, next.idHomeTeam, next.strHomeTeamBadge)}`
    + `<div>${roundTag(next) || leagueLogo(next)}${esc(leagueAr(next) || next.strLeague || '')}</div>${side(next.strAwayTeam, next.idAwayTeam, next.strAwayTeamBadge)}</div>${whenBox(x)}</div>`;
}
// one of today's games at a time; its countdown, minute or end stands in the panel's title
function renderMatches(turn){
  const now = Date.now(), n = TODAY_GAMES.length, row = document.getElementById('match-row'), when = document.getElementById('match-when');
  row.parentNode.classList.toggle('final', n > 0 && isFinal(TODAY_GAMES[(MATCH_PAGE + (turn ? 1 : 0)) % n].ev));
  if(!n){
    const all = TOP_LEAGUES.every(([id]) => TODAY_DONE.has(id));
    // still loading: keep what is shown (the saved games), never a false «none»
    if(all){ setHTML(when, ''); softHTML(row, noGamesToday(now)); }
    else if(TODAY_FAILED.size && TOP_LEAGUES.every(([id]) => TODAY_DONE.has(id) || TODAY_FAILED.has(id)))
      softHTML(row, '<div class="none"><span>تعذّر الوصول إلى مصدر المباريات</span><span class="l">نعيد المحاولة كل 10 دقائق</span></div>');
    else if(!row.querySelector('.gm')) softHTML(row, '<div class="none">تُحمَّل المباريات…</div>');
    return;
  }
  if(turn) MATCH_PAGE++;
  const x = TODAY_GAMES[MATCH_PAGE %= n];
  const p = riyadhParts(new Date(x.t));   // its hourglass runs from the start of the day to the kick-off
  const said = gameState(x, now) === 'next' ? `<span>بعد ${cdn(x.t, 'بدأت')}</span>` + glass(x.t - (p.h * 60 + p.mi || 1440) * 60000, x.t) : gameWhen(x, now);
  if(softKey(said) !== when.__s){ when.__s = softKey(said); setHTML(when, said); tickGlass(); }
  softHTML(row, todaySlot(x, now));
}

async function fetchLast(id){
  const r = await fetch(`https://www.thesportsdb.com/api/v1/json/${CONFIG.sportsKey}/eventslast.php?id=${id}`,{cache:'no-store'});
  if(!r.ok) throw 0;
  const j = await r.json();
  return j.results || [];
}
async function loadMatches(){
  // never throw away a good fixture or result on a failed refresh
  let answered = 0;
  await Promise.all(CONFIG.teamIds.map(async id=>{
    try{
      const ev = await fetchNext(id); answered++;
      if(ev){ if(MATCHES[id] && MATCHES[id].idEvent !== ev.idEvent) keepResult(id, MATCHES[id]); MATCHES[id] = ev; }
    }catch(e){}
    try{ const l = await fetchLast(id); answered++; if(l.length) RESULTS[id] = l; }catch(e){}
  }));
  if(!answered && CONFIG.teamIds.length) return;    // offline: keep what is shown (the saved panels)
  buildToday();   // a followed team's game today joins today's games
  renderAlerts();
  if(CONFIG.panel === 'matches') renderPanel();
}

async function fetchT(url, ms){
  const c = new AbortController(); const id = setTimeout(()=>c.abort(), ms||12000);
  try{ return await fetch(url,{cache:'no-store', signal:c.signal}); }
  finally{ clearTimeout(id); }
}

const SKIP_TYPES = ['News','Talk Show','Sports','Game Show'];
let NET_OK = 0;   // answers received; a refresh that got none must not replace what is on screen
async function getJSON(url, fallback){
  try{ const r = await fetchT(url, 12000); if(!r.ok) return fallback; const j = await r.json(); NET_OK++; return j; }
  catch(e){ return fallback; }
}
async function loadWeek(){
  const F = CONFIG.shows, seen = new Set(), out = [], answered = NET_OK;
  const days = [];
  for(let i=0;i<7;i++) days.push(IDF('en-CA',{timeZone:CONFIG.timezone}).format(new Date(Date.now()+i*86400000)));
  const inWeek = d => d && d >= days[0] && d <= days[6];
  const add = (s, e, picked) => {
    if(!s || !s.name || seen.has(s.name)) return;
    seen.add(s.name);
    const prem = e.number === 1;
    out.push({
      name: s.name,
      ep: e.season ? `الموسم ${e.season}` + (prem ? '' : `، الحلقة ${e.number}`) : '',
      date: e.airdate || '',
      rating: (s.rating && s.rating.average) || 0,
      prem, picked
    });
  };

  // shows picked one by one: their next episode, if it airs this week
  const picked = await Promise.all(F.ids.map(id => getJSON(`https://api.tvmaze.com/shows/${id}?embed=nextepisode`, null)));
  picked.forEach(s => {
    const e = s && s._embedded && s._embedded.nextepisode;
    if(e && inWeek(e.airdate)) add(s, e, true);
  });

  // the schedule, narrowed by genre and language; skipped when only picked shows were chosen
  if(!F.ids.length || F.genres.length || F.langs.length){
    const lists = await Promise.all(days.flatMap(dt => [
      getJSON(`https://api.tvmaze.com/schedule/web?date=${dt}`, []),
      ...F.countries.map(c => getJSON(`https://api.tvmaze.com/schedule?country=${encodeURIComponent(c)}&date=${dt}`, []))
    ]));
    lists.flat().forEach(e => {
      const s = e.show || (e._embedded && e._embedded.show) || {};
      if(s.type && SKIP_TYPES.includes(s.type)) return;
      if(s.genres && s.genres.includes('Soap')) return;   // no daytime soaps
      if(!e.number || e.number < 1) return;
      if(e.season && e.season > 15) return;               // keep it to real series
      if(((s.rating && s.rating.average) || 0) < F.minRating) return;
      if(F.genres.length && !(s.genres || []).some(g => F.genres.includes(g))) return;
      if(F.langs.length && !F.langs.includes(s.language)) return;
      add(s, e, false);
    });
  }

  // nothing answered (offline): keep the saved list if one is shown
  if(NET_OK === answered && document.querySelector('#week-list li:not(.empty)')) return;
  if(out.length){                                   // keep the last good list on a failed refresh
    WEEK_POOL = out.sort((a,b)=> (b.picked - a.picked) || (b.prem - a.prem) || a.date.localeCompare(b.date)).slice(0, 50);
  }
  renderPanel();
}
// «هذا الأسبوع»: five of the week's new episodes, the next five on the card's next round
const WEEK_ROWS = 5;
let WEEK_POOL = [];
function weekSlide(){
  const n = WEEK_POOL.length, start = ROUND * WEEK_ROWS % n;
  const rows = Array.from({length: Math.min(WEEK_ROWS, n)}, (_, i) => WEEK_POOL[(start + i) % n]);
  return {ic: 'tv', title: 'هذا الأسبوع', rows: rows.map(o => `<li class="tk">${ic('tv')}<div class="ep"><b class="nm" dir="auto">${esc(o.name)}</b><small class="l">${o.ep}</small></div>`
    + `<span class="l"><b>${o.date ? esc(IDF(GREG,{timeZone:CONFIG.timezone,weekday:'long'}).format(new Date(o.date+'T12:00:00Z'))) : ''}</b>${o.rating ? 'التقييم ' + o.rating.toFixed(1) : ''}</span></li>`)};
}

// ---------- the turning card ----------
// It always turns: what was picked in the app is its first card, then the rest. Each card gives its icon (ic), its
// title, its rows and, for a text in the middle, txt.
let FORECAST = [];
const ROTATES = () => CONFIG.panel !== 'none';
function pickedSlide(){
  const P = CONFIG.panel;
  if(P === 'shows') return WEEK_POOL.length ? weekSlide() : null;
  if(P === 'prayers' || P === 'home') return {ic: 'dome', title: 'مواقيت اليوم', rows: prayerRows()};
  if(P === 'forecast') return {ic: 'sun', title: 'الطقس', rows: forecastRows()};
  return null;   // verse: its cards are the rest; matches: already one of them
}

let CARD_TURN = 0, ROUND = 0;   // the card shown, and how many times all of them have come round
// morning adhkar from Fajr to Dhuhr, evening adhkar from Asr to Isha; each turn of the card shows the next one.
// Every dhikr was found word for word in the six books
const ADHKAR = __ADHKAR__;   // assets/shared/adhkar.json
const COUNT_WORD = n => n === 1 ? 'مرة واحدة' : n === 3 ? 'ثلاث مرات' : n === 10 ? 'عشر مرات' : n === 100 ? 'مئة مرة' : n + ' مرات';
function adhkarTime(){
  const p = riyadhParts(), m = p.h*60 + p.mi;
  if(m >= minutesOf('Fajr', 4*60+30) && m < minutesOf('Dhuhr', 12*60)) return 'm';
  if(m >= minutesOf('Asr', 15*60) && m < minutesOf('Isha', 19*60)) return 'e';
  return null;
}
function dhikrSlide(when){
  const list = ADHKAR.filter(x => x.when === when || x.when === 'b');
  const x = list[ROUND % list.length];
  const src = Object.keys(x.found).join(' و');
  const body = x.quran ? `<span class="orn">﴿</span>${esc(x.text)}<span class="orn">﴾</span>` : esc(x.text);
  return {ic: when === 'm' ? 'sun' : 'moon', txt: 1, title: (when === 'm' ? 'أذكار الصباح' : 'أذكار المساء') + ` · ${ROUND % list.length + 1}/${list.length}`,
    rows: [x.title ? `<li class="mh">${esc(x.title)}</li>` : '', `<li class="quote jl">${body}</li>`,
      `<li class="src">${COUNT_WORD(x.count)}، ${x.quran ? 'ثبت فضلها صباحًا ومساءً في ' : 'رواه '}${esc(src)}</li>`]};
}
// «ملخص اليوم»: from Fajr until 11 in the morning, the first card: weather, tasks, the day's first game, the next
// prayer and the nearest occasion
function summaryTime(){
  const p = riyadhParts(), m = p.h*60 + p.mi;
  return m >= minutesOf('Fajr', 4*60+30) && m < 11*60;
}
function summarySlide(){
  const row = (icon, label, v) => `<li class="sm">${tl(icon)}<span class="k">${label}</span><span class="one">${v}</span></li>`;
  const rows = [], t = FORECAST[0];
  if(t) rows.push(row(wxIcon(t.code, false), 'الطقس', `${sky(t)}، من ${deg(t.lo)}° إلى ${deg(t.hi)}°`));
  const now = Date.now(), today = todayKey();
  const open = myTasks().filter(x => !x.done), dueToday = open.filter(x => x.due && x.due.slice(0, 10) === today);
  const rems = todaysReminders().filter(x => !x.past);
  const firstR = rems[0];
  rows.push(row('check', 'مهامي', open.length || rems.length
    ? [open.length ? `${ar(open.length)} ${open.length >= 3 && open.length <= 10 ? 'مهام' : 'مهمة'}${dueToday.length ? ` (${ar(dueToday.length)} اليوم)` : ''}` : '',
       firstR ? `أقرب تذكير: ${esc(firstR.r.text)} <small>${fmt12(firstR.h, firstR.mi)}</small>` : ''].filter(Boolean).join('، ')
    : 'لا مهام ولا تذكيرات اليوم'));
  const mine = teamEvents().filter(ev => riyadhDay(toDate(ev)) === today).sort((a, b) => toDate(a) - toDate(b))[0];
  const g = mine || (TODAY_GAMES[0] && TODAY_GAMES[0].ev);
  rows.push(row('ball', mine ? 'فريقك' : 'المباريات', g ? `${esc(shortTeam(teamAr(g.strHomeTeam, g.idHomeTeam)))} × ${esc(shortTeam(teamAr(g.strAwayTeam, g.idAwayTeam)))} <small>${fmtTime(toDate(g))}${channelOf(g) ? '، ' + esc(channelOf(g)) : ''}</small>` : 'لا مباريات مهمة اليوم'));
  if(PRAYERS.length){
    const pp = riyadhParts(), mins = pp.h*60 + pp.mi, nx = PRAYERS.find(x => x.h*60 + x.mi > mins);
    if(nx) rows.push(row('dome', 'الصلاة', `${prayerName(nx)} ${fmt12(nx.h, nx.mi)} <small>بعد ${leftTo(nx.h*60 + nx.mi - mins)}</small>`));
  }
  return {ic: 'list', title: 'ملخص اليوم', rows};
}
const tag = (kind, f) => (f.kind = kind, f);
function todaysFamily(){ return GUEST() ? [] : familyList().filter(x => x.days === 0); }
function bdaySlide(){
  const x = todaysFamily()[0], f = x.f || {}, files = CTRL.files || {}, ph = f.id && files['fam-' + f.id] && files['fam-' + f.id].size > 0;
  const name = esc(String(f.name || '').replace(/^(عيد\s+)?ميلاد\s+/, ''));
  const wish = x.ic === 'birthday' ? `كل عام وأنت بخير يا ${name}` : x.ic === 'anniv' ? 'كل عام وأنتم بخير' : esc(x.o.greet);
  const photo = ph ? `<span class="ph" style="background-image:url('${esc(TV(`/file/fam-${f.id}?v=${files['fam-' + f.id].at}`))}')"></span>` : `<span class="ph">${occIcon(x.ic)}</span>`;
  return {ic: 'gift', title: 'مناسبة اليوم · ' + (f.name || ''), rows: [`<li class="bday">${photo}<b class="n48 gold">${wish}</b>${x.ord ? `<span class="l">${ageBox(x.ord)}</span>` : ''}</li>`]};
}
function cardSlides(){
  const day = riyadhDayNumber(), slides = [];
  const dk = adhkarTime();
  if(kahfTime()) slides.push(tag('kahf', () => ({ic: 'book', txt: 1, title: 'سورة الكهف', rows: [
    '<li class="quote jl">«من قرأ سورة الكهف في يوم الجمعة أضاء له من النور ما بين الجمعتين»</li>',
    '<li class="src">رواه الحاكم والبيهقي، وصححه الألباني</li>',
    `<li class="bio">${KAHF_AUDIO ? 'تُتلى الآن بصوت ماهر المعيقلي، زر OK يوقفها' : 'زر OK في الريموت يشغّلها بصوت ماهر المعيقلي'}</li>`]})));
  const occ = umqOccasionToday();
  if(occ) slides.push(() => ({ic: 'moon', txt: 1, title: occ.nameAr, rows: [`<li class="quote">${esc(occ.descriptionAr)}</li>`]
    .concat(occ.virtueAr ? [`<li class="bio">${esc(occ.virtueAr)}</li>`] : [])}));
  const picked = pickedSlide();
  if(picked && picked.rows.length) slides.push(() => pickedSlide() || quoteOfDay());
  if(GUEST()) slides.push(() => guestSlide());
  if(todaysFamily().length && cardOn('family')) slides.push(() => bdaySlide());
  if(summaryTime() && cardOn('summary')) slides.push(tag('summary', () => summarySlide()));
  if(dk && ADHKAR.length && cardOn('adhkar')) slides.push(tag('dhikr', () => dhikrSlide(dk)));
  if(CTRL.wird && CTRL.wird.on !== false && cardOn('wird')) slides.push(tag('wird', () => wirdSlide()));
  if(VERSES.length && cardOn('verse')) slides.push(() => verseOfDay(day));
  if(HADITH.length && cardOn('hadith')) slides.push(() => hadithOfDay(day));
  if(WISDOM.length && cardOn('wisdom')) slides.push(() => wisdomOfDay(day));
  const own = (CTRL.picks || []).filter(w => w && w.text);
  if(own.length && cardOn('wisdom')) slides.push(() => wisdomOfDay(day, own));
  if(cardOn('tasks') && (myTasks().some(t => !t.done) || todaysReminders().length)) slides.push(() => tasksSlide());
  if(cardOn('stars')){   // every child's card on the family screen; a child's own on theirs
    const sc = SCREEN();
    KIDS().filter(k => sc.id === 'family' || k.id === sc.id).forEach(k => slides.push(() => starsSlide(k)));
  }
  const bt = nextBedtime();
  if(bt && cardOn('bedtime') && bt.t - Date.now() <= 3*3600000) slides.push(() => bedtimeSlide());
  if(cardOn('series') && seriesItems().length) slides.push(tag('series', () => seriesSlide()));

  const m = matchCard();
  if(m.length && cardOn('matches')) slides.push(() => ({ic: 'ball', title: 'مباريات فرقك', rows: m}));
  return slides;
}
// today's occasion in the official list, by the official Hijri date (or Umm al-Qura's own when it has not answered)
function umqOccasionToday(){
  const u = umqToday();
  let m, d;
  if(u){ m = u.hijriDate.month; d = u.hijriDate.day; }
  else{
    const hp = IDF('en-u-ca-islamic-umalqura', {timeZone: CONFIG.timezone, day: 'numeric', month: 'numeric'}).formatToParts(new Date()).reduce((a, x) => (a[x.type] = x.value, a), {});
    m = +String(hp.month).replace(/[^0-9]/g, ''); d = +String(hp.day).replace(/[^0-9]/g, '');
  }
  return UMQ_OCC.find(x => x.month === m && x.day === d && !x.isHistorical) || null;
}
// Thursday from Maghrib to Friday's Maghrib
function kahfTime(){
  const p = riyadhParts(), mins = p.h*60 + p.mi, wd = weekdayOf(new Date()), mg = minutesOf('Maghrib', 18*60);
  return (wd === 'Thu' && mins >= mg) || (wd === 'Fri' && mins < mg);
}
const KAHF_URL = 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/018.mp3';
let KAHF_AUDIO = null;
function kahfStop(){ if(KAHF_AUDIO){ KAHF_AUDIO.pause(); KAHF_AUDIO = null; quiet({hold: 0}); } }
function kahfToggle(){
  if(KAHF_AUDIO) kahfStop(); else { quiet({hold: 5400}); kahfPlay(0); }
  renderPanel();
}
// cut off (the network, the source), it goes on by itself from the same place until it is over or stopped
function kahfPlay(from){
  const a = KAHF_AUDIO = new Audio(KAHF_URL), mine = () => KAHF_AUDIO === a, over = () => { if(mine()){ kahfStop(); renderPanel(); } };
  let at = from, seen = Date.now(), gone = false;
  const again = () => { if(gone || !mine()) return; gone = true; clearInterval(look); a.pause(); setTimeout(() => { if(mine()) kahfPlay(at); }, 5000); };
  const look = setInterval(() => {
    if(!mine()) clearInterval(look);
    else if(a.currentTime > at + .2){ at = a.currentTime; seen = Date.now(); }
    else if(Date.now() - seen > 20000) again();
  }, 2000);
  if(from) a.currentTime = from;
  a.onended = over; a.onerror = again;
  a.play().catch(e => { if(e.name === 'NotAllowedError') over(); else if(e.name !== 'AbortError') again(); });
}
// OK on the remote (the app asks first): the card on screen has its own action, else the app does its own
window.cardAction = () => {
  const m = CTRL.message;
  if(m && document.getElementById('msgbox').classList.contains('on')){ MSG_HIDDEN = m.at; renderMessage(); return true; }   // OK hides the message here
  if(CTRL.clipUp) return false;   // OK closes it
  if(LIVE()) return ADHAN_ACTIVE || closeDua();   // OK closes the broadcast, not one that waits unseen for the adhan
  const all = cardSlides(), cur = all.length && all[CARD_TURN % all.length];
  if(cur && cur.kind === 'kahf'){ kahfToggle(); return true; }
  return false;
};
function rotatingCard(){
  const slides = cardSlides();
  const dots = document.getElementById('card-dots');
  dots.innerHTML = slides.length > 1
    ? slides.map((_, i) => `<i class="${i === CARD_TURN % slides.length ? 'on' : ''}"></i>`).join('') : '';
  return slides.length ? slides[CARD_TURN % slides.length]() : quoteOfDay();
}
function navigateCard(d){
  if(closeDua())return;   // the dua after the adhan: left or right closes it
  if(ADHAN_ACTIVE)return;
  const n=cardSlides().length;if(!n)return;CARD_TURN=((CARD_TURN+d)%n+n)%n;crossfade(document.getElementById('week-list'),renderPanel,document.getElementById('week-hd'));
}
window.navigateCard=navigateCard;
function turnCard(){
  if(ADHAN_ACTIVE)return;
  const n = cardSlides().length;
  // the card the household clock gives: every TV shows the same one
  CARD_TURN = Math.floor(Date.now() / cardMs());
  if(n) ROUND = Math.floor(CARD_TURN / n);
  crossfade(document.getElementById('week-list'), renderPanel, document.getElementById('week-hd'));
}

// «الورد اليومي»: the household reads N pages a day (set on the phone page, which marks them read); the card shows
// today's pages a part at a time, with the khatma's progress. The text: api.alquran.cloud, quran-simple (Tanzil), as is.
let WIRD_PAGES = {};
async function wirdLoad(page){
  if(WIRD_PAGES[page]) return WIRD_PAGES[page];
  try{ const c = JSON.parse(localStorage.getItem('wird:' + page) || 'null'); if(c){ WIRD_PAGES[page] = c; return c; } }catch(e){}
  const j = await getJSON(`https://api.alquran.cloud/v1/page/${page}/quran-simple`, null);
  const a = j && j.data && j.data.ayahs;
  if(!a || !a.length) return null;
  const v = a.map(x => ({s: x.surah.number, n: x.numberInSurah, name: x.surah.name, t: x.text}));
  WIRD_PAGES[page] = v;
  try{ localStorage.setItem('wird:' + page, JSON.stringify(v)); }catch(e){}
  return v;
}
function wirdState(){
  const w = CTRL.wird || {}, per = Math.min(20, Math.max(1, +w.perDay || 1));
  const page = Math.min(604, Math.max(1, +w.page || 1));
  const doneToday = w.lastDone === todayKey();
  return {per, page, doneToday, pages: Array.from({length: per}, (_, i) => page + i).filter(x => x <= 604)};
}
const BASMALA = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
function wirdParts(st){
  const ayahs = st.pages.flatMap(p => WIRD_PAGES[p] || []);
  const parts = [];
  let cur = [], len = 0;
  ayahs.forEach(a => {
    const L = a.t.length + (a.n === 1 ? 60 : 0);
    if(cur.length && len + L > 420){ parts.push(cur); cur = []; len = 0; }
    cur.push(a); len += L;
  });
  if(cur.length) parts.push(cur);
  return parts;
}
function wirdSlide(){
  if(+(CTRL.wird || {}).page > 604) return {ic: 'book', title: 'الورد اليومي', rows: ['<li class="mid"><b class="big gold">ختمتم القرآن الكريم</b><span>تقبّل الله منكم. ابدأ ختمة جديدة من الجوال</span></li>']};
  const st = wirdState(), pct = Math.round((st.page - 1) / 604 * 100);
  const prog = `<li class="wp"><span>الختمة ${pct}%</span><span class="bar"><i style="width:${pct}%"></i></span><span>صفحة ${st.page} من 604</span></li>`;
  if(st.doneToday)
    return {ic: 'book', title: 'الورد اليومي', rows: [`<li class="mid"><b class="big gold">تم ورد اليوم</b><span>تقبّل الله منكم. ورد الغد من الصفحة ${st.page}</span></li>`, prog]};
  st.pages.forEach(p => { if(!WIRD_PAGES[p]) wirdLoad(p).then(v => { if(v) renderPanel(); }); });
  const parts = wirdParts(st);
  if(!parts.length) return {ic: 'book', title: 'الورد اليومي', rows: [`<li class="empty">تُحمَّل الصفحة ${st.page}…</li>`, prog]};
  const k = ROUND % parts.length, part = parts[k], rows = [];
  let text = '';
  part.forEach(a => {
    let t = a.t;
    if(a.n === 1){
      if(text){ rows.push(`<li class="quote wird jl">${text}</li>`); text = ''; }
      rows.push(`<li class="sh">${esc(a.name)}</li>`);
      if(a.s !== 1 && a.s !== 9 && t.startsWith(BASMALA)){ rows.push(`<li class="sh">${BASMALA}</li>`); t = t.slice(BASMALA.length).trim(); }
    }
    text += `${esc(t)} <span class="an">﴿${ar(a.n)}﴾</span> `;
  });
  if(text) rows.push(`<li class="quote wird jl">${text}</li>`);
  rows.push(prog);
  const last = st.pages[st.pages.length - 1], range = st.pages.length > 1 ? `الصفحات ${st.pages[0]}–${last}` : `الصفحة ${st.page}`;
  return {ic: 'book', txt: 1, title: `الورد اليومي · ${range}${parts.length > 1 ? ` · ${k + 1}/${parts.length}` : ''}`, rows};
}
function wirdAlerts(){
  const w = CTRL.wird;
  if(!w || w.on === false || wirdState().doneToday) return [];
  const p = riyadhParts();
  return p.h*60 + p.mi >= minutesOf('Isha', 19*60) ? [pill('wird', 'الورد: لم يُقرأ ورد اليوم بعد')] : [];
}
// «مختارات»: one a day — a proverb and its story, a verse (classical, or nabati in the spoken tongue), a saying; each
// with whose it is and where it is from. The household's own (the phone page: a poet of today, a line they love) have
// their own card, one a day too.
const WISDOM = __WISDOM__;   // assets/shared/wisdom-ar.json
const PICK_KIND = {proverb:'مثل', folk:'مثل شعبي', verse:'شعر', nabati:'شعر عامي', saying:'قول مأثور'};
function wisdomOfDay(day, own){
  const list = own || WISDOM, w = list[day % list.length], poem = w.k === 'verse' || w.k === 'nabati';
  const lines = String(w.text).split(/\s*(?:…|\n)\s*/).filter(Boolean).map(esc);
  const row = (c, t) => t ? `<li class="${c}">${esc(t)}</li>` : '';
  return {ic: 'pen', txt: 1, title: (own ? 'من اختياركم · ' : 'مختارات · ') + (PICK_KIND[w.k] || 'شعر'), rows: [
    `<li class="quote">${poem ? lines.join('<br>') : `«${lines.join(' ')}»`}</li>`,
    row('of', w.who), row('bio', w.note || w.bio), row('src', w.src && 'المصدر: ' + w.src)]};
}

// a text's size: large for a short verse, smaller for a longer one, and then the largest that fits the card
function fitCard(ul){
  const q = ul.querySelector('.quote');
  if(!q) return;
  const n = [...ul.querySelectorAll('.quote')].reduce((a, x) => a + x.textContent.replace(/[\u064B-\u0652\u0670]/g, '').length, 0);
  const plain = q.matches('.hadith, .wird');
  let px = plain ? (n < 150 ? 38 : 32) : n < 32 ? 56 : n < 70 ? 46 : n < 150 ? 38 : 30;
  for(; px > 14; px -= 2){
    ul.style.setProperty('--q', (px / 19.2).toFixed(3) + 'vw');
    if(ul.scrollHeight <= ul.clientHeight + 1) break;
  }
  // verses and hadiths fill their lines from edge to edge, the last one from the right; one that is a single line stands in the middle
  ul.querySelectorAll('.jl').forEach(x => { x.classList.remove('solo'); x.classList.toggle('solo', x.offsetHeight < 1.5 * parseFloat(getComputedStyle(x).lineHeight)); });
}

function renderPanel(){
  const ul = document.getElementById('week-list'), s = rotatingCard();
  setHTML(document.getElementById('week-hd'), tl(s.ic || 'book') + `<span class="one">${esc(s.title)}</span>`);
  ul.className = s.txt ? 'txt' : '';
  setHTML(ul, s.rows.join(''));
  if(s.txt) fitCard(ul);
  fitNames(ul.querySelectorAll('.posters .nm'), 18);
  ul.querySelectorAll('.nm,.one').forEach(el => fitName(el, 20, true));
}

function prayerRows(){
  if(!DAY_TIMES) return [];
  const p = riyadhParts(), now = p.h * 60 + p.mi;
  const names = {Fajr:'الفجر', Sunrise:'الشروق', Dhuhr:isFriday() ? 'الجمعة' : 'الظهر', Asr:'العصر', Maghrib:'المغرب', Isha:'العشاء'};
  let next = null;
  return Object.keys(names).filter(k => DAY_TIMES[k]).map(k => {
    const [h, mi] = String(DAY_TIMES[k]).split(':').map(Number);
    const at = h * 60 + mi;
    let cls = at < now ? 'ok' : '';
    if(at >= now && !next){ next = k; cls = 'go'; }
    return `<li class="tk ${cls}">${ic(k === 'Sunrise' ? 'sun' : 'dome')}<span>${names[k]}</span><span class="n36">${fmt12(h, mi)}</span></li>`;
  });
}

// the weather hour by hour, as last heard: the temperature, how it feels, the code (or 'dust') and the source's own word
let HOURS = [];
const wxNow = () => HOURS.filter(h => h.t <= Date.now()).pop() || HOURS[0];
const sky = w => w.word || WX_CODES[w.code] || '';
const deg = v => { const r = Math.round(v); return r - v === .5 && r % 2 ? r - 1 : r; };   // 10.5 is 10 and 11.5 is 12, as the Center's app showed them
const dayName = (d, i) => i === 0 ? 'غدًا' : esc(IDF(GREG,{timeZone:'UTC',weekday:'long'}).format(new Date(d.date + 'T12:00:00Z')));
function forecastRows(){
  return FORECAST.map((d, i) => `<li class="tk">${ic(wxIcon(d.code, false))}<span>${i ? dayName(d, i - 1) : 'اليوم'} <small class="l">${sky(d)}</small></span><span class="n36">${deg(d.hi)}° <small class="l">${deg(d.lo)}°</small></span></li>`);
}
// the weather's panel: now, how it feels, today's range, and the next four days; what to wear when it is cold
function weatherPanel(){
  const w = wxNow();
  if(!FORECAST.length || !w) return hd('sun', 'الطقس') + '<div class="l">يُحمَّل الطقس…</div>';
  const t = FORECAST[0], tip = coatTip(), night = isNight(), icon = wxIcon(w.code, night);
  return hd(icon, 'الطقس', sky(w) + (tip ? `<span class="coat">${ic('coat')}${tip}</span>` : ''))
    + `<div class="wx"><div><div class="w0">${ic(icon)}<span class="n48">${deg(w.temp)}°</span></div><div class="l">المحسوسة ${deg(w.feels)}°</div><div class="l">من ${deg(t.lo)}° إلى ${deg(t.hi)}°</div></div>`
    + `<div class="days">${FORECAST.slice(1, 5).map((d, i) => `<div>${dayName(d, i)}${ic(wxIcon(d.code, false))}<b>${deg(d.hi)}°</b> ${deg(d.lo)}°</div>`).join('')}</div></div>`;
}

// matches card: results first (the winner bright, the loser faded), then what is still to be played
function matchCard(){
  const now = Date.now(), seen = new Set(), evs = [];
  CONFIG.teamIds.forEach(id => {
    const next = NEXT_LIST[id] || (MATCHES[id] ? [MATCHES[id]] : []);
    next.forEach(ev => { if(ev && ev.idEvent && !seen.has(ev.idEvent)){ seen.add(ev.idEvent); evs.push(MATCHES[id] && MATCHES[id].idEvent === ev.idEvent ? MATCHES[id] : ev); } });
    resultsFor(id).forEach(ev => { if(!seen.has(ev.idEvent)){ seen.add(ev.idEvent); evs.push(ev); } });
  });
  TEAM_FIX.forEach(ev => { if(!seen.has(ev.idEvent)){ seen.add(ev.idEvent); evs.push(ev); } });
  const items = uniqueFixtures(evs).map(ev => ({ev, t: toDate(ev).getTime()}))
    .filter(x => finishedRecently(x.ev, now)
      || (now < x.t + 2.5*3600000 && !FINAL.includes((x.ev.strStatus || '').toUpperCase())
          && x.t - now <= CONFIG.weekWindowDays * 86400000))
    .sort((a, b) => a.t - b.t);
  const done = items.filter(x => finishedRecently(x.ev, now)).slice(-2);
  const rest = items.filter(x => !finishedRecently(x.ev, now));
  // the last result while it is fresh, then the next games: five in all
  return [...done.slice(-1),...rest].slice(0,5).map(x=>fixtureRow({...x,lg:leagueAr(x.ev)},now));
}

// verse one day, hadith the next. Verse texts come from the Quran API via CI (.github/tools/fetch_verses.py), never typed.
const VERSES = __VERSES__;   // assets/shared/verses.json
// hadith: only those .github/tools/verify_hadith.py found in the six books, each shown in full as the book has it,
// isnad and all: parts are ["n", narration] and ["q", the Prophet's words]; source is the book and its number
const HADITH = __HADITH__;   // assets/shared/hadith.json, through src/build.py
function quoteOfDay(){
  const n = riyadhDayNumber(), half = Math.floor(n / 2);
  return VERSES.length && n % 2 === 0 ? verseOfDay(half) : hadithOfDay(half);
}
function verseOfDay(k){
  const v = VERSES[k % VERSES.length];
  return {ic: 'book', txt: 1, title:'آية اليوم', rows:[`<li class="quote jl"><span class="orn">﴿</span>${esc(v.text)}<span class="orn">﴾</span></li>`, `<li class="src">${esc(v.surah)}، الآية ${v.ayah}</li>`]};
}
function hadithOfDay(k){
  const h = HADITH[k % HADITH.length];
  const saw = s => s.replace(/ﷺ/g, '<span class="saw">ﷺ</span>').replace(/[﴿﴾]/g, m => `<span class="orn">${m}</span>`);
  // who narrates it and how it reached us in one colour, on a line of its own; his words, ﷺ, in the other
  const body = h.parts.map(([k, t], i) => k === 'q' ? `«${saw(esc(t))}»` : `<span class="nar${i ? '' : ' by'}">${saw(esc(t))}</span>`).join(' ');
  return {ic: 'book', txt: 1, title:'حديث اليوم', rows:[`<li class="quote hadith jl">${body}</li>`, `<li class="src">${esc(h.source)}</li>`]};
}

const WX_CODES = {
  0:'صحو',1:'صحو غالباً',2:'غائم جزئياً',3:'غائم',45:'ضباب',48:'ضباب متجمد',
  51:'رذاذ',53:'رذاذ',55:'رذاذ كثيف',56:'رذاذ متجمد',57:'رذاذ متجمد',
  61:'مطر خفيف',63:'مطر',65:'مطر غزير',66:'مطر متجمد',67:'مطر متجمد',
  71:'ثلج خفيف',73:'ثلج',75:'ثلج كثيف',77:'حبيبات ثلج',
  80:'زخات خفيفة',81:'زخات مطر',82:'زخات غزيرة',85:'زخات ثلج',86:'زخات ثلج',
  95:'عواصف رعدية',96:'عواصف مصحوبة ببرد',99:'عواصف قوية'
};
// when to put on something heavy: while it feels like 15° or less
function coatTip(){
  const w = wxNow();
  if(!w) return '';
  if(w.feels <= 15) return 'البس شيئًا ثقيلًا';
  const x = HOURS.find(h => h.t > Date.now() && h.feels <= 15);
  return x ? `البس شيئًا ثقيلًا من ${fmtTime(x.t)}` : '';
}
// The weather is the National Center for Meteorology's own: the figures and the words of its app and its site, for the
// next 24 hours and five days. Only while it does not answer is it Open-Meteo's. Dust is said when the source says so,
// never worked out from the particles in the air.
const NCM_SKY = {1:[0,'صحو'],2:[2,'غائم جزئي'],3:[2,'غائم جزئي'],4:[3,'غائم'],5:[63,'أمطار'],6:[63,'أمطار وبرد'],7:[73,'ثلوج'],8:[63,'أمطار'],
  9:[71,'ثلوج خفيفة'],10:[63,'أمطار وبرد'],11:[45,'ضباب خفيف'],12:[45,'ضباب كثيف'],13:[73,'أمطار ثلجية'],14:[95,'سحب رعدية'],
  15:[61,'أمطار خفيفة'],16:['dust','عاصفة رملية']};   // by night its numbers are 100 higher
// where the Center measures each city, when it is not our own point for it: a kilometre or two changes a degree
const NCM_POINTS = __NCM_POINTS__;   // assets/shared/ncm-points.json
function ncmPoint(){
  const p = NCM_POINTS[cityName()];   // a village elsewhere may have a city's name
  return p && Math.hypot(p[0] - PLACE.lat, p[1] - PLACE.lon) < .15 ? p : [PLACE.lat, PLACE.lon];
}
async function askNcm(hour, from, steps, names){
  const q = new URLSearchParams({hour, parameters: names.join(','), model: 'mix', resolution: `PT${hour}H`, coordinate: ncmPoint().join(),
    startdate: new Date(from).toISOString(), enddate: new Date(from + steps * hour * 3600000).toISOString()});
  const r = await fetchT('https://www.ncm.gov.sa/api/meteo/point-query?' + q, 12000);
  if(!r.ok) throw 0;
  const all = (await r.json()).data.data, v = names.map(n => all.find(x => x.parameter === n).coordinates[0].dates);
  return v[0].map((d, i) => ({t: Date.parse(d.date), v: v.map(x => x[i] && x[i].value)}))
    .filter(x => x.v.every(n => typeof n === 'number' && n > -60) && NCM_SKY[x.v[0] % 100])   // it marks what it lacks with -999
    .map(x => { const [code, word] = NCM_SKY[x.v[0] % 100]; return {...x, code, word}; });
}
async function ncmWeather(){
  const now = Date.now(), [hours, days] = await Promise.all([
    askNcm(1, now - now % 3600000, 24, ['weather_symbol_1h:idx', 't_2m:C', 'relative_humidity_2m:p', 'wind_speed_10m:kmh']),
    askNcm(24, Date.parse(todayKey() + 'T00:00:00+03:00'), 4, ['weather_symbol_24h:idx', 't_max_2m_24h:C', 't_min_2m_24h:C'])]);
  if(!hours.length || hours[0].t > now || days.length < 5) throw 0;
  // how it feels: Steadman's formula, from the temperature, the humidity and the wind
  return [hours.map(({t, code, word, v: [, c, rh, kmh]}) => ({t, code, word, temp: c,
      feels: c + .33 * rh / 100 * 6.105 * Math.exp(17.27 * c / (237.7 + c)) - .7 * kmh / 3.6 - 4})),
    days.map(({t, code, word, v: [, hi, lo]}) => ({date: new Date(t + 3*3600000).toISOString().slice(0, 10), code, word, hi, lo}))];
}
async function openMeteo(){
  const r = await fetchT(`https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&timezone=${encodeURIComponent(CONFIG.timezone)}`
    + '&hourly=temperature_2m,apparent_temperature,weather_code&forecast_hours=24&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=5', 12000);
  if(!r.ok) throw 0;
  const {hourly: h, daily: d} = await r.json();
  return [h.time.map((t, i) => ({t: Date.parse(t + ':00+03:00'), code: h.weather_code[i], temp: h.temperature_2m[i], feels: h.apparent_temperature[i]})).filter(x => x.temp != null && x.feels != null),
    d.time.map((t, i) => ({date: t, code: d.weather_code[i], hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i]})).filter(x => x.hi != null && x.lo != null)];
}
async function loadWeather(){
  try{ [HOURS, FORECAST] = await ncmWeather().catch(openMeteo); }catch(e){ return; }   // neither answers: keep what is there
  renderV2();
  if(CONFIG.panel === 'forecast') renderPanel();
}

// sleep mode: the hours come from the phone page (default: midnight until Fajr); it may span midnight
const hm2m = (s, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1]*60 + +m[2] : d; };
function applySleep(){
  const sl = (typeof CTRL !== 'undefined' && CTRL.sleep) || {};
  const p = riyadhParts(), m = p.h*60 + p.mi;
  const from = hm2m(sl.from, 0), to = hm2m(sl.to, minutesOf('Fajr', 4*60+30));
  const inside = from <= to ? (m >= from && m < to) : (m >= from || m < to);
  document.documentElement.classList.toggle('sleep', !sl.off && inside);
}
// night dimming: transparent by day, dark after 21:00 and before 07:00
function applyNight(){
  applySleep();
  const p = riyadhParts();
  const h = p.h + p.mi/60;
  const MAX = 0.46;
  let o = 0;
  if(h >= 23 || h < 5)      o = MAX;
  else if(h >= 21)          o = MAX * (h - 21) / 2;
  else if(h < 7)            o = MAX * (7 - h) / 2;
  const el = document.getElementById('dimmer');
  if(el) el.style.opacity = Math.max(0, Math.min(MAX, o)).toFixed(2);
}

// gentle pixel shift so static text never burns into the panel
const SHIFT_SEQ = [[0,0],[3,2],[0,4],[-3,2],[-3,-2],[0,-4],[3,-2]];
let shiftTick = 0;
function pixelShift(){
  shiftTick = (shiftTick + 1) % SHIFT_SEQ.length;
  const [dx,dy] = SHIFT_SEQ[shiftTick];
  document.querySelector('.stage').style.transform = `translate(${dx}px,${dy}px)`;
  tellShift();
}

// Background photos: the hosted set in photos/ (photos/index.json in the repo). A hosted photo is used only
// once it has loaded; offline, or if it fails, a bundled one is shown, so the screen is never empty.
const PHOTO_BASE = 'https://raw.githubusercontent.com/jolyan20/YorTvNew/master/photos/';
let REMOTE_BGS = (()=>{ try{ return JSON.parse(localStorage.getItem('photoIndex') || '[]'); }catch(e){ return []; } })();

async function loadPhotoIndex(){
  try{
    const r = await fetchT(PHOTO_BASE + 'index.json', 15000);
    if(!r.ok) return;
    const list = (await r.json()).filter(p => p && p.f);
    if(list.length){
      REMOTE_BGS = list;
      try{ localStorage.setItem('photoIndex', JSON.stringify(list)); }catch(e){}
    }
  }catch(e){}
}

let REVEALED = false;
function reveal(){
  if(REVEALED) return;
  REVEALED = true;
  // the fonts may still be arriving: wait for them, briefly
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fonts, new Promise(r => setTimeout(r, 800))])
    .then(() => document.documentElement.classList.add('ready'));
}

function showBackground(url, b){
  const ph = document.querySelector('.photo');
  reveal();
  const next = "url('" + url + "')";
  if(ph.style.backgroundImage === next) return;
  ph.style.backgroundImage = next;
  ph.style.setProperty('--dim', b.v == null ? .3 : b.v);
  document.getElementById('credit').textContent = [b.t, 'واس'].filter(Boolean).join(' · ');   // what it is, and whose
}

// Every 2 days a new random set of 8 hosted photos (Park-Miller generator seeded
// by the 2-day period), a new one every quarter of an hour; by night only photos tagged n (sunsets, night skies).
// Only the photo on screen is downloaded.
const PHOTO_SET = 8, PHOTO_PERIOD_DAYS = 2;   // the change interval: photoMin(), 15 by default
function riyadhDayNumber(){
  const p = riyadhParts();
  return Math.floor(Date.UTC(p.y, p.mo - 1, p.d) / 86400000);
}
function photoSet(n){
  const period = Math.floor(riyadhDayNumber() / PHOTO_PERIOD_DAYS);
  let seed = (period % 2147483646) + 1;
  const pick = [];
  for(let guard = 0; pick.length < Math.min(PHOTO_SET, n) && guard < 1000; guard++){
    seed = (seed * 48271) % 2147483647;
    const k = seed % n;
    if(!pick.includes(k)) pick.push(k);
  }
  return pick;
}
let BG_SLOT = -1, PREFETCHED = false;
function applyBackground(force){
  try {
    const p = riyadhParts();
    const slot = riyadhDayNumber() * (1440 / photoMin()) + Math.floor((p.h * 60 + p.mi) / photoMin());
    const key = slot + (isNight() ? 'n' : 'd');
    if(key === BG_SLOT && !force) return;
    BG_SLOT = key;
    const night = isNight(), tagged = REMOTE_BGS.filter(b => !!b.n === night);
    const pool = tagged.length >= 3 ? tagged : REMOTE_BGS;
    const set = pool.length ? photoSet(pool.length).map(k => pool[k]) : [];
    const local = BGS.find(b => !!b.n === night) || BGS[0];
    if(!set.length){ showBackground(PHOTO_BASE + local.f, local); return; }
    const b = set[slot % set.length], url = PHOTO_BASE + b.f;
    // First photo: wait briefly for the hosted one (the app serves it from disk at once) so the screen
    // doesn't flash a bundled photo first; slow network → bundled one, swapped when the hosted one arrives.
    let done = false;
    const fallback = () => { if(!done && !document.querySelector('.photo').style.backgroundImage) showBackground(PHOTO_BASE + local.f, local); };
    const t = setTimeout(fallback, 1200);
    const img = new Image();
    img.onload = () => { done = true; clearTimeout(t); showBackground(url, b); };
    img.onerror = () => { clearTimeout(t); fallback(); done = true; };
    img.src = url;
    // fetch the rest of the set once, quietly, so the app has each one on disk before its turn
    if(!PREFETCHED){ PREFETCHED = true; setTimeout(() => set.forEach(x => { new Image().src = PHOTO_BASE + x.f; }), 20000); }
  } catch(e) {}
}

// The last painted panels, shown at once on the next start while fresh data loads; not those of another half day.
const SNAP_KEY = 'snap-haram-4:' + location.hash.replace(/&k=[^&]*/, '');   // bump when the panels' markup changes
const SNAP_SEL = ['#pt-strip', '#v2-forecast', '#week-list', '#match-row'];
function saveSnap(){
  try{ localStorage.setItem(SNAP_KEY, JSON.stringify({at: Date.now(), v: SNAP_SEL.map(q => (document.querySelector(q)||{}).innerHTML || '')})); }catch(e){}
}
function restoreSnap(){
  try{   // the panels of older settings, and the prayer times of days gone by, are not needed again
    const p = riyadhParts(), day = `/${pad(p.d)}-${pad(p.mo)}-${p.y}?`;
    Object.keys(localStorage).forEach(k => { if(/^snap-/.test(k) ? k !== SNAP_KEY : /^prayers:/.test(k) && !k.includes(day)) localStorage.removeItem(k); });
  }catch(e){}
  try{
    const {at, v} = JSON.parse(localStorage.getItem(SNAP_KEY) || '{}');
    if(v && Math.abs(Date.now() - at) < 12*3600000) SNAP_SEL.forEach((q, i) => { const el = document.querySelector(q); if(el && v[i]) el.innerHTML = v[i]; });
  }catch(e){}
}

// the weather, the children's stars and the films and series
// the three lines beside a poster below, each from edge to edge
function showRows(it, now){
  const ep = seriesEp(it).split('، '), d = whenDates(it, now).split(' '), left = whenLeft(it, now), c = leftColor(it, now);
  const row = (a, b, k) => `<div><span class="${k || ''}">${a}</span>${b}</div>`;
  return (ep[1] ? row(epBox(ep[0]), `<span>${epBox(ep[1])}</span>`) : row('النوع', `<span>${ep[0]}</span>`, 'lb'))
    + row(d[0], `<b>${d.slice(1).join(' ')}</b>`)
    + row(!c ? 'الموعد' : c === 'out' ? 'الحالة' : left === 'اليوم' ? 'العرض' : 'المتبقي', `<b class="n36 ${c}">${left}</b>`, 'lb');
}
function renderV2(){
  applyPanels();
  const w = document.getElementById('v2-forecast');
  if((FORECAST.length && HOURS.length) || !w.querySelector('.wx')) softHTML(w, weatherPanel());   // else the saved one, until it answers
  const sc = SCREEN(), kids = GUEST() || !cardOn('stars') ? [] : KIDS().filter(k => sc.id === 'family' || k.id === sc.id);
  const turn = Math.floor(Date.now() / 15000), page = (l, n) => l.length > n ? l.slice(turn % Math.ceil(l.length / n) * n).concat(l).slice(0, n) : l;   // a new page every 15 s, never half empty
  document.querySelector('.stage').classList.toggle('nokids', !kids.length);
  softHTML(document.getElementById('v2-kids'), kids.length ? hd('star', 'نجوم أبطال عائلتي')
    + `<div class="kids">${page(kids, 3).map(k => [k, kidFace(k)]).map(([k, face]) => `<span${face ? ' class="fc"' : ''}>${face}<span class="one">${esc(k.name)}</span><span>${ic('star')}<b>${Math.max(0, +k.stars || 0)}</b></span></span>`).join('')}</div>` : '');
  const off = GUEST(), now = Date.now(), fit = () => fitNames(document.querySelectorAll('#v2-series .nm'), 17);
  document.querySelector('.v2-series').style.visibility = off ? 'hidden' : '';
  softHTML(document.getElementById('v2-series'), page(off ? [] : seriesItems(), 2).map(it => `<div class="show">${poster(it)}<div class="nm" dir="auto">${esc(it.name)}</div><div class="rw">${showRows(it, now)}</div></div>`).join('')
    || '<div class="none">لا جديد الآن</div>', fit);
  fit();
}
function boot(){
  document.querySelectorAll('[data-ic]').forEach(el => { el.outerHTML = tl(el.dataset.ic); });
  document.getElementById('city').textContent = cityName();
  document.querySelector('.clock-face').insertAdjacentHTML('beforeend', watchSVG());
  if(CONFIG.panel === 'none') document.querySelector('.week').style.display = 'none';
  applyLowRam();
  restoreSnap();
  setTimeout(saveSnap, 15*1000);   // the dream can be killed before pagehide
  setInterval(saveSnap, 60*1000);
  addEventListener('pagehide', saveSnap);
  applyBackground(true);
  loadPhotoIndex().then(() => applyBackground(true));
  setInterval(() => applyBackground(false), 60*1000);
  tickClock(); tickDates(); tickRamadan(); tickFamily(); buildToday(); renderPanel(); renderV2();
  loadPrayers(); loadMatches(); loadToday(); if(CONFIG.panel === 'shows') loadWeek(); loadWeather();
  applyNight(); pixelShift();

  onBeat(1000, () => { tickClock(); renderMessage(); watchRev(); tickRamadan(); tickFamily(); tickCountdowns(); });   // watchRev: a change from the phone (or the other TV) on screen within a second
  onBeat(7000, () => showAlerts(true));
  onBeat(15000, () => { tickDates(); tickPrayer(); renderV2(); matchMoments(); taskMoments(); rotateScreens(); if(CONFIG.panel === 'prayers') renderPanel(); });
  onBeat(60000, () => { renderMatches(); armAdhan(); });
  onBeat(CONFIG.matchPageMs, () => renderMatches(true));
  armAdhan();
  setInterval(loadPrayers, 6*3600*1000);
  setInterval(loadMatches, 30*60*1000);
  setInterval(loadToday, 10*60*1000);   // today's games; their live scores every 60 s (refreshLive)
  setInterval(refreshLive, 60*1000);
  loadControl(); setInterval(loadControl, 10*1000);
  if(CONFIG.panel === 'shows') setInterval(loadWeek, 6*3600*1000);
  setInterval(loadWeather, 30*60*1000);
  loadNcm(); setInterval(loadNcm, 30*60*1000);
  setInterval(applyNight, 60*1000);
  setInterval(() => loadSeries(true), 3*3600000);   // new episodes as they air
  setInterval(autoQuran, 60*1000); setTimeout(autoQuran, 8000);
  setTimeout(actx, 3000);   // the sound system ready before the first chime or whistle (it starts slowly)
  window.switchScreen = switchScreen;   // the remote's up and down, from the app
  if(ROTATES()){ const next = () => setTimeout(() => { turnCard(); next(); }, cardMs() - Date.now() % cardMs() + 15); next(); }
  setInterval(loadTeamFixtures, 6*3600000);   // the first run follows today's games (loadToday)
  setInterval(pixelShift, 4*60*1000);
  let lastDay = todayKey();
  setInterval(() => {
    if(todayKey() === lastDay) return;
    lastDay = todayKey();
    loadPhotoIndex().then(() => applyBackground(true));
    tickDates(); tickRamadan(); loadPrayers(); loadMatches(); loadToday(); if(CONFIG.panel === 'shows') loadWeek(); loadWeather(); renderPanel();
  }, 60*1000);
}

document.addEventListener('keydown', e=>{
  if(e.key === 'Enter' && window.cardAction()) e.preventDefault();
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();navigateCard(e.key==='ArrowLeft'?1:-1);}
  if(e.key === 'f' || e.key === 'F'){
    if(!document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{});
    else document.exitFullscreen().catch(()=>{});
  }
});

boot();
