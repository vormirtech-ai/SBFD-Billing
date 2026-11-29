// The order: a table's whole life as one document, and every rule about how it
// may change. Pure — the caller passes the time, the menu, the settings and the
// people involved; nothing here reads a clock, a database or the screen. Both
// tills (the Node server and the browser) run exactly these functions, which
// is the only reason their bills can agree.
//
// Invariant: money only leaves a bill through a function that names the actor,
// the amount, the reason and the approver in an audit entry.

import { pct, fmt, distribute, split as splitTotal } from './money.js';
import { choose, plateTotal } from './menu.js';
import { cfg } from './config.js';
import { can } from './perms.js';

import { Refusal, refuse } from './refusal.js';
export { Refusal };

// "Mexican farm house (Large)", "Lamb biryani (half)". One helper so the docket,
// the bill and every screen say it the same way.
export const lineName = l => l.name + (l.variation ? ` (${l.variation})` : '') + (l.half ? ' (half)' : '');
export const unitOf = l => plateTotal(l.unitPaise, l.mods);
export const modText = m => (m.qty > 1 ? `${m.name} ×${m.qty}` : m.name);
export const livePayments = o => (o.payments || []).filter(p => !p.void);

// The settings a bill is costed with. Frozen onto the order when the bill is
// raised, so changing a rate later never alters a bill a guest has seen.
export const RATE_KEYS = ['serviceChargeBp', 'cgstBp', 'sgstBp', 'taxInclusive', 'roundOff', 'chargesTaxable'];
// Orders from before discounts became a list carry one bill-wide percentage.
export const discountsOf = o => o.discounts || (o.discount ? [{ id: 'd0', scope: 'all', kind: 'pct', value: o.discount.bp, reason: o.discount.reason,
                                                                 by: o.discount.by, approvedBy: o.discount.approvedBy }] : []);

// The bill, in this order: plates (price + add-ons) → comps → bill discounts
// (each on the food in its scope) → service charge → taxable charges → GST →
// other charges → round-off. Tips are never part of it.
export function costOrder(order, settings) {
  const s = { ...cfg(settings), ...(order.rates || {}) };
  let food = 0, comps = 0;
  const lines = order.lines.map(l => {
    const gross = unitOf(l) * l.qty;
    if (l.comp) comps += gross; else food += gross;
    return { id: l.id, gross, amount: l.comp ? 0 : gross, group: l.group || null };
  });
  const discounts = discountsOf(order).map(d => {
    const base = lines.filter(l => d.scope === 'all' || l.group === d.scope).reduce((a, l) => a + l.amount, 0);
    return { ...d, base, amount: Math.min(base, d.kind === 'fixed' ? d.value : pct(base, d.value)) };
  });
  const discount = Math.min(food, discounts.reduce((a, d) => a + d.amount, 0));
  const net = food - discount;
  const service = order.serviceCharge === false ? 0 : pct(net, s.serviceChargeBp);
  const delivery = order.deliveryChargePaise || 0, container = order.containerChargePaise || 0;
  const taxedCharges = s.chargesTaxable ? delivery + container : 0, otherCharges = delivery + container - taxedCharges;
  const taxable = net + service + taxedCharges;
  let cgst, sgst, beforeRound;
  if (s.taxInclusive) { // prices already include GST: show it, do not add it
    const r = s.cgstBp + s.sgstBp, D = 10000 + r;
    const tax = Math.floor((2 * taxable * r + D) / (2 * D));
    [cgst, sgst] = r ? distribute(tax, [s.cgstBp, s.sgstBp]) : [0, 0];
    beforeRound = taxable + otherCharges;
  } else {
    cgst = pct(taxable, s.cgstBp); sgst = pct(taxable, s.sgstBp);
    beforeRound = taxable + cgst + sgst + otherCharges;
  }
  const roundOff = s.roundOff === 'rupee' ? Math.round(beforeRound / 100) * 100 - beforeRound : 0;
  const total = beforeRound + roundOff;
  const paid = livePayments(order).reduce((a, p) => a + p.paise, 0);
  const shares = order.split > 1 ? splitTotal(total, order.split) : null;
  const sharePaid = shares && shares.map((_, i) => livePayments(order).filter(p => p.share === i).reduce((a, p) => a + p.paise, 0));
  return { lines, food, comps, discounts, discount, service, delivery, container, charges: delivery + container, taxable, cgst, sgst,
           taxInclusive: !!s.taxInclusive, roundOff, total, paid, due: total - paid, shares, sharePaid,
           serviceBp: order.serviceCharge === false ? 0 : s.serviceChargeBp };
}

