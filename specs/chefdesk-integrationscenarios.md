# Test Plan: ChefDesk Integration — Waiter ↔ Kitchen ↔ Cashier Order Lifecycle

**Target:** https://aptachefdesk.dev.nidhi.apcfss.in/ (`/waiter`, `/kitchen`, `/cashier`)
**Seed:** tests/seed.spec.ts
**Date:** 2026-12-21

## Overview
This plan covers how one dine-in order moves between three roles of **restaurant_1**, each in its own browser context. The waiter (`ravi`) sends an order with kitchen and non-kitchen items. The kitchen (`vikram`) sees and accepts the KOT, and the cashier (`avr`) sees the order with the same prices. The plan also covers the bill-request handshake in both directions: waiter → cashier and cashier → waiter. The whole flow was walked through on 2026-12-21. It created **Order #560 / KOT #623** on Main Hall · Table 03 (IDLY ×2 + MINERAL WATER) and **Order #562** on Main Hall · Table 04 (TEA + SOFT DRINK, no KOT). A second session the same day (12:42–12:50) covered the follow-ups in Groups 6–9 on those same orders: adding items after a bill request, cancelling items, complimentary (free) items, and splitting a table. It produced KOT #629 (added after the bill request, then cancelled) and Order #563 / KOT #630 (part B of the split, then cancelled).

## Preconditions
- The dev environment `https://aptachefdesk.dev.nidhi.apcfss.in/` is reachable, and `baseURL` points at it.
- **Users** come from `tests/data/users.json` → `restaurant_1` and are picked **by `role`**, never by array index:
  | Role in this plan | `role` value | username |
  |---|---|---|
  | waiter_user | `waiter` | `ravi` |
  | kitchen_user | `kitchen` | `vikram` |
  | cashier_user | `cashier` | `avr` |
- ⚠️ **Captcha / data-shape gap (confirm before generating):** `users.json` has **no `captcha` key**, and its shape is now `{ restaurant_1: [{username, role, password}], … }`. Existing specs still read `users.waiter_user` and `users.captcha`, which no longer exist. During exploration the dev captcha bypass **`11111`** worked for all three users. Confirm with the team where to store it, for example a top-level `"captcha": "11111"` in `users.json`. Don't hard-code it in specs.
- **Login:** use the existing `LoginPage.goto()` + `doLogin(username, password, captcha)`. After login the user lands on `/waiter`, `/kitchen` or `/cashier` depending on role. Assert the URL.
  - ⚠️ **Seen twice on 2026-12-21:** on a freshly loaded login page, filling all three fields and clicking `Sign in` straight away showed the "empty field" errors (`Enter your username (3–50 letters or digits)`, `Enter your password`, `Type the characters shown in the picture`), even though the fields held the values. A second `Sign in` click succeeded. The fix belongs in `LoginPage` (for example, wait for `img 'Captcha'` to be visible before filling). Don't retry inside the tests. Raise it with dev.
- **Multi-role setup:** every scenario needs **2–3 isolated browser contexts** in the same test, one per role, created with `browser.newContext()`. Each context has its own `LoginPage`. A shared fixture (for example `roleContexts`) is recommended, so **confirm before adding it to `src/fixtures/pagefixtures.ts`**. Close every context in teardown.
- **Real-time sync:** all three screens update through WebSocket with **no reload** ("Live orders update automatically — no refresh needed."). Assertions in another role's context must use web-first auto-waiting (`expect(locator).toHaveText(...)`). Use no reloads and no fixed waits.
- **Available table:** pick it at runtime with `getByRole('button', { name: /^Table \d+, Available$/ }).first()`. Never hard-code a table, because other users (e.g. `knr`, the bar waiter) work in the same environment at the same time. If no table is available, `test.skip(true, 'No available table')`.
- **Test data:** add a new data file, e.g. `tests/data/integration-order.json` (**confirm before creating**). It holds the dishes used, their category, unit price, qty and whether they're kitchen items:
  | Dish | Category button | Unit price | Qty | Kitchen item? |
  |---|---|---|---|---|
  | IDLY | Breakfast | ₹50 | 2 | **Yes** (goes on KOT) |
  | MINERAL WATER (1Lt) | Refrigerator (Cold Drinks) | ₹20 | 1 | **No** (Direct service) |
  Expected totals: Subtotal **₹120.00**, CGST 2.5% **₹3.00**, SGST 2.5% **₹3.00**, Round off *(hidden, 0)*, Total **₹126.00**. Compute them with the existing [bill-calculator.ts](../src/utils/bill-calculator.ts) `calculateBill`, not inline.
  Extra entries used by Groups 6–9: **VADA** (Breakfast, ₹70, kitchen), **UTTAPPAM** (Breakfast, ₹60, kitchen), **TEA** (Hot Pot (Hot Beverages), ₹25, non-kitchen) and **SOFT DRINK PET BOTTLE (600ML)** (Refrigerator (Cold Drinks), ₹40, non-kitchen). Also store a cancel reason, using a clearly test-only value such as `QA automation`.
