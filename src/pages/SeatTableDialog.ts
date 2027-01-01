import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { OrderPage } from "./OrderPage";

export class SeatTableDialog extends BasePage {
    readonly dialog: Locator;
    readonly heading: Locator;
    readonly areaName: Locator;
    readonly guestsLabel: Locator;
    readonly guestCount: Locator;
    readonly decreaseGuestsButton: Locator;
    readonly increaseGuestsButton: Locator;
    readonly cancelButton: Locator;
    readonly closeButton: Locator;
    readonly startOrderButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: /^Seat Table \d+$/ });
        this.heading = this.dialog.getByRole('heading', { level: 3 });
        this.areaName = this.dialog.getByRole('paragraph');
        this.guestsLabel = this.dialog.getByText('How many guests?', { exact: true });
        // The guest count is plain text between the −/+ buttons with no role or label; it is the only all-digit text in the dialog.
        this.guestCount = this.dialog.getByText(/^\d+$/);
        this.decreaseGuestsButton = this.dialog.getByRole('button', { name: 'Decrease guests' });
        this.increaseGuestsButton = this.dialog.getByRole('button', { name: 'Increase guests' });
        this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel' });
        this.closeButton = this.dialog.getByRole('button', { name: 'Close' });
        this.startOrderButton = this.dialog.getByRole('button', { name: 'Start order' });
    }

    async getGuestCount(): Promise<number> {
        return Number(await this.guestCount.innerText());
    }

    async getAreaName(): Promise<string> {
        return (await this.areaName.innerText()).trim();
    }

    async increaseGuests(times = 1): Promise<void> {
        for (let i = 0; i < times; i++) {
            await this.increaseGuestsButton.click();
        }
    }

    async decreaseGuests(times = 1): Promise<void> {
        for (let i = 0; i < times; i++) {
            await this.decreaseGuestsButton.click();
        }
    }

    async startOrder(): Promise<OrderPage> {
        await this.startOrderButton.click();
        return new OrderPage(this.page);
    }

    async cancel(): Promise<void> {
        await this.cancelButton.click();
    }

    async close(): Promise<void> {
        await this.closeButton.click();
    }
}
