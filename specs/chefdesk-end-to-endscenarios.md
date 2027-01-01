# Test Plan: ChefDesk End-to-End — Waiter / Bar Waiter → Kitchen → Cashier / Bar Cashier → Manager

**Target:** https://aptachefdesk.dev.nidhi.apcfss.in/ (`/waiter`, `/kitchen`, `/cashier`, `/manager`)
**Seed:** tests/seed.spec.ts
**Date:** 2026-12-23

## Overview
This plan covers the full order lifecycle in **restaurant_1**, across both service lines. The **restaurant** line is waiter `ravi` → kitchen `vikram` → cashier `avr`. The **bar** line is bar_waiter `knr` → the same kitchen `vikram` → bar_cashier `suresh`. Manager `somanadh` oversees both. Each line is checked for **Dine-in**, **Room service** and **Takeaway**: menu items plus `＋ Other item`, with the kitchen accepting or not, items cancelled, and every payment method (`💵 Cash`, `🖲️ POS Machine`, `🎁 Free`, plus part payments). The bar line also covers **Split Bill** (Food Bill / Alcohol Bill). The plan also covers the complimentary limits the manager sets in **Settings**. Exploration on 2026-12-23 created **Order #735 / KOT #836** (Room 101, restaurant, KOT accepted) and **Order #736 / KOT #837** (Hall-1 · Table 01, bar, KOT not accepted). No payment was submitted during exploration.

## Preconditions
- The dev environment `https://aptachefdesk.dev.nidhi.apcfss.in/` is reachable, and `baseURL` points at it. Never run this plan against production.
- **Users** come from `tests/data/users.json` → `restaurant_1`, picked **by `role`** (never by index). The captcha comes from the top-level `"captcha"` key (`11111`).
  | Role in plan | `role` | username | Lands on |
  |---|---|---|---|
  | waiter | `waiter` | `ravi` | `/waiter` |
  | bar waiter | `bar_waiter` | `knr` | `/waiter` |
  | kitchen (shared) | `kitchen` | `vikram` | `/kitchen` |
  | cashier | `cashier` | `avr` | `/cashier` |
  | bar cashier | `bar_cashier` | `suresh` | `/cashier` |
  | manager | `manager` | **`somanadh`** | `/manager` |
