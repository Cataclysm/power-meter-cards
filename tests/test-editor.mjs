// The visual editor: every option of the README, both languages, and nothing changes that you did not change
import {hassOf, ok, done, X} from './setup.mjs';
import {open, check, documented, same} from './editor-check.mjs';
const hass = hassOf({'sensor.house': [600, 'W', 'power', 'House'], 'sensor.fridge': [40, 'W', 'power', 'Fridge'], 'sensor.water': [72, 'm³', 'water', 'Water']});
const POWER = 'power-consumers-card', METER = 'meter-readings-card';
const power = {type: `custom:${POWER}`, total: 'sensor.house', rows: 4, exclude: ['sensor.x_*', 'sensor.fridge'], hidden: ['sensor.car'], entities: ['sensor.fridge'], customize: {'sensor.fridge': {name: 'F', secondary: ''}, 'sensor.car': {name: 'Car', secondary: 'Garage'}},
  min_power: 2, graph_hours: 12, graph_height: 50, color: 'purple', title: 'Power', icon: 'mdi:flash'};
const meters = {type: `custom:${METER}`, meters: ['sensor.water', {entity: 'sensor.water', rate: 'sensor.fridge', rate_unit: 'l', name: 'W', icon: 'mdi:water', color: 'blue', unit: 'l', factor: 1.5, decimals: 0, reading_decimals: 1}], days: 7, title: 'Meters', icon: 'mdi:meter-gas'};
const names = await check(ok, [{tag: POWER, config: power}, {tag: POWER, config: {type: power.type, graph: false, title: false}}, {tag: METER, config: meters}], hass);
ok(!documented().some(n => !names.has(n)), 'the editors have every option of the README', documented().filter(n => !names.has(n)));

let e = await open(POWER, power, hass);
ok(same(e.set('exclude', ['sensor.fridge', 'sensor.house']).exclude, ['sensor.fridge', 'sensor.house', 'sensor.x_*']), 'picked sensors and patterns stay apart but end up in one list');
e.remove('customize', 1); ok(same(e.config.customize, {'sensor.fridge': {name: 'F', secondary: ''}}), 'a map entry removed, the empty text of the other one stays');
e.close(); e = await open(METER, meters, hass);
ok(same(e.set('name', 'Garden').meters, [{entity: 'sensor.water', name: 'Garden'}, meters.meters[1]]), 'an entity id becomes a map when it gets a name');
ok(same(e.set('name', undefined).meters, meters.meters), 'and an id again without it');
done('test-editor');
