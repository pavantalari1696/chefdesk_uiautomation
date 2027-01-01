import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { OrderPage } from "./OrderPage";

// "New room-service order" dialog opened from a free room tile on the waiter's Room service tab.
export class RoomServiceDialog extends BasePage {
    readonly dialog: Locator;
    readonly roomSelect: Locator;
    readonly guestNameBox: Locator;
    readonly phoneBox: Locator;
    readonly deliveryNotesBox: Locator;
    readonly increaseGuestsButton: Locator;
    readonly decreaseGuestsButton: Locator;
    readonly markupNote: Locator;
    readonly cancelButton: Locator;
    readonly startOrderButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: 'New room-service order' });
        // The "Room" label is not linked to the select; it is the only combobox in the dialog.
        this.roomSelect = this.dialog.getByRole('combobox');
        // The text boxes have no linked labels; their accessible names come from the placeholders.
        this.guestNameBox = this.dialog.getByRole('textbox', { name: 'e.g. Mr. Srinivas Rao' });
        this.phoneBox = this.dialog.getByRole('textbox', { name: 'Mobile number' });
        this.deliveryNotesBox = this.dialog.getByRole('textbox', { name: 'e.g. Deliver after 8:30 pm, extra cutlery' });
        this.increaseGuestsButton = this.dialog.getByRole('button', { name: 'Increase guests' });
        this.decreaseGuestsButton = this.dialog.getByRole('button', { name: 'Decrease guests' });
        this.markupNote = this.dialog.getByRole('paragraph');
        this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel', exact: true });
        this.startOrderButton = this.dialog.getByRole('button', { name: 'Start order' });
    }

    async startOrder(guestName?: string): Promise<OrderPage> {
        if (guestName) {
            await this.guestNameBox.fill(guestName);
        }
        await this.startOrderButton.click();
        const order = new OrderPage(this.page);
        await order.emptyCartHeading.waitFor();
        return order;
    }
}
