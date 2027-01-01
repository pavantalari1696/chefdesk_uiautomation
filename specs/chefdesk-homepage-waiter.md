# Test Plan: ChefDesk Waiter Home Page

**Target:** https://aptachefdesk.dev.nidhi.apcfss.in/waiter
**Seed:** tests/seed.spec.ts
**Date:** 2026-12-16

## Overview
After a waiter signs in, the app opens `/waiter`. The page has a set of service tabs (Dine-in, Room service, Takeaway). In the Dine-in tab there is a `Tables` section with one button per area (Main Hall, Terrace), three status cards (`Available · N`, `Order Sent · N`, `Billing / Closed · N`) and a colour-coded table tile for each table. This plan covers three things: every service tab can be opened, every area button can be opened, and each status card's count matches the number of tiles with that status. Different hotels can have different tabs and areas, so the scenarios must not hard-code their names or how many there are.

## Preconditions
- The dev environment `https://aptachefdesk.dev.nidhi.apcfss.in/` is reachable. `baseURL` in `playwright.config.ts` points at it.
- Each scenario starts with a fresh context and signs in as `waiter_user` (username `ammani`) from `tests/data/users.json`, using the captcha value `users.captcha` (`11111`). Use the existing `LoginPage` (`goto`, `doLogin`) and then assert the URL ends with `/waiter`.
- **The CAPTCHA field loads after the rest of the form.** In the first snapshot only Username, PIN and Sign in were present. `Captcha *` appeared shortly afterwards. `LoginPage.fillCaptcha` uses `locator.fill`, which waits for the field automatically, so no change is needed. Don't add an explicit wait.
- Assertions on the current state must not depend on live data (which tables are occupied, order counts). Tests compare values read from the page with each other, not with fixed numbers.
- **Hotel-specific data:** each hotel has its own tabs and areas. The scenarios work out what is present at runtime wherever the accessibility tree makes that possible (see 1.1). Area names can't be discovered this way (see 2.x), so the Generator should put them in a data file, e.g. `tests/data/waiter-layout.json`: `{ "<hotel>": { "tabs": [...], "areas": ["Main Hall", "Terrace"] } }`. That file doesn't exist yet. Confirm with the team before creating it.

### What was seen during exploration (Vizg Haritha Restro, waiter `ammani`)
| Element | Accessible role / name | Notes |
|---|---|---|
| Service tabs | `tablist` → `tab "🍽️ Dine-in 2"`, `tab "🛎️ Room service"`, `tab "🥡 Takeaway"` | `aria-selected` true/false. The Dine-in name includes a live count badge (`2`), so match names with a regex such as `/Dine-in/`. |
| Tab panel heading | Dine-in → `heading "Tables"` (h2). Room service → `heading "Room service"` (h2). Takeaway → `heading "Takeaway"` (h2) | Each tab shows its own h2 heading. |
| Area buttons | `button "Main Hall"`, `button "Terrace"` | **No `aria-pressed` or `aria-selected`.** The only sign of selection is a CSS class (`on`). Confirm the selected area through the tiles instead (see 2.1). |
| Status cards | Plain text `Available · 6`, `Order Sent · 1`, `Billing / Closed · 0` | No role. Use `getByText(/^Available · \d+$/)` and read the number from the text. The counts are **for the selected area**: Terrace showed `4 / 0 / 0`. |
| Table tiles | `button "Table 03, Available"`, `button "Table 02, Order Sent"`, `button "Table 01, Occupied"` | The accessible name is `Table <NN>, <Status>`. Each tile also shows its area name (e.g. `Main Hall`) and a status label. |
| Tile colours | Available → green gradient `rgb(34, 197, 94)` → `rgb(21, 128, 61)`. Order Sent → orange `rgb(251, 146, 60)` → `rgb(234, 88, 12)`. Occupied → red `rgb(239, 68, 68)` → `rgb(185, 28, 28)` | Colour of the dot on each status card: Available `rgb(22, 163, 74)`, Order Sent `rgb(234, 88, 12)` (same orange as the tile), Billing / Closed `rgb(100, 116, 139)` (grey). |

### ⚠️ Finding: "Occupied" tables don't match any status card
There are 8 tiles in Main Hall: 6 Available, 1 Order Sent and **1 Occupied (red)**. The status cards add up to 6 + 1 + 0 = **7**, so the Occupied tile isn't counted in any card. It may be a product bug, or Occupied may be intentionally not tracked. **Confirm with the product team.** Scenario 3.3 is written to expose the mismatch and should be held until the expected behaviour is confirmed.

