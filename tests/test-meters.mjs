// meter-readings-card: readings, rates, units, daily consumption, days and time zones, errors
import {hassOf, card, $, $$, text, sleep, throws, clicked, hover, ok, done, X, NOW, at} from './setup.mjs';
const TAG = 'meter-readings-card', TI = {state_class: 'total_increasing'};
const M = {
  'sensor.el': [5010.5, 'kWh', 'energy', 'El', TI], 'sensor.el_now': [1234.4, 'W', 'power'],
  'sensor.gas': [900.123, 'm³', 'gas', 'Gas x', TI], 'sensor.gas_now': [0.7321, 'm³/h', 'volume_flow_rate'],
  'sensor.water': [72.6, 'm³', 'water', 'W', TI], 'sensor.water_now': [0, null, null],
};
const midnight = Date.UTC(2027, 2, 17), day = 864e5;
const stats = (zoneShift = 0) => m => Object.fromEntries(m.statistic_ids.map(id => [id, [...Array(11)].map((_, i) => {
  const n = {'sensor.el': 5000, 'sensor.gas': 899, 'sensor.water': 72.5}[id];
  return {start: midnight - (10 - i) * day + zoneShift, change: i === 10 ? .001 : id === 'sensor.water' ? .2 : i + 1, state: i === 10 ? n + .001 : n - (9 - i)}; })]));
const CFG = {meters: [{entity: 'sensor.el', rate: 'sensor.el_now'}, {entity: 'sensor.gas', rate: 'sensor.gas_now'}, {entity: 'sensor.water', rate: 'sensor.water_now', rate_unit: 'l/min'}]};

let h = hassOf(M, {ws: stats()});
let c = card(TAG, CFG, h);
ok($$(c, '.mt').length === 3 && text($(c, '.hdr .m')) === 'Loading statistics …', 'readings at once, statistics follow');
await sleep();
ok($$(c, '.mt .n').map(text).join() === 'Electricity,Gas,Water' && $$(c, 'ha-icon').slice(1, 4).map(i => i.getAttribute('icon')).join() === 'mdi:lightning-bolt,mdi:fire,mdi:water', 'names and icons from the kind of meter');
ok(text($(c, '.mt .r')) === '5,010.50 kWh' && $$(c, '.mt .c').map(text).join('|') === '1,234W|0.732m³/h|0l/min', 'reading and rate', $$(c, '.mt .c').map(text));
ok(text($(c, '.mt .a')) === '5 min ago', 'age of the reading');
const today = c => $$(c, '.cs .v:not(.o)').map(text), avg = c => $$(c, '.cs .v.o').map(text);
ok(today(c).join('|') === '10.5kWh|1.1m³|100L', 'today = reading now minus reading at midnight; water in litres', today(c));
ok(avg(c)[0] === '6.0kWh' && avg(c)[2] === '200L', 'average of the 9 full days before today', avg(c));
ok($$(c, '.cs')[0].querySelectorAll('.bars b').length === 10 && text($$(c, '.th.c2 span')[2]) === '10 days', 'ten bars');
ok(text($(c, '.hdr .m')) === 'Statistics 0 min ago', 'header: age of the statistics');
ok(clicked(c, $(c, '.mt .n')) === 'sensor.el_now' && clicked(c, $(c, '.mt .r')) === 'sensor.el' && clicked(c, $(c, '.cs')) === 'sensor.el', 'clicks: row -> rate, reading -> meter');
hover($$(c, '.bars b')[9]);
const tip = document.body.lastElementChild;
ok(tip.textContent === 'Today (so far)10.5 kWh', 'hover: today', tip.textContent);
hover($$(c, '.bars b')[8]);
ok(/^Tue, 03\/16/.test(tip.textContent) && /10\.0 kWh$/.test(tip.textContent), 'hover: yesterday', tip.textContent);

// the server's days count, not the browser's: a house in Berlin (midnight = 23:00 UTC) seen from a browser in UTC
h = hassOf(M, {ws: stats(-36e5), zone: 'Europe/Berlin', lang: 'de'});
localStorage.clear();
c = card(TAG, {...CFG, days: 7}, h); await sleep();
ok(today(c).join('|') === '10,5kWh|1,1m³|100l' && $$(c, '.cs')[0].querySelectorAll('.bars b').length === 7, 'days start at midnight of Home Assistant\'s time zone', today(c));
ok(text($(c, '.hdr .t')) === 'Zählerstände' && text($(c, '.mt .a')) === 'vor 5 min' && text($(c, '.hdr .m')) === 'Statistik vor 0 min', 'German texts');
ok(X.dayKey(Date.UTC(2027, 2, 16, 23, 30), 'Europe/Berlin') === '2027-03-17' && X.dayKey(Date.UTC(2027, 2, 16, 23, 30), 'UTC') === '2027-03-16', 'day keys per time zone');

