// Bills: the list of today's tables, and one table's bill — discount, service,
// raise and print, split, take payment, and the manager's corrections.
import { h, ask, confirmBox, toast } from '../core/dom.js';
import { parse } from '../shared/money.js';
import { discountLabel } from '../shared/order.js';
import { rs, chip, empty, lineName, unitOf, timeOf, statusChip, btn, money, card } from './ui.js';

export function bills({ S }) {
  const order = ['BILLED', 'OPEN', 'SETTLED', 'VOID'];
  const list = [...S.orders].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.updatedAt - a.updatedAt);
  return [h('div.head', h('h1', 'Bills'), h('span.muted', 'today')),
    list.length ? h('div.table-wrap', h('table.data', h('thead', h('tr', ['Table', 'Status', 'Invoice', 'Total', 'Due'].map(x => h('th', x)))),
      h('tbody', list.map(o => h('tr', { onclick: () => { location.hash = '#/bill/' + o.id; } },
        h('td', h('a', { href: '#/bill/' + o.id }, o.table)), h('td', statusChip(o.status)), h('td', o.invoice?.no || '—'),
        h('td.num', rs(o.cost.total)), h('td.num', o.status === 'VOID' ? '—' : rs(o.cost.due)))))))
      : empty('No bills yet today.')];
}

function printBill(S, o) {
  const s = { ...S.settings, ...(o.rates || {}) }, c = o.cost;
  const sheet = h('div.print-bill',
    h('h2', s.restaurant), s.address ? h('p', s.address) : null, s.gstin ? h('p', 'GSTIN ' + s.gstin) : null,
    h('p', `${o.invoice?.no || ''} · Table ${o.table} · ${o.covers} covers`), h('p', new Date(o.printedAt || S.now).toLocaleString('en-IN')),
    h('table', o.lines.map(l => h('tr', h('td', `${l.qty} × ${lineName(l)}${l.comp ? ' (comp)' : ''}`),
      h('td.num', rs(l.comp ? 0 : l.qty * unitOf(l)))))),
    money([['Food', rs(c.food)], ...c.discounts.map(d => [`Discount ${discountLabel(d)}`, '−' + rs(d.amount)]),
           c.service ? [`Service charge ${c.serviceBp / 100}%`, rs(c.service)] : null,
           c.delivery ? ['Delivery charge', rs(c.delivery)] : null, c.container ? ['Container charge', rs(c.container)] : null,
           [`CGST ${s.cgstBp / 100}%${c.taxInclusive ? ' incl.' : ''}`, rs(c.cgst)], [`SGST ${s.sgstBp / 100}%${c.taxInclusive ? ' incl.' : ''}`, rs(c.sgst)],
           c.roundOff ? ['Round off', (c.roundOff > 0 ? '+' : '−') + rs(Math.abs(c.roundOff))] : null, ['Total', rs(c.total), 'total']]),
    c.shares ? h('p', `Split ${c.shares.length} ways: ${c.shares.map(rs).join(' / ')}`) : null,
    h('p', 'Thank you for dining with us.'));
  document.querySelector('.print-bill')?.remove();
  document.body.append(sheet);
  window.print();
}

