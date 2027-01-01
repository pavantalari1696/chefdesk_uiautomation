# Test Plan: ChefDesk Waiter — Dine-in Ordering Flow

**Target:** https://aptachefdesk.dev.nidhi.apcfss.in/waiter
**Seed:** tests/seed.spec.ts
**Date:** 2026-12-17

## Overview
This plan covers the dine-in ordering flow for a waiter. The waiter opens an available table, sets the guest count, starts an order, adds dishes from every menu category, changes quantities from the menu and from the cart, adds special instructions, removes items, checks the bill calculation, and sends the order to the kitchen. The whole flow was walked through on 2026-12-17 as `ammani` (Vizg Haritha Restro), which created Order #489 / KOT #506 on Main Hall · Table 08.

## Preconditions
- The dev environment `https://aptachefdesk.dev.nidhi.apcfss.in/` is reachable. `baseURL` in `playwright.config.ts` points at it.
- Every scenario starts with a fresh context and signs in as `waiter_user` (username `ammani`, PIN `1111`) from `tests/data/users.json`, using `users.captcha` (`11111`). Use the existing `LoginPage.goto()` + `doLogin()`, then assert the URL ends with `/waiter`. The `Captcha *` field loads after the rest of the form. `fill()` waits for it automatically, so don't add an explicit wait.
- **At least one `Available` table is needed.** Select it at runtime with `getByRole('button', { name: /^Table \d+, Available$/ }).first()`. Never hard-code a table number, because other users share the dev environment and table states change while tests run (between two snapshots, Main Hall went from 6 Available to 4 without any action from us).
- **Data cost:** each scenario that reaches **Start order** and adds items uses up a table until a cashier settles it. Only Scenario 8.x sends a KOT. All the other scenarios can end by removing every item and clicking **Back** ← (seen 2026-12-17: Start order → Back with an empty cart puts the table back to `Available`). Do this cleanup in `afterEach` so the pool of free tables isn't used up. If there are no `Available` tiles, skip with `test.skip(true, 'No available table')`. Don't let the test fail for that reason.
- **Menu data:** dish names and prices change per hotel and over time. Put the sample dish for each category in a new data file `tests/data/waiter-menu.json` (see the table below). That file doesn't exist yet, so **confirm with the team before creating it**.
- The scenarios work best with new page objects: `SeatTableDialog` (or methods on `HomePage`) and `OrderPage` (the menu plus the cart). These don't exist yet, so confirm before creating them.

