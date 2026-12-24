// A made-up household, for the project's pictures (docs/screens) and the tests: its people, films and teams do not exist.
import { ownFiles } from './browser.mjs';

const H = 36e5, DAY = 24 * H;
const day = t => new Date(t + 3 * H).toISOString().slice(0, 10), minute = t => new Date(t + 3 * H).toISOString().slice(0, 16);   // as the phone page writes them
const picture = (body, box = '0 0 200 300') => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`);
const POSTERS = {
  1: picture('<rect width="200" height="300" fill="#123a4a"/><circle cx="142" cy="78" r="34" fill="#f2c879"/><path d="M0 210q50-46 100 0t100 0v90H0z" fill="#0a2430"/><path d="M0 238q50-34 100 0t100 0v62H0z" fill="#061820"/>'),
  2: picture('<rect width="200" height="300" fill="#3a1f3f"/><path d="M100 40l70 120H30z" fill="#e08e5a"/><path d="M0 300l64-130 44 80 32-52 60 102z" fill="#1d0f22"/>'),
  3: picture('<rect width="200" height="300" fill="#22402c"/><path d="M100 60v190M100 90q-56-34-78 14 40-22 78-2M100 90q56-34 78 14-40-22-78-2" stroke="#e8d9a8" stroke-width="9" fill="#5b8a5a"/><rect y="244" width="200" height="56" fill="#12241a"/>'),
  4: picture('<rect width="200" height="300" fill="#0e1430"/><circle cx="60" cy="70" r="2.5" fill="#fff"/><circle cx="150" cy="40" r="2" fill="#fff"/><circle cx="120" cy="110" r="2" fill="#fff"/><circle cx="100" cy="170" r="52" fill="#c9d4ee"/><circle cx="84" cy="156" r="10" fill="#9fb0d6"/><circle cx="118" cy="190" r="14" fill="#9fb0d6"/>'),
};
const crest = (a, b, shape) => picture(`<path d="M100 60l84 30v62c0 54-44 82-84 98-40-16-84-44-84-98V90z" fill="${a}" stroke="${b}" stroke-width="10"/>${shape}`, '0 50 200 210');
const STAR = crest('#1f6f8b', '#e9f1f4', '<path d="M100 108l14 30 33 4-24 23 6 32-29-16-29 16 6-32-24-23 33-4z" fill="#fff"/>');
const PALM = crest('#8a5a1f', '#f3e6c8', '<path d="M100 210v-70M100 142q-34-24-48 10 26-12 48-6M100 142q34-24 48 10-26-12-48-6" stroke="#f3e6c8" stroke-width="10" fill="none"/>');

/** the answers of the TV's own server and of every source, for a household whose clock reads `at` */
export function demo(at, more = {}) {
  const today = day(at), week = (...stars) => Object.fromEntries(stars.map((v, i) => [day(at - (6 - i) * DAY), v]));
  const control = {
    display: { cardSec: 30, ...more.display },
    screens: { list: [{ id: 'k1', name: 'سلمان', kid: true, face: 'shaheen', stars: 48, daily: week(3, 5, 2, 6, 4, 7, 5) },
      { id: 'k2', name: 'لجين', kid: true, face: 'reem', stars: 63, on: true, daily: week(6, 4, 7, 5, 8, 6, 7) }, { id: 'k3', name: 'فيصل', kid: true, face: 'jammool', stars: 27, on: true, daily: week(1, 3, 2, 4, 2, 5, 3) }] },
    family: [{ id: 'f1', name: 'ميلاد لجين', date: '2019-01-20', yearly: true, icon: '🎂' },
      { id: 'f2', name: 'رحلة العُلا', date: day(at + 12 * DAY), icon: '✈️' }],
    tasks: [{ id: 't1', text: 'حجز موعد الصيانة', due: minute(at + 2.2 * H) }, { id: 't2', text: 'شراء هدية لجين', due: minute(at + 2 * DAY) },
      { id: 't3', text: 'ترتيب مكتبة البيت' }],
    reminders: [{ id: 'r1', text: 'سقي الزرع', time: '17:45', days: [0, 1, 2, 3, 4, 5, 6] }, { id: 'r2', text: 'تجهيز حقائب المدرسة', time: '20:30', days: [0, 1, 2, 3, 4, 5, 6] }],
    series: [{ src: 'tvm', id: '1' }, { src: 'tvm', id: '2' }, { src: 'tvm', id: '3' }, { src: 'tvm', id: '4' }],
    wird: { on: true, page: 50, perDay: 2, lastDone: today },
    bedtime: { on: true, times: ['21:00', '21:00', '21:00', '21:00', '22:30', '22:30', '21:00'] },
    ...more.control };
  const show = (id, name, next, prev) => ({ id: +id, name, status: 'Running', image: { medium: `https://static.tvmaze.com/demo/${id}.svg` },
    _embedded: { ...(next && { nextepisode: { season: next[0], number: next[1], airdate: day(at + next[2] * DAY), airtime: '' } }),
      ...(prev && { previousepisode: { season: prev[0], number: prev[1], airdate: day(at - prev[2] * DAY), airtime: '21:00', airstamp: new Date(at - prev[2] * DAY).toISOString() } }) } });
  const SHOWS = { 1: show('1', 'مرافئ الفجر', [2, 5, 3], [2, 4, 4]), 2: show('2', 'ظلال الجبل', [1, 9, 6], [1, 8, .2]),
    3: show('3', 'بستان جدتي', [4, 1, 21]), 4: show('4', 'مدار القمر', [3, 7, 9], [3, 6, 5]) };
  const game = (id, h, a, hours, state, score) => ({ id, date: new Date(at + hours * H).toISOString(), status: { displayClock: "63'", type: { state, name: state === 'in' ? 'STATUS_SECOND_HALF' : state === 'post' ? 'STATUS_FULL_TIME' : 'STATUS_SCHEDULED' } },
    competitions: [{ competitors: [['home', h, STAR, score[0]], ['away', a, PALM, score[1]]].map(([homeAway, displayName, logo, sc], i) => ({ homeAway, score: String(sc), team: { id: id + i, displayName, logo } })) }] });
  const days = [0, 1, 2, 3, 4].map(i => day(at + i * DAY));
  const PRAYERS = { Fajr: '05:18', Sunrise: '06:39', Dhuhr: '12:03', Asr: '15:05', Maghrib: '17:26', Isha: '18:56' };
  const json = x => ({ body: JSON.stringify(x) });
  return url => {
    const own = ownFiles(url);
    if (own) return own;
    if (/8766\/api\/rev/.test(url)) return json({ rev: 1 });
    if (/8766\/api\/public/.test(url)) return json({ ...control, ...more.now });
    if (/8766\//.test(url)) return json({ ok: true });
    if (/umqserv/.test(url)) return json({ gregorianDate: { day: +today.slice(8) }, hijriDate: { year: 1448, month: 8, day: 6, nameAr: 'شعبان' },
      solarHijriDate: { year: 1405, month: 10, day: 24, nameAr: 'الجدي' }, prayerTimes: Object.fromEntries(Object.entries(PRAYERS).map(([k, v]) => [k.toLowerCase(), v])),
      seasons: { starSeasonName: 'نوء الشولة', starSeasonDay: 13, farmerSeasonName: 'المربعانية', farmerSeasonDay: 39 } });
    if (/aladhan/.test(url)) return json({ code: 200, data: { timings: PRAYERS } });
    if (/point-query/.test(url)) {   // the Center's weather, as its site gives it: hour by hour, or day by day
      const q = new URL(url).searchParams, hour = +q.get('hour'), from = Date.parse(q.get('startdate')), sky = { now: more.night ? [101, 13.4, 60, 6] : [2, 19.2, 50, 8], days: [[2, 20, 9], [1, 21, 10], [2, 22, 11], [15, 18, 10], [4, 17, 8]], ...more.sky };
      if (sky.down) return sky.down;
      const rows = hour === 24 ? sky.days : Array.from({ length: 25 }, (_, i) => (sky.hours || [])[i] || sky.now);
      return json({ success: true, data: { data: q.get('parameters').split(',').map((parameter, k) => ({ parameter, coordinates: [{ dates: rows.map((r, i) => ({ date: new Date(from + i * hour * H).toISOString(), value: r[k] })) }] })) } });
    }
    if (/open-meteo/.test(url)) return json({ hourly: { time: Array.from({ length: 24 }, (_, i) => new Date(at + (3 + i) * H).toISOString().slice(0, 13) + ':00'), temperature_2m: Array(24).fill(16.6), apparent_temperature: Array(24).fill(13.2), weather_code: Array(24).fill(0) },
      daily: { time: days, weather_code: [1, 1, 3, 61, 3], temperature_2m_max: [19.9, 20.9, 22.6, 18, 17], temperature_2m_min: [8, 7.8, 9.8, 10, 8] } });
    if (/ncm\.gov\.sa/.test(url)) return json({ success: true, data: more.warning || [] });
    const show1 = url.match(/api\.tvmaze\.com\/shows\/(\d)/), poster = url.match(/tvmaze\.com\/demo\/(\d)/);
    if (show1) return json(SHOWS[show1[1]]);
    if (poster) return { body: decodeURIComponent(POSTERS[poster[1]].split('utf8,')[1]), type: 'image/svg+xml' };
    if (/tvmaze/.test(url)) return json([]);
    if (/espn\.com\/.*ksa\.1\//.test(url)) return json({ leagues: [{}], events: [game('91', 'النجوم', 'الواحة', 2.5, 'pre', [0, 0]), game('92', 'الساحل', 'القمة', more.night ? -1.2 : 4.5, more.night ? 'in' : 'pre', more.night ? [2, 1] : [0, 0])] });
    if (/espn\.com/.test(url)) return json({ leagues: [{}], events: [] });
    return null;
  };
}
/** the page's clock set to that moment before it starts */
export const clockAt = at => `{ const D = Date, off = ${at} - D.now(); window.Date = class extends D { constructor(...a){ a.length ? super(...a) : super(D.now() + off); } static now(){ return D.now() + off; } }; }`;
