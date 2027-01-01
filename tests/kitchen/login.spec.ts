import { test, expect } from '../../src/fixtures/pagefixtures';
import { KitchenPage } from '../../src/pages/KitchenPage';
import users from '../data/users.json';

test.describe('Kitchen login', () => {
  test('kitchen user logs in and lands on the KOT board @smoke @critical', async ({ loginPage, homePage, page, userFor }) => {
    const { username, password } = userFor('kitchen');
    const kitchen = new KitchenPage(page);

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

    await test.step('verify the kitchen screen', async () => {
      await expect(page).toHaveURL(/\/kitchen$/);
      await expect(homePage.banner).toContainText('Kitchen display (KOT)');
      // The banner shows the display name ("Vikram") while the login username is lowercase ("vikram").
      await expect(homePage.banner).toContainText(new RegExp(username, 'i'));
      await expect(homePage.banner).toContainText('kitchen');
      await expect(homePage.signOutButton).toBeVisible();
      await expect(kitchen.newOrdersHeading).toBeVisible();
      await expect(kitchen.acceptedHeading).toBeVisible();
    });
  });
});