// a replaced meter: the reading is below last midnight's; the recorder's own value for today counts
h = hassOf({...M, 'sensor.el': [3, 'kWh', 'energy', 'El', TI]}, {ws: stats()});
c = card(TAG, {meters: [{entity: 'sensor.el'}], days: 5}, h); await sleep();
ok(today(c)[0] === '0.0kWh', 'a replaced meter never shows a negative day', today(c));
ok(!$(c, '.mt .c') && $(c, '.nr'), 'no rate anywhere: no column for it');

// units
ok(X.convert('m³', 'L') === 1000 && X.convert('kWh', 'MWh') === .001 && X.convert('ft³', 'L') === null && X.convert('kWh', null) === 1, 'unit conversions');
h = hassOf({'sensor.ft': [100, 'ft³', 'gas', 'G', TI]}, {ws: () => ({'sensor.ft': [{start: midnight - day, change: 5, state: 90}]})});
c = card(TAG, {meters: [{entity: 'sensor.ft', unit: 'kWh'}]}, h); await sleep();
ok(today(c)[0] === '10.0ft³', 'an unknown conversion keeps the meter\'s unit', today(c));
c = card(TAG, {meters: [{entity: 'sensor.ft', unit: 'kWh', factor: 11, decimals: 0}]}, h); await sleep();
ok(today(c)[0] === '110kWh' && avg(c)[0] === '55kWh', 'unless a factor is given', [today(c), avg(c)]);

// unavailable, missing, no statistics
h = hassOf({'sensor.el': ['unavailable', 'kWh', 'energy', 'El', TI]}, {ws: () => ({})});
c = card(TAG, {meters: [{entity: 'sensor.el', rate: 'sensor.typo'}], days: 4}, h); await sleep();
ok(text($(c, '.mt .r')) === '– kWh' && today(c)[0] === '–' && avg(c)[0] === '–' && /sensor\.typo/.test(text($(c, '.warn'))), 'no data: dashes, never 0; a wrong id is named');

// errors: quiet while the last good data is fresh, stored data after a reload
let broken = false;
h = hassOf(M, {ws: m => { if (broken) throw 3; return stats()(m); }});
c = card(TAG, {...CFG, days: 3}, h); await sleep();
broken = true; at(NOW + 11 * 6e4); c._render(); await sleep();
ok(text($(c, '.hdr .m')) === 'Statistics 11 min ago' && !$(c, '.hdr .e'), 'one failed request is no alarm');
at(NOW + 40 * 6e4); c._render(); await sleep();
ok(text($(c, '.hdr .m')) === 'Statistics: connection lost' && today(c)[0] === '10.5kWh', 'after 30 minutes the header says why; the values stay', text($(c, '.hdr .m')));
broken = false; at(NOW + 42 * 6e4); c._render(); await sleep();
ok(!$(c, '.hdr .e'), 'and heals by itself'); at(NOW);
ok(Object.keys(localStorage).every(k => k.startsWith('power-meter-cards:')), 'stored under its own prefix');

const C = cfg => throws(() => document.createElement(TAG).setConfig(cfg));
ok(/meters/.test(C({})) && /entity/.test(C({meters: [{}]})) && /days/.test(C({...CFG, days: 1})) && /decimals/.test(C({meters: [{entity: 'a.b', decimals: 1.5}]})) && /factor/.test(C({meters: [{entity: 'a.b', factor: '2'}]})), 'config errors say what is wrong');
const stub = customElements.get(TAG).getStubConfig(hassOf(M));
ok(stub.meters.map(m => m.entity).join() === 'sensor.el,sensor.gas,sensor.water' && C(stub) === null, 'the card picker offers the meters that are there');

// inside a box that shows headers (custom:dash-stack): the box gets the header, the card draws none
const box = document.body.appendChild(document.createElement('div'));
let head = null; box.addEventListener('dash-header', ev => { head = ev.detail; ev.preventDefault(); });
const inBox = document.createElement(TAG); inBox.setConfig({...CFG, title: false}); box.append(inBox); inBox.hass = hassOf(M); await sleep();
ok(!('name' in head) && !$(inBox, '.hdr') && !!$(inBox, '.in-box'), 'in a box with the title off: the box keeps its own title', head);
at(NOW + 40 * 6e4); inBox._render(); await sleep(); inBox._render();
ok(/error/.test(head.text.color) && head.text.text.length > 5, 'a failed request shows in the box header in the error colour', head); at(NOW);
done('test-meters');