export function bill(ctx) {
  const { S, arg, act, go } = ctx;
  const o = S.orders.find(x => x.id === arg);
  if (!o) return [h('h1', 'Bill'), empty('That table is not in today\'s bills.'), h('a.button', { href: '#/bills' }, 'All bills')];
  const c = o.cost, s = S.settings, id = o.id, rate = { ...s, ...(o.rates || {}) };
  const live = o.payments.filter(p => !p.void);

  // Each discount is on all the food or one menu group, as a percentage or a fixed amount.
  const groupNames = [...new Set([...S.menu.map(m => m.group || 'Menu'), ...o.lines.map(l => l.group).filter(Boolean)])];
  const discount = async () => {
    const v = await ask({ title: 'Add a discount', text: `Up to ${s.discountApprovalBp / 100}% of the food in total needs no manager.`, fields: [
      { name: 'scope', label: 'On', type: 'select', value: 'all', options: [{ value: 'all', label: 'All food' }, ...groupNames.map(g => ({ value: g, label: g }))] },
      { name: 'kind', label: 'Type', type: 'select', value: 'pct', options: [{ value: 'pct', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount (₹)' }] },
      { name: 'value', label: 'Value', inputmode: 'decimal', required: true },
      { name: 'reason', label: 'Reason', required: true }] });
    if (!v) return;
    const value = v.kind === 'pct' ? Math.round(Number(v.value) * 100) : parse(v.value);
    if (!Number.isSafeInteger(value) || value <= 0) return toast('Enter the discount as a number, like 10 or 250.', 'error');
    act({ op: 'discount', orderId: id, add: { scope: v.scope, kind: v.kind, value, reason: v.reason } });
  };
  const pay = async (tender, share = null) => {
    const left = share === null ? c.due : c.shares[share] - c.sharePaid[share];
    const v = await ask({ title: `${tender}${share !== null ? ` · share ${share + 1}` : ''}`, ok: 'Take payment',
                          fields: [{ name: 'amt', label: 'Amount received (₹)', value: (left / 100).toFixed(2), inputmode: 'decimal', required: true }] });
    if (!v) return;
    const paise = parse(v.amt);
    if (paise === null || paise <= 0) return toast('Enter the amount in rupees, like 1250 or 1250.50.', 'error');
    const r = await act({ op: 'pay', orderId: id, tender, paise, share });
    if (r && share === null && paise === c.due) go('#/floor');
  };

  const actions = [];
  if (o.status === 'OPEN' || o.status === 'BILLED') {
    actions.push(btn('Add discount', discount, 'ghost', { 'data-action': 'discount' }),
      btn(o.serviceCharge === false ? 'Add service charge' : 'Remove service charge',
          () => act({ op: 'service', orderId: id, on: o.serviceCharge === false }), 'ghost'));
  }
  if (o.status === 'OPEN') actions.push(btn('Raise bill', async () => { const r = await act({ op: 'bill', orderId: id }); if (r) { await ctx.refresh(); printBill(ctx.S, ctx.S.orders.find(x => x.id === id)); } }, 'primary', { 'data-action': 'raise' }));
  if (o.status === 'BILLED' || o.status === 'SETTLED') actions.push(btn('Print', () => o.status === 'BILLED' ? act({ op: 'bill', orderId: id }).then(r => r && printBill(ctx.S, ctx.S.orders.find(x => x.id === id))) : printBill(S, o), 'ghost'));
  if (o.status === 'BILLED' && !live.length) actions.push(btn('Split', async () => {
    const v = await ask({ title: 'Split the bill', fields: [{ name: 'n', label: 'How many ways', type: 'number', value: String(o.split > 1 ? o.split : o.covers), inputmode: 'numeric' }] });
    if (v) act({ op: 'split', orderId: id, n: Number(v.n) });
  }, 'ghost'));
  if (o.status === 'BILLED' || o.status === 'SETTLED') actions.push(btn('Reopen', () => act({ op: 'reopen', orderId: id }), 'ghost'));
  if (o.status === 'OPEN' || o.status === 'BILLED') actions.push(btn('Cancel table', async () => {
    if (await confirmBox(`Cancel table ${o.table}?`, 'The table is kept, marked cancelled, and left out of the takings.', 'Cancel table', true))
      act({ op: 'cancel', orderId: id }).then(r => r && go('#/floor'));
  }, 'ghost danger-text'));

  return [
    h('div.head', h('h1', `Table ${o.table}`), statusChip(o.status), o.invoice ? chip(o.invoice.no + (o.invoice.source === 'DEVICE' ? ' (this device)' : ''), '') : null),
    h('div.bill-grid',
      card(h('h2', 'Bill'), o.lines.length ? h('ul.lines', o.lines.map(l => h('li' + (l.state === 'HELD' ? '.held' : ''), { 'data-focus': l.state === 'HELD' ? 'held' : '' },
          h('span', `${l.qty} × ${lineName(l)}`, l.comp ? chip('comp', 'grey') : null, l.state === 'HELD' ? chip('held', 'gold') : null),
          h('span.num', rs(l.comp ? 0 : l.qty * unitOf(l)))))) : empty('Nothing rung yet.'),
        money([['Food', rs(c.food)], c.comps ? ['Comps (not charged)', rs(c.comps)] : null,
               ...c.discounts.map(d => [`Discount ${discountLabel(d)} · ${d.reason}`, '−' + rs(d.amount)]),
               [`Service ${c.serviceBp / 100}%`, rs(c.service)], c.delivery ? ['Delivery charge', rs(c.delivery)] : null, c.container ? ['Container charge', rs(c.container)] : null,
               [`CGST ${rate.cgstBp / 100}%${c.taxInclusive ? ' (included)' : ''}`, rs(c.cgst)], [`SGST ${rate.sgstBp / 100}%${c.taxInclusive ? ' (included)' : ''}`, rs(c.sgst)],
               c.roundOff ? ['Round off', (c.roundOff > 0 ? '+' : '−') + rs(Math.abs(c.roundOff))] : null,
               ['Total', rs(c.total), 'total'], c.paid ? ['Paid', rs(c.paid)] : null, o.status !== 'VOID' ? ['To pay', rs(c.due), 'due'] : null]),
        c.discounts.length && (o.status === 'OPEN' || o.status === 'BILLED') ? h('ul.list', c.discounts.map(d => h('li.discount-row',
          h('span', `${discountLabel(d)} — ${d.reason}${d.approvedBy ? ` (approved by ${d.approvedBy})` : ''}`),
          btn('Remove', () => act({ op: 'discount', orderId: id, remove: d.id }), 'ghost small danger-text', { 'aria-label': `Remove discount ${discountLabel(d)}` })))) : null,
        o.status === 'VOID' ? h('p.muted', 'Cancelled: ' + o.voidReason) : null,
        h('div.row.wrap', actions),
        o.status === 'OPEN' ? h('a.button.ghost', { href: '#/order/' + id }, 'Back to the order') : null),
      o.status === 'BILLED' || live.length || o.payments.length ? card(h('h2', 'Payment'),
        o.status === 'BILLED' ? h('div', { 'data-focus': 'due' },
          c.shares ? h('div.shares', c.shares.map((amt, i) => h('div.share', h('b', `Share ${i + 1}`), h('span', `${rs(c.sharePaid[i])} of ${rs(amt)}`),
              c.sharePaid[i] < amt ? h('div.row.wrap', s.tenders.map(t => btn(t, () => pay(t, i), 'small'))) : chip('paid', 'green'))))
            : h('div.row.wrap.tenders', s.tenders.map(t => btn(t, () => pay(t), 'tender', { 'data-tender': t }))),
          h('p.muted', `There is still ${rs(c.due)} to pay.`)) : null,
        h('ul.payments', o.payments.map(p => h('li' + (p.void ? '.voided' : ''),
          h('span', `${p.tender} ${rs(p.paise)}`, p.share !== null ? ` · share ${p.share + 1}` : '', h('small.muted', ` ${timeOf(p.at)} · ${p.by}`),
            p.void ? h('small', ` — removed by ${p.void.by}${p.void.approvedBy ? ', approved by ' + p.void.approvedBy : ''}: ${p.void.reason}`) : null),
          !p.void && o.status === 'BILLED' ? btn('Remove', () => act({ op: 'unpay', orderId: id, paymentId: p.id }), 'ghost small danger-text') : null)))) : null),
  ];
}
