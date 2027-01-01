import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { HomePage } from "./HomePage";


export class LoginPage extends BasePage {
    readonly username: Locator;
    readonly password: Locator;
    readonly captcha: Locator;
    readonly signInBtn: Locator;

    constructor(page: Page) {
        super(page);
        this.username = page.getByRole('textbox', { name: 'Username' });
        this.password = page.getByLabel('Password');
        this.captcha = page.getByRole('textbox', { name: 'Captcha *' });
        this.signInBtn = page.getByRole('button', { name: 'Sign in' });
    }

    async goto(): Promise<void> {
        await this.page.goto('/');
    }

    async fillUsername(username: string): Promise<void> {
        await this.username.fill(username);
    }

    async fillPin(pin: string): Promise<void> {
        await this.password.fill(pin);
    }

    async fillCaptcha(captcha: string): Promise<void> {
        await this.captcha.fill(captcha);
    }

    async submit(): Promise<void> {
        await this.signInBtn.click();
        // return new HomePage(this.page);
    }

    async doLogin(username: string, pin: string, captcha: string): Promise<void> {
        await this.fillUsername(username);
        await this.fillPin(pin);
        await this.fillCaptcha(captcha);
        await this.submit();
    }

    // The captcha is fetched after the form renders; filling before it arrives was seen to leave the form "empty".
    async loginAs(username: string, pin: string, captcha: string): Promise<void> {
        await this.captcha.waitFor();
        await this.doLogin(username, pin, captcha);
    }

}