// The business day a moment belongs to: local to the restaurant, rolling over
// at dayRolloverHour so the 1am table is counted with the evening it started.
export function businessDay(ts, settings) {
  const s = cfg(settings);
  return new Date(ts + s.tzOffsetMinutes * 60000 - s.dayRolloverHour * 3600000).toISOString().slice(0, 10);
}

export function openOrder({ id, table, covers, now, user, device, bookingId }) {
  if (!table) refuse('Pick a table first.');
  return { id, table: String(table), covers: Math.max(1, covers | 0 || 1), status: 'OPEN', openedAt: now, openedBy: user.name,
           device, bookingId: bookingId || null, lines: [], kots: [], payments: [], discounts: [], serviceCharge: true,
           split: 1, invoice: null, printedAt: null, printCount: 0, settledAt: null, voidReason: null, updatedAt: now, rev: 1 };
}

// Ability check with the manager's-PIN escape hatch. Returns the approver's
// name (or null when the actor holds the ability themselves).
function need(ability, ctx) {
  if (can(ctx.user.role, ability)) return null;
  if (ctx.approver && can(ctx.approver.role, ability)) return ctx.approver.name;
  refuse("This needs a manager's PIN.", { needPin: ability });
}
const needReason = r => (String(r || '').trim() || refuse('Say why — it goes in the audit trail.', { needReason: true })).slice(0, 200);
const mustBe = (o, status, msg) => { if (o.status !== status) refuse(msg); };
const editable = o => {
  if (o.status === 'VOID') refuse('This table was cancelled.');
  if (o.status !== 'OPEN') refuse('The bill has been raised. A manager can reopen it to change the dishes.');
};
const findLine = (o, id) => o.lines.find(l => l.id === id) || refuse('That dish is no longer on this table.');

