# Power and Meter Cards

Two cards for Home Assistant dashboards, in one file:

- **Power Consumers Card**: the biggest power consumers right now, how much of the total is not measured, and the last
  24 hours as a curve.
- **Meter Readings Card**: electricity, gas and water meters with their reading, live rate and the consumption of the
  last days.

<img src="images/power-dark.png" alt="Power Consumers Card, dark theme: five consumers with bars, the unmeasured rest and a 24-hour curve" width="400"> <img src="images/meters-dark.png" alt="Meter Readings Card, dark theme: three meters with reading, rate and ten daily bars" width="400">

<details><summary>Light theme</summary>

<img src="images/power-light.png" alt="Power Consumers Card in a light theme" width="400"> <img src="images/meters-light.png" alt="Meter Readings Card in a light theme" width="400">
</details>

<sub>The previews use made-up data.</sub>

- No Energy dashboard setup needed: the cards read your sensors, their history and their long-term statistics.
- Click a row to open the entity's details, hover the curve or a bar for its value.
- A sensor that does not answer is shown as a dash, never as 0 W.
- Follows your theme, number format and Home Assistant's time zone.
- English and German texts built in, other languages use English.
- Visual editor for every option, in English and German.
- One JavaScript file, no build step, no dependencies.

<!-- ha-marketplace:exclude-start -->
## Installation

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Cataclysm&repository=power-meter-cards&category=plugin)

### Marketplace (Home Assistant 2026.11 and later)

1. Click the button above, or go to **Settings** → **Marketplace** → **Add from link**, enter
   `Cataclysm/power-meter-cards` and select **Add**.
2. Install **Power and Meter Cards**, then reload the browser.

The Marketplace adds the dashboard resource for you. On older Home Assistant versions with HACS, add the repository
under HACS → ⋮ → **Custom repositories** with type **Dashboard**.

### Manual

1. Copy `power-meter-cards.js` to `/config/www/power-meter-cards.js`.
2. Settings → Dashboards → ⋮ → **Resources** → add `/local/power-meter-cards.js` as **JavaScript module**.
3. Reload the browser.
<!-- ha-marketplace:exclude-end -->

## Power Consumers Card

```yaml
type: custom:power-consumers-card
total: sensor.house_power
```

The card finds every sensor with the device class `power` by itself (W, kW, MW or mW) and lists the biggest ones. With
`total`, the sensor of your whole home's consumption, it also shows what no sensor measures, and the curve.

Three things to check once:

- **Nested meters count twice.** If a power strip and a device plugged into it are both measured, list one of them
  under `exclude`.
- **Sensors that are no consumers**, such as solar production, grid export or a phone's battery power, belong under
  `exclude` too. Entities you have hidden in Home Assistant are left out already.
- **With solar panels or a home battery**, use a sensor for the home's consumption as `total`, not the one for the
  grid.

```yaml
type: custom:power-consumers-card
total: sensor.house_power
rows: 3
exclude:
  - sensor.solar_power
  - sensor.phone_*
hidden:
  - sensor.wallbox_power
customize:
  sensor.ups_power:
    name: Server rack
    secondary: UPS
```

| Option | Default | Description |
| --- | --- | --- |
| `total` | | The power sensor of the whole home. Without it there is no "Not measured" row and no curve. A sensor without a unit counts as W. |
| `rows` | `5` | How many consumers to list (1 to 30). The card keeps its height when fewer are running. |
| `exclude` | | Sensors to ignore. `*` stands for any text. |
| `hidden` | | Sensors that count as measured but get no row, for example a car that has its own card. |
| `entities` | all power sensors | Use only these sensors. |
| `customize` | | Per sensor: `name`, and `secondary` for the small text behind it (default: the area; `""` for none). |
| `min_power` | `1` | Consumers below this many watts are left out. |
| `graph` | `true` | The curve of the total. |
| `graph_hours` | `24` | Hours the curve covers (1 to 168). It can't go back further than your recorder keeps history. |
| `graph_height` | `40` | Height of the curve in pixels. |
| `color` | the theme's warning colour | Colour of the bars and the curve. |
| `title` | "Power consumers" | Header text. `false` hides the title and the icon. |
| `icon` | `mdi:power-plug-outline` | Header icon. |

## Meter Readings Card

```yaml
type: custom:meter-readings-card
meters:
  - entity: sensor.electricity_meter
    rate: sensor.house_power
  - entity: sensor.gas_meter
    rate: sensor.gas_flow
  - entity: sensor.water_meter
    rate: sensor.water_flow
```

`entity` is the meter's reading. It needs long-term statistics, which Home Assistant keeps for every sensor with the
state class `total_increasing` or `total`. "Today" is the reading now minus the reading at midnight, so it is live;
the other days come from the statistics, which the card reloads every 10 minutes. The average covers the full days
shown, without today. On cards narrower than 320 px the average column is left out.

| Option | Default | Description |
| --- | --- | --- |
| `meters` | required | The meters, see below. |
| `days` | `10` | Days to show, today included (2 to 31). |
| `title` | "Meter readings" | Header text. `false` hides the title and the icon. |
| `icon` | `mdi:meter-electric-outline` | Header icon. |

Each meter:

| Option | Default | Description |
| --- | --- | --- |
| `entity` | required | The sensor with the meter reading. |
| `rate` | | A sensor with the current rate, such as power or flow. |
| `rate_unit` | the sensor's unit | Unit to show behind the rate. The value is not converted. |
| `name`, `icon`, `color` | by device class | Electricity, gas and water have their own; other meters use the entity's name and icon. |
| `unit` | the meter's unit, litres for water in m³ | Unit for the consumption. m³ and litres, and Wh, kWh and MWh, are converted. |
| `factor` | | For any other conversion: consumption × `factor` = value in `unit`, for example gas in kWh. |
| `decimals` | `1` (litres and Wh: `0`) | Decimals of the consumption. |
| `reading_decimals` | `2` | Decimals of the reading. |

## In a box

Inside a `custom:dash-stack` of [Dash Pop-up](https://github.com/Cataclysm/dash-popup) (1.2.0 or later) the box shows the
header, so a card and others can share one frame. With `title: false` the box keeps its own name and icon.

## Theme variable

| Variable | Default | Description |
| --- | --- | --- |
| `--power-consumers-color` | `--warning-color` | Colour of the bars and the curve of every Power Consumers Card. |

## Development

```sh
npm install
npm test
```

The tests run the cards in [jsdom](https://github.com/jsdom/jsdom) with a fake Home Assistant and a fixed date.

`tests/test-design.mjs` checks the design rules these cards share with the other Cataclysm cards: one type scale, colours from
the theme with a default, clickable things that light up under the pointer, nothing nudged into place by pixels.

## Licence

[MIT](LICENSE)