### UI map from exploration (accessible roles and names)
| Area | Element | Locator hint | Notes |
|---|---|---|---|
| Tables | Available tile | `getByRole('button', { name: /^Table \d+, Available$/ })` | The tile text is `TABLE / 07 / Available / Main Hall / Tap to seat`. |
| Seat dialog | Dialog | `getByRole('dialog', { name: /^Seat Table \d+$/ })` | h3 `Seat Table 08`. The paragraph shows the area (`Main Hall`) and the label `How many guests?`. |
| Seat dialog | Guest stepper | `getByRole('button', { name: 'Decrease guests' })` / `'Increase guests'` | The count is plain text between the buttons (no role). The default is **2**. |
| Seat dialog | Actions | `button 'Start order'`, `button 'Cancel'`, `button 'Close'` (✕) | |
| Order header | Heading | `getByRole('complementary').getByRole('heading', { level: 2 })` → `Main Hall · Table 08` | Subtitle `Order #(syncing…) · 2 guests · ammani · just now`. After sending it becomes `Order #489 · 2 guests · …`. |
| Menu | Search | `getByRole('textbox', { name: /Search dishes/ })` | Out of scope. |
| Menu | Category buttons | `getByRole('button', { name: <category>, exact: true })` | `All`, then the 14 categories (table below), then `＋ Other item`. **No `aria-pressed`.** Check the filter by looking at the dish cards instead. |
| Menu | Dish card | `page.locator('main section')` scopes the menu. The dish image is `getByRole('img', { name: <DISH>, exact: true })` | The card shows a Veg/Non-veg marker (`generic "Veg"`/`"Non-veg"`), the name, the price `₹80`, and **`+ Add`**. |
| Menu | `+ Add` | **The name isn't unique** (`+ Add` on every card) | Scope to the dish card: filter the menu card container `hasText` = dish name, then `getByRole('button', { name: '+ Add' })`. A `data-test-id` on the cards would make this more robust, so ask dev. |
| Menu | After add | `getByRole('button', { name: 'Decrease <DISH>' })`, `'Increase <DISH>'` | The `+ Add` button is replaced by a stepper, and the badge `N in cart` appears on the card. |
| Cart | Region | `getByRole('complementary')` | Heading `New items · not sent yet` + badge `Unsaved`. Empty state: h4 `Add dishes from the menu` + `Tap “+ Add” on any dish.` |
| Cart | Line | text `<DISH>`, `button 'Decrease <DISH>'`, qty text, `button 'Increase <DISH>'`, `button '+ Special instructions'`, `button 'Remove'`, line total `₹150.00` | The steppers have the same names as the menu ones, so **always scope** to `main section` (menu) or `complementary` (cart). |
| Cart | Note box | `getByRole('textbox', { name: 'e.g. less spicy, no onion' })` | Its accessible name comes only from the placeholder. `maxlength=200`. Once filled, the line's button changes to `✎ Edit note`. |
| Cart | Totals | text rows `Subtotal`, `CGST 2.5%`, `SGST 2.5%`, `Round off` (**only shown when it isn't 0**), `Total` | Values are shown as `₹2,210.00` (thousands separator). A negative round off is shown as `₹-0.26`. |
| Cart | Send | `getByRole('button', { name: /SEND TO KITCHEN/ })` | **Disabled** when the cart is empty. |
| After send | Toast | text `KOT #<n> sent to kitchen` | The KOT block `KOT #506 · New · just now` lists `3 × IDLY` and the note `“less spicy”`. The buttons become `➕ ADD MORE ITEMS`, `🧾 Request bill`, `Tables`, and `➗ Split table` appears in the header. The menu is hidden. |

### Menu categories and the sample dish used per category (observed 2026-12-17)
| # | Category | Dishes | Sample dish (first card) | Price | Veg |
|---|---|---|---|---|---|
| 1 | Breakfast | — | IDLY | ₹50 | Veg |
| 2 | Soups | 12 | CREAM OF TOMATO SOUP | ₹80 | Veg |
| 3 | Veg Starters | 15 | ONION PAKODA | ₹120 | Veg |
| 4 | Non-Veg Starters | 20 | SCHEZWAN CHICKEN | ₹250 | Non-veg |
| 5 | Tandoori | 4 | TANDOORI HALF | ₹350 | Non-veg |
| 6 | Indian Section (Veg) | 19 | CORN CAPSICUM MASALA | ₹180 | Veg |
| 7 | Indian Section (Non-Veg) | 16 | CHICKEN CURRY (BL) | ₹275 | Non-veg |
| 8 | Indian Bread | 5 | PULKA(2) | ₹40 | Veg |
| 9 | Rice & Noodles | 24 | VEG FRIED RICE | ₹150 | Veg |
| 10 | Thali | 1 | VEG THALI | ₹200 | Veg |
| 11 | Salad Platter | 8 | GREEN SALAD | ₹70 | Veg |
| 12 | Special Items | 2 | BAMBOO CHICKEN (PLATE) | ₹300 | Non-veg |
| 13 | Hot Pot (Hot Beverages) | 6 | TEA | ₹25 | Veg |
| 14 | Refrigerator (Cold Drinks) | 4 | MINERAL WATER (1Lt) | ₹20 | Veg |

Adding all 14 once gives a subtotal of **₹2,210.00**.

### Calculation rule (worked out from observed values)
```
subtotal = Σ (unit price × qty)
cgst     = roundHalfUp(subtotal × 0.025, 2)
sgst     = roundHalfUp(subtotal × 0.025, 2)
gross    = subtotal + cgst + sgst
total    = Math.round(gross)            // nearest whole rupee, .50 rounds up
roundOff = total − gross                // row hidden when 0
```
Observed values (all consistent with the rule):
| Subtotal | CGST | SGST | Round off | Total |
|---|---|---|---|---|
| ₹50.00 | ₹1.25 | ₹1.25 | ₹0.50 | ₹53.00 |
| ₹100.00 | ₹2.50 | ₹2.50 | *(hidden)* | ₹105.00 |
| ₹150.00 | ₹3.75 | ₹3.75 | ₹0.50 | ₹158.00 |
| ₹2,210.00 | ₹55.25 | ₹55.25 | ₹0.50 | ₹2,321.00 |
| ₹2,185.00 | ₹54.63 | ₹54.63 | ₹-0.26 | ₹2,294.00 |
| ₹2,165.00 | ₹54.13 | ₹54.13 | ₹-0.26 | ₹2,273.00 |
| ₹2,095.00 | ₹52.38 | ₹52.38 | ₹0.24 | ₹2,200.00 |

> Note: each GST line is rounded separately (54.625 → 54.63), so the round off can be −0.26 / +0.24 rather than −0.25 / +0.25. The expected values must follow the same per-line rounding. Use integer paise (`Math.round(x * 100)`) in the helper to avoid floating-point drift. Keep the calculation in a pure helper under `src/utils/` (e.g. `bill-calculator.ts`, which needs confirmation before it's created), not in the test.

## Scenarios

### Group 1: Seat a table and start an order

### Scenario 1.1 — Seat an available table with a changed guest count and start an order
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** Signed in on `/waiter`, Dine-in tab, at least one `Available` tile.
- **Steps:**
  1. Note the first `Available` tile's table number (`NN`) and area, then click it. Expected: dialog `Seat Table NN` is visible, with the area paragraph and `How many guests?`.
  2. Read the guest count. Expected: `2`.
  3. Click `Increase guests` twice. Expected: the count shows `4`.
  4. Click `Decrease guests` once. Expected: the count shows `3`.
  5. Click `Start order`. Expected: the dialog closes and the order screen opens.
- **Assertions:**
  - The cart header heading is `<Area> · Table NN`.
  - The subtitle contains `3 guests` and `ammani`.
  - The cart shows the empty state `Add dishes from the menu`, and `SEND TO KITCHEN` is **disabled**.
  - The menu shows the category buttons and at least one `+ Add`.
- **Edge cases considered:**
  - The subtitle shows `Order #(syncing…)` until the first KOT. Don't assert an order number here.
  - Cleanup: click `Back` ← with an empty cart. The table goes back to `Available`.

### Scenario 1.2 — The guest count can't go below 1
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** The Seat dialog is open for an available table.
- **Steps:**
  1. Click `Decrease guests` once. Expected: `1`.
  2. Click `Decrease guests` again. Expected: still `1`.
- **Assertions:**
  - The count never goes below `1`. (`Decrease guests` stays **enabled** at 1, and clicking it does nothing. Don't assert `toBeDisabled()`.)
- **Edge cases considered:**
  - ⚠️ **Finding: no upper limit.** Clicking `Increase guests` 40 times was accepted (count `41`), and the tiles don't show table capacity. Confirm with product whether there should be a maximum or capacity check. Hold any upper-limit assertion until that's confirmed.

### Scenario 1.3 — Cancel or close the Seat dialog leaves the table available
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** The Seat dialog is open for table `NN`.
- **Steps:**
  1. Change the guest count, then click `Cancel`. Expected: the dialog closes.
  2. Open the same tile again, then click `Close` (✕). Expected: the dialog closes.
- **Assertions:**
  - Tile `Table NN, Available` is still present, and no order screen opened.
  - When reopened, the dialog shows the default guest count again (`2`). *(Not checked during exploration. Confirm on the first run.)*
- **Edge cases considered:** pressing Escape to close (not checked).

### Group 2: Add dishes from every menu category

### Scenario 2.1 — Add one dish from each category
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** An order has been started on an available table (steps 1.1).
- **Steps:**
  1. For each category in `waiter-menu.json`: click the category button (exact name). Expected: the menu shows only that category's cards. The sample dish image is visible, and `IDLY` isn't visible unless the category is Breakfast.
  2. Click `+ Add` on the sample dish card. Expected: the card now shows `Decrease <DISH>` / `1` / `Increase <DISH>` and the badge `1 in cart`.
- **Assertions:**
  - After the loop the cart has 14 lines, one per sample dish.
  - Clicking `All` shows a `1 in cart` badge on 14 cards.
  - `SEND TO KITCHEN` is enabled.
- **Edge cases considered:**
  - The category buttons have no selected state, so check the filtering through the cards.
  - Veg/Non-veg markers: check that `Non-veg` appears for the Non-Veg categories (optional, softer check).
  - `＋ Other item` (custom item) is excluded. See "Not covered".
  - Use `test.step` for each category so the report shows which category failed.

### Group 3: The cart matches the menu

### Scenario 3.1 — The cart line has the same name and price as the menu card
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** An order has been started and the cart is empty.
- **Steps:**
  1. In a category, read the sample dish's name and price from its menu card (e.g. `ONION PAKODA`, `₹120`). Expected: values read.
  2. Click `+ Add` on that card. Expected: a cart line appears.
- **Assertions:**
  - The cart (`complementary`) contains the exact dish name.
  - That line's total is the menu price formatted to two decimals (`₹120` → `₹120.00`), and the line qty is `1`.
  - The cart Subtotal equals that price.
  - The `Unsaved` badge and `New items · not sent yet` are visible.
- **Edge cases considered:**
  - Prices ≥ 1,000 use a thousands separator (`₹2,210.00`). The parser must remove `₹` and `,`.
  - Names with brackets or special characters (`CHICKEN CURRY (BL)`, `PULKA(2)`, `MINERAL WATER (1Lt)`) must be matched with `exact: true` or an escaped regex.
  - Data-driven over all 14 sample dishes, reusing Scenario 2.1's cart: each line's name and price match its menu card.

### Group 4: Change quantity

### Scenario 4.1 — Increase quantity from the menu card
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** The dish `IDLY` (Breakfast) is in the cart with qty 1.
- **Steps:**
  1. Click `Increase IDLY` inside `main section`. Expected: the menu qty shows `2` and the badge shows `2 in cart`.
- **Assertions:**
  - The cart line qty is `2` and the line total is `₹100.00` (2 × ₹50).
  - The Subtotal updates to `₹100.00`.

### Scenario 4.2 — Increase quantity from the cart
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** `IDLY` is in the cart with qty 2.
- **Steps:**
  1. Click `Increase IDLY` inside `complementary`. Expected: the cart qty shows `3`.
- **Assertions:**
  - The line total is `₹150.00`, and the **menu card** stepper shows `3` with the badge `3 in cart` (two-way sync).
  - Totals: Subtotal `₹150.00`, CGST `₹3.75`, SGST `₹3.75`, Round off `₹0.50`, Total `₹158.00`.
- **Edge cases considered:**
  - The menu and cart steppers have the **same accessible name**, so an unscoped locator causes a strict-mode violation.
  - Decreasing from either side above 1 should mirror the same sync (4.1/4.2 run in reverse).
  - Upper limit on quantity: not checked.

### Group 5: Special instructions

### Scenario 5.1 — Add a note to one cart line
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** `IDLY` is in the cart.
- **Steps:**
  1. On the IDLY line, click `+ Special instructions`. Expected: a textbox `e.g. less spicy, no onion` appears under that line.
  2. Fill in `less spicy`. Expected: the value is kept.
  3. Switch the menu category (e.g. click `Soups`). Expected: the cart still shows the note.
- **Assertions:**
  - The textbox value is `less spicy`, and that line's button now reads `✎ Edit note`.
- **Edge cases considered:**
  - `maxlength=200`: typing 201 characters should keep 200.
  - Empty or whitespace-only notes (not checked: does the button go back to `+ Special instructions`?).
  - The note text should come from `tests/data/` (e.g. `waiter-menu.json` → `notes`), not inline.

### Scenario 5.2 — Each dish keeps its own note
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** `IDLY` and `CREAM OF TOMATO SOUP` are in the cart.
- **Steps:**
  1. Add the note `less spicy` to IDLY. Expected: saved.
  2. Add the note `no cream` to CREAM OF TOMATO SOUP. Expected: saved.
- **Assertions:**
  - Each note box sits inside its own dish line and keeps its own value (IDLY → `less spicy`, SOUP → `no cream`). Neither overwrites the other.
  - Lines without a note still show `+ Special instructions`.
- **Edge cases considered:**
  - The note boxes have the same accessible name (placeholder-only). Scope each one to its cart line by filtering on the dish name. Asking dev for an `aria-label` that includes the dish name, or a `data-test-id`, would help.
  - The notes reaching the KOT is checked in 8.1.

### Group 6: Remove items

### Scenario 6.1 — Remove an item with the cart `Remove` button
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** Several dishes are in the cart, including `TEA` (qty 1). Read the Subtotal before removing.
- **Steps:**
  1. Click `Remove` on the TEA line. Expected: the line disappears right away, with no confirmation dialog.
- **Assertions:**
  - The cart no longer contains `TEA`.
  - The Subtotal drops by ₹25.00 (observed: ₹2,210.00 → ₹2,185.00), and the GST, Round off and Total are recalculated (₹2,294.00).
  - In `Hot Pot (Hot Beverages)`, the TEA card shows `+ Add` again with no `in cart` badge.
- **Edge cases considered:** `Remove` on a line with qty > 1 removes the whole line, not one unit (expected, but not checked).

### Scenario 6.2 — Remove an item by decreasing it to 0 from the menu
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** `MINERAL WATER (1Lt)` is in the cart with qty 1.
- **Steps:**
  1. Open `Refrigerator (Cold Drinks)` and click `Decrease MINERAL WATER (1Lt)` inside the menu. Expected: the card goes back to `+ Add`.
- **Assertions:**
  - The cart no longer contains `MINERAL WATER (1Lt)`, and the Subtotal drops by ₹20.00.

### Scenario 6.3 — Remove an item by decreasing it to 0 from the cart
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** `GREEN SALAD` is in the cart with qty 1.
- **Steps:**
  1. Click `Decrease GREEN SALAD` inside `complementary`. Expected: the line disappears.
- **Assertions:**
  - The cart no longer contains `GREEN SALAD`. The menu card (Salad Platter) shows `+ Add`. The Subtotal drops by ₹70.00.

### Scenario 6.4 — Removing the last item restores the empty cart
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Exactly one dish is in the cart.
- **Steps:**
  1. Remove it (with `Remove`). Expected: the cart is empty.
- **Assertions:**
  - `Add dishes from the menu` is visible, Subtotal/CGST/SGST/Total are `₹0.00`, the `Round off` row is hidden, and `SEND TO KITCHEN` is **disabled**.

### Group 7: Bill calculation

### Scenario 7.1 — The totals match the calculation rule for a multi-item cart
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** An order has been started on an available table.
- **Steps:**
  1. Add the 14 sample dishes (one per category), and raise IDLY to qty 3. Expected: the cart lines are shown.
  2. Read every cart line total, plus Subtotal, CGST 2.5%, SGST 2.5%, Round off (if shown) and Total.
- **Assertions:**
  - Subtotal = Σ line totals, and every line total = unit price × qty.
  - CGST = SGST = roundHalfUp(Subtotal × 2.5%, 2).
  - Total = Math.round(Subtotal + CGST + SGST), and is a whole rupee (`.00`).
  - Round off = Total − (Subtotal + CGST + SGST), within ±0.005. The row is hidden when that value is 0.
- **Edge cases considered:**
  - Parse `₹-0.26` (minus sign after ₹) and `₹2,210.00` (comma) correctly.
  - Compare in paise (integers) to avoid floating-point errors.

### Scenario 7.2 — Rounding boundary cases (data-driven)
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** An order has been started and the cart is empty.
- **Steps:** For each row, build the cart and read the totals:
  1. IDLY × 1 (₹50) → expected: CGST/SGST ₹1.25, Round off **+₹0.50**, Total ₹53.00 (.50 rounds up).
  2. IDLY × 2 (₹100) → expected: CGST/SGST ₹2.50, **Round off row hidden**, Total ₹105.00.
  3. Subtotal ₹2,185 (14 sample dishes minus TEA, IDLY × 3) → expected: CGST/SGST ₹54.63 (half-up from 54.625), Round off **₹-0.26**, Total ₹2,294.00.
  4. Subtotal ₹2,095 → expected: CGST/SGST ₹52.38, Round off **₹0.24**, Total ₹2,200.00.
- **Assertions:**
  - The displayed values equal the expected values exactly. Keep the expected values in `tests/data/` and also cross-check them with the helper.
- **Edge cases considered:**
  - If product says the tax should be rounded once on the 5% total instead of on each line (54.625 + 54.625 = 109.25 → round off −0.25), case 3 will show it. ⚠️ **Confirm the intended GST rounding with product/finance.**
  - The tax rate is part of the label (`CGST 2.5%`). Read the rate from the label so a rate change doesn't break the arithmetic.

### Group 8: Send to kitchen

### Scenario 8.1 — Send the order to the kitchen
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** An order has been started on an available table `NN`, with at least two dishes in the cart (one with qty > 1 and the note `less spicy`, one with a different note).
- **Steps:**
  1. Note the cart lines, notes and Total. Expected: `SEND TO KITCHEN` is enabled.
  2. Click `🔥 SEND TO KITCHEN`. Expected: the toast `KOT #<n> sent to kitchen` appears.
  3. Look at the order panel. Expected: a `KOT #<n>` block with the status `New`.
  4. Click `Tables`. Expected: the tables grid is shown.
- **Assertions:**
  - The toast's KOT number equals the KOT block number.
  - The KOT lists each dish as `<qty> × <DISH>` (e.g. `3 × IDLY`) with its line total, and each note in quotes (`“less spicy”`).
  - The header subtitle now shows a real order number (`Order #\d+`), not `(syncing…)`.
  - The totals match the pre-send Total. The menu is hidden, and `➕ ADD MORE ITEMS`, `🧾 Request bill` and `➗ Split table` are visible. `Unsaved` is gone.
  - On the tables grid, tile `Table NN, Order Sent` shows `Order #<same> · ammani` and the Total amount, rounded to whole rupees (`₹2,200`).
- **Edge cases considered:**
  - This creates a real order and leaves the table in `Order Sent` until a cashier settles it. Run it sparingly (only tagged @smoke/@critical), and document the cleanup with the cashier/kitchen users (out of scope here).
  - Double-clicking Send could create two KOTs. Not checked. Consider asserting exactly one `KOT #` block.
  - The Dine-in tab badge count increases (2 → 4 was seen, but other users also affected it), so don't assert an exact number.

### Scenario 8.2 — Send to Kitchen is disabled with an empty cart
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** An order has been started and the cart is empty.
- **Steps:**
  1. Look at the send button. Expected: it's disabled.
  2. Add one dish, then remove it. Expected: disabled again.
- **Assertions:**
  - `SEND TO KITCHEN` is `toBeDisabled()` when the cart is empty and `toBeEnabled()` when it has at least one line.

## Not covered (and why)
- **`＋ Other item` (custom/open item)** and the **`Search dishes…`** box: not requested. Good follow-up candidates.
- **`➕ ADD MORE ITEMS` (second KOT), `🧾 Request bill`, `➗ Split table`, `My tables`:** these are later steps in the order lifecycle and not part of this request.
- **Kitchen and cashier views of the KOT** (`kitchen_user`, `cashier_user`): would need cross-role tests. Settling the table would also give a cleanup path for 8.1.
- **Room service and Takeaway ordering:** these may share the menu/cart UI, but weren't explored.
- **Guest count upper limit:** there's no cap today (41 accepted). Held until product confirms (see 1.2).
- **Leaving with unsaved items (Back with a non-empty cart):** not checked. Only Back with an empty cart was checked (the table goes back to `Available`).
- **Console errors:** the app logged about 18 console errors during the flow. They didn't affect behaviour and aren't asserted.
- **Visual/CSS checks** (the Veg/Non-veg dot colours, tile colours): covered for tiles in `chefdesk-homepage-waiter.md`. Not repeated here.
