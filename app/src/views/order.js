// The order screen: ring dishes against seats, hold them, fire a course.
// On a phone the carte and the ticket are two tabs — side by side they leave
// one half-visible dish and a total under the thumb bar.
import { h, ask, toast } from '../core/dom.js';
import { rs, chip, empty, lineName, unitOf, modText, dietMark, timeOf, active, btn, money } from './ui.js';
import { needsChooser, byCode, choose, groupsOf, plateTotal } from '../shared/menu.js';
import { parse } from '../shared/money.js';

const ui = {}; // per order: { seat, tab, cat }

export function order(ctx) {
  const { S, arg, act, go } = ctx;
  const o = S.orders.find(x => x.id === arg);
  if (!o) {
    const open = S.orders.filter(active);
    return [h('div.head', h('h1', 'Tables')), open.length
      ? h('div.grid.tables', open.map(x => h('a.table.' + x.status.toLowerCase(), { href: '#/order/' + x.id }, h('b', x.table), h('small', `${x.covers} covers`), h('span.amt', rs(x.cost.total)))))
      : empty('Nobody is seated. Seat a table from the floor.'), h('a.button', { href: '#/floor' }, 'Floor')];
  }
  const st = ui[o.id] ||= { seat: null, tab: 'carte', cat: null, q: '', group: null };
  const editable = o.status === 'OPEN';
  const ring = (itemId, extra = {}) => act({ op: 'ring', orderId: o.id, itemId, seat: st.seat, ...extra }, { quiet: true });
  // A dish that must be chosen (size, required add-ons, price) opens the chooser; the rest ring at a tap.
  const pick = async (m, always = false) => {
    if (!always && !needsChooser(m)) return ring(m.id);
    const c = await chooser(m);
    if (c) await ring(m.id, c);
  };

  // --- the carte ---
  const menu = S.menu.filter(m => !m.archived);
  const groups = [...new Set(menu.map(m => m.group || 'Menu'))];
  if (!groups.includes(st.group)) st.group = groups[0];
  const inGroup = menu.filter(m => (m.group || 'Menu') === st.group);
  const q = st.q.trim().toLowerCase();
  const matches = m => !q || m.name.toLowerCase().includes(q) || (m.code && m.code.toLowerCase() === q);
  const found = inGroup.filter(matches);
  const cats = [...new Set(found.map(m => m.cat))]; // search narrows the sections too
  const hasFav = found.some(m => m.favorite);
  if (st.cat === 'fav' ? !hasFav : st.cat && !cats.includes(st.cat)) st.cat = null;
  const shown = found.filter(m => !st.cat || (st.cat === 'fav' ? m.favorite : m.cat === st.cat));

  const byShortCode = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const m = byCode(menu, e.target.value);
    if (!m) return toast(`No dish has the short code "${e.target.value.trim()}".`, 'error');
    if (m.out) return toast(`${m.name} is 86'd — off for tonight.`, 'error');
    e.target.value = '';
    pick(m);
  };
  const openItem = async () => {
    const v = await ask({ title: 'Open item', text: 'Something not on the menu: a cake, decoration, corkage.', ok: 'Add', fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'price', label: 'Price (₹)', inputmode: 'decimal', required: true },
      { name: 'course', label: 'Course', type: 'select', value: S.settings.courses[0], options: S.settings.courses },
      { name: 'station', label: 'Made at', type: 'select', value: S.settings.stations[0], options: S.settings.stations }] });
    if (!v) return;
    const p = parse(v.price);
    if (p === null || p <= 0) return toast('Enter the price in rupees, like 450.', 'error');
    act({ op: 'ring', orderId: o.id, seat: st.seat, open: { name: v.name, pricePaise: p, course: v.course, station: v.station } }, { quiet: true });
  };
  const price = m => m.out ? "86'd" : m.askPrice ? 'price when sold' : (m.variations?.length ? 'from ' : '') + rs(m.pricePaise) + (m.halfPricePaise ? ` · ½ ${rs(m.halfPricePaise)}` : '');
  const carte = h('div.carte' + (st.tab === 'carte' ? '.on' : ''),
    h('div.carte-tools',
      groups.length > 1 ? h('select.group', { 'aria-label': 'Menu group', onchange: e => { st.group = e.target.value; st.cat = null; ctx.paint(); } },
        groups.map(g => h('option', { value: g, selected: g === st.group }, g))) : null,
      h('div.searchbox', h('input.search', { type: 'search', placeholder: 'Search item', value: st.q, 'data-live': 'search', 'aria-label': 'Search item',
        oninput: e => { st.q = e.target.value; ctx.paint(); } }),
        st.q ? h('button.clear', { type: 'button', 'aria-label': 'Clear search', onclick: () => { st.q = ''; ctx.paint(); } }, '×') : null),
      editable ? h('input.code', { placeholder: 'Short code', 'aria-label': 'Short code', autocapitalize: 'off', autocomplete: 'off', 'data-live': 'code', onkeydown: byShortCode }) : null,
      editable ? btn('+ Open item', openItem, 'ghost small') : null),
    h('div.scroller.cats', hasFav ? btn('★ Favourites', () => { st.cat = 'fav'; ctx.paint(); }, st.cat === 'fav' ? 'pill on' : 'pill') : null,
      btn('All', () => { st.cat = null; ctx.paint(); }, st.cat ? 'pill' : 'pill on'),
      cats.map(c => btn(c, () => { st.cat = c; ctx.paint(); }, st.cat === c ? 'pill on' : 'pill'))),
    shown.length ? null : empty(q ? `No dish matches "${st.q}".` : 'No dishes in this section.'),
    h('div.grid.dishes', shown.map(m => h('div.dish' + (m.out ? '.out' : '') + (m.diet ? '.' + m.diet : ''),
      h('button.ring', { disabled: !editable || m.out, 'data-dish': m.name, onclick: () => pick(m) },
        h('b', dietMark(m.diet), m.name), h('small', price(m), m.code ? h('span.code-tag', m.code) : null)),
      m.halfPricePaise && editable && !m.out ? h('button.half', { title: 'Half plate', onclick: () => ring(m.id, { half: true }) }, '½') : null,
      editable && !m.out ? h('button.more', { title: 'Options', 'aria-label': `Options for ${m.name}`, onclick: () => pick(m, true) }, '⋯') : null))));

  // --- the ticket ---
  const courses = [...new Set([...S.settings.courses, ...o.lines.map(l => l.course)])];
  const kotState = Object.fromEntries(o.kots.map(k => [k.id, k.state]));
  const lineMenu = async l => {
    const choices = [l.state === 'HELD' && editable ? 'Note' : null, l.state === 'HELD' && editable ? 'Remove' : null,
                     !l.comp && (o.status === 'OPEN' || o.status === 'BILLED') ? 'Comp' : null, !o.invoice ? 'Move to another table' : null].filter(Boolean);
    if (!choices.length) return toast('Nothing can be changed on this line now.');
    const v = await ask({ title: `${l.qty} × ${lineName(l)}`, fields: [{ name: 'what', label: 'Do', type: 'select', options: choices, value: choices[0] }] });
    if (!v) return;
    if (v.what === 'Note') { const n = await ask({ title: 'Note for the kitchen', fields: [{ name: 'note', label: 'Note', value: l.note }] }); if (n) act({ op: 'note', orderId: o.id, lineId: l.id, note: n.note }); }
    if (v.what === 'Remove') act({ op: 'qty', orderId: o.id, lineId: l.id, qty: 0 });
    if (v.what === 'Comp') act({ op: 'comp', orderId: o.id, lineId: l.id });
    if (v.what === 'Move to another table') {
      const targets = S.orders.filter(x => x.status === 'OPEN' && x.id !== o.id);
      if (!targets.length) return toast('No other table is open to move it to. Seat that table first.', 'error');
      const t = await ask({ title: 'Move to which table?', text: 'The money follows the dish. The docket already printed stays as it was.',
                            fields: [{ name: 'to', label: 'Table', type: 'select', options: targets.map(x => ({ value: x.id, label: 'Table ' + x.table })) }] });
      if (t) act({ op: 'move', orderId: o.id, lineId: l.id, toOrderId: t.to });
    }
  };
  const byCourse = courses.map(c => [c, o.lines.filter(l => l.course === c)]).filter(([, ls]) => ls.length);
  const ticket = h('div.ticket' + (st.tab === 'ticket' ? '.on' : ''),
    byCourse.length ? byCourse.map(([c, ls]) => {
      const held = ls.filter(l => l.state === 'HELD');
      return h('div.course', h('div.course-head', h('h3', c), held.length && editable
          ? btn(`Fire ${c} (${held.reduce((a, l) => a + l.qty, 0)})`, () => act({ op: 'fire', orderId: o.id, course: c }), 'fire small', { 'data-fire': c }) : null),
        ls.map(l => h('div.line' + (l.state === 'HELD' ? '.held' : '') + (l.comp ? '.comped' : ''), { 'data-focus': l.state === 'HELD' ? 'held' : '' },
          l.state === 'HELD' && editable
            ? h('span.qty', btn('−', () => act({ op: 'qty', orderId: o.id, lineId: l.id, qty: l.qty - 1 }, { quiet: true }), 'step', { 'aria-label': 'One less' }),
                h('b', l.qty), btn('+', () => act({ op: 'qty', orderId: o.id, lineId: l.id, qty: l.qty + 1 }, { quiet: true }), 'step', { 'aria-label': 'One more' }))
            : h('span.qty', h('b', l.qty + '×')),
          h('button.lname', { onclick: () => lineMenu(l) }, h('span', lineName(l)),
            h('small', [l.seat ? `seat ${l.seat}` : '', ...l.mods.map(modText), l.note, l.movedFrom ? `from table ${l.movedFrom}` : '', l.comp ? `comp: ${l.comp.reason}` : ''].filter(Boolean).join(' · '))),
          h('span.state', l.state === 'HELD' ? chip('held', 'gold') : chip((kotState[l.kotId] || 'fired').toLowerCase(), kotState[l.kotId] === 'READY' ? 'green' : 'blue')),
          h('span.amt', l.comp ? h('s', rs(l.qty * unitOf(l))) : rs(l.qty * unitOf(l))))));
    }) : empty('Nothing rung yet. Tap a dish on the carte.'),
    money([['Food', rs(o.cost.food)], o.cost.discount ? ['Discount', '−' + rs(o.cost.discount)] : null,
           o.cost.service ? [`Service ${o.cost.serviceBp / 100}%`, rs(o.cost.service)] : null,
           ['GST', rs(o.cost.cgst + o.cost.sgst)], ['Total', rs(o.cost.total), 'total']]),
    h('div.row.wrap', editable && o.lines.some(l => l.state === 'HELD') ? btn('Fire everything held', () => act({ op: 'fire', orderId: o.id }), 'fire') : null,
      h('a.button.primary', { href: '#/bill/' + o.id }, o.status === 'OPEN' ? 'Bill' : 'Open the bill')));

  const heldCount = o.lines.filter(l => l.state === 'HELD').length;
  return [
    h('div.head', h('h1', `Table ${o.table}`), h('span.muted', `${o.covers} covers · since ${timeOf(o.openedAt)} · ${o.openedBy}`),
      o.status !== 'OPEN' ? chip(o.status.toLowerCase(), 'gold') : null),
    editable ? h('div.scroller.seats', h('span.muted.small', 'Seat'), btn('Table', () => { st.seat = null; ctx.paint(); }, st.seat ? 'pill' : 'pill on'),
      Array.from({ length: o.covers }, (_, i) => btn(String(i + 1), () => { st.seat = i + 1; ctx.paint(); }, st.seat === i + 1 ? 'pill on' : 'pill', { 'aria-label': `Seat ${i + 1}` }))) : null,
    h('div.switch', btn('Carte', () => { st.tab = 'carte'; ctx.paint(); }, st.tab === 'carte' ? 'on' : ''),
      btn(`Ticket (${o.lines.length})${heldCount ? ` · ${heldCount} held` : ''}`, () => { st.tab = 'ticket'; ctx.paint(); }, st.tab === 'ticket' ? 'on' : '', { 'data-tab': 'ticket' })),
    h('div.order', carte, ticket),
    h('div.row.end', o.status === 'OPEN' ? btn('Cancel table', () => act({ op: 'cancel', orderId: o.id }).then(r => r && go('#/floor')), 'ghost danger-text') : null),
  ];
}

