import { Browser, BrowserContext, Page } from "@playwright/test";
import { LoginPage } from "../pages/LoginPage";
import { HomePage } from "../pages/HomePage";
import { KitchenPage } from "../pages/KitchenPage";
import { CashierPage } from "../pages/CashierPage";
import { ManagerPage } from "../pages/ManagerPage";

export type Role = 'waiter' | 'kitchen' | 'cashier' | 'bar_waiter' | 'bar_cashier' | 'manager';

export type Credentials = { username: string; password: string };

// Bar staff land on the same screens as their restaurant counterparts; the app scopes the data by user.
const LANDING: Record<Role, RegExp> = {
    waiter: /\/waiter$/,
    bar_waiter: /\/waiter$/,
    kitchen: /\/kitchen$/,
    cashier: /\/cashier$/,
    bar_cashier: /\/cashier$/,
    manager: /\/manager$/,
};

// Logs a role in on its own browser context, so every role has an isolated session,
// and waits until the role's screen is connected for live updates.
export async function openRoleSession(
    browser: Browser,
    role: Role,
    credentials: Credentials,
    captcha: string,
    baseURL?: string,
): Promise<{ context: BrowserContext; page: Page }> {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    const login = new LoginPage(page);
    await login.goto();
    await login.loginAs(credentials.username, credentials.password, captcha);
    await page.waitForURL(LANDING[role]);
    if (role === 'waiter' || role === 'bar_waiter') {
        // The waiter screen reopens on the last service tab used; start every session on Dine-in.
        const home = new HomePage(page);
        await home.serviceTab('Dine-in').click();
        await home.tableTiles.first().waitFor();
    } else if (role === 'kitchen') {
        await new KitchenPage(page).liveStatus.waitFor();
    } else if (role === 'manager') {
        await new ManagerPage(page).liveStatus.waitFor();
    } else {
        await new CashierPage(page).liveStatus.waitFor();
    }
    return { context, page };
}
