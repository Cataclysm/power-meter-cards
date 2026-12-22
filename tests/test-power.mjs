// power-consumers-card: which sensors count, the rows, the total, names, the 24-hour graph
import fs from 'fs';
import {hassOf, card, $, $$, text, sleep, throws, clicked, hover, ok, done, X, NOW, at} from './setup.mjs';
const TAG = 'power-consumers-card';
ok(X.VERSION === JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version, 'one version number everywhere');

const P = {
  'sensor.house_power': [1200, 'W', 'power', 'House Power'],
  'sensor.server_power': [0.5, 'kW', 'power', 'Server Power'],
  'sensor.desk_power': [40, 'W', 'power', 'Desk Lamp Power'],
  'sensor.freezer_power': [60, 'W', 'power', 'Freezer Switch 0 Power'],
  'sensor.idle_power': [0.4, 'W', 'power', 'Idle Power'],
  'sensor.gone_power': ['unavailable', 'W', 'power', 'Gone Power'],
  'sensor.phone_battery_power': [30, 'W', 'power', 'Phone Battery Power'],
  'sensor.secret_power': [300, 'W', 'power', 'Secret Power'],
  'sensor.car_power': [100, 'W', 'power', 'Car Power'],
  'sensor.temperature': [21, '°C', 'temperature', 'Temperature'],
};
const REG = {entities: {'sensor.secret_power': {hidden: true}, 'sensor.desk_power': {device_id: 'd1'}, 'sensor.freezer_power': {area_id: 'cellar'}},
  devices: {d1: {area_id: 'office'}}, areas: {office: {name: 'Office'}, cellar: {name: 'Cellar'}}};
const names = c => $$(c, '.pw:not(.ph):not(.rest) .n').map(text);

let h = hassOf(P, REG);
let c = card(TAG, {total: 'sensor.house_power', rows: 4, exclude: ['sensor.phone_*'], hidden: ['sensor.car_power'], graph: false}, h);
ok(names(c).join('|') === 'Server|FreezerCellar|Desk LampOffice', 'found by device class, biggest first, area behind the name; below 1 W, excluded, hidden and unavailable ones left out', names(c));
ok(text($(c, '.hdr .m')) === '700 W of 1,200 W measured', 'header: kW converted, a "hidden" sensor still counts', text($(c, '.hdr .m')));
ok(text($(c, '.rest .p')) === '500 W', 'what is not measured');
ok($$(c, '.pw').length === 5 && $$(c, '.ph').length === 1, 'empty rows keep the height');
ok($(c, '.pw .bar i').getAttribute('style') === 'width:41.7%', 'bars are shares of the total', $(c, '.pw .bar i').getAttribute('style'));
ok(clicked(c, $(c, '.pw')) === 'sensor.server_power' && clicked(c, $(c, '.rest')) === 'sensor.house_power', 'a click opens the sensor, "not measured" the total');
ok(h.calls.length === 0, 'no history request without the graph');

// redraws: only for what is shown, in place
const icon = $(c, 'ha-icon'), row = $(c, '.pw');
let draws = 0; const html = c._html; c._html = function () { draws++; return html.call(this); };
c.hass = {...h, states: {...h.states, 'sensor.temperature': {...h.states['sensor.temperature'], state: '22'}}};
ok(draws === 0, 'an unrelated state change does not redraw');
c.hass = {...h, states: {...h.states, 'sensor.server_power': {...h.states['sensor.server_power'], state: '0.6'}}};
ok(draws === 1 && text($(c, '.pw .p')) === '600 W' && $(c, 'ha-icon') === icon && $(c, '.pw') === row, 'a new value changes the text and keeps the elements');

c.hass = {...h, states: {...h.states, 'sensor.house_power': {...h.states['sensor.house_power'], state: 'unavailable'}}};
ok(text($(c, '.hdr .m')) === '700 W of – measured' && !$(c, '.rest') && $$(c, '.pw').length === 5, 'total unavailable: a dash, no invented rest, same height');
c.hass = {...h, states: {...h.states, 'sensor.house_power': {...h.states['sensor.house_power'], state: '500'}}};
ok(text($(c, '.rest .p')) === '0 W', 'the sum above the total never gives a negative rest');

c = card(TAG, {rows: 2}, h);
ok(text($(c, '.hdr .m')) === '1,930 W measured' && !$(c, '.rest') && !$(c, '.graph'), 'without a total: the sum of every sensor, no rest, no graph', text($(c, '.hdr .m')));
c = card(TAG, {entities: ['sensor.desk_power', 'sensor.idle_power', 'sensor.nope'], min_power: 0, customize: {'sensor.desk_power': {name: '<b>Lamp</b>', secondary: ''}}}, h);
ok(names(c).join('|') === '<b>Lamp</b>|Idle' && !$(c, '.pw b'), 'own list, own names, escaped', names(c));
ok(/sensor\.nope/.test(text($(c, '.warn'))), 'a wrong entity id is named');
c = card(TAG, {total: 'sensor.house_power', title: false, color: 'red;x:y', graph: false}, hassOf(P, {...REG, lang: 'de'}));
ok(text($(c, '.hdr .m')) === '730 W von 1.200 W erfasst' && !$(c, '.hdr ha-icon'), 'German text and numbers, title off', text($(c, '.hdr .m')));
ok(!$(c, '.body').hasAttribute('style'), 'a colour that is no colour is ignored');

