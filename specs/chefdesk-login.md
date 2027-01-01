# Test Plan: ChefDesk Login

**Target:** https://aptachefdesk.dev.nidhi.apcfss.in/
**Seed:** tests/seed.spec.ts
**Date:** 2026-12-16

## Overview
The Haritha Restro (ChefDesk) login page authenticates staff with a Username, a numeric PIN and a CAPTCHA, then routes each user to the screen for their role (`/waiter`, `/kitchen`, `/cashier`). This plan covers successful login for the waiter, kitchen and cashier roles, client-side validation for empty username and empty PIN, and the server-side rejection of invalid credentials.

## Preconditions
- The dev environment `https://aptachefdesk.dev.nidhi.apcfss.in/` is reachable (the auth API is `https://housingapi.dev.nidhi.apcfss.in/chefDeskModule/auth/login`).
- Credentials are loaded from `tests/data/users.json`:
  - `waiter_user` → username `ammani`
  - `kitchen_user` → username `sravanthi`
  - `cashier_user` → username `ashok`
- The dev CAPTCHA always accepts `11111`.
- Each scenario starts with a fresh browser context (no session or "Keep me signed in" state) on the login page.
- Login page elements (accessible names seen during exploration):
  - Textbox `Username` (placeholder "e.g. ravi")
  - Textbox `PIN` (placeholder "••••")
  - Textbox `Captcha *` (placeholder "Enter CAPTCHA"), img `Captcha`, button `Reload captcha`
  - Checkbox `Keep me signed in on this device`
  - Button `Sign in`
  - Role tiles: buttons `Waiter`, `Kitchen`, `Cashier`, `Manager`. **You do not need to pick a role tile to log in.** The server picks the landing route from the user's role.

## Scenarios

### Group 1: Successful login by role

### Scenario 1.1 — Waiter logs in successfully
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Fill `Username` with `waiter_user.username` from users.json. Expected: the field shows the value.
  2. Fill `PIN` with `waiter_user.password`. Expected: the field is filled and the characters are masked.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the app navigates to `/waiter`.
- **Assertions:**
  - The URL ends with `/waiter`.
  - The header banner shows the username `ammani` and the role label `waiter`.
  - The `Sign out` button is visible.
  - The waiter screen loads: tablist with the `Dine-in` tab selected, and the `Tables` heading (level 2) is visible.
- **Edge cases considered:**
  - Login works without clicking the `Waiter` role tile.
  - The `Username`/`PIN` textboxes are no longer visible after the redirect.

### Scenario 1.2 — Kitchen user logs in successfully
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Fill `Username` with `kitchen_user.username`. Expected: the field shows the value.
  2. Fill `PIN` with `kitchen_user.password`. Expected: the field is filled.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the app navigates to `/kitchen`.
- **Assertions:**
  - The URL ends with `/kitchen`.
  - The banner shows the title `Kitchen display (KOT)`, the user name `Sravanthi` and the role `kitchen`.
  - The `Sign out` button is visible.
  - The KOT board loads: headings `New orders` and `Accepted` (level 3) are visible.
- **Edge cases considered:**
  - The display name is capitalised (`Sravanthi`) even though the login username is lowercase (`sravanthi`). Match the name case-insensitively.
  - Order counts are dynamic. Don't assert on specific numbers.

### Scenario 1.3 — Cashier logs in successfully
- **Priority:** P0
- **Tags:** @smoke @critical
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Fill `Username` with `cashier_user.username`. Expected: the field shows the value.
  2. Fill `PIN` with `cashier_user.password`. Expected: the field is filled.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the app navigates to `/cashier`.
- **Assertions:**
  - The URL ends with `/cashier`.
  - The banner shows the user name `ashok` and the role `cashier`.
  - The `Sign out` button is visible.
  - The cashier screen loads: the textbox `Search table, room, floor, token, guest, order #, invoice…` is visible, and a button whose name starts with `Active orders` is visible.
