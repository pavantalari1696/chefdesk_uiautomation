import { test, expect } from '../../src/fixtures/pagefixtures';
import users from '../data/users.json';

test.describe('Waiter login', () => {
  test('waiter logs in and lands on the Dine-in tables screen @smoke @critical', async ({ loginPage, page, homePage, userFor }) => {
    const { username, password } = userFor('waiter');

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
      await expect(loginPage.password).toHaveAttribute('type', 'password');

      await loginPage.fillCaptcha(users.captcha);
      await expect(loginPage.captcha).toHaveValue(users.captcha);
    });

    await test.step('click Sign in', async () => {
      await loginPage.submit();
    });

    await test.step('verify the waiter screen', async () => {
      await expect(page).toHaveURL(/\/waiter$/);
      // The banner shows the display name ("Ravi Kumar") while the login username is lowercase ("ravi").
      await expect(homePage.banner).toContainText(new RegExp(username, 'i'));
      await expect(homePage.banner).toContainText('waiter');
      await expect(homePage.signOutButton).toBeVisible();
      await expect(homePage.dineInTab).toHaveAttribute('aria-selected', 'true');
      await expect(homePage.tablesHeading).toBeVisible();
      await expect(loginPage.username).toBeHidden();
      await expect(loginPage.password).toBeHidden();
    });
  });
});