- **Kitchen vs non-kitchen (observed):** items in **Refrigerator (Cold Drinks)** *and* **Hot Pot (Hot Beverages)** (TEA, SOFT DRINK, MINERAL WATER) are non-kitchen. The API flag is `kitchenRequired: false`. These items skip the KOT and show under **"Non-kitchen items · Direct service"**. Food categories (e.g. Breakfast → IDLY) are kitchen items.
- **Data cost / cleanup:** each scenario uses up one table, and it stays occupied until the bill is paid. This plan **does not** click `💳 FINAL PAY` (a payment action, out of scope for the planner). The Generator should ask the team whether settling in `afterEach` is allowed. Otherwise Main Hall (8 tables) runs out after a few runs. Splitting (Group 9) occupies an extra part on the same table, and an order whose items are all cancelled **can't be settled at all** (see 7.5).

### Reusable setup step — "Sent mixed order" (used by every scenario)
To keep scenarios independent, each one creates its own order with this step. Put it in a page-object or helper method, not in the test body:
1. Waiter context: log in as `waiter`. Click the first `Available` table tile and note `NN` and the area. Click `Start order` (keep the default of 2 guests).
2. Click the category `Breakfast`, then `+ Add` on the **IDLY** card. In the cart (`getByRole('complementary')`), click `Increase IDLY` once to make qty 2.
3. Click the category `Refrigerator (Cold Drinks)`, then `+ Add` on the **MINERAL WATER (1Lt)** card.
4. Click `🔥 SEND TO KITCHEN`, then read the order number from the cart header (`Order #<n>`) and the KOT number from the toast or KOT block.
5. Return `{ tableNumber, area, orderNo, kotNo }`.