## Scenarios

### Group 1: Service tabs

### Scenario 1.1 — Every service tab is enabled and opens its own panel
- **Priority:** P0
- **Tags:** @smoke @regression
- **Preconditions:** Signed in as `waiter_user` on `/waiter`.
- **Steps:**
  1. Read all tabs inside `getByRole('tablist')` (`getByRole('tab')`). Expected: at least 1 tab. Dine-in is selected by default.
  2. For each tab, in order: check that it is enabled. Expected: `toBeEnabled()`.
  3. Click the tab. Expected: the tab has `aria-selected="true"`, and every other tab has `aria-selected="false"`.
  4. Check the panel heading. Expected: an h2 heading is visible: `Tables` for Dine-in, otherwise the tab's text label without the emoji or count badge (`Room service`, `Takeaway`).
- **Assertions:**
  - Every discovered tab is enabled, and clicking it selects that tab only.
  - Each tab shows its own h2 heading.
- **Edge cases considered:**
  - Tab names can include a live count (`Dine-in 2`). Match the name with a regex or by its main label, never an exact string.
  - The emoji prefixes (🍽️ 🛎️ 🥡) are part of the accessible name. Don't hard-code them.
  - A hotel with no Room service (or other tabs) must still pass. Loop over the tabs that are actually there instead of a fixed list. If a hotel config (`waiter-layout.json`) gives an expected tab list, also assert the discovered set equals it.
  - For a tab with no matching heading mapping, it's enough to assert the panel changed (the previous tab's heading is hidden).

### Scenario 1.2 — Dine-in is the default tab after login
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Signed in as `waiter_user` on `/waiter`.
- **Steps:**
  1. Look at the tablist without clicking anything. Expected: the `Dine-in` tab is selected.
- **Assertions:**
  - The tab matching `/Dine-in/` has `aria-selected="true"`, and the `Tables` h2 heading is visible.
- **Edge cases considered:**
  - A hotel without Dine-in would have a different default. Skip this scenario with a reason in that case (`test.skip(condition, reason)`). Don't comment it out.

### Group 2: Table area buttons (Dine-in → Tables)

### Scenario 2.1 — Every area button is enabled and filters the tiles to that area
- **Priority:** P0
- **Tags:** @smoke @regression
- **Preconditions:** Signed in as `waiter_user`, Dine-in tab selected.
- **Steps:**
  1. Load the hotel's area names from `tests/data/waiter-layout.json` (e.g. `["Main Hall", "Terrace"]`). Expected: there are area buttons on the page.
  2. For each area: `getByRole('button', { name: <area>, exact: true })` is visible and enabled. Expected: `toBeEnabled()`.
  3. Click the area button. Expected: the tile grid reloads.
  4. Check the tiles. Expected: every `button` whose name matches `/^Table \d+, /` contains the area name as text (each tile shows e.g. `Terrace`), and there's at least one tile.
- **Assertions:**
  - Each area button is enabled.
  - After the click, **all** visible tiles belong to the selected area. This is the only reliable sign of selection, because the area buttons have no ARIA state.
- **Edge cases considered:**
  - Area buttons have no `aria-pressed`, so a CSS-class check would break the locator rules. Use the tile text instead. A follow-up could ask dev to add `aria-pressed` or a `data-test-id`.
  - Table numbers carry on across areas (Main Hall 01–08, Terrace 09–12). Don't assume each area starts at 01.
  - An area with zero tables: not seen. If one exists, check that an empty state appears instead of asserting there's at least one tile.
  - Match area names exactly (`exact: true`) so "Main Hall" doesn't also match a future "Main Hall 2".

### Scenario 2.2 — The area buttons on the page match the hotel configuration
- **Priority:** P2
- **Tags:** @regression
- **Preconditions:** Signed in as `waiter_user`, Dine-in tab selected.
- **Steps:**
  1. For each configured area name, the button is visible. Expected: visible.
  2. Read the area name from each tile across all areas (step through every area). Expected: every name is one of the configured areas.
- **Assertions:**
  - No tile shows an area that isn't in the configuration, which would reveal a new area the config doesn't know about.
- **Edge cases considered:**
  - This catches the config going out of date when a hotel adds a new area.

### Group 3: Status card counts compared with the table tiles

The same check applies to every area. The Generator should use a data-driven loop (`for (const area of areas) test(...)`) so every configured area gets its own test with a clear name.

