// The carte's rules: what a dish can be ordered as, and what one plate costs.
// Pure. A dish may have variations (Small/Large, each its own price), add-on
// groups with a minimum and maximum, add-on prices that change with the
// variation, an ask-the-price-when-selling flag, a diet mark and a short code.
//
// Invariant: older dishes keep working unchanged — a half-plate price is still
// a half plate, and flat options ("mods") read as one optional add-on group.

import { refuse } from './refusal.js';
import { parse, fmt } from './money.js';

export const DIETS = ['veg', 'nonveg', 'egg'];
export const DIET_LABEL = { veg: 'Veg', nonveg: 'Non-veg', egg: 'Egg' };
export const slug = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

export function groupsOf(item) {
  if (item.addonGroups?.length) return item.addonGroups;
  if (item.mods?.length) return [{ id: 'options', name: 'Options', min: 0, max: 0, options: item.mods.map(m => ({ id: m.name, name: m.name, paise: m.paise })) }];
  return [];
}
export const needsChooser = item => !!(item.variations?.length || groupsOf(item).some(g => g.min > 0) || item.askPrice);
const optionPrice = (o, variationId) => o.prices?.[variationId] ?? o.paise;

// What one plate is, from the biller's choice:
//   { variationId, addons: { optionId: qty }, pricePaise (ask-price dishes), mods: [names] (older screens) }
// Returns { variation, unitPaise, mods: [{ id, name, paise, qty }] } or refuses with
// the message the biller sees.
export function choose(item, choice = {}) {
  let variation = null, unit = item.pricePaise;
  if (item.variations?.length) {
    variation = item.variations.find(v => v.id === choice.variationId) || refuse(`Pick a size or variation of ${item.name}.`, { focus: 'variation' });
    unit = variation.pricePaise;
  }
  if (item.askPrice) {
    unit = choice.pricePaise;
    if (!Number.isSafeInteger(unit) || unit <= 0) refuse(`Enter the price for ${item.name}.`, { focus: 'price' });
  }
  const wanted = { ...(choice.addons || {}) };
  for (const n of choice.mods || []) wanted[n] = (wanted[n] || 0) + 1;
  const mods = [];
  for (const g of groupsOf(item)) {
    let count = 0;
    for (const o of g.options) {
      const qty = Math.max(0, wanted[o.id] | 0);
      delete wanted[o.id];
      if (!qty) continue;
      count += qty;
      mods.push({ id: o.id, name: o.name, paise: optionPrice(o, variation?.id), qty });
    }
    if (count < g.min) refuse(`You have to select min ${g.min} addon(s) from group ${g.name}.`, { focus: 'group-' + g.id });
    if (g.max && count > g.max) refuse(`You can select max ${g.max} addon(s) from group ${g.name}.`, { focus: 'group-' + g.id });
  }
  const unknown = Object.keys(wanted).find(k => wanted[k] > 0);
  if (unknown) refuse(`${unknown} is not an option on ${item.name}.`);
  return { variation: variation?.name || null, unitPaise: unit, mods };
}
export const plateTotal = (unitPaise, mods) => unitPaise + (mods || []).reduce((a, m) => a + m.paise * (m.qty || 1), 0);

export const byCode = (menu, code) => {
  const c = String(code || '').trim().toLowerCase();
  return c ? menu.find(m => !m.archived && m.code && m.code.toLowerCase() === c) || null : null;
};

