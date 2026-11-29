// Phase 1 of the POS brief: variations, add-ons, short codes, open items,
// discounts by scope, round-off, inclusive tax. Numbers are the brief's (§16).
import assert from 'node:assert/strict';
import { suite, refused } from './lib.mjs';
import { choose, cleanItem, parseAddons, formatAddons, parseVariations, formatVariations, byCode, needsChooser } from '../app/src/shared/menu.js';
import { apply, openOrder, costOrder, lineName } from '../app/src/shared/order.js';
import { cfg } from '../app/src/shared/config.js';

const S = cfg({});
const pizza = cleanItem({
  name: 'Farm house pizza', group: 'Pizza', cat: 'Pizza', course: 'Mains', station: 'KITCHEN', diet: 'veg', code: 'fhp',
  variations: parseVariations('Medium = 299\nLarge = 649'),
  addonGroups: parseAddons(`Choose your toppings (min 4, max 4)
- Onion = 0
- Capsicum = 0
- Corn = 0
- Olives = 0
- Jalapeno = 0
Choose your cheese (min 1)
- Extra cheese = 30, Large 80
Crust
- Thin crust = 30, Large 60`, parseVariations('Medium = 299\nLarge = 649')),
}, S, [], () => 'p1');
const tops = { onion: 1, capsicum: 1, corn: 1, olives: 1 };
const no = (fn, re) => refused((async () => fn())(), re);

suite('menu', t => {
  t('brief test 3: Large ₹649 + ₹80 cheese + ₹60 thin crust = ₹789; Medium ₹299 + ₹30 + ₹30 = ₹359', () => {
    const plate = c => { const r = choose(pizza, c); return r.unitPaise + r.mods.reduce((a, m) => a + m.paise * m.qty, 0); };
    assert.equal(plate({ variationId: 'large', addons: { ...tops, 'extra-cheese': 1, 'thin-crust': 1 } }), 78900);
    assert.equal(plate({ variationId: 'medium', addons: { ...tops, 'extra-cheese': 1, 'thin-crust': 1 } }), 35900);
  });
  t('a 4-topping rule blocks 3 and 5 toppings; the required cheese is enforced; a variation must be picked', async () => {
    await no(() => choose(pizza, { variationId: 'large', addons: { onion: 1, corn: 1, olives: 1, 'extra-cheese': 1 } }), /min 4 addon\(s\) from group Choose your toppings/);
    await no(() => choose(pizza, { variationId: 'large', addons: { ...tops, jalapeno: 1, 'extra-cheese': 1 } }), /max 4 addon\(s\)/);
    await no(() => choose(pizza, { variationId: 'large', addons: tops }), /min 1 addon\(s\) from group Choose your cheese/);
    await no(() => choose(pizza, { addons: { ...tops, 'extra-cheese': 1 } }), /Pick a size/);
    assert.equal(needsChooser(pizza), true);
  });
  t('an add-on may be taken twice and counts twice', () => {
    const r = choose(pizza, { variationId: 'medium', addons: { ...tops, 'extra-cheese': 2 } });
    assert.deepEqual(r.mods.find(m => m.id === 'extra-cheese'), { id: 'extra-cheese', name: 'Extra cheese', paise: 3000, qty: 2 });
  });
  t('the add-on text form round-trips and names the line with a typo', async () => {
    const vs = pizza.variations;
    assert.deepEqual(parseAddons(formatAddons(pizza.addonGroups, vs), vs), pizza.addonGroups.map(g => ({ ...g, options: g.options.map(o => ({ ...o })) })));
    assert.deepEqual(parseVariations(formatVariations(vs)), vs);
    await no(() => parseAddons('- Orphan = 10'), /line 1/);
    await no(() => parseAddons('Cheese\n- Extra = 30, Huge 80', vs), /line 2.*Huge 80/);
  });
  t('short codes are unique per menu, letters and digits only, and found case-blind', async () => {
    await no(() => cleanItem({ name: 'Paneer tikki', code: 'FHP', pricePaise: 100, station: 'KITCHEN', course: 'Mains' }, S, [pizza], () => 'x'), /already used by Farm house pizza/);
    await no(() => cleanItem({ name: 'X', code: 'a b', pricePaise: 100, station: 'KITCHEN', course: 'Mains' }, S, [], () => 'x'), /letters or digits/);
    assert.equal(byCode([pizza], 'FhP').name, 'Farm house pizza');
    assert.equal(byCode([pizza], 'zzz'), null);
  });
  t('an ask-price dish takes its price when rung and refuses without one', async () => {
    const water = cleanItem({ name: 'Water bottle', askPrice: true, station: 'BAR', course: 'Drinks' }, S, [], () => 'w');
    assert.equal(choose(water, { pricePaise: 2000 }).unitPaise, 2000);
    await no(() => choose(water, {}), /Enter the price/);
  });
});