- ⚠️ **Data defect (fix before generating):** `users.json` stores the manager as `"somanath"`. The server rejects that username with `401 Invalid username or password`. The correct username is **`somanadh`** (confirmed by the user and by a successful login on 2026-12-23). Update `users.json`. Don't hard-code the username in specs.
- **Login:** use `LoginPage.goto()` + `doLogin(username, password, captcha)` and wait for `img 'Captcha'` first. ⚠️ The known "first Sign in shows the empty-field errors" glitch happened again for the manager. Fix it in `LoginPage`, not by retrying in the tests.
- **Multi-role setup:** each scenario uses **one isolated `browser.newContext()` per role**, with 3–4 contexts in the same test. Sync is via WebSocket, so assertions in another role's context must auto-wait (no reloads, no fixed waits).
- **Visibility is split by line (observed):** `knr` doesn't see `ravi`'s orders, and `suresh` only lists bar orders (e.g. `Active orders · 1` = #736 only). `avr` lists only restaurant orders. The kitchen shows **both** lines' KOTs.
- **Areas (observed):** restaurant dine-in = `Main Hall`, `Terrace` (8 tables). Bar dine-in = `Hall-1`, `Hall-2` (10 tables). Room service = Rooms 101–104, 201–204 and 301–302 for both lines. Pick an `Available` table, or a room tile with `No open order`, **at runtime**.
- **Test data:** add `tests/data/e2e-orders.json` (**ask before creating**). It holds per-line item lists and expected totals (compute them with [bill-calculator.ts](../src/utils/bill-calculator.ts), never inline), plus the Other-item definitions, a cancel reason, a complimentary reason, an approver name (test-only values such as `QA automation`), and the room-service markup %. Prices seen:
  | Line | Dish | Category | Dine-in / Takeaway | Room service | Kitchen? |
  |---|---|---|---|---|---|
  | Restaurant | IDLY | Breakfast | ₹50 | ₹57 | Yes |
  | Restaurant | MINERAL WATER (1Lt) | Refrigerator (Cold Drinks) | ₹20 | ₹23 | No |
  | Restaurant | TEA | Hot Pot (Hot Beverages) | ₹25 | ₹28 | No |
  | Bar | Red Label | Scotch Whisky | ₹500 | — (not checked) | No |
  | Bar | Chicken - 65 | Chicken Snacks | ₹300 | — (not checked) | Yes |
  | Bar | Imperial Blue | Premium Whisky-60ml | ₹90 | — | No |
  | Both | `＋ Other item` | n/a | price as typed | **price as typed (no markup)** | as chosen |
- **Cleanup:** every scenario that doesn't pay must leave nothing open. Settle the order in teardown (Cash, Full), or the tables and rooms run out. ⚠️ An order whose items are **all** cancelled stays open at ₹0 and can't be settled (known defect from `chefdesk-integrationscenarios.md` 7.5). Avoid cancelling every line.
- **Complimentary budget:** today's complimentary total and this month's are **shared** across both cashiers and across runs (limits observed: ₹1,696/day, ₹50,880/month). Keep Free amounts small and expect alerts once the day's limit is passed.

### Reusable steps (put in page objects / flows, not in test bodies)
- **S1 Start Dine-in:** `/waiter` → tab `🍽️ Dine-in` → first `button /^Table \d+, Available$/` → dialog `Seat Table NN` (paragraph = area, guests stepper default `2`) → `Start order`.
- **S2 Start Room service:** tab `🛎️ Room service` → room tile `button 'Room NNN'` whose text contains `No open order` → dialog `New room-service order` (combobox Room preselected; `textbox 'e.g. Mr. Srinivas Rao'` guest name; `textbox 'Mobile number'`; guests stepper default `1`; `textbox 'e.g. Deliver after 8:30 pm, extra cutlery'`) → `Start order`. Cart heading `Room Service` before the send, then `Room NNN · <Floor>` after it.
- **S3 Start Takeaway:** tab `🥡 Takeaway` → `＋ New takeaway`. The order opens straight away with no dialog, and the cart heading is `Takeaway`. If you go `Back` with an empty cart, no token is created.
- **S4 Add menu item:** category button (exact name) → `+ Add` on the card scoped by `img '<DISH>'` (existing `OrderPage.addItem`).
- **S5 Add Other item:** `＋ Other item` → dialog `Add other item (not on the menu)`: `textbox 'e.g. Special Fish Curry'` (Dish name *), `🟢 Veg`/`🔴 Non-veg`, `🔥 Kitchen Item`/`🍽️ Non-Kitchen Item` (pressed state), `spinbutton` price, `Increase quantity`/`Decrease quantity`, `textbox 'e.g. less spicy'` → `Add to order`. The cart line reads `<NAME> other`.
- **S6 Send:** `🔥 SEND TO KITCHEN`. Toast `KOT #<k> sent to kitchen` only when at least one line is a kitchen item. Capture `Order #<n>`.
- **S7 Kitchen accept:** in the `/kitchen` card containing `Order #<n>`, click `✔ ACCEPT ORDER`. The card moves under `✅ Accepted N`, and its button becomes `Accepted` [disabled].
- **S8 Open payment:** cashier row `button /#<n> /` → `💳 FINAL PAY · ₹<total>` (or bar `Pay Food Bill` / `Pay Alcohol Bill`) → dialog `Please confirm` `Continue to final payment?` → `Continue` → dialog `Final pay` (`Food Bill` / `Alcohol Bill` for the bar parts).
- **S9 Pay:** in the payment dialog, `Take payment` → method button → … (see Group 0 UI map). For the full-cash path reuse [FinalPayDialog.ts](../src/pages/FinalPayDialog.ts) `payFullInCash()` (`Payment complete` heading → `Done`). Extend that page object for POS, Free and partial payments; don't create a parallel one.

### UI map — new elements seen on 2026-12-23
| Screen | Element | Locator hint | Notes |
|---|---|---|---|
| Waiter | Service tabs | `tab '🍽️ Dine-in'`, `tab /Room service/`, `tab /Takeaway/` | The tab name includes a live count (`🛎️ Room service 1`). |
| Waiter RS | Price banner | text `Room-service prices are menu price + 13.33% (some categories differ)` | The menu shows `🛎️ Room-service prices shown (menu price + markup)`. |
| Waiter RS | Room tile with an open order | `button /🛎 <guest> #<n> · <Status>/` + `button '＋ New order for this room'` | A room can hold several orders. |
| Waiter | Other-item validation | paragraph `Enter the dish name` | Shown when you submit an empty form. |
| Waiter | Other-item footnote | `The price is charged as entered (GST is added on the bill).` | No room-service markup is applied. |
| Waiter | Re-request bill | `button '🧾 Re-request bill'` | Replaces `🧾 Request bill` once the bill is requested. Seen after the **cashier** opened FINAL PAY. |
| Cashier | Service filters | `button /All services · \d+/`, `/🍽️ Dine-in · \d+/`, `/🛎️ Room · \d+/`, `/🥡 Takeaway · \d+/` | |
| Cashier | RS row | `button /🛎️ Room NNN #<n> ₹<amt> 🛏 Room No: NNN Floor: … 👤 <guest> <Status>/` | The detail shows `Guest <guest>`. |
| Cashier | Takeaway row | `button /🥡 Takeaway #<token> #<n> ₹<amt> <Status>/` | |
| Cashier | Status stepper | text `Sent to Kitchen Accepted Bill Requested` | |
| Cashier | FINAL PAY confirm | dialog `Please confirm` → `Continue to final payment?` → `Cancel` / `Continue` | ⚠️ **`Continue` marks the bill as requested** (subtitle `· bill requested <time>`, `Mark bill requested` disappears, the waiter sees the banner and `🧾 Re-request bill`). It happens even if the payment dialog is then closed. |
| Cashier | Final pay dialog | `dialog 'Final pay'`, heading `<place> · Order #<n>`, text `<k> KOT(s) · <i> items · waiter <name>`, totals, heading `Take payment` | |
| Pay — Cash | | `button '💵 Cash'`, `spinbutton /^Amount for this payment \(balance ₹/`, `button '½'`, `button 'Full'`, `spinbutton 'Cash received'`, quick-amount buttons (`₹<exact>`, rounded, `₹500`, `₹2,000`), text `Change ₹x`, `button /^Record cash ₹/` | Choosing `½` shows `Split payment: ₹<rest> will remain for another method.` |
| Pay — POS | | `button '🖲️ POS Machine'`, the same Amount / `½` / `Full` controls, `checkbox 'Simulate a declined transaction (test)'`, `button /^Charge POS Machine ₹/` | Text `🧪 TEST MODE — … simulated terminal that confirms in a few seconds. No money moves.` |
| Pay — Free | | `button '🎁 Free'`, unnamed `combobox` (Reason *), `textbox 'Name of manager / supervisor'` (Approved by *), `button '🎁 Make full bill ₹0 (100% Free)'` | Text `🎁 Entire bill (₹x) will be set to ₹0 (100% Free).` plus `Today: ₹a → ₹b of ₹<daily limit>` and `This month: ₹a → ₹b of ₹<monthly limit>`. For a bar part: `🎁 Food Bill (₹x) will be set to ₹0`. |
| Bar cashier | Split | `button 'Split Bill'` → reveals `button 'Pay Food Bill'`, `button 'Pay Alcohol Bill'`, headings `Food Bill · Kitchen Items` and `Alcohol Bill · Non-Kitchen Items` with their own totals | The items table gets KOT group rows (`KOT #837 · 11:54 am New`, `🖨 failed`) and a `Non-kitchen items · Direct service` row. The restaurant cashier `avr` **has no** `Split Bill`. |
| Kitchen | RS card | `KOT #<k> Order #<n> · Room NNN · <Floor> 🛎 ROOM SERVICE · <guest> 🛏 Room: NNN Floor: …` | |
| Kitchen | Takeaway card | `KOT #<k> Order #<n> · Takeaway #<t> 🥡 TAKEAWAY · PACK ·` | |
| Kitchen | Bar card | `KOT #<k> Order #<n> · Hall-1 · Table NN 👤 knr` | Only kitchen items. Liquor never appears. |
| Kitchen | Other item | line `<qty>× <NAME> other` | Only when the item was created as `🔥 Kitchen Item`. |
| Manager | Tabs | `button 'Overview'`, `'Alerts'`, `'Reports'`, `'Settings'` (scope to `main`) | |
| Manager | Overview | text `Dine-in open N Room service open N Takeaway open N Collected today ₹x N bills`; heading `Complimentary` with `Today ₹a / ₹<limit> ₹<left> left` and `This month …`; heading `Complimentary log` with `button 'Today · N'`, `'This month · N'` and a table (`Time Order Item Qty Value Reason Approved by Marked by`) | |
| Manager | Settings | heading `Room service pricing`: unnamed `spinbutton` default markup (`13.33`), plus one `spinbutton '<Category> %'` per category (e.g. `Thali %` = 30). Heading `Complimentary limits`: unnamed `spinbutton` Per day (₹) (`1696`) and Per month (₹) (`50880`). `button '💾 Save settings'` | ⚠️ The limit spinbuttons have no accessible name; ask dev for labels. Note: *"Cashiers can still give items free above the limit, but every complimentary item that takes the total over a limit alerts you instantly."* |
| Manager | Alerts | entries `Daily complimentary limit exceeded <time> ✉ e-mail off Order #<n> · <place> · <scope> made complimentary (₹x) by <cashier>. Today's complimentary total is ₹a against the daily limit of ₹L (over by ₹d).` and `Acknowledged by Somanadh · <time>` | Unacknowledged alerts should show an acknowledge action (not seen; every existing alert was already acknowledged). |
| Manager | Reports | groups `Report type` (`Day wise`/`Bill wise`), `Category type` (`Both`/`Restaurant`/`Bar`), `Service type` (`All`/`Dine-in`/`Room service`/`Takeaway`); `textbox 'From date'`/`'To date'`; summary `Total bills`, `Bill amount`, `Cash`, `Online / POS`; table `S.No. Date No. of bills Total amount Cash Online / POS` | Use it to check that each payment method is booked in the right column. |

## Scenarios

### Group 1: Restaurant — Dine-in (ravi → vikram → avr)

### Scenario 1.1 — Dine-in order with menu items and an Other item, accepted by the kitchen, paid fully in Cash
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** waiter, kitchen and cashier contexts logged in. At least one `Available` Main Hall/Terrace table.
- **Steps:**
  1. S1 on the first Available table. Expected: the cart heading `<Area> · Table NN` and `🔥 SEND TO KITCHEN` [disabled].
  2. S4: IDLY ×2 (Breakfast) and MINERAL WATER (1Lt) ×1. Expected: line totals ₹100.00 / ₹20.00.
  3. S5: Other item `QA SPECIAL CURRY` (data file), `🟢 Veg`, `🔥 Kitchen Item`, ₹100, qty 2. Expected: cart line `QA SPECIAL CURRY other`, qty 2, ₹200.00.
  4. S6. Expected: toast `KOT #<k> sent to kitchen`, and the header shows `Order #<n>`.
  5. Kitchen: S7 on the card for `Order #<n> · <Area> · Table NN`.
  6. Cashier: open row `#<n>`, then S8 and pay `💵 Cash` → `Full` → click the exact quick-amount button `₹<total>` → `Record cash ₹<total>` → `Payment complete` → `Done`.
- **Assertions:**
  - Waiter cart before the send: Subtotal ₹420.00, CGST 2.5% ₹10.50, SGST 2.5% ₹10.50, Total ₹441.00 (from `calculateBill`).
  - The kitchen card lists `2× IDLY` and `2× QA SPECIAL CURRY other`, and **not** MINERAL WATER.
  - The waiter KOT block reads `Accepted` after S7 (live), and the IDLY / Other lines lose `Cancel item`.
  - Cashier detail before paying: the rows are `QA SPECIAL CURRY other | Sent/Accepted | 2 | ₹100.00 | ₹200.00`, and so on, with `Total payable ₹441.00`.
  - After payment: the order leaves `Active orders` and appears under `Closed today · N+1`. The waiter tile goes back to `Table NN, Available` (live).
- **Edge cases considered:** the Other item has `🔥 Kitchen Item` but no `Type` chosen (the form validates the dish name; whether Type is required wasn't checked). An Other item with price 0 wasn't tried.

### Scenario 1.2 — Dine-in order paid without the kitchen accepting (POS Machine, full)
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** waiter and cashier contexts logged in (kitchen context optional, used for a negative check).
- **Steps:**
  1. S1 → S4 IDLY ×1 + TEA ×1 → S5 non-kitchen Other item `QA NAPKIN PACK`, ₹30, qty 1 → S6.
  2. Do **not** accept in the kitchen.
  3. Cashier: S8 → `🖲️ POS Machine` → `Full` → `Charge POS Machine ₹<total>`.
- **Assertions:**
  - The test-mode banner text is visible before charging.
  - The terminal confirms (auto-wait for `Payment complete`; the dialog says "confirms in a few seconds", so a justified custom timeout is allowed). `Done` closes the dialog.
  - The order moves to `Closed today`, and the waiter tile becomes `Available`.
  - ⚠️ **To confirm with product:** what happens to the still-`New` KOT in the kitchen after payment (it disappears or stays). Record what you see and ask; don't assert it until it's confirmed.
- **Edge cases considered:** the non-kitchen Other item shows under `Non-kitchen items · Direct service`, not on the KOT.

### Scenario 1.3 — POS decline then Cash retry
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** waiter and cashier contexts. A fresh sent dine-in order (IDLY ×1).
- **Steps:**
  1. S8 → `🖲️ POS Machine` → check `Simulate a declined transaction (test)` → `Charge POS Machine ₹<total>`.
  2. Switch to `💵 Cash` → `Full` → enter cash → `Record cash`.
- **Assertions:**
  - After the decline the order **isn't** closed: `Balance due` still equals the total and the dialog stays on `Take payment` (capture the exact decline message during generation).
  - The cash retry completes the payment, and the order is in `Closed today`.
- **Edge cases considered:** a declined charge must not be counted in the manager's `Online / POS`.

### Scenario 1.4 — Split payment: half Cash plus the rest by POS, with change
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** waiter and cashier contexts. A fresh sent dine-in order whose total is even (e.g. IDLY ×2 + MINERAL WATER = ₹126.00).
- **Steps:**
  1. S8 → `💵 Cash` → `½`. Expected: the amount becomes `63`, the text reads `Split payment: ₹63.00 will remain for another method.`, and the button reads `Record cash ₹63.00`.
  2. Click the `₹500` quick button. Expected: `Change ₹437.00`.
  3. `Record cash ₹63.00`. Expected: `Balance due ₹63.00`.
  4. `🖲️ POS Machine` → `Full` → `Charge POS Machine ₹63.00`.
- **Assertions:**
  - `Payment complete` appears only after the second payment, and the order is closed.
  - Manager Reports (Today, Restaurant, Dine-in): `Cash` goes up by ₹63.00 and `Online / POS` goes up by ₹63.00 (compare before and after values; the account is shared).
- **Edge cases considered:** entering cash received below the amount should block `Record cash` (check during generation). For an odd total, `½` rounding wasn't observed (₹294 → `147`).

### Scenario 1.5 — Full bill Free (100% complimentary) needs an approver
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** waiter, cashier and manager contexts. A fresh sent dine-in order with a **small** total (e.g. TEA ×1 = ₹26.25 → ₹26). Note the manager's `Complimentary` Today value.
- **Steps:**
  1. S8 → `🎁 Free`. Expected: `🎁 Entire bill (₹x) will be set to ₹0 (100% Free).`, Reason defaults to `Guest complaint / service recovery`, and the `Today: ₹a → ₹a+x of ₹<daily limit>` line shows the manager's daily limit.
  2. Click `🎁 Make full bill ₹0 (100% Free)` with the approver empty. Expected: the validation message `Enter who approved it`, and nothing is recorded.
  3. Choose a reason from the data file, type the approver key by key, and submit.
- **Assertions:**
  - The order closes as ₹0 / free and appears in `Closed today`.
  - Manager (live): `Complimentary` Today goes up by x, and the `Complimentary log` `Today · N+1` has a row with `Order #<n>`, the reason, the approver and `avr`.
- **Edge cases considered:** the `fill()` bug on the approver box (see the integration plan) — type key by key.

### Scenario 1.6 — Cancel an item before the kitchen accepts, then pay the reduced bill
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** waiter, kitchen and cashier contexts. A fresh sent dine-in order with IDLY ×2, MINERAL WATER ×1 and a kitchen Other item ₹100 ×1 (KOT `New`).
- **Steps:**
  1. Waiter: on the `QA SPECIAL CURRY other` line, click `Cancel item` → dialog `Please confirm` (`Cancel 1 × QA SPECIAL CURRY? The kitchen has not accepted it yet.`) → type the reason → click the dialog's `Cancel item`.
  2. Kitchen: S7 on the remaining KOT.
  3. Cashier: pay `💵 Cash` Full.
- **Assertions:**
  - Waiter: toast `Item cancelled`, the line reads `Cancelled`, and the totals drop to ₹126.00.
  - Kitchen (live): the card no longer lists the Other item (or marks it `CANCELLED`, as KOT #824 does: `1× MASALA OMELETTE CANCELLED`). Assert one of these after confirming which during generation.
  - Cashier: the row is `Cancelled`, and `FINAL PAY · ₹126.00` / `Total payable ₹126.00` is what gets charged. Payment completes.
- **Edge cases considered:** a line already accepted can't be cancelled by the waiter (no `Cancel item`). A non-kitchen item can still be cancelled after acceptance (MINERAL WATER kept `Cancel item` on #735).

### Group 2: Restaurant — Room service (ravi → vikram → avr) and manager complimentary limits

### Scenario 2.1 — Room-service order uses marked-up prices; Other item is not marked up
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** waiter, kitchen and cashier contexts. A room tile with `No open order`. Read the markup from the data file (default 13.33%).
- **Steps:**
  1. S2 with guest `QA Test Guest`, then `Start order`. Expected: heading `Room Service`, and text `🛎️ Room-service prices shown (menu price + markup)`.
  2. S4 IDLY ×1 (card shows `₹57`) and MINERAL WATER ×1 (`₹23`). S5 Other item ₹100 ×2 (kitchen).
  3. S6.
- **Assertions:**
  - Cart before the send: Subtotal ₹280.00, CGST/SGST ₹7.00, Total ₹294.00 (seen on Order #735). The Other item's line total is ₹200.00, so no markup.
  - After the send: heading `Room NNN · <Floor>`, `Order #<n>`, toast `KOT #<k> sent to kitchen`. The KOT block holds the Other item and IDLY, and `Non-kitchen items` holds the water.
  - Kitchen card: `🛎 ROOM SERVICE · QA Test Guest`, `🛏 Room: NNN`, `1 guests`.
  - Cashier row: `🛎️ Room NNN #<n> ₹294 … 👤 QA Test Guest Sent to Kitchen`. The detail shows `🛎️ Room service · Waiter Ravi Kumar · 1 guests` and `Guest QA Test Guest`.
- **Edge cases considered:** per-category overrides (e.g. `Thali %` = 30) make Thali dishes differ from 13.33%. Add one Thali item in a follow-up scenario. Unit prices are rounded to whole rupees on the menu (50 × 1.1333 = 56.67 → ₹57).

### Scenario 2.2 — Room-service order: kitchen accepts, paid by POS
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** as in 2.1 after the send.
- **Steps:** Kitchen S7 → Cashier S8 → `🖲️ POS Machine` → `Full` → `Charge POS Machine ₹294.00`.
- **Assertions:** the waiter KOT shows `Accepted` (live). The cashier row status is `Accepted`, then the order closes after payment. The room tile shows `No open order` again (live).
- **Edge cases considered:** the waiter sees `🧾 Re-request bill` as soon as the cashier clicks `Continue` (observed). Don't assert `🧾 Request bill` once the cashier has opened payment.

### Scenario 2.3 — Room-service order without kitchen acceptance, paid by Cash (½ + ½)
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** waiter and cashier contexts. A fresh room-service order, sent and not accepted.
- **Steps:** S8 → `💵 Cash` `½` → `Record cash` → `💵 Cash` `Full` → `Record cash`.
- **Assertions:** the balance after the first payment is half the total, and the payment completes only after the second. The room is freed.
- **Edge cases considered:** two payments in the same method should both be listed on the receipt (verify).

### Scenario 2.4 — Cancel a room-service item, then pay
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** waiter and cashier contexts. A fresh room-service order: IDLY ×1 (₹57) + MINERAL WATER ×1 (₹23), sent and not accepted.
- **Steps:** the waiter cancels MINERAL WATER (dialog text `Cancel 1 × MINERAL WATER (1Lt)?`), then the cashier pays Cash Full.
- **Assertions:** the total becomes ₹57 + 5% GST (computed), and the cashier row and `FINAL PAY` show the same amount. Payment completes.
- **Edge cases considered:** cancelling the only kitchen line removes the card from the kitchen.

### Scenario 2.5 — The manager's complimentary limits are shown in the room-service Free flow
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** manager, waiter and cashier contexts. In teardown, **save the current Settings values and restore them** (the settings are shared).
- **Steps:**
  1. Manager → `Settings` → `Complimentary limits`. Read the current Per day (D) and Per month (M) values. Set Per day to a test value D′ (data file, e.g. D + 1) → `💾 Save settings`.
  2. Manager → `Overview`. Expected: `Complimentary` Today reads `₹a / ₹D′`.
  3. Waiter: a fresh room-service order (one low-value item, e.g. TEA ₹28), sent.
  4. Cashier: S8 → `🎁 Free`.
- **Assertions:**
  - Manager Overview shows the new daily limit D′ right after saving (capture any save toast during generation).
  - The cashier Free panel line reads `Today: ₹a → ₹a+x of ₹D′` and `This month: … of ₹M`, so the dialog uses the manager's values.
  - Teardown: restore D, and check that Settings shows D again.
- **Edge cases considered:** ⚠️ the limit spinbuttons have no accessible name. Locate them inside the `Complimentary limits` section by order (CSS needs approval) or ask dev for labels. Invalid values (0, negative, empty) weren't tried.

### Scenario 2.6 — Going over the daily complimentary limit on a room-service bill alerts the manager
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** manager, waiter and cashier contexts. Manager Settings: temporarily set Per day **below** today's total plus the bill value (e.g. today's total + 1), then restore it in teardown. A fresh room-service order (TEA ×1).
- **Steps:**
  1. Cashier: S8 → `🎁 Free` → reason + approver → `🎁 Make full bill ₹0 (100% Free)`.
  2. Manager: open `Alerts`.
- **Assertions:**
  - The payment isn't blocked: the order closes (the limits are soft, according to Settings).
  - Manager Alerts (live) has a new top entry `Daily complimentary limit exceeded` that names `Order #<n> · Room NNN`, `Entire bill made complimentary (₹x) by avr`, and `over by ₹<d>`, where `d` = today's total − D′.
  - The manager can acknowledge it, and it then shows `Acknowledged by Somanadh · <time>` (check the action's name during generation).
  - The Complimentary log `Today` has a row for the order.
- **Edge cases considered:** the monthly limit is handled the same way and isn't tested, to avoid touching monthly totals. `✉ e-mail off` means no email is sent.

### Group 3: Restaurant — Takeaway (ravi → vikram → avr)

### Scenario 3.1 — Takeaway with menu items and an Other item, accepted, paid by Cash
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** waiter, kitchen and cashier contexts.
- **Steps:**
  1. S3. Expected: heading `Takeaway`, and the menu prices are the **dine-in** prices (IDLY ₹50).
  2. S4 IDLY ×2 + TEA ×1, then S5 kitchen Other item ₹100 ×1, then S6.
  3. Kitchen S7. Cashier S8 → Cash Full.
- **Assertions:**
  - The waiter Takeaway list shows `button /TOKEN <t> /` with the status and amount.
  - The kitchen card reads `Order #<n> · Takeaway #<t> 🥡 TAKEAWAY · PACK`.
  - The cashier row `🥡 Takeaway #<t> #<n> ₹<total>` matches `calculateBill`. After payment the token leaves the waiter's open list.
- **Edge cases considered:** `Back` on an empty takeaway creates no token (observed).

### Scenario 3.2 — Takeaway without kitchen accept, paid by POS
- **Priority:** P1
- **Tags:** @regression
- **Steps:** S3 → IDLY ×1 → S6 → no accept → POS Full.
- **Assertions:** payment completes, and the token is no longer listed for the waiter or as active for the cashier.
- **Edge cases considered:** the KOT stays `New` in the kitchen (see 1.2: confirm the expected behaviour).

### Scenario 3.3 — Takeaway: cancel one item, then pay by Cash + POS
- **Priority:** P1
- **Tags:** @regression
- **Steps:** S3 → IDLY ×1 + PLAIN DOSA ×1 → S6 → the waiter cancels PLAIN DOSA → cashier `½` Cash + the rest by POS.
- **Assertions:** the cashier total leaves the cancelled line out, and the two payments add up to the reduced total.
- **Edge cases considered:** existing TOKEN 4 (#729) shows cancelled lines marked `CANCELLED` on the kitchen card.

### Scenario 3.4 — Takeaway full bill Free
- **Priority:** P2
- **Tags:** @regression
- **Steps:** S3 → TEA ×1 → S6 → the cashier uses `🎁 Free` with a reason and an approver.
- **Assertions:** the order closes. The manager `Complimentary log` Today gains a row with `Takeaway #<t>`.

### Group 4: Bar — Dine-in (knr → vikram → suresh)

### Scenario 4.1 — Bar dine-in with liquor, food and an Other item; liquor bypasses the kitchen
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** bar waiter, kitchen and bar cashier contexts. An `Available` Hall-1/Hall-2 table.
- **Steps:**
  1. S1 (seat dialog paragraph `Hall-1`) → `Start order`. Expected: bar categories (`Scotch Whisky`, `Deluxe Whisky`, `Brandy`, `Premium Whisky-60ml`, food such as `Chicken Snacks`, and `＋ Other item`).
  2. S4 Red Label ×1 (₹500, Scotch Whisky) + Chicken - 65 ×1 (₹300, Chicken Snacks).
  3. S5 Other item `QA ICE BUCKET`, `🟢 Veg`, `🍽️ Non-Kitchen Item`, ₹50.
  4. S6.
- **Assertions:**
  - Cart: Subtotal ₹850.00, CGST/SGST ₹21.25, Round off ₹0.50, Total ₹893.00 (seen on #736).
  - After the send: `KOT #<k>` holds **only** `1 × Chicken - 65`. `Non-kitchen items · Direct service` holds `Red Label` and `QA ICE BUCKET other`. The header has `➗ Split table`.
  - Kitchen card: `Order #<n> · Hall-1 · Table NN`, `👤 knr`, with only `1× Chicken - 65`.
  - The bar cashier lists the order (`🍽️ Hall-1 · Table NN #<n> ₹893 Sent to Kitchen 👤 knr`). The restaurant cashier `avr` does **not** list it (negative check, if an `avr` context is available).
- **Edge cases considered:** ⚠️ **Tax question for product:** liquor is charged CGST/SGST 2.5% like food (₹500 → ₹25 GST). Alcohol for human consumption normally falls outside GST (state VAT instead). Assert what you observe, but log the question. Don't build tax rules into `calculateBill` until it's confirmed.

### Scenario 4.2 — Bar dine-in, kitchen accepts, paid fully in Cash (no split)
- **Priority:** P0
- **Tags:** @critical @regression
- **Steps:** 4.1 setup → kitchen S7 → bar cashier S8 via `💳 FINAL PAY · ₹893.00` → Cash Full.
- **Assertions:** `Payment complete`. The order moves to `Closed today`, the bar table goes back to `Available`, and Manager Reports (Category `Bar`) `Cash` goes up by ₹893.

### Scenario 4.3 — Split Bill: Food Bill by POS, Alcohol Bill by Cash (kitchen not accepted)
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** a fresh 4.1 order with the KOT left `New`.
- **Steps:**
  1. Bar cashier: open the row and click `Split Bill`. Expected: `Pay Food Bill`, `Pay Alcohol Bill`, and the headings `Food Bill · Kitchen Items` (Chicken - 65 × 1 ₹300.00 … Total payable ₹315.00) and `Alcohol Bill · Non-Kitchen Items` (Red Label × 1 ₹500.00, QA ICE BUCKET × 1 ₹50.00 … Round off ₹0.50, Total payable ₹578.00).
  2. `Pay Food Bill` → `Continue` → dialog `Food Bill` (`1 KOT(s) · 1 items`) → POS Full → `Charge POS Machine ₹315.00`.
  3. `Pay Alcohol Bill` → `Continue` → dialog `Alcohol Bill` (`0 KOT(s) · 2 items`) → Cash Full → `Record cash ₹578.00`.
- **Assertions:**
  - Food + Alcohol = ₹893.00, the order total (₹315 + ₹578; each part is rounded on its own).
  - After the Food bill only: the order **stays active**, and the Alcohol bill is still payable (capture the paid/remaining indicator during generation).
  - After both: the order closes, and Reports (Bar) records ₹315 under `Online / POS` and ₹578 under `Cash`.
- **Edge cases considered:**
  - A **non-kitchen Other item lands in the Alcohol Bill** (observed). Ask product whether non-alcohol, non-kitchen items (e.g. water or soda) belong on the "Alcohol" bill.
  - Paying FINAL PAY for the whole order after one part has been paid — not tried.
  - If either part has no items (e.g. a liquor-only order), its Pay button should be disabled or hidden — not checked.

### Scenario 4.4 — Split Bill with a part-payment inside one part, and Free on the food part
- **Priority:** P1
- **Tags:** @regression
- **Steps:** a fresh 4.1 order → `Split Bill` → `Pay Alcohol Bill` → Cash `½` + POS the rest → `Pay Food Bill` → `🎁 Free` (reason + approver) → `🎁 Make full bill ₹0 (100% Free)`.
- **Assertions:** the Free panel text reads `🎁 Food Bill (₹315.00) will be set to ₹0`. The order closes. The manager Complimentary log gains a row (the existing alert wording suggests `Kitchen bill made complimentary … by Suresh Rao`). Reports show the alcohol payment split between Cash and POS.

### Scenario 4.5 — Bar dine-in: cancel a liquor item and a food item, then pay with a split bill
- **Priority:** P1
- **Tags:** @regression
- **Steps:** S1 → Red Label ×1 + Imperial Blue ×2 + Chicken - 65 ×1 → S6 → the bar waiter cancels Imperial Blue (non-kitchen dialog `Cancel 2 × Imperial Blue?`) → the bar cashier clicks `Split Bill` → pays both parts by Cash.
- **Assertions:** the Alcohol Bill leaves Imperial Blue out, and the totals match `calculateBill`. The cancelled row shows `Cancelled` and isn't included in either part.
- **Edge cases considered:** cancelling Chicken - 65 (the only kitchen line) would leave the Food Bill empty. Check how `Pay Food Bill` behaves then, in a separate P2 run.

### Group 5: Bar — Room service (knr → vikram → suresh)

### Scenario 5.1 — Bar room-service order with liquor + food, kitchen accepts, Split Bill payment
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** bar waiter, kitchen and bar cashier contexts. A room with `No open order` (rooms are shared with the restaurant line, so pick at runtime).
- **Steps:** S2 (guest name from the data file) → Red Label ×1 + Chicken - 65 ×1 + non-kitchen Other item → S6 → kitchen S7 → bar cashier `Split Bill` → Food by Cash, Alcohol by POS.
- **Assertions:**
  - The bar room-service banner reads `Room-service prices are menu price + 13.33%`, and the bar menu prices are marked up (read the expected values from the data file; e.g. Red Label 500 × 1.1333 → ₹567, **not observed — confirm**). Liquor categories may have their own % in Settings (`Scotch Whisky %`, `Brandy %`, …).
  - Kitchen card: `🛎 ROOM SERVICE · <guest>` with only food.
  - The parts add up to the order total, and the order closes after both are paid.
- **Edge cases considered:** a room can have restaurant and bar orders at the same time (`＋ New order for this room`). Each cashier only sees its own.

### Scenario 5.2 — Bar room-service without accept, full Cash (no split), with one item cancelled
- **Priority:** P1
- **Tags:** @regression
- **Steps:** S2 → Brandy item + food → S6 → cancel the food item (KOT `New`) → FINAL PAY Cash Full.
- **Assertions:** the total equals the brandy line plus tax. The kitchen card disappears or shows the item as cancelled. The order closes.

### Scenario 5.3 — Manager complimentary limit applied to a bar room-service Free
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** as in 2.5 (save and restore Settings).
- **Steps:** the manager sets the daily limit D′ → bar room-service order → `Split Bill` → `Pay Alcohol Bill` → `🎁 Free`.
- **Assertions:** the Free panel shows `of ₹D′`. After submitting while over the limit, the manager `Alerts` shows `Daily complimentary limit exceeded` naming `by Suresh Rao` and the order. The limit is **shared** with the restaurant cashier (`Today` includes avr's free bills).

### Group 6: Bar — Takeaway (knr → vikram → suresh)

### Scenario 6.1 — Bar takeaway with liquor + food, kitchen accepts, Split Bill (Cash + POS)
- **Priority:** P0
- **Tags:** @critical @regression
- **Steps:** S3 (bar waiter) → Premium Whisky-60ml item ×2 + Chicken - 65 ×1 + Other item → S6 → kitchen S7 → `Split Bill` → Food by POS, Alcohol by Cash.
- **Assertions:** the kitchen card reads `🥡 TAKEAWAY · PACK` with only food. The bar cashier row is `🥡 Takeaway #<t> #<n>`. Both parts are paid, and the token is closed.

### Scenario 6.2 — Bar takeaway without accept, full POS (no split)
- **Priority:** P1
- **Tags:** @regression
- **Steps:** S3 → liquor + food → S6 → FINAL PAY → POS Full.
- **Assertions:** the order closes, and Reports (Bar, Takeaway) `Online / POS` goes up by the total.

### Scenario 6.3 — Bar takeaway: cancel the liquor item, pay the remainder; POS decline path
- **Priority:** P2
- **Tags:** @regression
- **Steps:** S3 → Red Label + Chicken - 65 → S6 → cancel Red Label → FINAL PAY → POS with `Simulate a declined transaction (test)` → retry with Cash.
- **Assertions:** after the decline, the balance is unchanged. The Cash retry closes the order for the food-only total.

### Group 7: Cross-role and manager checks

### Scenario 7.1 — Opening the payment dialog marks the bill as requested (observed behaviour)
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** waiter and cashier contexts. A fresh sent order whose bill isn't requested.
- **Steps:** cashier → `💳 FINAL PAY` → `Continue` → close the `Final pay` dialog with `Close` and don't pay.
- **Assertions:** the cashier subtitle gains `· bill requested <time>`, and `Mark bill requested` is gone. The waiter (live) shows the `Bill requested — …` banner and `🧾 Re-request bill`.
- **Edge cases considered:** ⚠️ ask product whether this is intended. Abandoning the payment dialog leaves the order "bill requested", which may confuse the waiter. If product calls it a defect, mark this test as a known issue with a defect ID; don't skip it silently.

### Scenario 7.2 — Manager Overview and Reports reflect the paid bills by line and service
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** the manager context is open on `Overview` / `Reports` (Today) before the payments. Capture the baseline `Collected today`, `Total bills`, `Cash` and `Online / POS` per `Category type`.
- **Steps:** run one restaurant Dine-in Cash payment (1.1) and one bar takeaway POS payment (6.2) in the same test.
- **Assertions:** `Collected today` and `N bills` go up by the sum and by 2. `Category type: Restaurant` adds only the restaurant bill (Cash), and `Bar` adds only the bar bill (Online / POS). `Service type` filters split them correctly. `Bill wise` lists both order numbers.
- **Edge cases considered:** the account is shared, so compare differences, not absolute values. The Excel/PDF exports are out of scope.

## Not covered (and why)
- **Submitting payments during planning.** Per the planner rules, no `Record cash`, `Charge POS Machine` or `Make full bill ₹0` was clicked. The post-payment states (`Payment complete`, `Done`, `Closed today`, tables freed) come from the existing [FinalPayDialog.ts](../src/pages/FinalPayDialog.ts) contract and must be confirmed while generating. The POS decline message and the partial-payment receipt layout weren't seen.
- **Saving manager Settings.** `💾 Save settings` wasn't clicked (shared configuration). The save feedback and validation are unknown.
- **Unacknowledged alert action.** Every existing alert was already acknowledged, so the action's name wasn't seen.
- **Bar room-service marked-up prices.** The bar room-service menu wasn't opened. Confirm the exact prices.
- **Restaurant_2 users.** Not requested.
- **Split table (dine-in) and bill-request handshakes.** Already covered in `chefdesk-integrationscenarios.md`.
- **Per-item `🎁 Free` in the cashier items table.** It was seen on 2026-12-21, but on 2026-12-23 the action cell was empty for both a room-service order (avr) and a bar dine-in order (suresh). Check whether it was removed in favour of the whole-bill Free in the payment dialog before writing item-level complimentary tests.
- **Exploration leftovers:** Order **#735** (Room 101, restaurant, KOT #836 accepted, bill requested) and Order **#736** (Hall-1 · Table 01, bar, KOT #837 `New`, bill requested) are still open. The team needs to settle them, because the planner may not submit payments.
- **Known defect:** a fully cancelled order can't be settled (₹0, `FINAL PAY` disabled). Avoid it in setups.
