# Feature gap table

Every feature ID from the POS feature brief, against what Saba already has.
**Exists** = works today. **Partial** = some of it works. **Missing** = not built.
"Phase" is the brief's build order (§14). This file is updated as phases land;
the *Status now* column is the current truth.

Saba's architecture stays: one set of rules in `app/src/shared/` run by both
tills (Node + SQLite server till, IndexedDB browser till), integer paise,
records as JSON documents (so new fields need no migration), permissions in
`shared/perms.js`, the audit trail in the `audit` store.

| ID | Feature | Before this work | Files | Phase | Status now |
|---|---|---|---|---|---|
| 1.1 | Top bar: New Order, Bill No search, shortcuts | Partial: brand, sync indicator, user, sign-out | core/app.js | 2 | Partial |
| 1.2 | Slide-out menu, version, biller in footer | Partial: tab bar | core/app.js | 2 | Partial |
| 1.3 | Loading overlay, no double submit | Partial: server ignores replayed command keys | core/app.js, handlers.js | 2 | Partial |
| 2.1 | Tables grouped by configurable areas | Missing: one flat list | config.js, handlers.js, floor.js, setup.js | 1 | **Done** |
| 2.2 | Colour legend Blank/Running/Printed/Paid/Running KOT | Partial: free/open/billed | floor.js | 2 | Partial |
| 2.3 | Tile: minutes, number, amount, eye / settle icons | Partial: minutes, covers, amount | floor.js | 2 | Partial |
| 2.4 | Blank → KOT → print → settle flow | Exists | — | — | Exists |
| 2.5 | Additional KOT on a running table | Exists (fire per course; only new items) | — | — | Exists |
| 2.6 | Each split bill as its own tile | Missing: shares within one bill | order.js, floor.js | 3 | Missing |
| 2.7 | Add table, reservation, contactless, move KOT/items | Partial: bookings, move one line | book.js, order.js | 6 | Partial |
| 2.8 | Real-time on all terminals, no overwrite | Exists: SSE / sync; one transaction per command | — | — | Exists |
| 3.1 | Menu groups dropdown, Favourites first | Missing | menu.js (shared), order.js (view) | 1 | **Done** |
| 3.2 | Veg / non-veg / egg marking | Missing | menu.js, order.js, styles.css | 1 | **Done** |
| 3.3 | Search narrows items and categories, clear | Partial | order.js | 1 | **Done** |
| 3.4 | Short codes | Missing | menu.js, handlers.js, order.js | 1 | **Done** |
| 3.5 | Order types Dine In / Delivery / Pick Up | Missing: dine-in only | order.js, floor.js | 2/6 | Missing |
| 3.6 | Toolbar: table, customer, persons, comment, staff | Partial: seats, covers | order.js | 2 | Partial |
| 3.7 | Cart rows, decimal quantities | Partial: whole quantities | order.js | 2 | Partial |
| 3.8 | Running order grouped by KOT, "started by" | Partial: grouped by course | order.js | 2 | Partial |
| 3.9 | Save / Save & Print / eBill / KOT / KOT & Print / Hold | Partial: fire, raise bill | order.js, bill.js | 2–3 | Partial |
| 3.10 | Hold | Missing | | 3 | Missing |
| 3.11 | Complimentary order | Partial: comp per line | order.js | 3 | Partial |
| 3.12 | BOGO offers | Missing | | 3 | Missing |
| 3.13 | It's Paid, Loyalty, Feedback SMS | Missing | | 3/5/8 | Missing |
| 4.1 | Variations popup with live total | Partial: half plate only | menu.js, order.js | 1 | **Done** |
| 4.2 | Add-on prices by variation, add-on quantities | Missing: flat options | menu.js | 1 | **Done** |
| 4.3 | Add-on group min/max | Missing | menu.js | 1 | **Done** |
| 4.4 | Open item | Missing | order.js | 1 | **Done** |
| 4.5 | Ask price when selling | Missing | menu.js | 1 | **Done** |
| 4.6 | Saved special notes | Partial: free-text note | order.js | 2 | Partial |
| 4.7 | Order comment on the kitchen screen | Missing | | 2 | Missing |
| 4.8 | Assign staff | Missing | | 2 | Missing |
| 4.9 | Number of persons | Exists (covers) | — | — | Exists |
| 5.1 | Numbered KOTs, only new items | Exists | — | — | Exists |
| 5.2 | Void a sent item with reason + confirmation | Partial: refused; comp instead | order.js | 2 | Partial |
| 5.3 | KOT vs KOT & Print, printers per category, reprint | Partial: one printer, per station | printer.js | 2 | Partial |
| 6.1–6.4 | Live View: order and KOT views, timers, MFR, statuses | Partial: kitchen board, Ready/Served | kitchen.js | 4 | Partial |
| 7.1 | Cash, Card, Due, Other, Part | Partial: configurable tenders, part payments | bill.js | 3 | Partial |
| 7.2 | Bill summary incl. charges, round off, return, tip | Partial | order.js, bill.js | 1 (engine) / 3 (UI) | **Engine done** |
| 7.3 | Quick settlement from a tile | Missing | floor.js | 3 | Missing |
| 7.4 | Settlement amount ≠ total, recorded as waiver | Missing | | 3 | Missing |
| 7.5 | Other payment methods with reference | Partial | | 3 | Partial |
| 7.6 | Due ledger | Missing | | 5 | Missing |
| 7.7 | Part payment page, remainder as cash | Partial: several payments per bill | bill.js | 3 | Partial |
| 7.8 | Split portion / percentage / item wise | Partial: even portions | order.js | 3 | Partial |
| 7.9 | Calculation engine order, snapshots, round off, inclusive tax | Partial: no round off, no snapshot | order.js | 1 | **Done** (tips arrive with payments in Phase 3) |
| 8.1–8.2 | Discounts by scope, percent or fixed, several rows | Partial: one bill-wide percent | order.js, bill.js | 1 | **Done** (coupon code field arrives with coupons, 8.6) |
| 8.3–8.5 | Customer discounts, offer check, stacking rule | Missing | | 5 | Missing |
| 8.6 | Coupons | Missing | | 3 | Missing |
| 9.1–9.5 | Customers, history, tags, GST no., reorder | Missing | | 5 | Missing |
| 10.1–10.4 | Orders page, reprint, cancel with PIN + reason | Partial: bills list, cancel with manager PIN | bill.js | 4 | Partial |
| 10.5 | Order detail | Partial: bill view | bill.js | 4 | Partial |
| 10.6 | Configuration modules | Partial: Setup screen | setup.js | 7 | Partial |
| 11.1–11.3 | Reports with columns, export, print | Partial: takings, audit, CSV export | takings.js | 7 | Partial |
| 12.1 | Pickup fast counter flow | Missing | | 6 | Missing |
| 12.2–12.4 | Delivery, advance orders, online inbox | Missing | | 6/8 | Missing |
| 13.1–13.5 | Owner dashboard | Partial: takings | takings.js | 7 | Partial |
| 13.6–13.7 | Menu upload, outlets, virtual outlets, business types | Missing | | 7 | Missing |
| — | Roles: Owner, Manager, Biller, Captain, Kitchen, Delivery | Partial: no Biller or Delivery | perms.js | 1 | **Done** |
| — | Audit log | Exists for money; config changes not logged | handlers.js | 1 | **Done** |

## Decisions taken with the brief's defaults (say if any is wrong)

- **Owner = the existing `admin` role**, shown as "Owner". Waiter stays for existing staff.
- **Biller** opens floor, orders, bills, book, hours. **Delivery** opens hours only
  until delivery orders exist (Phase 6).
- **Round-off to the nearest rupee is on by default** (setting: off / nearest rupee).
- **Tax is exclusive by default** (prices + GST), with an "inclusive" setting. The
  5% CGST + SGST default is unchanged; confirm the rates with your accountant.
- **Service charge counts as a taxable charge** (GST is charged on it).
- The bill's **rates are frozen when it is raised**, so later setting changes never
  alter an old bill. Line prices were already frozen when rung.
- The old half-plate price keeps working; new items can use variations instead.
- The old flat options ("mods") still work and show as one optional add-on group.

## Questions that do not block Phase 1

- **3.7 "Check Items"**: what should it do?
- **6.3 MFR and ×** on the kitchen screen: confirm "mark food ready" and "cancel KOT".
- **13.3 Not Accounted Sales**: how is it defined?
- **13.6 Multiple Billing System**: several billing stations per outlet?
- **Printers**: which thermal printers (58 or 80 mm, network or USB) are at the pass and the counter?