let n = 0;
const id = () => 'id' + ++n;
const owner = { id: 'o', name: 'Owner', role: 'admin' }, captain = { id: 'c', name: 'Asha', role: 'captain' };
const menu = { p1: pizza, soup: cleanItem({ id: 'soup', name: 'Soup', group: 'Main Course', course: 'Starters', station: 'KITCHEN', pricePaise: 15250 }, S, [], id) };
const plain = { serviceChargeBp: 0, cgstBp: 0, sgstBp: 0, roundOff: 'rupee' };
const ctx = (extra = {}) => ({ menu, settings: plain, user: owner, approver: null, now: 1, id, ...extra });
const go = (o, cmd, extra) => apply(o, cmd, ctx(extra)).order;

// ₹352.50 of food: a medium pizza with extras (₹359 less... ) — built exactly: soup ₹152.50 + ₹200 open item.
const tableOf352 = () => go(go(openOrder({ id: id(), table: '1', covers: 2, now: 1, user: owner }), { op: 'ring', itemId: 'soup' }),
                            { op: 'ring', open: { name: 'Birthday cake', pricePaise: 20000 } });

suite('engine', t => {
  t('brief test 4: ₹352.50 with 15% off → ₹52.88, payable ₹300; 20% → ₹70.50, ₹282; 12% → ₹42.30, ₹310', () => {
    for (const [bp, disc, pay] of [[1500, 5288, 30000], [2000, 7050, 28200], [1200, 4230, 31000]]) {
      const c = costOrder(go(tableOf352(), { op: 'discount', add: { kind: 'pct', value: bp, reason: 'regulars' } }), plain);
      assert.equal(c.food, 35250); assert.equal(c.discount, disc); assert.equal(c.total, pay, `${bp / 100}%`);
    }
  });
  t('an open item is billed under its own name, audited, and needs a name and price', async () => {
    const r = apply(openOrder({ id: 'x', table: '2', now: 1, user: owner }), { op: 'ring', open: { name: 'Decoration', pricePaise: 50000 } }, ctx());
    assert.equal(lineName(r.order.lines[0]), 'Decoration'); assert.equal(r.audit[0].op, 'open-item');
    await refused((async () => apply(r.order, { op: 'ring', open: { name: '', pricePaise: 5 } }, ctx()))(), /name/);
  });
  t('a discount on one menu group touches only that group; fixed discounts never exceed their food', () => {
    let o = go(go(tableOf352(), { op: 'ring', itemId: 'p1', variationId: 'large', addons: { ...tops, 'extra-cheese': 1 } }), // ₹729 pizza
               { op: 'discount', add: { scope: 'Pizza', kind: 'pct', value: 1000, reason: 'pizza night' } });
    let c = costOrder(o, plain);
    assert.equal(c.discount, 7290);
    o = go(o, { op: 'discount', add: { scope: 'Main Course', kind: 'fixed', value: 99999, reason: 'complaint' } });
    c = costOrder(o, plain);
    assert.equal(c.discounts[1].amount, 15250, 'capped at the soup');
    assert.equal(lineName(o.lines[2]), 'Farm house pizza (Large)');
  });
  t('several small discounts that together pass the threshold need a manager', async () => {
    let o = go(tableOf352(), { op: 'discount', add: { kind: 'pct', value: 800, reason: 'a' } }, { user: captain });
    await refused((async () => apply(o, { op: 'discount', add: { kind: 'pct', value: 800, reason: 'b' } }, ctx({ user: captain })))(), /manager/);
    o = go(o, { op: 'discount', remove: o.discounts[0].id }, { user: captain });
    assert.equal(costOrder(o, plain).discount, 0);
  });
  t('taxable charges carry GST; inclusive pricing shows the tax without adding it', () => {
    const o = { ...tableOf352(), deliveryChargePaise: 3000, containerChargePaise: 1000 };
    const ex = costOrder(o, { serviceChargeBp: 0, cgstBp: 250, sgstBp: 250, roundOff: 'none' });
    assert.deepEqual([ex.taxable, ex.cgst, ex.sgst, ex.total], [39250, 981, 981, 41212]);
    const inc = costOrder(o, { serviceChargeBp: 0, cgstBp: 250, sgstBp: 250, roundOff: 'none', taxInclusive: true });
    assert.equal(inc.total, 39250); assert.equal(inc.cgst + inc.sgst, 1869); // 392.50 × 5/105
    const notTaxed = costOrder(o, { serviceChargeBp: 0, cgstBp: 250, sgstBp: 250, roundOff: 'none', chargesTaxable: false });
    assert.equal(notTaxed.total, 35250 + 881 + 881 + 4000);
  });
  t('round-off goes either way and never touches tips or paid amounts', () => {
    assert.equal(costOrder(tableOf352(), plain).roundOff, 50); // 352.50 → 353
    assert.equal(costOrder({ ...tableOf352(), lines: tableOf352().lines.slice(0, 1) }, { ...plain }).total, 15300);
    assert.equal(costOrder(tableOf352(), { ...plain, roundOff: 'none' }).total, 35250);
  });
  t('an order from before discounts were a list still costs the same', () => {
    const old = { ...tableOf352(), discounts: undefined, discount: { bp: 1500, reason: 'x', by: 'A', approvedBy: null } };
    assert.equal(costOrder(old, plain).total, 30000);
  });
});