// Check and tidy a dish before it is saved. `others` = the rest of the menu.
export function cleanItem(m, settings, others, newId) {
  const name = String(m.name || '').trim() || refuse('Give the dish a name.');
  const askPrice = !!m.askPrice, hasVariations = !!m.variations?.length;
  if (!settings.stations.includes(m.station)) refuse('Pick the station that cooks it.');
  if (!settings.courses.includes(m.course)) refuse('Pick its course.');
  if (m.diet && !DIETS.includes(m.diet)) refuse('Mark it veg, non-veg or egg.');

  const code = String(m.code || '').trim();
  if (code && !/^[a-z0-9]{1,12}$/i.test(code)) refuse('A short code is 1 to 12 letters or digits.');
  const clash = code && others.find(o => o.id !== m.id && !o.archived && o.code && o.code.toLowerCase() === code.toLowerCase());
  if (clash) refuse(`Short code ${code} is already used by ${clash.name}.`);

  const variations = (m.variations || []).map(v => {
    const vn = String(v.name || '').trim() || refuse('Every variation needs a name.');
    if (!Number.isSafeInteger(v.pricePaise) || v.pricePaise <= 0) refuse(`Enter a price for ${vn}.`);
    return { id: v.id || slug(vn), name: vn, pricePaise: v.pricePaise };
  });
  if (new Set(variations.map(v => v.id)).size !== variations.length) refuse('Two variations have the same name.');
  if (askPrice && variations.length) refuse('A dish priced when sold cannot also have variations.');
  const vids = new Set(variations.map(v => v.id));
  // With variations the dish has no single price; the lowest one is shown on the carte ("from ₹299").
  const pricePaise = askPrice ? 0 : hasVariations ? Math.min(...variations.map(v => v.pricePaise)) : m.pricePaise;
  if (!askPrice && (!Number.isSafeInteger(pricePaise) || pricePaise <= 0)) refuse('Enter a price.');

  const addonGroups = (m.addonGroups || []).map(g => {
    const gn = String(g.name || '').trim() || refuse('Every add-on group needs a name.');
    const min = g.min | 0, max = g.max | 0;
    if (min < 0 || max < 0) refuse(`${gn}: minimum and maximum cannot be negative.`);
    if (max && min > max) refuse(`${gn}: the minimum is more than the maximum.`);
    const options = (g.options || []).map(o => {
      const on = String(o.name || '').trim() || refuse(`${gn}: every option needs a name.`);
      if (!Number.isSafeInteger(o.paise) || o.paise < 0) refuse(`${on}: the price is zero or more.`);
      const prices = {};
      for (const [vid, p] of Object.entries(o.prices || {})) {
        if (!vids.has(vid)) refuse(`${on}: there is no variation called ${vid}.`);
        if (!Number.isSafeInteger(p) || p < 0) refuse(`${on}: the price is zero or more.`);
        prices[vid] = p;
      }
      return { id: o.id || slug(on), name: on, paise: o.paise, prices };
    });
    if (!options.length) refuse(`${gn} has no options.`);
    return { id: g.id || slug(gn), name: gn, min, max, options };
  });

  const half = !variations.length && m.halfPricePaise != null ? m.halfPricePaise : null;
  if (half != null && (!Number.isSafeInteger(half) || half <= 0 || half >= pricePaise)) refuse('A half price is above zero and below the full price.');

  return { id: m.id || newId(), name, group: String(m.group || '').trim() || 'Menu', cat: String(m.cat || m.course).trim(), course: m.course,
           station: m.station, diet: m.diet || null, code, favorite: !!m.favorite, askPrice, pricePaise, halfPricePaise: half,
           variations, addonGroups, mods: addonGroups.length ? [] : (m.mods || []).map(x => ({ name: String(x.name).trim(), paise: x.paise | 0 })).filter(x => x.name),
           out: !!m.out, archived: !!m.archived };
}

// --- the text forms the menu editor uses ------------------------------------
//   Variations:  "Small = 299" per line
//   Add-ons:     "Choose your cheese (min 1, max 2)" then "- Extra cheese = 30, Large 80"
// Lines are numbered in errors so the owner can find the typo.

export function parseVariations(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [name, price] = l.split('=').map(x => x?.trim());
    const p = parse(price);
    if (!name || p === null || p <= 0) refuse(`Variations, line ${i + 1}: write it as "Large = 649".`);
    return { id: slug(name), name, pricePaise: p };
  });
}
export const formatVariations = vs => (vs || []).map(v => `${v.name} = ${fmt(v.pricePaise).replace(/\.00$/, '')}`).join('\n');

export function parseAddons(text, variations = []) {
  const groups = [];
  String(text || '').split('\n').forEach((raw, i) => {
    const l = raw.trim();
    if (!l) return;
    if (l.startsWith('-')) {
      const g = groups[groups.length - 1] || refuse(`Add-ons, line ${i + 1}: start with a group name before its options.`);
      const [name, rest = '0'] = l.slice(1).split('=').map(x => x.trim());
      const [first, ...per] = rest.split(',').map(x => x.trim());
      const paise = parse(first);
      if (!name || paise === null || paise < 0) refuse(`Add-ons, line ${i + 1}: write it as "- Extra cheese = 30, Large 80".`);
      const prices = {};
      for (const p of per) {
        const m = /^(.*\S)\s+(\S+)$/.exec(p);
        const v = m && variations.find(x => x.name.toLowerCase() === m[1].toLowerCase());
        const amt = m && parse(m[2]);
        if (!v || amt === null || amt < 0) refuse(`Add-ons, line ${i + 1}: "${p}" should be a variation name and a price, like "Large 80".`);
        prices[v.id] = amt;
      }
      g.options.push({ id: slug(name), name, paise, prices });
    } else {
      const m = /^(.*?)\s*(?:\((.*)\))?$/.exec(l);
      const rule = m[2] || '';
      const min = Number((/min\s*(\d+)/i.exec(rule) || [0, 0])[1]), max = Number((/max\s*(\d+)/i.exec(rule) || [0, 0])[1]);
      groups.push({ id: slug(m[1]), name: m[1], min, max, options: [] });
    }
  });
  return groups;
}
export function formatAddons(groups, variations = []) {
  const name = id => variations.find(v => v.id === id)?.name || id;
  const rs = p => fmt(p).replace(/\.00$/, '');
  return (groups || []).map(g => [
    `${g.name}${g.min || g.max ? ` (${[g.min ? `min ${g.min}` : '', g.max ? `max ${g.max}` : ''].filter(Boolean).join(', ')})` : ''}`,
    ...g.options.map(o => `- ${o.name} = ${rs(o.paise)}${Object.entries(o.prices || {}).map(([v, p]) => `, ${name(v)} ${rs(p)}`).join('')}`),
  ].join('\n')).join('\n\n');
}
