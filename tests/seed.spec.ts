import { test, expect } from '../src/fixtures/pagefixtures';

test.describe('Seed — environment baseline', () => {
  test('login page shows the sign-in form @smoke', async ({ loginPage }) => {
    await loginPage.goto();
    await expect(loginPage.username).toBeVisible();
    await expect(loginPage.password).toBeVisible();
    // The captcha box only renders once the security challenge has loaded.
    await expect(loginPage.captcha).toBeVisible();
    await expect(loginPage.signInBtn).toBeVisible();
  });
});
