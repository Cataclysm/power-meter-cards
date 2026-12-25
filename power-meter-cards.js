/*! Power and Meter Cards 1.2.0 | MIT License | https://github.com/Cataclysm/power-meter-cards */
// Two cards for Home Assistant dashboards:
//  - power-consumers-card: the biggest power consumers right now, what is not measured, and the last 24 hours
//  - meter-readings-card:  meter readings with their live rate, and the consumption of the last days
// One file, no build step, no dependencies.
(() => {
  const VERSION = '1.2.0';
  const POWER = 'power-consumers-card', METER = 'meter-readings-card';
  const REPO = 'https://github.com/Cataclysm/power-meter-cards';

  // ---- texts: English and German built in, every other language uses English ---------------------------------
  const TEXT = {
    en: {
      consumers: 'Power consumers', ofTotal: '{a} of {b} measured', measured: '{a} measured', rest: 'Not measured',
      meters: 'Meter readings', reading: 'Reading', now: 'Now', consumption: 'Consumption', days: '{n} days', today: 'Today',
      avg: 'Avg / day', todaySoFar: 'Today (so far)', noData: 'no data', ago: '{t} ago', day: '1 day', nDays: '{n} days',
      stats: 'Statistics {t} ago', statsLoading: 'Loading statistics …', statsError: 'Statistics: {e}',
      energy: 'Electricity', gas: 'Gas', water: 'Water', timeout: 'timed out', failed: 'failed', lost: 'connection lost',
      missing: 'Entity not available: {id}',
      cfgRows: '"rows" must be a whole number from 1 to 30', cfgList: '"{k}" must be a list of entity ids',
      cfgMap: '"customize" must map entity ids to settings', cfgNum: '"{k}" must be a number from {a} to {b}',
      cfgMeters: '"meters" must be a list with at least one meter', cfgMeter: 'meter {i} needs "entity" (the meter reading)',
      cfgDays: '"days" must be a whole number from 2 to 31',
    },
    de: {
      consumers: 'Verbraucher', ofTotal: '{a} von {b} erfasst', measured: '{a} erfasst', rest: 'Nicht erfasst',
      meters: 'Zählerstände', reading: 'Zählerstand', now: 'Aktuell', consumption: 'Verbrauch', days: '{n} Tage', today: 'Heute',
      avg: 'Ø / Tag', todaySoFar: 'Heute (bis jetzt)', noData: 'keine Daten', ago: 'vor {t}', day: '1 Tag', nDays: '{n} Tagen',
      stats: 'Statistik vor {t}', statsLoading: 'Statistik lädt …', statsError: 'Statistik: {e}',
      energy: 'Strom', gas: 'Gas', water: 'Wasser', timeout: 'Zeitüberschreitung', failed: 'Fehler', lost: 'Verbindung unterbrochen',
      missing: 'Entität nicht verfügbar: {id}',
      cfgRows: '„rows“ muss eine ganze Zahl von 1 bis 30 sein', cfgList: '„{k}“ muss eine Liste von Entitäts-IDs sein',
      cfgMap: '„customize“ muss Entitäts-IDs Einstellungen zuordnen', cfgNum: '„{k}“ muss eine Zahl von {a} bis {b} sein',
      cfgMeters: '„meters“ muss eine Liste mit mindestens einem Zähler sein', cfgMeter: 'Zähler {i} braucht „entity“ (den Zählerstand)',
      cfgDays: '„days“ muss eine ganze Zahl von 2 bis 31 sein',
    },
  };
  const baseLang = l => String(l || 'en').toLowerCase().split(/[-_]/)[0];
  const tr = (lang, key, vars = {}) => (TEXT[baseLang(lang)] || TEXT.en)[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  // config errors appear before hass is known: use the page's language
  const uiLang = () => (typeof document !== 'undefined' && document.querySelector('home-assistant')?.hass?.locale?.language)
    || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  const langOf = h => h?.locale?.language || h?.language || 'en';

  // ---- helpers -----------------------------------------------------------------------------------------------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  // colours go into style attributes: allow colour syntax only (#hex, names, rgb()/hsl()/var(), color-mix ...)
  const safeColor = c => (typeof c === 'string' && /^[#\w\s(),.%+-]+$/.test(c) ? c : null);
  const str = v => (typeof v === 'string' && v.trim()) || null;
  const numOf = s => { const v = parseFloat(s?.state); return isFinite(v) ? v : null; };
  const unitOf = s => s?.attributes?.unit_of_measurement || '';
  const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

  // numbers follow the number format of the Home Assistant profile. Formatters are kept: building one is slow
  const NF = new Map();
  function fmtNum(h, x, dec) {
    const lang = langOf(h), nf = h?.locale?.number_format || 'language', key = `${lang}|${nf}|${dec}`;
    let F = NF.get(key);
    if (!F) {
      const loc = {comma_decimal: ['en-US', 'en'], decimal_comma: ['de', 'es', 'it'], space_comma: ['fr', 'sv', 'cs'], quote_decimal: ['de-CH'], system: undefined}[nf];
      const o = {minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: nf !== 'none'};
      try { F = new Intl.NumberFormat(nf === 'none' ? 'en-US' : nf === 'system' ? undefined : loc || lang, o); } catch (e) { F = new Intl.NumberFormat('en', o); }
      NF.set(key, F);
    }
    return F.format(x);
  }
  // time since a moment, short: "5 min", "3 h", "2 days"
  function age(lang, since) {
    const m = Math.max(0, Math.round((Date.now() - since) / 6e4));      // 0: this device's clock may be behind the server's
    if (!isFinite(m)) return null;
    if (m < 60) return `${m} min`;
    if (m < 1440) return `${Math.round(m / 60)} h`;
    const d = Math.round(m / 1440);
    return d === 1 ? tr(lang, 'day') : tr(lang, 'nDays', {n: d});
  }

  // a websocket request that always settles: on a dead connection a call may never be answered
  const callWS = (h, msg, ms = 45e3) => { let t;
    const late = new Promise((_, no) => { t = setTimeout(() => no({code: 'timeout'}), ms); });
    return Promise.race([h.callWS(msg), late]).finally(() => clearTimeout(t)); };
  // what a failed request says; a lost connection rejects with a bare number, not with an Error
  const errText = (lang, e) => typeof e === 'number' ? tr(lang, 'lost') : e?.code === 'timeout' ? tr(lang, 'timeout') : String(e?.message || e?.code || tr(lang, 'failed'));

  // the last good data stays in the browser, so a reloaded page draws at once
  const LS = 'power-meter-cards:';
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(LS + k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
  };

  // bring the DOM below `a` in line with `b`, touching only what differs: icons keep their pictures and nothing blinks
  function morph(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) { a.appendChild(n); return; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n, o); return; }
      if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      for (const {name} of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    });
    for (const o of A.slice(B.length)) o.remove();
  }

  // ---- hover read-out: one for the page, in the top layer where the browser has one, so no card or dialog clips it -----
  const Tip = {
    parts: null, owner: null,
    make() {
      const mk = css => { const e = document.createElement('div'); e.style.cssText = `position:fixed;inset:auto;margin:0;pointer-events:none;display:none;z-index:2147483647;${css}`;
        if ('popover' in e) e.popover = 'manual';
        document.body.appendChild(e); return e; };
      window.addEventListener('scroll', () => this.hide(), {capture: true, passive: true});
      this.parts = {
        line: mk('width:1px;padding:0;border:0;'),
        dot: mk('width:9px;height:9px;padding:0;border:0;border-radius:50%;'),
        box: mk('padding:6px 10px;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.45);font:12px/1.35 var(--ha-font-family-body, Roboto, sans-serif);white-space:nowrap;'),
      };
    },
    // r: the rectangle to stay clear of, x: the horizontal position; line/dot only for the graph
    show(card, {head, text, color, r, x, y}) {
      if (!this.parts) this.make();
      const {box, line, dot} = this.parts, cs = getComputedStyle(card), v = (n, d) => cs.getPropertyValue(n).trim() || d;   // a view can have its own theme
      this.owner = card;
      const on = (e, css) => { Object.assign(e.style, css, {display: 'block'}); if (e.showPopover && !e.matches(':popover-open')) e.showPopover(); };
      const fg = v('--primary-text-color', '#fff'), bg = v('--card-background-color', '#1c1c1c');
      if (y !== undefined) {
        on(line, {left: `${x}px`, top: `${r.top}px`, height: `${r.height}px`, background: fg, opacity: '.35'});
        on(dot, {left: `${x - 4.5}px`, top: `${y - 4.5}px`, background: color, boxShadow: `0 0 0 2px ${bg}`});
      }
      box.innerHTML = `<div style="opacity:.7;margin-bottom:2px">${esc(head)}</div><div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px"></span>${esc(text)}</div>`;
      on(box, {background: bg, color: fg, border: `1px solid ${v('--divider-color', '#444')}`});
      const w = box.offsetWidth, h = box.offsetHeight;
      box.style.left = `${Math.min(innerWidth - w - 6, Math.max(6, x - w / 2))}px`;
      box.style.top = `${r.top - h - 8 >= 4 ? r.top - h - 8 : r.bottom + 8}px`;
    },
    hide(card) {
      if (!this.parts || (card && this.owner !== card)) return;
      this.owner = null;
      for (const e of Object.values(this.parts)) { e.style.display = 'none'; if (e.hidePopover && e.matches(':popover-open')) e.hidePopover(); }
    },
  };

  // ---- shared look -------------------------------------------------------------------------------------------
  const LINE = 'color-mix(in srgb, var(--primary-text-color, #fff) 15%, transparent)';
  const LABEL = 'font-size:11px; font-weight:700; letter-spacing:.1em; line-height:13px; text-transform:uppercase; color:color-mix(in srgb, var(--primary-text-color) 78%, transparent);';
  const BASE_CSS = `
:host { display:block; }
ha-card { display:block; padding:14px 16px; line-height:normal; -webkit-backdrop-filter:var(--ha-card-backdrop-filter, none); backdrop-filter:var(--ha-card-backdrop-filter, none); }
[data-e] { cursor:pointer; }
.hdr { display:flex; align-items:center; gap:10px; margin-bottom:10px; min-height:32px; }
.hdr ha-icon { flex:none; --mdc-icon-size:22px; color:var(--secondary-text-color); }
.hdr .t { flex:1 0 auto; max-width:75%; font-size:18px; color:var(--primary-text-color); }
.hdr .m { flex:0 1 auto; min-width:0; font-size:12px; color:var(--secondary-text-color); text-align:right; }
.hdr .m.e { color:var(--error-color, #ff6b6b); }
ha-card.in-box { padding-top:10px; }   /* the header is the box's */
.warn { font-size:12px; color:var(--warning-color, #ffb74d); margin:-4px 0 8px; }
`;

  // ==== visual editor: the kit ================================================================================
  // The same text in all cards of https://github.com/Cataclysm; change it in one, copy it to all.
  // It draws an option editor from a list of parts, with Home Assistant's own elements (ha-form and its selectors, ha-expansion-panel,
  // the card editors). A part is a field, {grid: fields}, {panel, icon, parts}, {list, …}, {object, parts}, {cards}, {badges} or {visibility}.
  const EditorKit = (() => {
    const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const blank = v => v == null || v === '' || (Array.isArray(v) ? !v.length : isMap(v) && !Object.values(v).some(x => x !== undefined));
    const node = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
    const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

    // ---- fields: an option, the form fields that edit it (`form`), and the way from one to the other (`read`, `write`)
    const field = (key, selector, o = {}) => ({key, keep: o.keep, form: () => [{name: key, selector, ...o}], read: v => ({[key]: v}), write: f => f[key]});
    const F = {
      field,
      text: (key, o) => field(key, {text: {}}, o),
      texts: (key, o) => F.list(field(key, {text: {multiple: true}}, o)),
      icon: (key = 'icon', o) => field(key, {icon: {}}, o),
      bool: (key, on = false, o) => field(key, {boolean: {}}, {default: on, ...o}),
      number: (key, min, max, o = {}) => field(key, {number: {min, max, mode: 'box', step: o.step ?? 1, ...(o.unit ? {unit_of_measurement: o.unit} : {})}}, o),
      entity: (key, filter, o = {}) => field(key, {entity: {...(filter ? {filter} : {}), ...(o.multiple ? {multiple: true, reorder: true} : {})}}, o),
      entities: (key, filter, o) => F.list(F.entity(key, filter, {multiple: true, ...o})),
      color: (key = 'color', o = {}) => field(key, {ui_color: {...(o.extra ? {extra_options: o.extra} : {})}}, o),
      select: (key, options, o = {}) => field(key, {select: {mode: 'dropdown', options, ...(o.multiple ? {multiple: true} : {}), ...(o.custom ? {custom_value: true} : {})}}, o),
      // states of the entity in the same form
      states: (key, o) => F.list(field(key, {state: {multiple: true}}, {context: {filter_entity: 'entity', filter_attribute: 'attribute'}, ...o})),
      // one switch for one value of an option
      only: (key, value, label = key) => ({key, form: () => [{name: key, label, selector: {boolean: {}}}], read: v => ({[key]: v === value}), write: x => (x[key] ? value : undefined)}),
      action: (key = 'tap_action', o = {}) => field(key, {ui_action: o.preset ? {default_action: o.preset} : {}}, o),
      // an entity that goes under one of several keys, by its domain: {entity: 'sensor', calendar: 'calendar'}
      source: (label, keys, o = {}) => ({key: null, form: () => [{name: 'source', label, selector: {entity: {filter: Object.values(keys).map(domain => ({domain}))}}, ...o}], read: (_, all) => ({source: Object.keys(keys).map(k => all[k]).find(Boolean)}),
        apply: (x, all) => { const k = Object.keys(keys).find(k => x.source?.startsWith(`${keys[k]}.`)); return {...(k ? {[k]: x.source} : {}), ...without(all, ...Object.keys(keys))}; }}),
      // the header options most cards share: `title: false` hides title and icon
      head: (c, ...more) => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), ...more]}),
      // the question before an action runs; Home Assistant's action selector has no field for it
      confirm: (key = 'tap_action') => { const id = `${key}?`; return {key, form: v => (isMap(v) && v.action && v.action !== 'none' ? [{name: id, label: 'confirm', helper: 'h_confirm', selector: {text: {}}}] : []),
        read: v => ({[id]: isMap(v?.confirmation) ? v.confirmation.text : undefined}), write: (x, old) => (x[id] ? {...old, confirmation: {...(isMap(old.confirmation) ? old.confirmation : {}), text: x[id]}} : without(old, 'confirmation'))}; },
      // an option that takes one value or a list
      list: f => ({...f, read: v => f.read(v == null ? undefined : [].concat(v)), write: (x, old) => { const v = f.write(x, old); return Array.isArray(v) && v.length === 1 && typeof old === 'string' ? v[0] : v; }}),
      // two numbers, [low, high]; the second one follows while only one is given
      pair: (key, labels, o = {}) => { const [a, b] = [0, 1].map(i => `${key}${i}`); return {key, form: () => [{grid: [a, b].map((name, i) => ({name, label: labels[i], selector: {number: {mode: 'box', step: 'any', ...o}}}))}],
        read: v => ({[a]: v?.[0], [b]: v?.[1]}), write: x => (x[a] == null && x[b] == null ? undefined : [x[a] ?? x[b], x[b] ?? x[a]])}; },
      // an option that `false` (or another value) turns off: a switch in front of it
      off: (f, label, none = false) => { const on = `${f.key}?`; return {...f,
        form: v => [{name: on, label, selector: {boolean: {}}}, ...(v === none ? [] : f.form(v))], read: v => ({...f.read(v === none ? undefined : v), [on]: v !== none}), write: (x, old) => (x[on] ? f.write(x, old) : {exact: none})}; },
      // true or false, where true is "as if not set"
      flag: (key, label) => ({key, form: () => [{name: key, label: label || key, selector: {boolean: {}}}], read: v => ({[key]: v !== false}), write: x => (x[key] ? undefined : false)}),
      // a number or an entity: two fields, the one filled last counts
      either: (key, number, filter) => { const id = `${key}@`; return {key,
        form: () => [{grid: [{name: key, selector: {number: {min: 0, mode: 'box', step: 'any', ...number}}}, {name: id, label: `${key}_entity`, selector: {entity: filter ? {filter} : {}}}]}],
        read: v => (typeof v === 'string' && isNaN(v) ? {[id]: v} : {[key]: v == null ? undefined : +v}), write: (x, old) => (x[id] && (x[key] == null || typeof old !== 'string') ? x[id] : x[key])}; },
      // entity ids and patterns (`sensor.*_battery`, `/…/`): a picker and a list of texts
      patterns: (key, filter, helper = 'h_patterns') => { const more = `${key}*`, id = /^[a-z_]+\.[a-z0-9_]+$/; return {key,
        form: () => [{name: key, selector: {entity: {multiple: true, ...(filter ? {filter} : {})}}}, {name: more, label: `${key}_patterns`, helper, selector: {text: {multiple: true}}}],
        read: v => { const L = [].concat(v ?? []).map(String); return {[key]: L.filter(x => id.test(x)), [more]: L.filter(x => !id.test(x))}; }, write: x => [...(x[key] || []), ...(x[more] || []).filter(Boolean)]}; },
      // what no other field covers, as YAML
      rest: (label, ...known) => ({key: null, form: () => [{name: '*', label, selector: {object: {}}}], read: (_, all) => ({'*': without(all, ...known)}),
        apply: (x, all) => ({...Object.fromEntries(Object.entries(all).filter(([k]) => known.includes(k))), ...(isMap(x['*']) ? x['*'] : {})})}),
    };
    const flat = fields => fields.flatMap(f => f.grid || [f]);

    // ---- views: each has an element, update(part, value, set), and passes on Home Assistant's state
    const VIEWS = {
      fields(ed) {
        let fields, value, data, set;
        const el = node('ha-form', {computeLabel: s => s.label ?? '', computeHelper: s => s.helper});
        const labelled = s => (s.grid ? {type: 'grid', name: '', schema: s.grid.map(labelled)} : {...s, label: ed.t(s.label || s.name), helper: s.helper ? ed.t(s.helper) : ed.has(`h_${s.label || s.name}`) ? ed.t(`h_${s.label || s.name}`) : undefined});
        const names = f => f.form(value[f.key]).flatMap(s => s.grid || [s]).map(s => s.name);
        el.addEventListener('value-changed', ev => {
          ev.stopPropagation();
          const now = ev.detail.value; let out = {...value};
          for (const f of flat(fields)) {
            if (names(f).every(n => same(now[n], data[n]))) continue;
            if (f.apply) { out = f.apply(now, out); continue; }
            const v = f.write(now, value[f.key]), s = f.form(value[f.key])[0];
            // a switch or choice back at its default needs no line in the configuration
            if (isMap(v) && 'exact' in v) out[f.key] = v.exact;
            else if ((blank(v) && !f.keep) || (typeof v !== 'number' && v === s.default)) delete out[f.key]; else out[f.key] = v;
          }
          set(out);
        });
        return {el, hass: h => { el.hass = h; }, update(part, v, s) {
          fields = part.fields; value = v; set = s;
          data = Object.assign({}, ...flat(fields).map(f => f.read(v[f.key], v)));
          el.schema = fields.flatMap(f => (f.grid ? [{type: 'grid', name: '', schema: f.grid.flatMap(g => g.form(v[g.key])).map(labelled)}] : f.form(v[f.key]).map(labelled)));
          el.data = data; el.hass = ed.hass;
        }};
      },
      // a panel to unfold; what is in it is made when it opens
      panel(ed) {
        const box = node('div', {className: 'in'}), icon = node('ha-icon', {slot: 'leading-icon'}), el = node('ha-expansion-panel', {outlined: true}, icon, box);
        let inner, args;
        const fill = () => { inner ||= group(ed, box); inner.update(...args); };
        el.addEventListener('expanded-will-change', ev => { if (ev.target === el && ev.detail.expanded) fill(); });
        return {el, icon, hass: h => inner?.hass(h), update(part, value, set) {
          el.header = part.title ?? ed.t(part.panel); el.secondary = part.secondary || ''; icon.icon = part.icon; icon.hidden = !part.icon;
          args = [part.parts, value, set];
          if (part.open && !inner) { el.expanded = true; fill(); } else if (inner) fill();
        }};
      },
      // an option that holds options of its own
      object(ed) { const el = node('div', {className: 'in'}), inner = group(ed, el);
        return {el, hass: inner.hass, update(part, value, set) { inner.update(part.parts, isMap(value[part.object]) ? value[part.object] : {}, v => set(blank(v) ? without(value, part.object) : {...value, [part.object]: v})); }}; },
      // a list of entries, each a panel; also for maps ({id: options}), where `id` names the field with the key.
      // A new entry that is not complete yet (`need`) stays here and out of the configuration; `found`: incomplete ones that were in it already stay
      list(ed) {
        const label = node('div', {className: 'label'}), help = node('div', {className: 'help'}), rows = node('div', {className: 'rows'}), adder = node('div');
        const sort = node('ha-sortable', {handleSelector: '.handle', draggableSelector: '.row'}, rows), el = node('div', {className: 'list'}, label, help, sort, adder);
        let part, value, set, items = null, sent, panels = [], open = -1, add, found = new WeakSet();
        const wide = x => (isMap(x) ? x : {[part.main]: x}), narrow = x => (part.main && !part.id && isMap(x) && Object.keys(x).length === 1 && x[part.main] !== undefined ? x[part.main] : x);
        const load = v => (v == null ? (part.preset?.() ?? []) : part.id ? Object.entries(v).map(([k, o]) => ({[part.id]: k, ...(part.scalar ? {[part.scalar]: o} : o)})) : [].concat(v)).map(wide);
        const save = () => { const done = items.filter(x => !part.need || part.need(x) || found.has(x));
          return !part.id ? done.map(narrow) : Object.fromEntries(done.filter(x => !blank(x[part.id])).map(x => [x[part.id], part.scalar ? x[part.scalar] : without(x, part.id)])); };
        const commit = () => { const all = save(), old = value[part.list], single = !part.id && all.length === 1 && old != null && !Array.isArray(old), v = blank(all) && !part.keep ? undefined : single ? all[0] : all; sent = JSON.stringify(v); draw();
          if (!same(v, value[part.list])) set(v === undefined ? without(value, part.list) : {...value, [part.list]: v}); };
        const insert = x => { items = [...items, x]; open = items.length - 1; panels.forEach(p => { p.el.expanded = false; }); commit(); };
        sort.addEventListener('item-moved', ev => { ev.stopPropagation(); const {oldIndex, newIndex} = ev.detail, L = [...items]; L.splice(newIndex, 0, ...L.splice(oldIndex, 1)); items = L; reset(); commit(); });
        const reset = () => { panels = []; rows.replaceChildren(); open = -1; };
        function draw() {
          while (panels.length > items.length) panels.pop().row.remove();
          items.forEach((x, i) => {
            let p = panels[i];
            if (!p) {
              p = VIEWS.panel(ed);
              const drop = node('ha-icon-button', {slot: 'icons', label: ed.t('remove')}, node('ha-icon', {icon: 'mdi:delete'}));
              drop.addEventListener('click', ev => { ev.stopPropagation(); items = items.filter((_, k) => k !== i); reset(); commit(); });
              p.el.prepend(node('ha-icon', {slot: 'leading-icon', className: 'handle', icon: 'mdi:drag', title: ed.t('move')})); p.el.append(drop);
              p.row = node('div', {className: 'row'}, p.el);
              panels.push(p); rows.append(p.row);
            }
            p.update({title: part.title(x, ed.hass) || ed.t('new_entry'), secondary: part.secondary?.(x, ed.hass), icon: part.icon?.(x, ed.hass), parts: part.parts, open: i === open}, x, v => { if (found.has(x) && !part.need(v)) found.add(v); items = items.map((y, k) => (k === i ? v : y)); commit(); });
          });
          sort.disabled = items.length < 2 || !!part.id;
          rows.classList.toggle('fixed', sort.disabled);
        }
        return {el, hass: h => { for (const p of panels) p.hass(h); add?.hass(h); }, update(p, v, s) {
          part = p; value = v; set = s;
          label.textContent = ed.t(p.label || p.list); help.textContent = p.help ? ed.t(p.help) : ''; help.hidden = !p.help;
          const now = JSON.stringify(v[p.list]);
          if (!items || now !== sent || (now === undefined && p.preset && !items.length)) { const L = load(v[p.list]); if (items?.length !== L.length) reset(); items = L; sent = now; for (const x of L) if (part.need && !part.need(x)) found.add(x); }
          draw();
          if (p.types) { add ||= VIEWS.fields(ed); if (!add.el.isConnected) adder.replaceChildren(add.el); const pick = () => add.update({fields: [F.select('add', part.types, {label: part.add || 'add'})]}, {}, x => { if (x.add) { insert(part.make(x.add)); pick(); } }); pick(); }
          else if (!adder.firstChild) { const b = node('ha-button', {appearance: 'filled', size: 's'}, node('ha-icon', {slot: 'start', icon: 'mdi:plus'}), ed.t(p.add || 'add')); b.addEventListener('click', () => insert(part.make?.() ?? {})); adder.append(b); }
        }};
      },
      // cards in this card: Home Assistant's editor of the vertical stack. `single`: one card, which becomes a row when a second is added
      cards(ed) {
        const label = node('div', {className: 'label'}), el = node('div', {className: 'list'}, label);
        let part, value, set, stack;
        const cards = () => { const c = value[part.cards]; return part.single ? (c ? [c] : []) : c || []; };
        const feed = () => { if (!stack) return; stack.hass = ed.hass; stack.lovelace = ed.lovelace; if (!same(cards(), stack._shown)) { stack._shown = cards(); if (stack._selectedCard >= cards().length) stack._selectedCard = 0; stack.setConfig({type: 'vertical-stack', cards: cards()}); } };
        haEditor('vertical-stack', {cards: []}).then(e => { if (!e) return;
          stack = e; stack._schema = [];                           // without the stack's own title
          stack.addEventListener('config-changed', ev => { ev.stopPropagation(); const L = ev.detail.config.cards || [];
            if (same(L, cards())) return;
            stack._shown = part.single && L.length > 1 ? null : L;
            const v = !part.single ? L : L.length > 1 ? {type: 'horizontal-stack', cards: L} : L[0];
            set(v === undefined ? without(value, part.cards) : {...value, [part.cards]: v}); });
          el.append(stack); feed(); });
        return {el, hass: () => feed(), update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.cards); feed(); }};
      },
      // the badges of Home Assistant's heading card
      badges(ed) {
        const label = node('div', {className: 'label'}), list = node('hui-heading-badges-editor'), el = node('div', {className: 'list'}, label, list);
        let part, value, set;
        const put = L => set(L.length ? {...value, [part.badges]: L} : without(value, part.badges));
        list.addEventListener('heading-badges-changed', ev => { ev.stopPropagation(); put(ev.detail.badges); });
        list.addEventListener('edit-heading-badge', ev => { ev.stopPropagation(); const i = ev.detail.index;
          el.dispatchEvent(new CustomEvent('edit-sub-element', {bubbles: true, composed: true, detail: {type: 'heading-badge', config: value[part.badges][i], saveConfig: c => put(value[part.badges].map((b, k) => (k === i ? c : b)))}})); });
        return {el, hass: h => { list.hass = h; }, update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.badges); list.hass = ed.hass; if (!same(list.badges, v[p.badges] || [])) list.badges = v[p.badges] || []; }};
      },
      // conditions, as on any card
      visibility(ed) {
        const v = node('hui-card-visibility-editor'), el = node('div', {}, v);
        let set;
        v.addEventListener('value-changed', ev => { ev.stopPropagation(); set(ev.detail.value); });
        return {el, hass: h => { v.hass = h; }, update(p, x, s) { set = s; v.hass = ed.hass; v.config = x; }};
      },
    };
    const kindOf = p => ['panel', 'object', 'list', 'cards', 'badges', 'visibility'].find(k => p[k] !== undefined) || 'fields';
    // several parts below each other; fields that follow each other share a form
    function group(ed, box) {
      let views = [];
      return {hass: h => { for (const v of views) v.hass(h); }, update(parts, value, set) {
        const runs = [];
        for (const p of (typeof parts === 'function' ? parts(value) : parts).filter(Boolean)) {
          const kind = kindOf(p), last = runs[runs.length - 1];
          if (kind !== 'fields') runs.push({kind, id: `${kind}:${p[kind]}`, part: p}); else if (last?.kind === 'fields') last.part.fields.push(p); else runs.push({kind, id: 'fields', part: {fields: [p]}});
        }
        views = runs.map((r, i) => (views[i]?.id === r.id ? views[i] : Object.assign(VIEWS[r.kind](ed), {id: r.id})));
        runs.forEach((r, i) => { if (r.kind !== 'fields' && r.kind !== 'panel') views[i].el.dataset.option = r.kind === 'visibility' ? r.kind : r.part[r.kind]; });
        views.forEach((v, i) => { if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null); });
        while (box.children.length > views.length) box.lastElementChild.remove();
        views.forEach((v, i) => v.update(runs[i].part, value, set));
      }};
    }

    // Home Assistant loads its editors when they are needed: ask a card of its own for its editor
    async function haEditor(type, config) {
      try { const h = await window.loadCardHelpers(); h.createCardElement({type, ...config}); await customElements.whenDefined(`hui-${type}-card`);
        return await customElements.get(`hui-${type}-card`).getConfigElement(); } catch (e) { return null; }
    }
    let ready, loaded = false;
    const load = () => (ready ||= haEditor('heading', {heading: ''}).then(() => { loaded = true; }));

    const TEXT = {
      en: {add: 'Add', remove: 'Remove', move: 'Move', new_entry: 'New entry', name: 'Name', title: 'Title', icon: 'Icon', color: 'Colour', entity: 'Entity', entities: 'Entities', tap_action: 'Tap action', confirm: 'Ask first', h_confirm: 'The question shown before the action runs.', show_title: 'Show title', header: 'Header',
        h_patterns: '* stands for any text, /…/ is a regular expression.', h_wildcards: '* stands for any text.'},
      de: {add: 'Hinzufügen', remove: 'Entfernen', move: 'Verschieben', new_entry: 'Neuer Eintrag', name: 'Name', title: 'Titel', icon: 'Symbol', color: 'Farbe', entity: 'Entität', entities: 'Entitäten', tap_action: 'Aktion beim Tippen', confirm: 'Nachfrage', h_confirm: 'Diese Frage erscheint, bevor die Aktion ausgeführt wird.', show_title: 'Titel anzeigen', header: 'Kopf',
        h_patterns: '* steht für beliebigen Text, /…/ ist ein regulärer Ausdruck.', h_wildcards: '* steht für beliebigen Text.'},
    };
    const CSS = `:host, .in, .list { display:flex; flex-direction:column; } :host, .in { gap:24px; } .in { padding:12px 0; } .list { gap:8px; }
.label { font-size:14px; font-weight:500; color:var(--primary-text-color); } .help { font-size:12px; color:var(--secondary-text-color); } [hidden] { display:none !important; }
.rows { display:flex; flex-direction:column; gap:8px; } .handle { cursor:grab; color:var(--secondary-text-color); } .fixed .handle { display:none; } ha-icon[slot=leading-icon] { margin-inline-end:8px; color:var(--secondary-text-color); }
ha-expansion-panel { --expansion-panel-summary-padding:0 8px; --expansion-panel-content-padding:0 12px; } ha-icon-button { color:var(--secondary-text-color); } ha-icon-button ha-icon { display:flex; }`;

    // defines the editor element of a card. parts(config, t, hass) lists what it shows; texts: {en: {…}, de: {…}}
    function define(tag, parts, texts) {
      class CardEditor extends HTMLElement {
        static texts = {en: {...TEXT.en, ...texts.en}, de: {...TEXT.de, ...texts.de}};
        constructor() { super(); this.attachShadow({mode: 'open'}).append(node('style', {textContent: CSS})); this._box = this.shadowRoot; }
        has(k) { return k in texts.en || k in TEXT.en; }
        t(k) { const l = String(this._hass?.locale?.language || this._hass?.language || 'en').toLowerCase().split(/[-_]/)[0]; return texts[l]?.[k] ?? TEXT[l]?.[k] ?? texts.en[k] ?? TEXT.en[k] ?? k; }
        setConfig(c) { this._config = c; this._draw(); }
        set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._group?.hass(h); }
        get hass() { return this._hass; }
        set lovelace(l) { this._lovelace = l; this._group?.hass(this._hass); }
        get lovelace() { return this._lovelace; }
        _draw() {
          if (!loaded) { load().then(() => this._draw()); return; }
          if (!this._config || !this._hass) return;
          if (!this._group) { const box = node('div', {className: 'in'}); box.style.padding = 0; this._box.append(box); this._group = group(this, box); }
          this._group.update(parts(this._config, k => this.t(k), this._hass), this._config, c => {
            this._config = c;
            this.dispatchEvent(new CustomEvent('config-changed', {bubbles: true, composed: true, detail: {config: c}}));
            this._draw();
          });
        }
      }
      if (!customElements.get(tag)) customElements.define(tag, CardEditor);
      return () => document.createElement(tag);
    }
    // a colour as Home Assistant's colour picker writes it ("deep-purple") or any CSS colour
    const NAMED = /^(primary|accent|red|pink|(deep-)?purple|indigo|(light-)?blue|cyan|teal|(light-)?green|lime|yellow|amber|(deep-)?orange|brown|(light-|dark-|blue-)?grey|black|white)$/;
    const color = c => (NAMED.test(c) ? `var(--${c}-color, ${c})` : c);
    return {F, define, color};
  })();
  const editors = (() => {
    const {F, define} = EditorKit, power = {domain: 'sensor', device_class: 'power'}, sensor = {domain: 'sensor'};
    const label = (x, h) => x.name || h.states[x.entity]?.attributes?.friendly_name || x.entity;
    const header = c => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()])]});
    const texts = {
      en: {header: 'Header', total: 'Power of the whole home', h_total: 'For the row "Not measured" and the curve.', rows: 'Rows', min_power: 'Show from', entities: 'Only these sensors', h_entities: 'Empty: all power sensors.', exclude: 'Ignore', exclude_patterns: 'Ignore by name',
        hidden: 'Count, but give no row', h_hidden: 'For example a car that has its own card.', selection: 'Sensors', sensor: 'Sensor', customize: 'Names', h_customize: 'Another name or small text for a sensor.', add_name: 'Add sensor', show_secondary: 'Show a small text behind the name', secondary: 'Small text', h_secondary: 'Empty: the area.',
        curve: 'Curve', graph: 'Show the curve', graph_hours: 'Period', graph_height: 'Height', meters: 'Meters', add_meter: 'Add meter', days: 'Days', entity: 'Meter reading', rate: 'Current rate', h_rate: 'For example power or flow.', rate_unit: 'Unit of the rate',
        unit: 'Unit of the consumption', factor: 'Factor', h_factor: 'Consumption × factor = value in the unit, for example gas in kWh.', decimals: 'Decimals of the consumption', reading_decimals: 'Decimals of the reading', numbers: 'Units and decimals'},
      de: {header: 'Kopf', total: 'Leistung des ganzen Hauses', h_total: 'Für die Zeile „Nicht erfasst“ und die Kurve.', rows: 'Zeilen', min_power: 'Anzeigen ab', entities: 'Nur diese Sensoren', h_entities: 'Leer: alle Leistungssensoren.', exclude: 'Ignorieren', exclude_patterns: 'Nach Namen ignorieren',
        hidden: 'Mitzählen, aber keine Zeile', h_hidden: 'Zum Beispiel ein Auto, das eine eigene Karte hat.', selection: 'Sensoren', sensor: 'Sensor', customize: 'Namen', h_customize: 'Anderer Name oder kleiner Text für einen Sensor.', add_name: 'Sensor hinzufügen', show_secondary: 'Kleinen Text hinter dem Namen anzeigen', secondary: 'Kleiner Text', h_secondary: 'Leer: der Bereich.',
        curve: 'Kurve', graph: 'Kurve anzeigen', graph_hours: 'Zeitraum', graph_height: 'Höhe', meters: 'Zähler', add_meter: 'Zähler hinzufügen', days: 'Tage', entity: 'Zählerstand', rate: 'Aktueller Verbrauch', h_rate: 'Zum Beispiel Leistung oder Durchfluss.', rate_unit: 'Einheit des aktuellen Verbrauchs',
        unit: 'Einheit des Verbrauchs', factor: 'Faktor', h_factor: 'Verbrauch × Faktor = Wert in der Einheit, zum Beispiel Gas in kWh.', decimals: 'Nachkommastellen des Verbrauchs', reading_decimals: 'Nachkommastellen des Zählerstands', numbers: 'Einheiten und Nachkommastellen'},
    };
    return {
      power: define(`${POWER}-editor`, c => [F.entity('total', sensor), {grid: [F.number('rows', 1, 30, {default: 5}), F.number('min_power', 0, 1e6, {unit: 'W', default: 1, step: 'any'})]}, F.color(),
        {panel: 'selection', icon: 'mdi:flash', parts: [F.entities('entities', power), F.patterns('exclude', power, 'h_wildcards'), F.entities('hidden', power),
          {list: 'customize', id: 'entity', help: 'h_customize', add: 'add_name', need: x => x.entity, make: () => ({}), title: label, parts: [F.entity('entity', power, {label: 'sensor'}), F.text('name'), F.off(F.text('secondary'), 'show_secondary', '')]}]},
        ...(c.total ? [{panel: 'curve', icon: 'mdi:chart-bell-curve', parts: [F.flag('graph'), ...(c.graph === false ? [] : [{grid: [F.number('graph_hours', 1, 168, {unit: 'h', default: 24}), F.number('graph_height', 10, 400, {unit: 'px', default: 40})]}])]}] : []), header(c)], texts),
      meters: define(`${METER}-editor`, c => [{list: 'meters', main: 'entity', keep: true, add: 'add_meter', need: x => x.entity, make: () => ({}), title: label, icon: x => x.icon || 'mdi:counter', parts: [F.entity('entity', sensor, {required: true}), F.entity('rate', sensor), F.text('name'), {grid: [F.icon(), F.color()]},
          {panel: 'numbers', icon: 'mdi:decimal', parts: [{grid: [F.text('unit'), F.text('rate_unit')]}, F.number('factor', undefined, undefined, {step: 'any'}), {grid: [F.number('decimals', 0, 6), F.number('reading_decimals', 0, 6, {default: 2})]}]}]},
        F.number('days', 2, 31, {default: 10}), header(c)], texts),
    };
  })();

  class BaseCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this._timer = null;
      const root = this.shadowRoot, up = (ev, sel) => ev.target.closest && ev.target.closest(sel);
      root.addEventListener('click', ev => {
        const t = up(ev, '[data-e]');
        if (!t) return;
        ev.stopPropagation(); Tip.hide();
        this.dispatchEvent(new CustomEvent('hass-more-info', {bubbles: true, composed: true, detail: {entityId: t.dataset.e}}));
      });
      root.addEventListener('mousemove', ev => { const t = up(ev, '[data-tip]'); if (t) this._tip(t, ev); else Tip.hide(this); });
      this.addEventListener('mouseleave', () => Tip.hide(this));
    }

    setConfig(config) { this._cfg = this._normalize(config || {}); this._seen = null; if (this._hass) this._render(); }

    set hass(hass) { this._hass = hass; if (this._changed()) this._render(); }
    get hass() { return this._hass; }

    // HA hands over a new hass with every state change of the house: go on only when something this card shows is new
    _changed() {
      const h = this._hass;
      if (!this._cfg || !h) return false;
      const seen = [h.locale, h.language, h.entities, h.devices, h.areas, ...this._watch().map(id => h.states[id])];
      const same = this._seen && this._seen.length === seen.length && seen.every((v, i) => v === this._seen[i]);
      this._seen = seen;
      return !same;
    }

    connectedCallback() { this._arm(); this._render(); }
    disconnectedCallback() { clearTimeout(this._timer); this._timer = null; Tip.hide(this); }

    // draw again at every full minute: ages and the graph move on, and data that is due is fetched
    _arm() {
      clearTimeout(this._timer);
      this._timer = setTimeout(() => { if (!this.isConnected) return; if (!document.hidden) this._render(); this._arm(); }, 6e4 - Date.now() % 6e4 + 20);
    }

    _render() {
      if (!this._cfg || !this._hass || !this.isConnected) return;
      const root = this.shadowRoot;
      if (!root.firstChild) root.innerHTML = `<style>${BASE_CSS}${this.constructor.CSS}</style><ha-card></ha-card>`;
      const t = document.createElement('template');
      t.innerHTML = this._html();
      morph(root.querySelector('ha-card'), t.content);
    }

    // the header. Inside a box with a header of its own (custom:dash-stack, https://github.com/Cataclysm/dash-popup) the box
    // shows it: it answers the event with preventDefault(). Without a box nobody answers, and the card draws it itself
    _header(cfg, title, text, {entity, error} = {}) {
      const own = cfg.title === false, name = cfg.title ?? title;
      const boxed = !this.dispatchEvent(new CustomEvent('dash-header', {bubbles: true, composed: true, cancelable: true, detail: {
        ...(own ? {} : {name, icon: cfg.icon}), text: text ? {text, ...(error ? {color: 'var(--error-color, #ff6b6b)'} : {})} : '',
        ...(entity ? {tap_action: {action: 'more-info', entity}} : {})}}));
      this.shadowRoot.querySelector('ha-card').classList.toggle('in-box', boxed);
      if (boxed || (own && !text)) return '';
      const e = entity ? ` data-e="${esc(entity)}"` : '';
      return `<div class="hdr">${own ? '<span class="t"></span>' : `<ha-icon icon="${esc(cfg.icon)}"></ha-icon><span class="t"${e}>${esc(name)}</span>`}<span class="m${error ? ' e' : ''}">${esc(text)}</span></div>`;
    }
    _missing(ids) {
      const gone = [...new Set(ids.filter(id => id && !this._hass.states[id]))];
      return gone.length ? `<div class="warn">${esc(tr(langOf(this._hass), 'missing', {id: gone.join(', ')}))}</div>` : '';
    }
    getGridOptions() { return {columns: 12, min_columns: 6}; }
  }
  const fail = (tag, key, vars) => { throw new Error(`${tag}: ${tr(uiLang(), key, vars)}`); };
  const titleOf = c => (c.title === false ? false : c.title != null ? String(c.title) : null);

  // ==== power consumers =======================================================================================
  const FACTOR = {mW: .001, W: 1, kW: 1e3, MW: 1e6};
  const watts = s => { const v = numOf(s); return v === null ? null : v * (FACTOR[unitOf(s)] ?? 1); };

  // the ids of all power sensors, shared by all cards: scanned again only when the registry changes, or once a minute
  const IX = {t: 0, reg: null, ids: []};
  function powerSensors(h) {
    if (IX.t && IX.reg === h.entities && Math.abs(Date.now() - IX.t) < 6e4) return IX.ids;
    const ids = [];
    for (const id in h.states) if (id.startsWith('sensor.') && h.states[id].attributes?.device_class === 'power' && !h.entities?.[id]?.hidden) ids.push(id);
    if (ids.length === IX.ids.length && ids.every((id, i) => id === IX.ids[i])) { IX.t = Date.now(); IX.reg = h.entities; return IX.ids; }
    Object.assign(IX, {t: Date.now(), reg: h.entities, ids});
    return ids;
  }
  // "Desk lamp Power" -> "Desk lamp", "Freezer Switch 0 Power" -> "Freezer", "Boiler ENERGY Power" -> "Boiler"
  const SUFFIX = /[\s_-]*(switch[\s_]*\d+[\s_]*)?(energy[\s_]*)?(wirkleistung|leistung|active power|power|puissance|potencia|potência|potenza|vermogen|effekt|moc|výkon)\s*$/i;
  const cleanName = n => n.replace(SUFFIX, '').replace(/(^|\s)(\S+)\s+\2(?=\s|$)/gi, '$1$2').trim() || n;
  const wildcard = p => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);

  // history of the total: one entry per entity and time span, shared by all cards. Points are [ms, value | null];
  // null marks "unavailable", drawn as a gap. After the first request only the new part is fetched
  const HIST = new Map(), REFRESH = 6e5, RETRY = 6e4, THIN = 480;
  function thin(pts, span) {
    if (pts.length <= THIN * 1.5) return pts;
    const w = span / THIN, out = [];
    let b = null, s = 0, n = 0;
    const flush = () => { if (n) out.push([(b + .5) * w, s / n]); s = n = 0; };
    for (const [t, v] of pts.slice(0, -1)) {
      const k = Math.floor(t / w);
      if (k !== b) { flush(); b = k; }
      if (v === null) { flush(); out.push([t, null]); } else { s += v; n++; }
    }
    flush(); out.push(pts[pts.length - 1]);
    return out;
  }
  function trim(pts, t0) {          // drop what left the window, but keep the last point before it: its value still holds
    let a = 0;
    while (a + 1 < pts.length && pts[a + 1][0] <= t0) a++;
    return a ? pts.slice(a) : pts;
  }
  function history(h, id, hours, card) {
    const key = `history:${id}:${hours}`, span = hours * 36e5, t0 = Date.now() - span;
    let e = HIST.get(key);
    if (!e) {
      const old = store.get(key);
      e = {t: 0, busy: false, until: 0, pts: null, cards: new Set()};
      if (old && Array.isArray(old.pts) && old.until > t0 && old.until <= Date.now()) { e.pts = old.pts.map(([t, v]) => [t * 1e3, v]); e.until = old.until; }
      HIST.set(key, e);
    }
    e.cards.add(card);
    if (!e.busy && Date.now() - e.t > REFRESH - 500 && h.callWS) {
      e.busy = true;
      const from = e.pts && e.until > t0 ? e.until - 6e4 : t0, asked = Date.now();
      callWS(h, {type: 'history/history_during_period', start_time: new Date(from).toISOString(), entity_ids: [id],
        minimal_response: true, no_attributes: true, significant_changes_only: false})
        .then(r => {
          const f = FACTOR[unitOf(h.states[id])] ?? 1;
          const got = ((r && r[id]) || []).map(x => [(x.lu ?? x.lc) * 1e3, numOf({state: x.s})]).map(([t, v]) => [t, v === null ? null : v * f]);
          const keep = from > t0 && e.pts ? e.pts.filter(p => p[0] < from) : [], live = (e.pts || []).filter(p => p[0] > asked);
          e.pts = thin(trim([...keep, ...got.filter(p => !live.length || p[0] < live[0][0]), ...live].sort((x, y) => x[0] - y[0]), t0), span);
          e.until = asked; e.t = Date.now();
          store.set(key, {until: e.until, pts: e.pts.map(([t, v]) => [Math.round(t / 1e3), v === null ? null : +v.toPrecision(5)])});
        })
        .catch(() => { e.t = Date.now() - REFRESH + RETRY; })
        .finally(() => { e.busy = false; for (const c of e.cards) if (c.isConnected) c._render(); else e.cards.delete(c); });
    }
    const s = h.states[id];
    if (e.pts && s) {               // the current value, without asking the recorder
      const last = e.pts[e.pts.length - 1], t = Date.parse(s.last_changed) || Date.now(), v = watts(s);
      if (!last || (t > last[0] && v !== last[1])) e.pts.push([t, v]);
      if (e.pts.length > THIN * 3) e.pts = thin(trim(e.pts, t0), span);
    }
    return e.pts || [];
  }
  // averages of N equal time slots, 3 looks into each. Slots sit on absolute time, not on "now": otherwise every redraw
  // would average a spiky curve differently
  const N = 120, SUB = 3;
  function sample(pts, span) {
    const now = Date.now(), step = span / N, g0 = Math.ceil(now / step) * step - span, ys = new Array(N);
    let j = 0, cur = null;
    for (let i = 0; i < N; i++) {
      let s = 0, n = 0;
      for (let q = 0; q < SUB; q++) {
        const t = g0 + step * (i + (q + .5) / SUB);
        if (t > now) break;
        while (j < pts.length && pts[j][0] <= t) cur = pts[j++][1];
        if (cur !== null) { s += cur; n++; }
      }
      ys[i] = n ? s / n : null;
    }
    return {ys, g0};
  }
  // round scale ends, so a small change of the peak does not rescale the whole curve
  const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return e * ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(f => f >= m - 1e-9) || 10); };

  class PowerConsumersCard extends BaseCard {
    static getConfigElement() { return editors.power(); }
    static CSS = `
.pw { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) 62px; align-items:center; column-gap:10px; height:26px; border-radius:6px; }
.pw[data-e]:hover { background:color-mix(in srgb, var(--primary-text-color, #fff) 4%, transparent); }
.pw .n { font-size:13px; color:var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pw .n small { font-size:11px; color:var(--secondary-text-color); margin-left:5px; }
.pw .bar { height:8px; border-radius:4px; background:color-mix(in srgb, var(--primary-text-color, #fff) 6%, transparent); overflow:hidden; }
.pw .bar i { display:block; height:100%; border-radius:4px; background:linear-gradient(90deg, color-mix(in srgb, var(--pc-color) 35%, transparent), var(--pc-color)); }
.pw .p { font-size:13px; text-align:right; color:var(--primary-text-color); font-variant-numeric:tabular-nums; white-space:nowrap; }
.pw.rest .n, .pw.rest .p { color:var(--secondary-text-color); }
.pw.rest .bar i { background:color-mix(in srgb, var(--primary-text-color, #fff) 22%, transparent); }
.pw.ph { visibility:hidden; }
.body { --pc-color:var(--power-consumers-color, var(--warning-color, #ffb74d)); }
.graph { margin-top:6px; line-height:0; overflow:hidden; }
.graph svg { display:block; width:100%; overflow:visible; }
`;
    _normalize(c) {
      const list = k => { const v = c[k] ?? []; if (!Array.isArray(v) || v.some(x => !str(x))) fail(POWER, 'cfgList', {k}); return v.map(x => x.trim()); };
      const number = (k, d, a, b) => { const v = c[k] ?? d; if (typeof v !== 'number' || !(v >= a && v <= b)) fail(POWER, 'cfgNum', {k, a, b}); return v; };
      const rows = c.rows ?? 5;
      if (!Number.isInteger(rows) || rows < 1 || rows > 30) fail(POWER, 'cfgRows');
      if (c.customize != null && (!isMap(c.customize) || Object.values(c.customize).some(v => !isMap(v)))) fail(POWER, 'cfgMap');
      return {
        title: titleOf(c), icon: str(c.icon) || 'mdi:power-plug-outline', total: str(c.total), rows,
        entities: c.entities == null ? null : list('entities'), exclude: list('exclude').map(wildcard), hidden: list('hidden'),
        customize: c.customize || {}, min: number('min_power', 1, 0, 1e6), color: EditorKit.color(safeColor(c.color)),
        graph: c.graph !== false && !!str(c.total), hours: number('graph_hours', 24, 1, 168), height: number('graph_height', 40, 10, 400),
      };
    }

    // the sensors with a row (or a chance of one)
    _ids() {
      const c = this._cfg, all = c.entities || powerSensors(this._hass);
      if (this._idsOf !== all || this._idsCfg !== c) {
        this._idsOf = all; this._idsCfg = c;
        this._idsNow = [...new Set(all)].filter(id => id !== c.total && !c.hidden.includes(id) && !c.exclude.some(x => x.test(id)));
      }
      return this._idsNow;
    }
    _watch() { const c = this._cfg; return [...this._ids(), ...c.hidden, ...(c.total ? [c.total] : [])]; }

    _html() {
      const c = this._cfg, h = this._hass, lang = langOf(h), W = v => `${fmtNum(h, v, 0)} W`;
      const list = this._ids().map(id => ({id, v: watts(h.states[id])})).filter(x => x.v !== null && x.v >= c.min).sort((a, b) => b.v - a.v);
      const sum = list.reduce((a, x) => a + x.v, 0) + c.hidden.reduce((a, id) => a + (watts(h.states[id]) ?? 0), 0);
      const total = c.total ? watts(h.states[c.total]) : null, rest = total === null ? null : Math.max(0, total - sum), ref = Math.max(total ?? 0, sum, 1);
      const row = (cls, name, sub, v, id) => `<div class="pw ${cls}"${id ? ` data-e="${esc(id)}"` : ''}><span class="n">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
        + `<span class="bar"><i style="width:${(Math.max(0, Math.min(v, ref)) / ref * 100).toFixed(1)}%"></i></span><span class="p">${esc(W(v))}</span></div>`;
      const rows = list.slice(0, c.rows).map(({id, v}) => {
        const own = c.customize[id] || {}, e = h.entities?.[id], name = own.name != null ? String(own.name) : cleanName(h.states[id].attributes.friendly_name || id);
        const area = h.areas?.[e?.area_id || h.devices?.[e?.device_id]?.area_id]?.name || '';
        // the area, unless the name already says it
        const sub = own.secondary != null ? String(own.secondary) : area && !name.toLowerCase().includes(area.split(' ')[0].toLowerCase()) ? area : '';
        return row('', name, sub, v, id);
      });
      while (rows.length < c.rows) rows.push(row('ph', '–', '', 0, null));      // fixed height: the card never jumps
      // no sensor answers: that is not 0 W
      const now = [...this._ids(), ...c.hidden].some(id => watts(h.states[id]) !== null) ? W(sum) : '–';
      const text = c.total ? tr(lang, 'ofTotal', {a: now, b: total === null ? '–' : W(total)}) : tr(lang, 'measured', {a: now});
      return this._header(c, tr(lang, 'consumers'), text, {entity: c.total})
        + this._missing([c.total, ...(c.entities || []), ...c.hidden])
        + `<div class="body"${c.color ? ` style="--pc-color:${c.color}"` : ''}>${rows.join('')}${!c.total ? '' : rest === null ? row('ph', '–', '', 0, null) : row('rest', tr(lang, 'rest'), '', rest, c.total)}${c.graph ? this._graph() : ''}</div>`;
    }

    _graph() {
      const c = this._cfg, span = c.hours * 36e5, {ys, g0} = sample(history(this._hass, c.total, c.hours, this), span);
      const have = ys.filter(v => v !== null);
      let body = '';
      this._curve = null;
      if (have.length) {
        const lo = Math.min(0, ...have), top = Math.max(...have), hi = top > lo ? lo + nice((top - lo) * 1.08) : lo + 1;
        const X = i => (i * 1000 / (N - 1)).toFixed(1), Y = v => (98 - (v - lo) * 96 / (hi - lo)).toFixed(2);
        let line = '', area = '', run = -1;                    // one stretch per run of values: gaps stay empty
        for (let i = 0; i <= N; i++) {
          const v = i < N ? ys[i] : null;
          if (v === null) { if (run >= 0) area += `L${X(i - 1)},100L${X(run)},100Z`; run = -1; continue; }
          const p = `${run < 0 ? 'M' : 'L'}${X(i)},${Y(v)}`;
          if (run < 0) run = i;
          line += p; area += p;
        }
        body = '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset=".8" style="stop-color:var(--pc-color);stop-opacity:.2"/><stop offset="1" style="stop-color:var(--pc-color);stop-opacity:0"/></linearGradient></defs>'
          + `<path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" style="stroke:var(--pc-color)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
        this._curve = {ys, g0, span, lo, hi};
      }
      return `<div class="graph" data-e="${esc(c.total)}" data-tip="graph"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" style="height:${c.height}px">${body}</svg></div>`;
    }

    _tip(el, ev) {
      const d = this._curve, h = this._hass;
      if (!d) return Tip.hide(this);
      const r = el.getBoundingClientRect(), i = Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * (N - 1)), v = d.ys[i];
      if (v === null) return Tip.hide(this);
      const at = new Date(d.g0 + d.span * (i + .5) / N), clock = {hour: '2-digit', minute: '2-digit'};
      const tf = h.locale?.time_format; if (tf === '12' || tf === '24') clock.hour12 = tf === '12';
      if (h.locale?.time_zone === 'server' && h.config?.time_zone) clock.timeZone = h.config.time_zone;
      const head = new Intl.DateTimeFormat(langOf(h), d.span > 864e5 ? {weekday: 'short', day: '2-digit', month: '2-digit', ...clock} : clock).format(at);
      Tip.show(this, {head, text: `${fmtNum(h, v, 0)} W`, color: getComputedStyle(el).getPropertyValue('--pc-color').trim() || '#ffb74d', r, x: r.left + i / (N - 1) * r.width,
        y: r.top + (98 - (v - d.lo) * 96 / (d.hi - d.lo)) / 100 * r.height});
    }

    getCardSize() { return 2 + Math.ceil(((this._cfg?.rows ?? 5) + 1) / 2); }
    // the card picker: every power sensor is found without configuration; offer a total when one looks like the house's
    static getStubConfig(hass) {
      const st = hass?.states || {};
      const total = powerSensors({states: st, entities: hass?.entities}).find(id => /(grid|house|home|mains|smart_?meter|netz|haus|gesamt|total)/i.test(id));
      return {type: `custom:${POWER}`, ...(total ? {total} : {})};
    }
  }

  // ==== meter readings ========================================================================================
  // what a meter of this kind usually looks like; all of it can be set per meter
  const KIND = {
    energy: {icon: 'mdi:lightning-bolt', color: '#ffb74d'},
    gas: {icon: 'mdi:fire', color: '#e74c3d'},
    water: {icon: 'mdi:water', color: '#6060ff'},
  };
  const LITRE = /^l$/i;
  // factor from the meter's unit to the unit its consumption is shown in; null: no known conversion
  function convert(from, to) {
    if (!to || from === to) return 1;
    if (LITRE.test(from) && LITRE.test(to)) return 1;
    if (from === 'm³' && LITRE.test(to)) return 1000;
    if (LITRE.test(from) && to === 'm³') return .001;
    const E = {Wh: 1, kWh: 1e3, MWh: 1e6};
    return E[from] && E[to] ? E[from] / E[to] : null;
  }

  // daily statistics: one entry per set of meters and days, fetched every 10 minutes, a minute after a failed request
  const STATS = new Map();
  function statistics(h, ids, days, card) {
    const key = `days:${days}:${ids.join(',')}`;
    let s = STATS.get(key);
    if (!s) {
      const old = store.get(key);
      s = {t: 0, busy: false, err: null, ok: old?.ok || 0, d: old?.d || null, cards: new Set()};
      STATS.set(key, s);
    }
    s.cards.add(card);
    if (!s.busy && Date.now() - s.t > (s.err ? RETRY : REFRESH) - 500 && h.callWS) {
      s.busy = true;
      // one day more than shown: its last reading is where the first bar starts, and time zones can differ
      callWS(h, {type: 'recorder/statistics_during_period', start_time: new Date(Date.now() - days * 864e5).toISOString(), period: 'day', statistic_ids: ids, types: ['change', 'state']})
        .then(r => { s.d = r || {}; s.err = null; s.ok = Date.now(); store.set(key, {ok: s.ok, d: s.d}); })
        .catch(e => { s.err = e ?? 'error'; })
        .finally(() => { s.busy = false; s.t = Date.now(); for (const c of s.cards) if (c.isConnected) c._render(); else s.cards.delete(c); });
    }
    return s;
  }
  // calendar days in Home Assistant's time zone, where its daily statistics start: "2027-03-17"
  const DF = new Map();
  function dayKey(t, zone) {
    let f = DF.get(zone);
    if (!f) {
      const o = {year: 'numeric', month: '2-digit', day: '2-digit'};
      try { f = new Intl.DateTimeFormat('en-CA', {...o, timeZone: zone}); } catch (e) { f = new Intl.DateTimeFormat('en-CA', o); }
      DF.set(zone, f);
    }
    const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }

  class MeterReadingsCard extends BaseCard {
    static getConfigElement() { return editors.meters(); }
    static CSS = `
:host { container-type:inline-size; }
.mt, .cs { display:grid; align-items:center; column-gap:10px; border-bottom:1px solid ${LINE}; }
.cs:last-child { border-bottom:none; }
.mt, .th { grid-template-columns:20px minmax(0,1fr) auto 92px; }
.nr .mt, .nr .th.r1 { grid-template-columns:20px minmax(0,1fr) auto; }
.mt { padding:5px 0; }
.mt ha-icon, .cs ha-icon { --mdc-icon-size:18px; justify-self:center; }
.n { font-size:14px; color:var(--primary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mt[data-e]:hover, .cs[data-e]:hover { background:color-mix(in srgb, var(--primary-text-color, #fff) 4%, transparent); }
.mt .nn { min-width:0; }
.mt .a { font-size:11px; color:var(--secondary-text-color); }
.mt .r { font-size:13px; color:var(--secondary-text-color); text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.mt .c { font-size:16px; color:var(--primary-text-color); text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.nr .mt .r { font-size:16px; color:var(--primary-text-color); }
.mt .c small, .cs small { font-size:11px; color:var(--secondary-text-color); margin-left:2px; }
.th { display:grid; column-gap:10px; position:relative; ${LABEL} }
.th::after { content:''; position:absolute; left:0; right:0; bottom:-3px; border-top:1px solid ${LINE}; pointer-events:none; }
.th span { white-space:nowrap; }
.th .e { text-align:right; }
.th.c2, .cs { grid-template-columns:20px 92px minmax(0,1fr) 70px 70px; }
.th.c2 { margin-top:16px; }
.cs { padding:7px 0; }
.cs .v { text-align:right; font-size:16px; color:var(--primary-text-color); font-variant-numeric:tabular-nums; white-space:nowrap; }
.cs .v.o { font-size:13px; color:var(--secondary-text-color); }
.bars { display:flex; align-items:flex-end; gap:3px; height:28px; }
.bars b { flex:1; height:100%; display:flex; align-items:flex-end; }   /* full-height column: easy to hover */
.bars i { width:100%; min-height:2px; border-radius:2px 2px 0 0; }
.bars b:hover i { opacity:1 !important; filter:brightness(1.25); }
@container (max-width: 359px) {                                        /* narrow: tighter columns, so the bars stay readable */
  .mt, .th, .cs { column-gap:8px; }
  .mt, .th.r1 { grid-template-columns:20px minmax(0,1fr) auto 72px; }
  .nr .mt, .nr .th.r1 { grid-template-columns:20px minmax(0,1fr) auto; }
  .th.c2, .cs { grid-template-columns:20px 72px minmax(0,1fr) 64px 66px; }
  .th.c2 > :first-child { display:none; }
  .th.c2 > :nth-child(2) { grid-column:1 / 3; }
}
@container (max-width: 319px) {                                        /* very narrow: the average goes */
  .th.c2, .cs { grid-template-columns:20px 72px minmax(0,1fr) 64px; }
  .th.c2 > :last-child, .cs .v.o { display:none; }
}
`;
    _normalize(c) {
      if (!Array.isArray(c.meters) || !c.meters.length) fail(METER, 'cfgMeters');
      const days = c.days ?? 10;
      if (!Number.isInteger(days) || days < 2 || days > 31) fail(METER, 'cfgDays');
      const meters = c.meters.map((x, i) => {
        const m = typeof x === 'string' ? {entity: x} : x || {}, entity = str(m.entity);
        if (!entity) fail(METER, 'cfgMeter', {i: i + 1});
        for (const [k, a, b] of [['decimals', 0, 6], ['reading_decimals', 0, 6], ['factor', 1e-9, 1e9]])
          if (m[k] != null && (typeof m[k] !== 'number' || !(m[k] >= a && m[k] <= b) || (b === 6 && !Number.isInteger(m[k])))) fail(METER, 'cfgNum', {k, a, b});
        return {entity, rate: str(m.rate), name: m.name != null ? String(m.name) : null, icon: str(m.icon), color: EditorKit.color(safeColor(m.color)),
          rateUnit: str(m.rate_unit), unit: str(m.unit), factor: m.factor ?? null, decimals: m.decimals ?? null, readingDecimals: m.reading_decimals ?? 2};
      });
      return {title: titleOf(c), icon: str(c.icon) || 'mdi:meter-electric-outline', days, meters};
    }
    _watch() { return this._cfg.meters.flatMap(m => (m.rate ? [m.entity, m.rate] : [m.entity])); }

    // a meter with its defaults filled in from its entity
    _meter(m) {
      const s = this._hass.states[m.entity], dc = s?.attributes?.device_class, own = unitOf(s);
      const unit = m.unit || (dc === 'water' && own === 'm³' ? (baseLang(langOf(this._hass)) === 'de' ? 'l' : 'L') : own);
      const known = convert(own, unit);
      return {...m, s, own, icon: m.icon || KIND[dc]?.icon || s?.attributes?.icon || 'mdi:counter', color: m.color || KIND[dc]?.color || 'var(--primary-color, #03a9f4)',
        name: m.name ?? (KIND[dc] ? tr(langOf(this._hass), dc) : s?.attributes?.friendly_name || m.entity),
        // a unit without a known conversion and without a factor: stay with the meter's own unit rather than show a wrong number
        unit: m.factor === null && known === null ? own : unit, factor: m.factor ?? known ?? 1,
        decimals: m.decimals ?? (LITRE.test(unit) || unit === 'Wh' ? 0 : 1)};
    }

    _html() {
      const c = this._cfg, h = this._hass, lang = langOf(h), T = (k, v) => tr(lang, k, v), zone = h.config?.time_zone;
      const meters = c.meters.map(m => this._meter(m)), rates = c.meters.some(m => m.rate);
      const small = u => (u ? `<small>${esc(u)}</small>` : '');
      const rateText = s => { const n = numOf(s); if (n === null) return '–'; const a = Math.abs(n); return a === 0 ? '0' : fmtNum(h, n, a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); };
      const top = meters.map(m => {
        const n = numOf(m.s), r = m.rate && h.states[m.rate], since = m.s && age(lang, Date.parse(m.s.last_changed));
        return `<div class="mt" data-e="${esc(m.rate || m.entity)}"><ha-icon icon="${esc(m.icon)}" style="color:${m.color}"></ha-icon>`
          + `<div class="nn"><div class="n">${esc(m.name)}</div><div class="a">${esc(since ? T('ago', {t: since}) : '–')}</div></div>`
          + `<div class="r" data-e="${esc(m.entity)}">${n === null ? '–' : esc(fmtNum(h, n, m.readingDecimals))} ${esc(m.own)}</div>`
          + `${rates ? `<div class="c">${m.rate ? esc(rateText(r)) + small(m.rateUnit || unitOf(r)) : ''}</div>` : ''}</div>`;
      });

      // the days shown, oldest first; the last one is today
      const S = statistics(h, [...new Set(c.meters.map(m => m.entity))], c.days, this), last = c.days - 1;
      const [y, mo, d] = dayKey(Date.now(), zone).split('-').map(Number), noon = [...Array(c.days)].map((_, i) => new Date(Date.UTC(y, mo - 1, d - last + i, 12)));
      const keys = noon.map(t => t.toISOString().slice(0, 10));
      const WD = new Intl.DateTimeFormat(lang, {weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC'});
      this._tips = [];
      const rows = meters.map(m => {
        const by = {}, end = {};
        for (const x of (S.d && S.d[m.entity]) || []) {
          const k = dayKey(typeof x.start === 'number' ? x.start : Date.parse(x.start), zone);
          if (x.change != null) by[k] = x.change * m.factor;
          if (x.state != null) end[k] = x.state;
        }
        const v = keys.map(k => by[k] ?? null), past = v.slice(0, last).filter(x => x !== null);
        // today: the reading now minus the reading at midnight. The recorder's own value lags up to an hour behind
        const n = numOf(m.s), mid = end[keys[last - 1]];
        if (n !== null && mid != null && n >= mid) v[last] = (n - mid) * m.factor;
        const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : null, max = Math.max(0, ...v.filter(x => x !== null)) || 1;
        const text = x => fmtNum(h, x, m.decimals), out = x => (x === null ? '–' : esc(text(x)) + small(m.unit));
        const bars = v.map((x, i) => {
          this._tips.push({head: i === last ? T('todaySoFar') : WD.format(noon[i]), text: x === null ? T('noData') : `${text(x)} ${m.unit}`.trim(), color: m.color});
          return `<b data-tip="${this._tips.length - 1}"><i style="height:${x === null ? 0 : Math.max(6, x / max * 100).toFixed(1)}%;background:${m.color};opacity:${i === last ? 1 : .4}"></i></b>`;
        }).join('');
        return `<div class="cs" data-e="${esc(m.entity)}"><ha-icon icon="${esc(m.icon)}" style="color:${m.color}"></ha-icon><span class="n">${esc(m.name)}</span>`
          + `<div class="bars">${bars}</div><span class="v">${out(v[last])}</span><span class="v o">${out(avg)}</span></div>`;
      });

      // header: how fresh the statistics are. A failed request shows only once the last good data is over 30 minutes old
      const stale = !S.d || Date.now() - S.ok > 18e5;
      const error = !!S.err && stale, text = error ? T('statsError', {e: errText(lang, S.err)}) : S.ok ? T('stats', {t: age(lang, S.ok)}) : S.busy ? T('statsLoading') : '';
      return this._header(c, T('meters'), text, {error}) + this._missing(this._watch())
        + `<div class="${rates ? '' : 'nr'}"><div class="th r1"><span></span><span></span><span class="e">${esc(T('reading'))}</span>${rates ? `<span class="e">${esc(T('now'))}</span>` : ''}</div>${top.join('')}</div>`
        + `<div><div class="th c2"><span></span><span>${esc(T('consumption'))}</span><span>${esc(T('days', {n: c.days}))}</span><span class="e">${esc(T('today'))}</span><span class="e">${esc(T('avg'))}</span></div>${rows.join('')}</div>`;
    }

    _tip(el) { const t = this._tips?.[+el.dataset.tip]; if (!t) return; const r = el.getBoundingClientRect(); Tip.show(this, {...t, r, x: r.left + r.width / 2}); }

    getCardSize() { return 3 + 2 * (this._cfg?.meters.length ?? 3); }
    // the card picker: the energy, gas and water meters that are already there, else a placeholder
    static getStubConfig(hass) {
      const st = hass?.states || {}, found = dc => Object.keys(st).find(id => id.startsWith('sensor.') && st[id].attributes?.device_class === dc && st[id].attributes.state_class === 'total_increasing');
      const meters = ['energy', 'gas', 'water'].map(found).filter(Boolean).map(entity => ({entity}));
      return {type: `custom:${METER}`, meters: meters.length ? meters : [{entity: 'sensor.electricity_meter'}]};
    }
  }

  window.customCards = window.customCards || [];
  for (const [tag, cls, name, description] of [
    [POWER, PowerConsumersCard, 'Power Consumers Card', 'The biggest power consumers right now, what is not measured, and the last 24 hours.'],
    [METER, MeterReadingsCard, 'Meter Readings Card', 'Electricity, gas and water meters: reading, live rate and the consumption of the last days.']]) {
    if (!customElements.get(tag)) customElements.define(tag, cls);
    if (!window.customCards.some(c => c.type === tag)) window.customCards.push({type: tag, name, description, preview: true, documentationURL: REPO});
  }
  // exported for the tests
  window.PowerMeterCards = {VERSION, cleanName, convert, thin, trim, sample, dayKey, nice, TEXT};
  console.info(`%c POWER-METER-CARDS %c ${VERSION} `, 'background:#ffb74d;color:#000;font-weight:700', 'background:#333;color:#fff');
})();
