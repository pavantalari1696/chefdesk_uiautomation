import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { OrderPage } from "./OrderPage";

export class SplitTableDialog extends BasePage {
    readonly dialog: Locator;
    readonly areaName: Locator;
    readonly explanation: Locator;
    readonly guestCount: Locator;
    readonly decreaseGuestsButton: Locator;
    readonly increaseGuestsButton: Locator;
    readonly cancelButton: Locator;
    readonly splitAndStartButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: /^Split Table \d+ — seat another party$/ });
        this.areaName = this.dialog.getByRole('paragraph').first();
        // Static copy with no role of its own.
        this.explanation = this.dialog.getByText(/the current order becomes part A, the new one part B/);
        // The guest count is plain text between the −/+ buttons; it is the only all-digit text in the dialog.
        this.guestCount = this.dialog.getByText(/^\d+$/);
        this.decreaseGuestsButton = this.dialog.getByRole('button', { name: 'Decrease guests' });
        this.increaseGuestsButton = this.dialog.getByRole('button', { name: 'Increase guests' });
        this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel', exact: true });
        this.splitAndStartButton = this.dialog.getByRole('button', { name: 'Split & start order' });
    }

    heading(tableNumber: string): Locator {
        return this.dialog.getByRole('heading', { name: `Split Table ${tableNumber} — seat another party` });
    }

    async increaseGuests(times = 1): Promise<void> {
        for (let i = 0; i < times; i++) {
            await this.increaseGuestsButton.click();
        }
    }

    async splitAndStartOrder(): Promise<OrderPage> {
        await this.splitAndStartButton.click();
        return new OrderPage(this.page);
    }
}
