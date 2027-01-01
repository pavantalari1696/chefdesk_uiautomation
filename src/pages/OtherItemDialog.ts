import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";

export type OtherItem = {
    dish: string;
    veg: boolean;
    kitchen: boolean;
    price: number;
    qty: number;
    note?: string;
};

// "Add other item (not on the menu)" dialog opened from the "＋ Other item" category.
export class OtherItemDialog extends BasePage {
    readonly dialog: Locator;
    readonly dishNameBox: Locator;
    readonly vegButton: Locator;
    readonly nonVegButton: Locator;
    readonly kitchenItemButton: Locator;
    readonly nonKitchenItemButton: Locator;
    readonly priceBox: Locator;
    readonly increaseQuantityButton: Locator;
    readonly decreaseQuantityButton: Locator;
    readonly instructionsBox: Locator;
    readonly dishNameRequiredError: Locator;
    readonly priceNote: Locator;
    readonly cancelButton: Locator;
    readonly addToOrderButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: 'Add other item (not on the menu)' });
        // The field labels are not linked; the accessible names come from the placeholders.
        this.dishNameBox = this.dialog.getByRole('textbox', { name: 'e.g. Special Fish Curry' });
        this.vegButton = this.dialog.getByRole('button', { name: '🟢 Veg' });
        this.nonVegButton = this.dialog.getByRole('button', { name: '🔴 Non-veg' });
        this.kitchenItemButton = this.dialog.getByRole('button', { name: '🔥 Kitchen Item' });
        this.nonKitchenItemButton = this.dialog.getByRole('button', { name: '🍽️ Non-Kitchen Item' });
        // The price box is the dialog's only spinbutton (its name is the "0" placeholder).
        this.priceBox = this.dialog.getByRole('spinbutton');
        this.increaseQuantityButton = this.dialog.getByRole('button', { name: 'Increase quantity' });
        this.decreaseQuantityButton = this.dialog.getByRole('button', { name: 'Decrease quantity' });
        this.instructionsBox = this.dialog.getByRole('textbox', { name: 'e.g. less spicy' });
        this.dishNameRequiredError = this.dialog.getByText('Enter the dish name', { exact: true });
        this.priceNote = this.dialog.getByText('The price is charged as entered (GST is added on the bill).');
        this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel', exact: true });
        this.addToOrderButton = this.dialog.getByRole('button', { name: 'Add to order' });
    }

    async fill(item: OtherItem): Promise<void> {
        await this.dishNameBox.fill(item.dish);
        await (item.veg ? this.vegButton : this.nonVegButton).click();
        await (item.kitchen ? this.kitchenItemButton : this.nonKitchenItemButton).click();
        await this.priceBox.fill(String(item.price));
        for (let i = 1; i < item.qty; i++) {
            await this.increaseQuantityButton.click();
        }
        if (item.note) {
            await this.instructionsBox.fill(item.note);
        }
    }

    // Fills the form, adds it to the cart and waits for the dialog to close.
    async add(item: OtherItem): Promise<void> {
        await this.fill(item);
        await this.addToOrderButton.click();
        await this.dialog.waitFor({ state: 'hidden' });
    }

    async submit(): Promise<void> {
        await this.addToOrderButton.click();
    }

    async cancel(): Promise<void> {
        await this.cancelButton.click();
    }
}
