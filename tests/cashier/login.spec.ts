import { test, expect } from '../../src/fixtures/pagefixtures';
import { CashierPage } from '../../src/pages/CashierPage';
import users from '../data/users.json';

test.describe('Cashier login', () => {
  test('cashier logs in and lands on the cashier orders screen @smoke @critical', async ({ loginPage, homePage, page, userFor }) => {
    const { username, password } = userFor('cashier');
    const cashier = new CashierPage(page);

    await test.step('open the login page', async () => {
      await loginPage.goto();
      await expect(loginPage.signInBtn).toBeVisible();
      // The captcha box only renders once the security challenge has loaded.
      await expect(loginPage.captcha).toBeVisible();
    });

    await test.step('fill username, password and captcha', async () => {
      await loginPage.fillUsername(username);
      await expect(loginPage.username).toHaveValue(username);

      await loginPage.fillPin(password);
      await expect(loginPage.password).toHaveValue(password);

      await loginPage.fillCaptcha(users.captcha);
      await expect(loginPage.captcha).toHaveValue(users.captcha);
    });

    await test.step('click Sign in', async () => {
      await loginPage.submit();
    });

    await test.step('verify the cashier screen', async () => {
      await expect(page).toHaveURL(/\/cashier$/);
      await expect(homePage.banner).toContainText(username);
      await expect(homePage.banner).toContainText('cashier');
      await expect(homePage.signOutButton).toBeVisible();
      await expect(cashier.searchBox).toBeVisible();
      await expect(cashier.activeOrdersButton).toBeVisible();
    });
  });
});