// The chooser: variation, add-ons (with quantities, and the group's min/max),
// price for ask-price dishes, quantity and a note. The total updates as you
// choose, and Add stays blocked until every group's minimum is met.
function chooser(m) {
  return new Promise(resolve => {
    const pickd = { variationId: m.variations?.length === 1 ? m.variations[0].id : null, addons: {}, qty: 1, note: '', half: false, price: '' };
    const groups = groupsOf(m);
    const optPrice = o => o.prices?.[pickd.variationId] ?? o.paise;
    const totalEl = h('b.live-total'), msgEl = h('p.chooser-msg', { role: 'status' });
    const badges = {}, priceEls = {}, counts = {};
    const choice = () => ({ variationId: pickd.variationId, addons: pickd.addons, pricePaise: parse(pickd.price) ?? undefined });
    const update = () => {
      for (const g of groups) {
        const n = g.options.reduce((a, o) => a + (pickd.addons[o.id] || 0), 0);
        counts[g.id].textContent = `${n} chosen` + (g.min && n < g.min ? ` · pick ${g.min - n} more` : '');
        counts[g.id].classList.toggle('short', !!(g.min && n < g.min));
        for (const o of g.options) { badges[o.id].textContent = pickd.addons[o.id] ? '×' + pickd.addons[o.id] : ''; priceEls[o.id].textContent = optPrice(o) ? '+' + rs(optPrice(o)) : 'free'; }
      }
      try {
        const c = choose(m, choice());
        const unit = pickd.half ? m.halfPricePaise : c.unitPaise;
        totalEl.textContent = rs(plateTotal(unit, c.mods) * pickd.qty); msgEl.textContent = ''; add.disabled = false;
      } catch (e) {
        if (!e.refusal) throw e;
        totalEl.textContent = '—'; msgEl.textContent = e.message; add.disabled = true;
      }
    };
    const close = v => { dlg.close(); dlg.remove(); resolve(v); };
    const add = h('button.primary', { type: 'button', onclick: () => {
      try { choose(m, choice()); } catch (e) { msgEl.textContent = e.message; return; }
      close({ variationId: pickd.variationId, addons: pickd.addons, pricePaise: parse(pickd.price) ?? undefined, qty: pickd.qty, note: pickd.note, half: pickd.half });
    } }, 'Add');
    const step = (o, d) => { pickd.addons[o.id] = Math.max(0, (pickd.addons[o.id] || 0) + d); update(); };
    const dlg = h('dialog.dlg.chooser', h('h2', dietMark(m.diet), m.name),
      m.variations?.length ? h('fieldset', { 'data-focus': 'variation' }, h('legend', 'Size / variation'),
        h('div.choices', m.variations.map(v => h('label.choice', h('input', { type: 'radio', name: 'variation', value: v.id, checked: v.id === pickd.variationId,
          onchange: () => { pickd.variationId = v.id; update(); } }), h('span', v.name), h('small', rs(v.pricePaise)))))) : null,
      m.askPrice ? h('label.field', h('span', 'Price (₹)'), h('input', { inputMode: 'decimal', 'data-focus': 'price', oninput: e => { pickd.price = e.target.value; update(); } })) : null,
      m.halfPricePaise && !m.variations?.length ? h('label.field.check', h('input', { type: 'checkbox', onchange: e => { pickd.half = e.target.checked; update(); } }),
        h('span', `Half plate (${rs(m.halfPricePaise)})`)) : null,
      groups.map(g => h('fieldset', { 'data-focus': 'group-' + g.id },
        h('legend', g.name, h('small', [g.min ? `min ${g.min}` : '', g.max ? `max ${g.max}` : ''].filter(Boolean).join(' · ') || 'optional')),
        counts[g.id] = h('small.count'),
        h('ul.addons', g.options.map(o => h('li',
          h('button.addon', { type: 'button', onclick: () => step(o, 1) }, h('span', o.name), priceEls[o.id] = h('small'), badges[o.id] = h('b.badge')),
          h('button.step', { type: 'button', 'aria-label': `One less ${o.name}`, onclick: () => step(o, -1) }, '−')))))),
      h('div.row', h('label.field', h('span', 'Quantity'), h('input', { type: 'number', min: 1, value: 1, inputMode: 'numeric', oninput: e => { pickd.qty = Math.max(1, e.target.value | 0); update(); } })),
        h('label.field', h('span', 'Note for the kitchen'), h('input', { placeholder: 'no onion…', oninput: e => { pickd.note = e.target.value; } }))),
      msgEl,
      h('div.row.end', h('span.total-label', 'Total ', totalEl), h('button.ghost', { type: 'button', onclick: () => close(null) }, 'Cancel'), add));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    document.body.append(dlg); update(); dlg.showModal();
  });
}
