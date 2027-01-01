import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";

// The shared "Please confirm" dialog: request bill, cancel item and the FINAL PAY gate.
export class ConfirmDialog extends BasePage {
    readonly dialog: Locator;
    readonly message: Locator;
    readonly reasonBox: Locator;
    readonly cancelButton: Locator;
    readonly closeButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: 'Please confirm' });
        this.message = this.dialog.getByRole('paragraph');
        this.reasonBox = this.dialog.getByRole('textbox', { name: 'Reason (optional)' });
        this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel', exact: true });
        this.closeButton = this.dialog.getByRole('button', { name: 'Close' });
    }

    // The confirm button's name changes per flow ("Request bill", "Cancel item", "Continue").
    confirmButton(name: string): Locator {
        return this.dialog.getByRole('button', { name, exact: true });
    }

    async fillReason(reason: string): Promise<void> {
        await this.reasonBox.fill(reason);
    }

    async confirm(name: string): Promise<void> {
        await this.confirmButton(name).click();
    }

    async cancel(): Promise<void> {
        await this.cancelButton.click();
    }

    async close(): Promise<void> {
        await this.closeButton.click();
    }
}
