// The menu: prices, half plates, options, and the 86 switch.
// A half plate is a price on the dish, never a negative modifier.
import { h, ask, toast } from '../core/dom.js';
import { parseVariations, formatVariations, parseAddons, formatAddons, groupsOf } from '../shared/menu.js';
import { parse } from '../shared/money.js';
import { rs, btn, chip, empty, dietMark } from './ui.js';

export function menu(ctx) {
  const { S, call, refresh } = ctx;
  const save = async item => { if (await call('POST /api/menu', { item })) refresh(); };
  const edit = async (m = {}) => {
    const vs = m.variations || [];
    const v = await ask({ title: m.id ? m.name : 'New dish', ok: 'Save', fields: [
      { name: 'name', label: 'Name', value: m.name || '', required: true },
      { name: 'group', label: 'Menu group (the dropdown on the order screen)', value: m.group || groups[0] || 'Food' },
      { name: 'cat', label: 'Section of the carte', value: m.cat || '' },
      { name: 'course', label: 'Course', type: 'select', value: m.course || S.settings.courses[0], options: S.settings.courses },
      { name: 'station', label: 'Cooked at', type: 'select', value: m.station || S.settings.stations[0], options: S.settings.stations },
      { name: 'diet', label: 'Veg / non-veg / egg', type: 'select', value: m.diet || '', options: [{ value: '', label: 'Not marked' }, { value: 'veg', label: 'Veg' }, { value: 'nonveg', label: 'Non-veg' }, { value: 'egg', label: 'Egg' }] },
      { name: 'code', label: 'Short code (letters or digits, e.g. ldb)', value: m.code || '' },
      { name: 'price', label: 'Price (₹) — leave blank if it has variations or is priced when sold', value: m.pricePaise && !vs.length ? (m.pricePaise / 100).toFixed(2) : '', inputmode: 'decimal' },
      { name: 'half', label: 'Half-plate price (₹, blank if none)', value: m.halfPricePaise ? (m.halfPricePaise / 100).toFixed(2) : '', inputmode: 'decimal' },
      { name: 'variations', label: 'Variations, one per line ("Large = 649")', type: 'textarea', value: formatVariations(vs) },
      { name: 'addons', label: 'Add-on groups: a group line ("Choose your cheese (min 1, max 2)"), then options ("- Extra cheese = 30, Large 80")', type: 'textarea',
        value: formatAddons(groupsOf(m), vs) },
      { name: 'askPrice', label: 'Ask the price each time it is sold', type: 'checkbox', value: !!m.askPrice },
      { name: 'favorite', label: 'Show under Favourites', type: 'checkbox', value: !!m.favorite },
      m.id ? { name: 'archived', label: 'Take off the menu for good', type: 'checkbox', value: false } : null,
    ].filter(Boolean) });
    if (!v) return;
    let variations, addonGroups;
    try { variations = parseVariations(v.variations); addonGroups = parseAddons(v.addons, variations); }
    catch (e) { if (!e.refusal) throw e; return toast(e.message, 'error', 8000); }
    const price = v.price.trim() ? parse(v.price) : null;
    if (v.price.trim() && price === null) return toast('Write the price in rupees, like 450 or 450.50.', 'error');
    save({ ...m, name: v.name, group: v.group, cat: v.cat || v.course, course: v.course, station: v.station, diet: v.diet || null, code: v.code,
           pricePaise: price, halfPricePaise: v.half.trim() ? parse(v.half) : null, variations, addonGroups, mods: [],
           askPrice: !!v.askPrice, favorite: !!v.favorite, archived: !!v.archived });
  };
  const groups = [...new Set(S.menu.map(m => m.group || 'Menu'))];
  const price = m => m.askPrice ? 'priced when sold' : m.variations?.length ? m.variations.map(x => `${x.name} ${rs(x.pricePaise)}`).join(' · ')
    : rs(m.pricePaise) + (m.halfPricePaise ? ' · half ' + rs(m.halfPricePaise) : '');
  return [
    h('div.head', h('h1', 'Menu'), btn('New dish', () => edit(), 'primary')),
    S.menu.length ? groups.map(g => [groups.length > 1 ? h('h2.area-head', g) : null,
      [...new Set(S.menu.filter(m => (m.group || 'Menu') === g).map(m => m.cat))].map(c => h('section.card', h('h2', c),
        h('ul.menu-list', S.menu.filter(m => (m.group || 'Menu') === g && m.cat === c).map(m => h('li',
          h('button.lname', { onclick: () => edit(m) }, h('span', dietMark(m.diet), m.name, m.favorite ? ' ★' : ''),
            h('small', `${price(m)} · ${m.station} · ${m.course}${m.code ? ' · code ' + m.code : ''}${groupsOf(m).length ? ` · ${groupsOf(m).length} add-on group${groupsOf(m).length > 1 ? 's' : ''}` : ''}`)),
          m.out ? chip("86'd", 'red') : null,
          btn(m.out ? 'Back on' : '86', () => save({ ...m, out: !m.out }), m.out ? 'small' : 'ghost small', { 'aria-label': m.out ? `Put ${m.name} back on` : `86 ${m.name}` }))))))])
      : empty('No dishes yet.'),
  ];
}