Shared method for each status `S` in {`Available`, `Order Sent`, `Billing / Closed`}:
- The **card count** is the number read from the text `S · N` (`getByText(new RegExp('^' + escape(S) + ' · \\d+$'))`).
- The **tile count** is `getByRole('button', { name: new RegExp('^Table \\d+, ' + statusPattern + '$') }).count()`. `statusPattern` is `Available`, `Order Sent`, or `(Billing|Closed)` for the grey card (no tile with that status was seen, so the exact label is unconfirmed).
- Colour check for the tiles: `toHaveCSS('background-image', /rgb\(34, 197, 94\)/)` for green (Available), `/rgb\(251, 146, 60\)/` for orange (Order Sent), and grey (Billing / Closed: confirm the RGB values when such a tile exists, expected to be slate `rgb(100, 116, 139)`).

### Scenario 3.1 — The status counts match the tiles for each area
- **Priority:** P0
- **Tags:** @critical @regression
- **Preconditions:** Signed in as `waiter_user`, Dine-in tab selected.
- **Steps:**
  1. Click the area button (e.g. `Main Hall`). Expected: the tiles for that area appear (see 2.1).
  2. Read the three card counts. Expected: each is a whole number ≥ 0.
  3. Count the tiles for each status using the method above. Expected: counts read.
- **Assertions:**
  - `Available` card count == number of `Table NN, Available` tiles.
  - `Order Sent` card count == number of `Table NN, Order Sent` tiles.
  - `Billing / Closed` card count == number of `Billing`/`Closed` tiles.
- **Edge cases considered:**
  - The counts change while the test runs (other waiters, the kitchen). Read the card and tile counts close together, and retry the comparison with `expect.poll` or `expect(...).toPass()` instead of reading once.
  - Card counts are for the selected area, not the whole hotel (checked: Main Hall 6/1/0, Terrace 4/0/0).
  - The `My tables` filter (next to `All tables`) would change the tiles. Make sure `All tables` is in effect (the default), and don't click `My tables` in this scenario.

### Scenario 3.2 — Each tile's colour matches its status
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Signed in as `waiter_user`, Dine-in tab selected, area selected.
- **Steps:**
  1. For each tile with status `Available`: check its background. Expected: green gradient (`rgb(34, 197, 94)`).
  2. For each `Order Sent` tile. Expected: orange gradient (`rgb(251, 146, 60)`).
  3. For each `Billing`/`Closed` tile, if any. Expected: grey.
- **Assertions:**
  - The colour matches the status for every tile, so green tiles line up with the Available card, orange with Order Sent, and grey with Billing / Closed.
- **Edge cases considered:**
  - Colour checks are fragile when the theme changes. Keep the RGB values in one place (a constant in the page object or a data file). Accept the colours in either order if the gradient direction changes.
  - Occupied tiles are red (`rgb(239, 68, 68)`) and aren't counted in any card (see 3.3).

### Scenario 3.3 — Every table is counted in exactly one status card
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** Signed in as `waiter_user`, Dine-in tab selected, area selected. **Hold until product confirms how "Occupied" tables should be counted.**
- **Steps:**
  1. Count all tiles (`/^Table \d+, /`). Expected: count read.
  2. Add up the three card counts. Expected: sum read.
- **Assertions:**
  - The total number of tiles equals Available + Order Sent + Billing / Closed.
- **Edge cases considered:**
  - Observed on 2026-12-16: Main Hall had 8 tiles but the cards added up to 7, because `Table 01, Occupied` isn't counted. **This fails today.** If the gap is intentional, change this to: total tiles − Occupied tiles == the card sum. Don't skip it quietly.

## Not covered (and why)
- **Clicking table tiles or room tiles, and `＋ New takeaway`:** these start seating, order or takeaway flows that create real data on the shared dev environment. They belong in a separate plan.
- **`All tables` / `My tables` toggle:** not requested. Noted as a dependency in 3.1.
- **Room service floor buttons (`All Floors (10)`, `1st Floor (4)`, …):** this works like the area buttons but for rooms, and wasn't requested. It would be a good follow-up using the same approach as 2.1.
- **The Billing / Closed tile colour and label:** no table in that state existed during exploration, so the grey RGB value and the exact tile label (`Billing` or `Closed`) are unconfirmed.
- **Hotels other than Vizg Haritha Restro:** only `waiter_user` was available. The data-driven design supports other hotels once their credentials and layout data are added.
- **Console errors:** the app logged several console errors on `/waiter`. They don't affect the behaviour being tested and aren't asserted.
- **Sound announcement prompts (`Sound on`, `Tap anywhere to enable sound announcements`):** not part of the request.