- **Edge cases considered:**
  - The order counts in button names (e.g. `Active orders · 0`) change. Match the name with a regex or prefix, not an exact string.

### Group 2: Validation and negative login

### Scenario 2.1 — Empty username is rejected
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Leave `Username` empty.
  2. Fill `PIN` with `waiter_user.password`. Expected: the field is filled.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the page stays on the login page.
- **Assertions:**
  - The inline error `Enter your username (3–50 letters or digits)` is visible under the Username field.
  - The PIN error `PIN is 4–8 digits` is **not** shown, so only the empty field is flagged.
  - The URL stays on the root (`/`), and the `Sign in` button is still visible.
- **Edge cases considered:**
  - Validation runs on the client. No `auth/login` request should be sent, though the test doesn't need to check this.
  - A whitespace-only username probably fails the same rule. It wasn't explored, so it's a candidate follow-up.
  - Submitting with every field empty shows all three errors: username, `PIN is 4–8 digits`, and `Type the characters shown in the picture` for the captcha.

### Scenario 2.2 — Empty PIN is rejected
- **Priority:** P1
- **Tags:** @regression
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Fill `Username` with `waiter_user.username`. Expected: the field shows the value.
  2. Leave `PIN` empty.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the page stays on the login page.
- **Assertions:**
  - The inline error `PIN is 4–8 digits` is visible under the PIN field.
  - The username error `Enter your username (3–50 letters or digits)` is **not** shown.
  - The URL stays on the root (`/`), and `Username` still holds the value that was entered.
- **Edge cases considered:**
  - A PIN shorter than 4 digits or with non-digit characters probably triggers the same message. It wasn't explored.

### Scenario 2.3 — Invalid credentials are rejected
- **Priority:** P0
- **Tags:** @regression @critical
- **Preconditions:** On the login page, logged out.
- **Steps:**
  1. Fill `Username` with a non-existent but correctly formatted username (e.g. `invaliduser`). Expected: the field shows the value.
  2. Fill `PIN` with a correctly formatted wrong PIN (e.g. `9999`). Expected: the field is filled.
  3. Fill `Captcha *` with `11111`. Expected: the field shows the value.
  4. Click `Sign in`. Expected: the server rejects the login (POST `auth/login` returns 401) and the page stays on the login page.
- **Assertions:**
  - The form-level error `Invalid username or PIN` is visible.
  - The URL stays on the root (`/`), and no `Sign out` button is present.
  - `PIN` and `Captcha *` are cleared (empty values). `Username` keeps `invaliduser`.
- **Edge cases considered:**
  - After a failed attempt, the app requests a new CAPTCHA (another `generateCaptcha` call).
  - A valid username with a wrong PIN should show the same generic message, so the app doesn't reveal which usernames exist. It wasn't run separately, and repeated attempts may trigger a lockout, so add it only once the lockout policy is known.
  - Put the invalid credentials in `tests/data/` (e.g. an `invalid_user` entry), not inline. This needs a data-file addition that the Generator should confirm with the team.

## Not covered (and why)
- **Manager login:** there's no manager entry in `users.json`, and it's out of the requested scope.
- **Wrong CAPTCHA, and the `Reload captcha` button:** not requested. The dev CAPTCHA is fixed at `11111`, so CAPTCHA behaviour here doesn't match production.
- **"Keep me signed in on this device" persistence:** not requested. It needs cross-session checks, and stored auth state must not be committed.
- **Sign-out flow:** used only to reset state during exploration. It's a separate feature and could be its own plan.
- **Account lockout or rate limiting after repeated failures:** deliberately avoided to protect the shared dev accounts.
- **Role-tile selection effects:** exploration showed that login works without selecting a tile. Whether a tile/role mismatch is blocked was not explored.
- **Console errors:** the app logged console errors after the 401 and on the role screens. They aren't part of the login behaviour, so they aren't asserted here.
