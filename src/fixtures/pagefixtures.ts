import { test as baseTest, Browser, Page } from '@playwright/test'
import { LoginPage } from '../pages/LoginPage'
import { HomePage } from '../pages/HomePage';
import { KitchenPage } from '../pages/KitchenPage';
import { CashierPage } from '../pages/CashierPage';
import { ManagerPage } from '../pages/ManagerPage';
import { openRoleSession, Role } from '../flows/session';
import users from '../../tests/data/users.json';

type pageFixtures = {
    loginPage: LoginPage;
    homePage: HomePage;
};

type UserRecord = { username: string; role: string; password: string };

export type { Role };

// Multi-role fixtures: each role is logged in on its own browser context, only when a test asks for it.
// All requested roles are logged in before the test body runs, so they all receive live updates from the start.
type roleFixtures = {
    // users.json key whose users are logged in; override with test.use({ restaurant: 'restaurant_2' }).
    restaurant: string;
    // When true (default) the `waiter` fixture skips the test if no table is Available.
    // Specs that only read the grid can opt out with test.use({ requireAvailableTable: false }).
    requireAvailableTable: boolean;
    // Credentials of the given role in the selected restaurant (for specs that drive the login form themselves).
    userFor: (role: Role) => UserRecord;
    // Waiter page on /waiter.
    waiter: Page;
    kitchen: KitchenPage;
    cashier: CashierPage;
    // Order numbers to settle (FINAL PAY in cash) in teardown so their tables are freed.
    openOrders: string[];
    // Bar waiter page on /waiter (bar tables, bar menu).
    barWaiter: Page;
    barCashier: CashierPage;
    manager: ManagerPage;
    // Bar order numbers to settle in teardown (bar orders are only visible to the bar cashier).
    openBarOrders: string[];
    // Changes the manager's shared "Per day (₹)" complimentary limit and restores the original value in teardown.
    dailyLimit: { original: number; set: (limit: number) => Promise<void> };
};

function credentialsFor(restaurant: string, role: Role): UserRecord {
    const list = (users as unknown as Record<string, UserRecord[]>)[restaurant];
    const user = list?.find((u) => u.role === role);
    if (!user) {
        throw new Error(`No "${role}" user in users.json → ${restaurant}`);
    }
    return user;
}

function loginRole(browser: Browser, restaurant: string, role: Role, baseURL?: string) {
    return openRoleSession(browser, role, credentialsFor(restaurant, role), users.captcha, baseURL);
}

export let test = baseTest.extend<pageFixtures & roleFixtures>({

    loginPage: async ({ page }, use) => {
        let loginPage = new LoginPage(page);
        await use(loginPage);
    },

    homePage: async ({ page }, use) => {
        let homePage = new HomePage(page);
        await use(homePage);
    },

    restaurant: ['restaurant_1', { option: true }],

    requireAvailableTable: [true, { option: true }],

    userFor: async ({ restaurant }, use) => {
        await use((role: Role) => credentialsFor(restaurant, role));
    },

    waiter: async ({ browser, restaurant, baseURL, requireAvailableTable }, use, testInfo) => {
        const { context, page } = await loginRole(browser, restaurant, 'waiter', baseURL);
        if (requireAvailableTable && (await new HomePage(page).tilesWithStatus('Available').count()) === 0) {
            await context.close();
            testInfo.skip(true, 'No available table');
        }
        await use(page);
        await context.close();
    },

    kitchen: async ({ browser, restaurant, baseURL }, use) => {
        const { context, page } = await loginRole(browser, restaurant, 'kitchen', baseURL);
        await use(new KitchenPage(page));
        await context.close();
    },

    cashier: async ({ browser, restaurant, baseURL }, use) => {
        const { context, page } = await loginRole(browser, restaurant, 'cashier', baseURL);
        await use(new CashierPage(page));
        await context.close();
    },

    // Settles on a fresh cashier session, so a dialog left open by a failed step cannot block the clicks.
    openOrders: async ({ browser, restaurant, baseURL }, use) => {
        const orders: string[] = [];
        await use(orders);
        await settleOrders(browser, restaurant, 'cashier', orders, baseURL);
    },

    barWaiter: async ({ browser, restaurant, baseURL, requireAvailableTable }, use, testInfo) => {
        const { context, page } = await loginRole(browser, restaurant, 'bar_waiter', baseURL);
        if (requireAvailableTable && (await new HomePage(page).tilesWithStatus('Available').count()) === 0) {
            await context.close();
            testInfo.skip(true, 'No available bar table');
        }
        await use(page);
        await context.close();
    },

    barCashier: async ({ browser, restaurant, baseURL }, use) => {
        const { context, page } = await loginRole(browser, restaurant, 'bar_cashier', baseURL);
        await use(new CashierPage(page));
        await context.close();
    },

    manager: async ({ browser, restaurant, baseURL }, use) => {
        const { context, page } = await loginRole(browser, restaurant, 'manager', baseURL);
        await use(new ManagerPage(page));
        await context.close();
    },

    openBarOrders: async ({ browser, restaurant, baseURL }, use) => {
        const orders: string[] = [];
        await use(orders);
        await settleOrders(browser, restaurant, 'bar_cashier', orders, baseURL);
    },

    // Restores on a fresh manager session, so a page left blocked or closed by a failed step cannot skip the restore.
    dailyLimit: async ({ manager, browser, restaurant, baseURL }, use) => {
        const original = await manager.getDailyLimit();
        let changed = false;
        await use({
            original,
            set: async (limit: number) => {
                changed = true;
                await manager.setDailyLimit(limit);
            },
        });
        if (changed) {
            const { context, page } = await loginRole(browser, restaurant, 'manager', baseURL);
            try {
                await new ManagerPage(page).setDailyLimit(original);
            } finally {
                await context.close();
            }
        }
    },
});

async function settleOrders(browser: Browser, restaurant: string, role: Role, orders: string[], baseURL?: string): Promise<void> {
    if (orders.length === 0) {
        return;
    }
    const { context, page } = await loginRole(browser, restaurant, role, baseURL);
    const cashier = new CashierPage(page);
    const errors: unknown[] = [];
    for (const orderNo of orders) {
        try {
            await cashier.settleOrder(orderNo);
        } catch (error) {
            errors.push(error);
        }
    }
    await context.close();
    if (errors.length > 0) {
        throw errors[0];
    }
}

export { expect } from "@playwright/test";
