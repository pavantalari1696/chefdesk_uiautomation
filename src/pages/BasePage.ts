import { expect, Locator, Page } from "@playwright/test";


export class BasePage {
    protected readonly page: Page;

    constructor(page: Page) {
        this.page = page;
    }





    async getPageTitle(): Promise<string> {
        return await this.page.title();
    }

    getCurrentUrl(): string {
        return this.page.url();
    }

    async waitForPageLoad(): Promise<void> {
        return await this.page.waitForLoadState('load');
    }

    async takeScreenshot(name: string) {
        return await this.page.screenshot({
            fullPage: true,
            path: `reports/screenshot/${name}.png`
        })
    }



}