### UI map from exploration (accessible roles and names)
| Screen | Element | Locator hint | Notes |
|---|---|---|---|
| Login | Fields | `getByRole('textbox', { name: 'Username' })`, `getByLabel('Password')`, `getByRole('textbox', { name: 'Captcha *' })`, `button 'Sign in'` | Same form for every role. The role tiles (Waiter/Kitchen/Cashier/Manager) are only decoration, and the URL after login depends on the user's role. |
| Waiter | Table tile | `getByRole('button', { name: 'Table NN, <Status>' })` | Statuses seen: `Available`, `Order Sent` (KOT not yet accepted), `Billing` (bill requested). The tile text includes `Order #<n> · Ravi Kumar`, the amount and the elapsed time. |
| Waiter | Menu `+ Add` | Not unique. Scope it to the dish card (`main` card filtered `hasText: <DISH>`) | Same as in `chefdesk-functionalScenarios_waiter.md`. |
| Waiter | Send | `getByRole('button', { name: /SEND TO KITCHEN/ })` | Disabled when the cart is empty. |
| Waiter | KOT toast | text `KOT #<n> sent to kitchen` | Shown only when the order has ≥1 kitchen item. |
| Waiter | Sent-order header | `getByRole('complementary').getByRole('heading', { level: 2 })` = `<Area> · Table NN`; sibling text `Order #<n>`; `button '➗ Split table'` | |
| Waiter | KOT block | text `KOT #<n>` + status badge (`New` → `Accepted`) + elapsed + `button '🖨 Reprint KOT'` | Line `2 × IDLY`, badge `Sent` → `Accepted`, line total `₹100.00`. `Cancel item` is shown **only while the line is `Sent`** and disappears once it's `Accepted`. |
| Waiter | Non-kitchen block | text `Non-kitchen items` + `Direct service` | Line `1 × MINERAL WATER (1Lt)`, badge `Sent`, `₹20.00`. It stays `Sent` after the kitchen accepts. |
| Waiter | Totals | text rows `Subtotal`, `CGST 2.5%`, `SGST 2.5%`, `Round off` (only shown when it isn't 0), `Total` | |
| Waiter | Footer actions | `button '➕ ADD MORE ITEMS'`, `button '🧾 Request bill'`, `button 'Tables'` | After a bill request: `button '🧾 Re-request bill'` (enabled; replaced the old disabled `🧾 Bill requested`, 2026-12-23). |
| Waiter | Request-bill dialog | `getByRole('dialog', { name: 'Please confirm' })` | Paragraph `Request the bill for <Area> · Table NN? The cashier will be notified.` Buttons `Cancel`, `Request bill` (exact), `Close`. |
| Waiter | After request | toast `Cashier notified`; banner text `Bill requested — adding items will reopen the order for the kitchen.` | The banner also appears when the **cashier** marks the bill as requested. |
| Kitchen | Counter | text `<N>` + `New KOTs` | |
| Kitchen | Columns | `getByRole('heading', { level: 3, name: /New orders/ })` and `/Accepted/` (the name includes the count, e.g. `🆕 New orders 5`, `✅ Accepted 1`) | The columns have no landmark/region role. Ask dev for `data-test-id` on columns and cards. |
| Kitchen | KOT card | card filtered `hasText: 'Order #<n> · <Area> · Table NN'` | Card text: `KOT #623`, `Order #560 · Main Hall · Table 03`, `👤 Ravi Kumar · 12:18 pm · 2 guests`, elapsed `0m`, item lines `2×` `IDLY`. **No prices on the KDS.** |
| Kitchen | Accept | card → `getByRole('button', { name: '✔ ACCEPT ORDER' })` | After the click the card moves to the Accepted column, and its button becomes `button 'Accepted'` **[disabled]**. |
| Cashier | Tabs/filters | `button 'Active orders · N'`, `button 'Closed today · N'`, `button '🍽️ Dine-in · N'`, `button 'All'`, `button 'Bill requested · N'` | The counts are part of the accessible names, so use a regex. |
| Cashier | Search | `getByRole('textbox', { name: /Search table, room, floor, token, guest, order #/ })` | Can be used to isolate an order by `#<n>`. |
| Cashier | Order list row | `getByRole('button', { name: new RegExp(\`<Area> · Table NN #<n> \`) })` | Name format: `🍽️ Main Hall · Table 03 #560 ₹126 Sent to Kitchen 👤 Ravi Kumar · 3 items · just now`. The status changes `Sent to Kitchen` → `Accepted` → `Bill Requested`. An order with **only non-kitchen items has no status text** until the bill is requested. |
| Cashier | Detail header | `getByRole('heading', { level: 2, name: '<Area> · Table NN · Order #<n>' })` | Subtitle `🍽️ Dine-in · Waiter Ravi Kumar · 2 guests · opened <date time>`. After a bill request it gains `· bill requested <time>`. |
| Cashier | Detail actions | `button 'Mark bill requested'`, `button /FINAL PAY · ₹<total>/` | `Mark bill requested` is **removed** once the bill is requested by either side. It has no confirm dialog. |
| Cashier | Items table | `getByRole('table')` with columns `Item`, `Status`, `Qty`, `Rate`, `Amount` | Row for `IDLY`: `Sent`/`Accepted`, `2`, `₹50.00`, `₹100.00`. Row for `MINERAL WATER (1Lt)`: `Sent`, `1`, `₹20.00`, `₹20.00`. The last column is empty: the per-item `🎁 Free` / `Undo free` actions were removed (2026-12-23). |
| Cashier | Totals | text rows `Subtotal`, `Taxable value`, `CGST @ 2.5%`, `SGST @ 2.5%`, `Total payable`, `Balance due` | **Labels differ from the waiter's** (`CGST @ 2.5%` vs `CGST 2.5%`, `Total payable` vs `Total`). |
| Cashier | Notification | toast `🧾 Table NN requested the bill.` + chime + spoken announcement | It comes from the WebSocket `announce` event (`kind: "bill"`), which is broadcast to **all** roles. |

### UI map additions for Groups 6–9 (seen 2026-12-21, second session)
| Screen | Element | Locator hint | Notes |
|---|---|---|---|
| Waiter | Add more | `getByRole('button', { name: '➕ ADD MORE ITEMS' })` | Shows the menu again plus an empty `New items · not sent yet` cart **above** the KOT blocks already sent. The `Bill requested — …` banner stays until the new items are sent. |
| Waiter | Additional KOT | text `KOT #<k> · additional` + badge `New` | Toast: `KOT #<k> sent to kitchen (additional items)`. The kitchen card shows `ADDITIONAL ORDER · KOT 2 of order`. |
| Waiter | Cancel dialog | `getByRole('dialog', { name: 'Please confirm' })` | For a kitchen item: `Cancel 1 × <DISH>? The kitchen has not accepted it yet.` For a non-kitchen item: `Cancel 1 × <DISH>?` Fields: `textbox 'Reason (optional)'` and buttons `Cancel` (dismiss), `Cancel item` (confirm) and `Close`. **Two buttons are named `Cancel item`** (the line button and the dialog button), so always scope to the dialog. |
| Waiter | After cancel | toast `Item cancelled`; line badge `Cancelled`; the KOT badge becomes `Cancelled` when every line is cancelled, and `🖨 Reprint KOT` disappears | The cancelled line still shows its amount, but it's left out of the totals. |
| Waiter | Split button | `getByRole('button', { name: '➗ Split table' })` (header of a sent order) | |
| Waiter | Split dialog | `getByRole('dialog', { name: 'Split Table NN — seat another party' })` | Text: `The new party gets its own order and its own bill. … the current order becomes part A, the new one part B.` It has the guest stepper (`Decrease guests`/`Increase guests`, default `1` since 2026-12-23; it was `2`) and the buttons `Cancel` and `Split & start order`. |
| Waiter | Split order header | heading `<Area> · Table NN-?` before the first send, `<Area> · Table NN-B` after it | It opens with an empty cart and the menu, just like a new order. |
| Waiter | Split tile | `getByRole('group'/generic, { name: 'Table NN, split into 2 parts' })` containing `button 'Table NN part A, <Status>'`, `button 'Table NN part B, <Status>'`, `button '＋ Seat another party'` | Part text: `#<order> · <g> guests · Ravi Kumar` and the amount. Locate the parts by their button names, which is more reliable than the group's role. |
| Cashier | Split orders | rows `… Table NN-A #<a> …` and `… Table NN-B #<b> …`; detail heading `<Area> · Table NN-A · Order #<a>` | Each part has its own `FINAL PAY`. |

## Scenarios

### Group 1: Waiter places a mixed order and the KOT is generated

### Scenario 1.1 — Send a kitchen + non-kitchen order and get a KOT
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** Waiter context logged in as `ravi` on `/waiter`. At least one `Available` table.
- **Steps:**
  1. Click the first `Available` tile (`NN`), then `Start order`. Expected: the cart header shows `<Area> · Table NN` and `Order #` with no number yet, and `🔥 SEND TO KITCHEN` is disabled.
  2. `Breakfast` → `+ Add` on IDLY, then `Increase IDLY` in the cart. Expected: the IDLY line has qty `2` and line total `₹100.00`.
  3. `Refrigerator (Cold Drinks)` → `+ Add` on MINERAL WATER (1Lt). Expected: the line has qty `1` and `₹20.00`. Subtotal `₹120.00`, CGST `₹3.00`, SGST `₹3.00`, Total `₹126.00`, and the `Round off` row is hidden.
  4. Click `🔥 SEND TO KITCHEN`. Expected: toast `KOT #<k> sent to kitchen`, and the header shows `Order #<n>`.
- **Assertions:**
  - The toast matches `/^KOT #\d+ sent to kitchen$/`. Capture `<k>` and the `KOT #<k>` block is visible with status `New`.
  - The KOT block contains `2 × IDLY` with `₹100.00`. The `Non-kitchen items` / `Direct service` block contains `1 × MINERAL WATER (1Lt)` with `₹20.00`, and **MINERAL WATER is not inside the KOT block**.
  - After sending, the totals are the same as before sending: `₹120.00` / `₹3.00` / `₹3.00` / `₹126.00`, matching `calculateBill` output for the data file.
  - The footer shows `➕ ADD MORE ITEMS`, an enabled `🧾 Request bill`, and `Tables`.
- **Edge cases considered:**
  - An order with **only** non-kitchen items (seen: Order #562, TEA + SOFT DRINK) creates **no KOT** and no `KOT #… sent to kitchen` toast. Covered in 1.2.
  - The KOT print can fail in dev (`printStatus: "failed"`, `Printer error: Connect timed out` in the WS payload). Don't assert anything about printing.
  - Prices come from the menu card. Assert against the data file, not by reading the card at runtime.

### Scenario 1.2 — An order with only non-kitchen items creates no KOT
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Waiter context logged in. At least one `Available` table.
- **Steps:**
  1. Seat a table and click `Start order`. Add TEA (₹25, `Hot Pot (Hot Beverages)`) and SOFT DRINK PET BOTTLE (600ML) (₹40, `Refrigerator (Cold Drinks)`).
  2. Click `🔥 SEND TO KITCHEN`.
- **Assertions:**
  - The sent view shows **only** the `Non-kitchen items · Direct service` block (both lines `Sent`) and **no `KOT #` block**.
  - Totals: Subtotal `₹65.00`, CGST `₹1.63`, SGST `₹1.63`, Round off `₹-0.26`, Total `₹68.00`.
- **Edge cases considered:** The kitchen shouldn't get a card for this order. Assert that no card in the kitchen context contains `Order #<n>` if you add a kitchen context.

### Group 2: Kitchen receives the order in "New orders"

### Scenario 2.1 — The KOT shows in the kitchen's New orders with kitchen items only
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Kitchen context logged in as `vikram` on `/kitchen` **before** the order is sent, so you can check the live push. Then the waiter context runs the "Sent mixed order" setup and captures `orderNo`, `kotNo`, `NN` and `area`.
- **Steps:**
  1. Note the `New orders` count (`N`) from the heading `🆕 New orders N`.
  2. The waiter sends the order.
  3. In the kitchen, find the card containing `Order #<n> · <Area> · Table NN`.
- **Assertions:**
  - The card appears **without a reload** in the `New orders` column, and the heading count becomes `N + 1`.
  - The card shows `KOT #<k>` (the same number as the waiter's toast), `Order #<n> · <Area> · Table NN`, and `👤 Ravi Kumar` plus `2 guests`.
  - The card lists `2×` `IDLY` and does **not** list `MINERAL WATER (1Lt)`.
  - The card has an enabled `✔ ACCEPT ORDER` button and a `🖨 Reprint KOT` button.
- **Edge cases considered:**
  - The KDS doesn't show prices (checked), so there's no price check on this screen.
  - Other open KOTs exist (e.g. #619–#622 from earlier runs). Always scope to the card by order number, never `.first()`/`.nth()`.
  - Additional KOTs on the same order show `ADDITIONAL ORDER · KOT 2 of order`. Out of scope here.

### Group 3: Cashier sees the order in Active orders with the same prices

### Scenario 3.1 — The order is in Active orders with matching lines and totals
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Cashier context logged in as `avr` on `/cashier`. The waiter context has run the "Sent mixed order" setup.
- **Steps:**
  1. Note `Active orders · N` and `🍽️ Dine-in · N`.
  2. In the list, find the row named `/<Area> · Table NN #<n> ₹126 Sent to Kitchen/`.
  3. Click the row.
- **Assertions:**
  - The row appears live. Its accessible name contains `₹126`, `Sent to Kitchen`, `Ravi Kumar` and `3 items` (2 IDLY + 1 water).
  - The detail heading is `<Area> · Table NN · Order #<n>`, and the subtitle contains `Waiter Ravi Kumar · 2 guests`.
  - The items table row for `IDLY` shows Status `Sent`, Qty `2`, Rate `₹50.00`, Amount `₹100.00`. The row for `MINERAL WATER (1Lt)` shows Status `Sent`, Qty `1`, Rate `₹20.00`, Amount `₹20.00`.
  - Totals: `Subtotal ₹120.00`, `Taxable value ₹120.00`, `CGST @ 2.5% ₹3.00`, `SGST @ 2.5% ₹3.00`, `Total payable ₹126.00`, `Balance due ₹126.00`. **They're the same values as the waiter's cart** (compare against the same `calculateBill` result).
  - `Mark bill requested` and `💳 FINAL PAY · ₹126.00` are visible.
- **Edge cases considered:**
  - The cashier's labels differ from the waiter's (`CGST @ 2.5%`, `Total payable`). Map the label per screen in the page object.
  - The list amount is shown in whole rupees (`₹126`), but the detail uses 2 decimals (`₹126.00`). Use `formatWholeRupees` / `formatRupees` from [currency.ts](../src/utils/currency.ts).
  - The list order isn't stable, because rows are re-sorted by status. Locate the row by name, not position.

### Group 4: Kitchen accepts and the status reaches the waiter and cashier

### Scenario 4.1 — Kitchen accepts the KOT and the card moves to Accepted
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Kitchen context logged in. A fresh order was sent by the waiter context ("Sent mixed order" setup).
- **Steps:**
  1. Note the counts in `🆕 New orders N` and `✅ Accepted M`.
  2. On the card for `Order #<n>`, click `✔ ACCEPT ORDER`.
- **Assertions:**
  - The card for `Order #<n>` is no longer under New orders, and the New orders count is `N − 1`.
  - The card is under the Accepted column (count `M + 1`), and its button is `Accepted` and **disabled**.
- **Edge cases considered:** You can't accept twice (the button is disabled). Don't assert any kitchen toast, because none was seen on accept.

### Scenario 4.2 — Accepted status reaches the cashier live
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter, kitchen and cashier contexts are logged in. The cashier has the order's detail open. The order is sent.
- **Steps:**
  1. In the cashier, confirm the row shows `Sent to Kitchen` and the IDLY row status is `Sent`.
  2. In the kitchen, click `✔ ACCEPT ORDER` on the order's card.
- **Assertions (cashier, no reload):**
  - The list row's name changes to contain `Accepted` (e.g. `… #<n> ₹126 Accepted 👤 Ravi Kumar …`).
  - The items table shows the IDLY row with Status `Accepted`, and the MINERAL WATER row **stays `Sent`**, because non-kitchen items aren't accepted by the kitchen.
  - The totals don't change (`₹126.00`).
- **Edge cases considered:** The detail has a 3-step indicator (`Sent to Kitchen` / `Accepted` / `Bill Requested`), but the current step isn't exposed in the accessibility tree. Don't assert on it, and ask dev for `aria-current`.

### Scenario 4.3 — Accepted status reaches the waiter's sent-order page live
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** The waiter context is still on the sent-order page of the order. The kitchen context is logged in.
- **Steps:**
  1. In the waiter, confirm the `KOT #<k>` badge is `New`, the IDLY line badge is `Sent` with a `Cancel item` button.
  2. In the kitchen, accept the KOT.
- **Assertions (waiter, no reload):**
  - The `KOT #<k>` badge changes to `Accepted`.
  - The `2 × IDLY` line badge is `Accepted`, and **its `Cancel item` button is gone**.
  - The `1 × MINERAL WATER (1Lt)` line still shows `Sent` with `Cancel item`.
  - The totals stay `₹120.00` / `₹3.00` / `₹3.00` / `₹126.00`.
- **Edge cases considered:**
  - The waiter's table tile status after accept wasn't observed (before accept it was `Order Sent`, and after a bill request `Billing`). Check this during generation before asserting it.

### Group 5: Bill request between waiter and cashier

### Scenario 5.1 — Waiter requests the bill and the cashier is notified
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter and cashier contexts logged in. A sent order exists (kitchen accept is optional; it was accepted when observed). The cashier note `Bill requested · N`.
- **Steps:**
  1. Waiter: on the sent-order page, click `🧾 Request bill`. Expected: dialog `Please confirm` with `Request the bill for <Area> · Table NN? The cashier will be notified.`
  2. Click `Request bill` (exact name) in the dialog.
- **Assertions:**
  - Waiter: toast `Cashier notified`. Banner `Bill requested — adding items will reopen the order for the kitchen.` The footer button becomes `🧾 Re-request bill` (enabled), and `🧾 Request bill` is gone.
  - Cashier (live): toast `🧾 Table NN requested the bill.`, and the filter shows `Bill requested · N + 1`.
  - Cashier: the order row's name contains `Bill Requested`. After clicking `Bill requested`, the filtered list contains the row.
  - Cashier detail: the subtitle contains `· bill requested`, and `Mark bill requested` is **no longer shown**. `💳 FINAL PAY · ₹126.00` is still there.
  - Waiter: after clicking `Tables`, the tile is `Table NN, Billing`.
- **Edge cases considered:**
  - Cancel / ✕ in the dialog must leave the order unchanged (`🧾 Request bill` still enabled, cashier count the same). That could be a P2 negative scenario.
  - The cashier toast disappears after a few seconds. Assert it right after the waiter confirms, using the default timeout. If that's flaky, use the persistent list/count assertions as the main check.
  - The `announce` event goes to every role, including the kitchen. Don't assert anything about that in the kitchen.

### Scenario 5.2 — Cashier marks the bill as requested and the waiter's page updates
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter and cashier contexts logged in. A **fresh** sent order whose bill isn't requested yet. The waiter stays on that order's sent-order page, with `🧾 Request bill` enabled.
- **Steps:**
  1. Cashier: click the order row (by `<Area> · Table NN #<n>`) and check the detail shows `Mark bill requested`.
  2. Click `Mark bill requested`. No confirm dialog appears.
- **Assertions:**
  - Cashier: toast `🧾 Table NN requested the bill.`, and `Bill requested · N + 1`. The row's name contains `Bill Requested`, the subtitle gains `· bill requested <time>`, and `Mark bill requested` disappears.
  - Waiter (live, **no reload**): the banner `Bill requested — adding items will reopen the order for the kitchen.` appears, and the footer button becomes `🧾 Re-request bill`.
  - Waiter: the item lines and totals don't change.
- **Edge cases considered:**
  - Seen on Order #562 (non-kitchen-only order) on 2026-12-21. The behaviour should be the same for a mixed order, so the Generator should use the standard "Sent mixed order" setup.
  - The waiter does **not** get the `Cashier notified` toast in this direction. Only assert the banner and button.

### Group 6: Add more items after a bill request (reopens the order)

### Scenario 6.1 — Adding items after a bill request reopens the order on the waiter side
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter and cashier contexts logged in. Fresh "Sent mixed order" (Total ₹126.00), with the KOT accepted in the kitchen context, then `🧾 Request bill` confirmed by the waiter. The waiter stays on the sent-order page, which shows `Bill requested — adding items will reopen the order for the kitchen.` and `🧾 Re-request bill`.
- **Steps:**
  1. Click `➕ ADD MORE ITEMS`. Expected: the menu is shown, the cart shows the empty state `Add dishes from the menu`, the banner is **still** shown, and `🔥 SEND TO KITCHEN` is disabled.
  2. `Breakfast` → `+ Add` on **VADA** (₹70). Expected: `New items · not sent yet` with `VADA ₹70.00`. The running totals include **both** the sent and the new lines: Subtotal `₹190.00`, CGST/SGST `₹4.75`, Round off `₹0.50`, Total `₹200.00`.
  3. Click `🔥 SEND TO KITCHEN`.
- **Assertions:**
  - Toast `KOT #<k2> sent to kitchen (additional items)`, where `<k2>` isn't the first KOT's number.
  - A new block `KOT #<k2> · additional` with badge `New` contains `1 × VADA`, `Sent` and `₹70.00`. The original `KOT #<k1>` stays `Accepted`.
  - The `Bill requested — …` banner is **gone**, and the footer shows an **enabled** `🧾 Request bill` again.
  - The totals stay at ₹190.00 / ₹4.75 / ₹4.75 / ₹0.50 / ₹200.00, computed with `calculateBill`.
- **Edge cases considered:**
  - Clicking `Back` after `ADD MORE ITEMS` without adding anything should leave the bill request in place. **Not observed**, so check it before asserting.
  - On the waiter's table grid, the tile changed from `Billing` back to `Order Sent` once the order was reopened. Use that as a secondary check.

### Scenario 6.2 — The reopened order reaches the cashier and the kitchen
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Same as 6.1, plus the cashier has the order's detail open (row status `Bill Requested`, no `Mark bill requested` button). A kitchen context is logged in.
- **Steps:**
  1. Note the cashier's `Bill requested · N`.
  2. The waiter adds VADA and sends it (steps 1–3 of 6.1).
- **Assertions (live, no reload):**
  - Cashier list row: `… #<n> ₹200 Accepted … 4 items` (the status **drops back** from `Bill Requested`), and the filter shows `Bill requested · N − 1`.
  - Cashier detail: `Mark bill requested` is shown **again**, and `💳 FINAL PAY · ₹200.00`. A new row `VADA | Sent | 1 | ₹70.00 | ₹70.00` appears, and the totals are ₹190.00 / ₹190.00 / ₹4.75 / ₹4.75 / ₹200.00.
  - Kitchen: a new card in `New orders` for `KOT #<k2>`, `Order #<n> · <Area> · Table NN`, with `1×` `VADA` and an `ADDITIONAL ORDER · KOT 2 of order` tag.
- **Edge cases considered:**
  - ⚠️ **Defect found:** after the order reopened, the cashier subtitle **still** showed `· bill requested 12:20 pm`. Don't assert that the subtitle text is gone; check the row status, the count and the `Mark bill requested` button instead, and report it to dev.
  - The cashier list status reads `Accepted` even though the new KOT is `New`. The list shows the order's overall status, not the newest KOT's.

### Group 7: Cancel item

### Scenario 7.1 — Waiter cancels a kitchen item the kitchen hasn't accepted yet, and all roles update
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter, kitchen and cashier contexts logged in. A fresh sent order with **one** KOT still `New` that holds at least one kitchen line. Use the "Sent mixed order" setup **without** accepting it. The cashier has the order's detail open, and the kitchen shows the card in `New orders` (count `N`).
- **Steps:**
  1. Waiter: on the IDLY line inside `KOT #<k>`, click `Cancel item`. Expected: dialog `Please confirm` with `Cancel 2 × IDLY? The kitchen has not accepted it yet.` and `Reason (optional)`.
  2. Type a reason from the data file in `Reason (optional)`, then click the dialog's `Cancel item`.
- **Assertions:**
  - Waiter: toast `Item cancelled`. The IDLY line's badge reads `Cancelled` and it has no `Cancel item` button. The KOT badge is `Cancelled` and its `🖨 Reprint KOT` button is gone (this is the KOT's only kitchen line). The totals leave IDLY out: Subtotal `₹20.00`, CGST/SGST `₹0.50`, Total `₹21.00`.
  - Kitchen (live): the `KOT #<k>` card is **removed** from `New orders`, the count becomes `N − 1`, and the card is **not** in `Accepted` either. No toast or announcement appears.
  - Cashier (live): the IDLY row shows Status `Cancelled`. The row still shows `₹100.00` in Amount, but the totals are ₹20.00 / ₹0.50 / ₹0.50 / ₹21.00. The list row is `₹21 … 1 items`.
- **Edge cases considered:**
  - Seen on 2026-12-21: VADA was cancelled on additional KOT #629, and the total went from ₹200.00 back to ₹126.00.
  - Two buttons are named `Cancel item`, so scope the confirm click to the dialog.

### Scenario 7.2 — Dismissing the cancel dialog keeps the item
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Waiter context with a fresh sent order containing a `Sent` kitchen line.
- **Steps:**
  1. Click `Cancel item` on the line. Expected: the `Please confirm` dialog opens.
  2. Click the dialog's `Cancel` button (exact name). Repeat with `Close` (✕).
- **Assertions:**
  - The dialog closes, the line still reads `Sent` with its `Cancel item` button, the KOT badge is still `New`, and the totals haven't changed.
- **Edge cases considered:** Pressing Escape wasn't tried.

### Scenario 7.3 — An item the kitchen has accepted can't be cancelled by the waiter
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Waiter and kitchen contexts. A fresh "Sent mixed order" whose KOT the kitchen has accepted.
- **Steps:**
  1. In the waiter context, look at the accepted kitchen line.
- **Assertions:**
  - The `2 × IDLY` line shows `Accepted` and has **no** `Cancel item` button anywhere in the KOT block.
  - The non-kitchen `MINERAL WATER (1Lt)` line still has `Cancel item`.
- **Edge cases considered:** Whether a manager or the kitchen can void accepted items wasn't explored.

### Scenario 7.4 — Cancelling a non-kitchen item after a bill request resets the bill request
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Waiter and cashier contexts. A fresh order with **only non-kitchen items** (TEA ₹25 + SOFT DRINK PET BOTTLE (600ML) ₹40, Total ₹68.00), sent and then bill-requested by the waiter.
- **Steps:**
  1. Waiter: click `Cancel item` on `1 × TEA`. Expected: the dialog text is exactly `Cancel 1 × TEA?`, **without** the kitchen sentence.
  2. Confirm with the dialog's `Cancel item`.
- **Assertions:**
  - Toast `Item cancelled`. TEA shows `Cancelled`. The totals are Subtotal `₹40.00`, CGST/SGST `₹1.00`, Total `₹42.00`, and the `Round off` row disappears.
  - The banner `Bill requested — …` **disappears** and the footer goes back to `🧾 Request bill`: cancelling an item clears the bill request (changed 2026-12-23, confirmed intended by the team; it used to keep the bill requested).
  - Cashier (live): the row shows `₹42` without `Bill Requested`, the `Bill requested` filter count drops by 1, the detail subtitle loses `· bill requested`, `Mark bill requested` is back, `FINAL PAY · ₹42.00`, and the TEA row is `Cancelled`.
- **Edge cases considered:** Seen 2026-12-21 on Order #562 (₹68 → ₹42); re-checked 2026-12-23 on Order #891.

### Scenario 7.5 — Cancelling every item leaves an empty ₹0 order (defect check)
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Waiter and cashier contexts. A fresh order with a **single** kitchen line, still `New` (e.g. 1 × UTTAPPAM ₹60).
- **Steps:**
  1. Waiter: cancel the only line.
- **Observed (2026-12-21, Order #563):**
  - Waiter: the KOT and its line are `Cancelled`, every total is `₹0.00`, and the tile still reads `… part B, Order Sent ₹0`.
  - Cashier: the order **stays in Active orders** as `#563 ₹0 · 0 items` with no status, and `💳 FINAL PAY · ₹0.00` is **disabled**. Nobody can close the order, so the table/part stays occupied.
- **Assertions:** Hold until product decides the expected behaviour (auto-close, free the table, or let the cashier close a ₹0 order). Until then, record it as a known defect. Don't write a test that confirms the broken behaviour, and don't skip it silently. Track it with the defect ID.
- **Edge cases considered:** It's the same whether or not the order came from a split. Seen on split part B.

### Group 8: Complimentary items — removed

The cashier's per-item `🎁 Free` and `Undo free` actions were removed from the app (2026-12-23), so Scenarios 8.1–8.3 were dropped. Full-bill `🎁 Free` in `FINAL PAY` is covered by `tests/general/restaurante2e.spec.ts`.

### Group 9: Split table

### Scenario 9.1 — Splitting a table seats a second party with its own order and KOT
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Waiter, kitchen and cashier contexts. A fresh "Sent mixed order" on table `NN` (this becomes part A).
- **Steps:**
  1. Waiter: on the sent-order page, click `➗ Split table`. Expected: dialog `Split Table NN — seat another party`, showing the area, the part A / part B explanation, and the guest count `1`.
  2. Click `Increase guests` once (count `2`), then `Split & start order`. Expected: a new order screen with heading `<Area> · Table NN-?`, an empty cart, and `🔥 SEND TO KITCHEN` disabled.
  3. Add **UTTAPPAM** (₹60, Breakfast) and click `🔥 SEND TO KITCHEN`.
- **Assertions:**
  - The waiter heading becomes `<Area> · Table NN-B`. It shows `Order #<b>` (different from part A's `#<a>`), a `KOT #<kb>` block `New` with `1 × UTTAPPAM ₹60.00`, and totals Subtotal `₹60.00`, CGST/SGST `₹1.50`, Total `₹63.00`.
  - Kitchen (live): a card `KOT #<kb>` · `Order #<b> · <Area> · Table NN-B` · `2 guests` with `1×` `UTTAPPAM`. The existing card for part A now reads `Table NN-A`.
  - Cashier (live): **two** rows, `… Table NN-A #<a> ₹126 …` and `… Table NN-B #<b> ₹63 Sent to Kitchen … 1 items`, and `Active orders` goes up by 1. Each part has its own `FINAL PAY` (₹126.00 and ₹63.00).
- **Edge cases considered:**
  - ⚠️ **Flakiness risk seen:** for about 1–5 s after the first send on part B, the waiter cart showed UTTAPPAM **both** under `New items · not sent yet` and inside the KOT, with totals of `₹120.00 / ₹126.00`. It then settled to ₹60.00 / ₹63.00. Use auto-waiting assertions on the final values, never a one-off read, and report it to dev as a UI defect.
  - The split dialog's `Cancel` should leave the table unsplit. Not tried.

### Scenario 9.2 — The split table shows both parts on the waiter's table grid
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Same as 9.1 after part B is sent.
- **Steps:**
  1. Waiter: click `Tables`.
- **Assertions:**
  - The old single tile is replaced by a group named `Table NN, split into 2 parts`, containing:
    - `button 'Table NN part A, Order Sent'` with text `#<a> · 2 guests · Ravi Kumar` and `₹126`
    - `button 'Table NN part B, Order Sent'` with text `#<b> · 2 guests · Ravi Kumar` and `₹63`
    - `button '＋ Seat another party'`
  - Clicking `Table NN part B, …` opens `<Area> · Table NN-B` / `Order #<b>`.
- **Edge cases considered:**
  - The part tiles show `Order Sent` even when the kitchen has accepted part A, while the cashier shows `Accepted`. The two screens use different status words, so don't compare them across roles.
  - Whether `＋ Seat another party` makes a part C wasn't tried.

## Not covered (and why)
- **`💳 FINAL PAY`, payments and invoice printing.** These are payment-submission actions, so the planner didn't click them. They need a separate plan and agreement on cleanup. This also means the stuck ₹0 order from 7.5 can't be cleared.
- **Cancelling an item the kitchen has already accepted** (manager or kitchen void). The waiter has no button for it (7.3), and other roles weren't explored.
- **`＋ Seat another party` (part C), and merging or closing split parts.** Not explored.
- **Leaving `ADD MORE ITEMS` with `Back` and nothing added, while the bill is requested.** Not observed.
- **Kitchen "start/ready/served" stages.** Only `ACCEPT ORDER` was shown on the KDS. Later stages weren't seen.
- **Bar roles (`knr`, `suresh`) and restaurant_2.** Not requested.
- **Sound and spoken announcements** (chime and TTS "Table NN requested the bill."). They can only be checked in the console logs, which isn't a meaningful UI assertion.
- **Captcha validation.** It's bypassed with `11111` in dev. It's covered by the login specs, not here.
- **Branding mismatch (finding):** the page title is `Haritha Restro`, but the banner after login shows `BharamPark Restro`. Raise it with product. Not asserted here.