// names
for (const [a, b] of [['Lavalampe Lavalampe Leistung', 'Lavalampe'], ['Voron 2.1750 ENERGY Power', 'Voron 2.1750'], ['Power', 'Power'], ['Küche Küche Leistung', 'Küche'], ['Prusa MK3S+ #2 Leistung', 'Prusa MK3S+ #2']])
  ok(X.cleanName(a) === b, `name: ${a} -> ${b}`, X.cleanName(a));

// graph
const T0 = NOW / 1e3 - 86400, hist = m => ({[m.entity_ids[0]]: [{s: '100', lu: T0}, {s: 'unavailable', lu: T0 + 21600}, {s: '300', lu: T0 + 43200}]});
h = hassOf(P, {...REG, ws: hist});
c = card(TAG, {total: 'sensor.house_power'}, h);
const c2 = card(TAG, {total: 'sensor.house_power'}, h);
await sleep();
ok(h.calls.length === 1 && h.calls[0].type === 'history/history_during_period', 'two cards share one history request', h.calls.length);
const d = $$(c, '.graph path')[1]?.getAttribute('d') || '';
ok(d.split('M').length === 3 && $$(c2, '.graph path').length === 2, 'both draw it; "unavailable" is a gap', d.slice(0, 80));
ok(c._curve.ys[10] === 100 && c._curve.ys[40] === null && c._curve.ys[100] === 300, 'values at their time');
$(c, '.graph').getBoundingClientRect = () => ({left: 0, top: 100, bottom: 140, width: 119, height: 40});
hover($(c, '.graph'), 100);
const tip = document.body.lastElementChild;
ok(/300 W$/.test(tip.textContent) && tip.style.display === 'block', 'hover shows the value', tip.textContent);
hover($(c, '.hdr'));
ok(tip.style.display === 'none', 'and hides it again');
hover($(c, '.graph'), 100); c.remove();
ok(tip.style.display === 'none', 'a card that goes away takes its read-out along');
at(NOW + 11 * 6e4); c2._render(); await sleep();
ok(h.calls.length === 2 && Date.parse(h.calls[1].start_time) === NOW - 6e4, 'after 10 minutes only the new part is fetched', h.calls[1]?.start_time);
ok(c2._curve.ys[10] === 100, 'and the old part stays');
at(NOW);
ok(X.thin([...Array(5000)].map((_, i) => [NOW + i * 1e3, i % 2]), 5e6).length <= 482, 'long histories are thinned out');

// a failing recorder: quiet, tried again a minute later
h = hassOf({...P, 'sensor.other_total': [900, 'W', 'power', 'x']});
c = card(TAG, {total: 'sensor.other_total'}, h); await sleep(); c._render(); await sleep();
ok(h.calls.length === 1 && text($(c, '.rest .p')), 'failed history: rows still there, no request storm');
at(NOW + 61e3); c._render(); await sleep();
ok(h.calls.length === 2, 'tried again after a minute'); at(NOW);

// config errors
const C = cfg => throws(() => document.createElement(TAG).setConfig(cfg));
ok(/rows/.test(C({rows: 0})) && /exclude/.test(C({exclude: 'x'})) && /customize/.test(C({customize: {a: 1}})) && /graph_hours/.test(C({graph_hours: '24'})), 'config errors say what is wrong');
ok(C({}) === null, 'no option is required');
const stub = customElements.get(TAG).getStubConfig(hassOf(P));
ok(stub.total === 'sensor.house_power' && C(stub) === null, 'the card picker finds the total', stub);

// inside a box that shows headers (custom:dash-stack): the box gets the header, the card draws none
const box = document.body.appendChild(document.createElement('div'));
let head = null; box.addEventListener('dash-header', ev => { head = ev.detail; ev.preventDefault(); });
const inBox = card(TAG, {total: 'sensor.house_power', title: 'Consumers'}, hassOf(P));
ok(!!$(inBox, '.hdr'), 'without a box: its own header');
box.append(inBox);
ok(head?.name === 'Consumers' && head.icon === 'mdi:power-plug-outline' && /W/.test(head.text.text) && head.tap_action.entity === 'sensor.house_power', 'in a box: the box gets title, icon and total', head);
ok(!$(inBox, '.hdr') && !!$(inBox, 'ha-card.in-box .body'), 'and the card draws no header of its own');
document.body.append(inBox); ok(!!$(inBox, '.hdr') && !$(inBox, '.in-box'), 'out of the box: its own again');
done('test-power');