export function apply(order, cmd, ctx) {
  const o = structuredClone(order);
  const out = { order: o, audit: [], kots: [] };
  const audit = (op, extra) => out.audit.push({ id: ctx.id(), at: ctx.now, actor: ctx.user.name, op, orderId: o.id, table: o.table,
                                               amount: 0, reason: '', approver: null, ...extra });
  const s = cfg(ctx.settings);
  const before = costOrder(order, ctx.settings);

  switch (cmd.op) {
    case 'ring': {
      editable(o);
      const qty = Math.max(1, cmd.qty | 0 || 1);
      const seat = cmd.seat ? cmd.seat | 0 : null, note = String(cmd.note || '').slice(0, 120);
      let plate;
      if (cmd.open) {
        // An open item: something not on the menu (a cake, decoration), named and priced at the table.
        const name = String(cmd.open.name || '').trim().slice(0, 60) || refuse('Give the open item a name.', { focus: 'open-name' });
        const p = cmd.open.pricePaise;
        if (!Number.isSafeInteger(p) || p <= 0) refuse('Enter the price of the open item.', { focus: 'open-price' });
        plate = { itemId: null, name, open: true, group: 'Open items', diet: null, half: false, variation: null, unitPaise: p, mods: [],
                  station: s.stations.includes(cmd.open.station) ? cmd.open.station : s.stations[0],
                  course: s.courses.includes(cmd.open.course) ? cmd.open.course : s.courses[0] };
        audit('open-item', { amount: p * qty, detail: `${qty} × ${name}` });
      } else {
        const item = ctx.menu[cmd.itemId] || refuse('That dish is no longer on the menu.');
        if (item.out) refuse(`${item.name} is 86'd — off for tonight.`);
        const c = choose(item, cmd);
        // A half with no half price is a full plate at the full price, never a quiet discount.
        const half = !!cmd.half && !item.variations?.length && Number.isSafeInteger(item.halfPricePaise) && item.halfPricePaise > 0;
        plate = { itemId: item.id, name: item.name, group: item.group || 'Menu', diet: item.diet || null, station: item.station, course: item.course,
                  half, variation: c.variation, unitPaise: half ? item.halfPricePaise : c.unitPaise, mods: c.mods };
      }
      const key = l => [l.itemId || 'open:' + l.name, l.half, l.variation || '', l.unitPaise, l.seat, l.note,
                        l.mods.map(m => `${m.name}x${m.qty || 1}`).sort().join('|')].join('~');
      const fresh = { id: ctx.id(), ...plate, seat, qty, note, comp: null, state: 'HELD', kotId: null, at: ctx.now, by: ctx.user.name };
      const same = o.lines.find(l => l.state === 'HELD' && !l.comp && key(l) === key(fresh));
      if (same) same.qty += qty; else o.lines.push(fresh);
      out.line = same || fresh;
      break;
    }
    case 'qty': {
      editable(o);
      const l = findLine(o, cmd.lineId);
      if (l.state !== 'HELD') refuse('Already with the kitchen. Comp it, or a manager can cancel the table.');
      const q = cmd.qty | 0;
      if (q <= 0) o.lines = o.lines.filter(x => x !== l); else l.qty = q;
      break;
    }
    case 'note': {
      editable(o);
      const l = findLine(o, cmd.lineId);
      if (l.state !== 'HELD') refuse('Already with the kitchen — tell the pass in person.');
      l.note = String(cmd.note || '').slice(0, 120);
      break;
    }
    case 'fire': {
      editable(o);
      const held = o.lines.filter(l => l.state === 'HELD' && (!cmd.course || l.course === cmd.course));
      if (!held.length) refuse(cmd.course ? `Nothing held in ${cmd.course}.` : 'Nothing held to fire.');
      const byStation = {};
      for (const l of held) (byStation[l.station || 'KITCHEN'] ||= []).push(l);
      for (const [station, ls] of Object.entries(byStation)) {
        const kot = { id: ctx.id(), no: `${o.table}/${o.kots.length + 1}`, station, course: cmd.course || ls[0].course,
                      table: o.table, covers: o.covers, captain: ctx.user.name, state: 'FIRED', firedAt: ctx.now,
                      readyAt: null, servedAt: null,
                      items: ls.map(l => ({ lineId: l.id, name: lineName(l), qty: l.qty, seat: l.seat, note: l.note,
                                            mods: l.mods.map(modText) })) };
        ls.forEach(l => { l.state = 'FIRED'; l.kotId = kot.id; });
        o.kots.push(kot); out.kots.push(kot);
      }
      break;
    }
    case 'bump': {
      const k = o.kots.find(k => k.id === cmd.kotId) || refuse('That ticket is gone.');
      if (k.state === 'FIRED') { k.state = 'READY'; k.readyAt = ctx.now; }
      else if (k.state === 'READY') { k.state = 'SERVED'; k.servedAt = ctx.now; }
      else refuse('Already served.');
      break;
    }
    case 'comp': {
      if (o.status !== 'OPEN' && o.status !== 'BILLED') refuse('This bill is closed.');
      const l = findLine(o, cmd.lineId);
      if (l.comp) refuse('Already comped.');
      const reason = needReason(cmd.reason), approver = need('discount', ctx);
      l.comp = { reason, by: ctx.user.name, approvedBy: approver, at: ctx.now };
      audit('comp', { amount: unitOf(l) * l.qty, reason, approver, detail: `${l.qty} × ${lineName(l)}` });
      break;
    }
    case 'discount': {
      // Several discounts may sit on a bill, each on all the food or on one menu group,
      // as a percentage or a fixed amount. {bp} alone is the older single bill-wide percentage.
      if (o.status !== 'OPEN' && o.status !== 'BILLED') refuse('This bill is closed.');
      const list = discountsOf(o);
      o.discount = null;
      if (cmd.remove) {
        const d = before.discounts.find(x => x.id === cmd.remove) || refuse('That discount is not on this bill.');
        o.discounts = list.filter(x => x.id !== d.id);
        audit('discount-off', { amount: d.amount, reason: 'removed', detail: discountLabel(d) });
        break;
      }
      const legacy = !cmd.add;
      const add = cmd.add || { scope: 'all', kind: 'pct', value: cmd.bp | 0, reason: cmd.reason };
      if (legacy && !add.value) { o.discounts = []; audit('discount-off', { amount: before.discount, reason: 'removed', detail: 'all' }); break; }
      const kind = add.kind === 'fixed' ? 'fixed' : 'pct', value = add.value;
      if (!Number.isSafeInteger(value) || value <= 0 || (kind === 'pct' && value > 10000)) refuse(kind === 'pct' ? 'A discount is between 0% and 100%.' : 'Enter the discount amount.');
      const groups = new Set([...Object.values(ctx.menu).map(m => m.group || 'Menu'), ...o.lines.map(l => l.group).filter(Boolean)]);
      const scope = add.scope || 'all';
      if (scope !== 'all' && !groups.has(scope)) refuse(`There is no menu group called ${scope}.`);
      const reason = needReason(add.reason);
      const d = { id: ctx.id(), scope, kind, value, reason, by: ctx.user.name, approvedBy: null };
      o.discounts = [...(legacy ? [] : list), d];
      const after = costOrder(o, ctx.settings), mine = after.discounts.find(x => x.id === d.id);
      // Over the threshold — on its own, or all discounts together — needs a manager.
      const thr = s.discountApprovalBp;
      const over = (kind === 'pct' && value > thr) || (kind === 'fixed' && value * 10000 > thr * mine.base) ||
                   after.discount * 10000 > thr * after.food + 5000 * after.discounts.length;
      d.approvedBy = over ? need('discount', ctx) : null;
      audit('discount', { amount: mine.amount, reason, approver: d.approvedBy, detail: discountLabel(d) });
      break;
    }
    case 'service': {
      if (o.status !== 'OPEN' && o.status !== 'BILLED') refuse('This bill is closed.');
      if (cmd.on) { o.serviceCharge = true; audit('service-on', {}); break; }
      // 10% of a large bill is worth more than the discount that already needs a manager.
      const reason = needReason(cmd.reason), approver = need('discount', ctx);
      o.serviceCharge = false;
      audit('service-off', { amount: before.service, reason, approver });
      break;
    }
    case 'bill': {
      if (o.status === 'VOID') refuse('This table was cancelled.');
      if (o.status === 'SETTLED') refuse('Already settled.');
      const held = o.lines.filter(l => l.state === 'HELD').length;
      if (held) refuse(`${held} dish${held > 1 ? 'es are' : ' is'} still held. Fire or remove ${held > 1 ? 'them' : 'it'} before billing.`, { focus: 'held' });
      if (!o.lines.length) refuse('Nothing on this table to bill.');
      if (!o.invoice) o.invoice = ctx.invoice || refuse('No invoice number could be given.');
      if (!o.rates) o.rates = Object.fromEntries(RATE_KEYS.map(k => [k, s[k]]));
      o.status = 'BILLED'; o.printedAt = ctx.now; o.printCount = (o.printCount || 0) + 1;
      audit('bill', { amount: costOrder(o, ctx.settings).total, detail: o.invoice.no + (o.printCount > 1 ? ` reprint ${o.printCount}` : '') });
      break;
    }
    case 'split': {
      mustBe(o, 'BILLED', 'Raise the bill before splitting it.');
      // Each payment is taken against one share; re-cutting under it orphans money.
      if (livePayments(o).length) refuse('Money has already been taken against this bill, so it cannot be re-split.');
      const n = cmd.n | 0;
      if (n < 1 || n > 30) refuse('Split between 1 and 30 ways.');
      o.split = n;
      break;
    }
    case 'pay': {
      mustBe(o, 'BILLED', o.status === 'SETTLED' ? 'Already settled.' : 'Raise the bill before taking payment.');
      // An unknown tender becomes its own column in the takings and is never counted at close.
      if (!s.tenders.includes(cmd.tender)) refuse(`${cmd.tender || 'That'} is not a way this restaurant takes money.`);
      const paise = cmd.paise;
      if (!Number.isSafeInteger(paise) || paise <= 0) refuse('Enter the amount received.');
      if (paise > before.due) refuse(before.due ? `Only ₹${fmt(before.due)} is left to pay.` : 'Nothing is left to pay.', { focus: 'due' });
      let share = null;
      if (before.shares) {
        share = cmd.share | 0;
        if (share < 0 || share >= before.shares.length) refuse('Pick whose share this is.');
        const left = before.shares[share] - before.sharePaid[share];
        if (paise > left) refuse(`Share ${share + 1} has only ₹${fmt(left)} left.`);
      }
      o.payments.push({ id: ctx.id(), tender: cmd.tender, paise, share, at: ctx.now, by: ctx.user.name, void: null });
      audit('pay', { amount: paise, detail: cmd.tender + (share !== null ? ` share ${share + 1}` : '') });
      if (costOrder(o, ctx.settings).due === 0) { o.status = 'SETTLED'; o.settledAt = ctx.now; }
      break;
    }
    case 'unpay': {
      // Record the cash, pocket the notes, delete the line: the classic till fraud.
      mustBe(o, 'BILLED', o.status === 'SETTLED' ? 'Reopen the bill first (needs a manager).' : 'No payment to remove.');
      const p = livePayments(o).find(p => p.id === cmd.paymentId) || refuse('That payment is not on this bill.');
      const reason = needReason(cmd.reason), approver = need('void', ctx);
      p.void = { reason, by: ctx.user.name, approvedBy: approver, at: ctx.now }; // kept, not deleted: payments merge across devices
      audit('unpay', { amount: p.paise, reason, approver, detail: p.tender });
      break;
    }
    case 'reopen': {
      const reason = needReason(cmd.reason);
      if (o.status === 'SETTLED') { const approver = need('void', ctx); o.status = 'BILLED'; o.settledAt = null; audit('reopen', { reason, approver, amount: before.total }); }
      else if (o.status === 'BILLED') {
        if (livePayments(o).length) refuse('Remove the payments before reopening the dishes.');
        const approver = need('void', ctx); o.status = 'OPEN'; delete o.rates; audit('reopen', { reason, approver, amount: before.total });
      } else refuse('This table is not billed.');
      break;
    }
    case 'cancel': {
      if (o.status === 'SETTLED') refuse("A settled bill can't be cancelled. A manager can reopen it instead.");
      if (o.status === 'VOID') refuse('Already cancelled.');
      if (livePayments(o).length) refuse('Money has been taken on this table. Remove the payments first (needs a manager).');
      const reason = needReason(cmd.reason);
      const seen = o.lines.some(l => l.state !== 'HELD') || o.printedAt;
      const approver = seen ? need('void', ctx) : null;
      o.status = 'VOID'; o.voidReason = reason;
      audit('cancel', { amount: before.total, reason, approver });
      break;
    }
    case 'move': {
      // The money follows the dish; the docket does not — it was printed for this table.
      if (o.invoice) refuse('This bill has been raised; moving a dish would change a total the guest has seen.');
      const to = ctx.other || refuse('Pick the table it should go to.');
      if (to.id === o.id) refuse('That is the same table.');
      if (to.status !== 'OPEN') refuse(`Table ${to.table}'s bill has been raised.`);
      const l = findLine(o, cmd.lineId), approver = need('move', ctx);
      o.lines = o.lines.filter(x => x !== l);
      const t = out.other = structuredClone(to);
      t.lines.push({ ...l, seat: null, movedFrom: o.table, movedAt: ctx.now, movedBy: ctx.user.name });
      t.updatedAt = ctx.now; t.rev = (t.rev || 0) + 1;
      audit('move', { amount: unitOf(l) * l.qty, approver, detail: `${l.qty} × ${lineName(l)} to table ${t.table}` });
      break;
    }
    default: refuse('Unknown command.');
  }
  const after = costOrder(o, ctx.settings);
  if (after.paid > after.total) refuse('That would leave the table paid more than its bill.');
  o.updatedAt = ctx.now; o.rev = (o.rev || 0) + 1;
  return out;
}

export const discountLabel = d => (d.kind === 'fixed' ? `₹${fmt(d.value)}` : `${d.value / 100}%`) + (d.scope === 'all' ? '' : ` on ${d.scope}`);

// --- reports ---------------------------------------------------------------

export function takings(orders, day, settings) {
  const s = cfg(settings);
  const r = { day, bills: 0, covers: 0, food: 0, comps: 0, discount: 0, service: 0, charges: 0, cgst: 0, sgst: 0, roundOff: 0, total: 0,
              byTender: Object.fromEntries(s.tenders.map(t => [t, 0])), voids: [], open: 0, list: [] };
  for (const o of orders) {
    if (o.status === 'VOID') { if (businessDay(o.openedAt, s) === day) r.voids.push({ table: o.table, reason: o.voidReason }); continue; }
    if (o.status !== 'SETTLED') { if (businessDay(o.openedAt, s) === day) r.open++; continue; }
    if (businessDay(o.settledAt, s) !== day) continue;
    const c = costOrder(o, s);
    r.bills++; r.covers += o.covers;
    for (const k of ['food', 'comps', 'discount', 'service', 'charges', 'cgst', 'sgst', 'roundOff', 'total']) r[k] += c[k];
    for (const p of livePayments(o)) r.byTender[p.tender] = (r.byTender[p.tender] || 0) + p.paise;
    r.list.push({ invoice: o.invoice.no, table: o.table, covers: o.covers, total: c.total, settledAt: o.settledAt,
                  tenders: livePayments(o).map(p => p.tender).join('+') });
  }
  r.list.sort((a, b) => a.settledAt - b.settledAt);
  return r;
}

// Hours are derived from the two timestamps, never stored; an open spell counts to now.
export const spellMs = (spells, now) => (spells || []).reduce((a, sp) => a + ((sp.out || now) - sp.in), 0);
