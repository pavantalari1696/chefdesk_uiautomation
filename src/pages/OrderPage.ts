import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { escapeRegExp, parseRupees } from "../utils/currency";
import { DisplayedTotals, parseCartTotals } from "../utils/bill-calculator";
import { SentOrderPage } from "./SentOrderPage";
import { OtherItem, OtherItemDialog } from "./OtherItemDialog";

const NOTE_PLACEHOLDER = 'e.g. less spicy, no onion';

export interface OrderItem {
    category: string;
    dish: string;
    qty?: number;
    note?: string;
}

// A test-data line with the unit price and whether it goes on the KOT.
export interface OrderLine {
    category: string;
    dish: string;
    qty: number;
    price: number;
    kitchen: boolean;
}

export class OrderPage extends BasePage {
    readonly cart: Locator;
    readonly tableHeading: Locator;
    readonly emptyCartHeading: Locator;
    readonly newItemsLabel: Locator;
    readonly unsavedBadge: Locator;
    readonly backButton: Locator;
    readonly sendToKitchenButton: Locator;
    readonly menuSearchBox: Locator;
    readonly allCategoryButton: Locator;
    readonly addDishButtons: Locator;
    readonly inCartBadges: Locator;
    readonly menuCards: Locator;
    readonly cartLines: Locator;
    readonly cartRemoveButtons: Locator;
    readonly roundOffLabel: Locator;
    readonly otherItemButton: Locator;
    readonly roomPricesBanner: Locator;

    constructor(page: Page) {
        super(page);
        this.cart = page.getByRole('complementary');
        this.tableHeading = this.cart.getByRole('heading', { level: 2 });
        this.emptyCartHeading = this.cart.getByRole('heading', { name: 'Add dishes from the menu' });
        this.newItemsLabel = this.cart.getByText('New items · not sent yet');
        this.unsavedBadge = this.cart.getByText('Unsaved', { exact: true });
        this.backButton = this.cart.getByRole('button', { name: 'Back' });
        this.sendToKitchenButton = this.cart.getByRole('button', { name: /SEND TO KITCHEN/ });
        this.menuSearchBox = page.getByRole('textbox', { name: /Search dishes/ });
        this.allCategoryButton = page.getByRole('button', { name: 'All', exact: true });
        this.addDishButtons = page.getByRole('main').getByRole('button', { name: '+ Add' });
        this.inCartBadges = page.getByRole('main').getByText(/^\d+ in cart$/);
        // CSS approved: dish cards and cart lines are plain divs with no role, label or data-test-id,
        // and every "+ Add" / "Remove" / note box shares one name. The container is always narrowed by
        // the dish's accessible name and all inner elements use role-based locators.
        this.menuCards = page.locator('.mcard');
        this.cartLines = this.cart.locator('.cl');
        this.cartRemoveButtons = this.cart.getByRole('button', { name: 'Remove' });
        // Totals rows have no role; the "Round off" label is static copy and only rendered when non-zero.
        this.roundOffLabel = this.cart.getByText('Round off', { exact: true });
        this.otherItemButton = page.getByRole('button', { name: '＋ Other item', exact: true });
        this.roomPricesBanner = page.getByRole('main').getByText('🛎️ Room-service prices shown (menu price + markup)');
    }

    async openOtherItem(): Promise<OtherItemDialog> {
        await this.otherItemButton.click();
        const dialog = new OtherItemDialog(this.page);
        await dialog.dialog.waitFor();
        return dialog;
    }

    async addOtherItem(item: OtherItem): Promise<void> {
        const dialog = await this.openOtherItem();
        await dialog.add(item);
    }

    async addOtherItems(items: OtherItem[]): Promise<void> {
        for (const item of items) {
            await this.addOtherItem(item);
        }
    }

    categoryButton(category: string): Locator {
        return this.page.getByRole('button', { name: category, exact: true });
    }

    // ---------- Menu card ----------

    menuDishImage(dish: string): Locator {
        return this.page.getByRole('main').getByRole('img', { name: dish, exact: true });
    }

    menuCard(dish: string): Locator {
        return this.menuCards.filter({ has: this.page.getByRole('img', { name: dish, exact: true }) });
    }

    menuAddButton(dish: string): Locator {
        return this.menuCard(dish).getByRole('button', { name: '+ Add' });
    }

    menuIncreaseButton(dish: string): Locator {
        return this.menuCard(dish).getByRole('button', { name: `Increase ${dish}`, exact: true });
    }

    menuDecreaseButton(dish: string): Locator {
        return this.menuCard(dish).getByRole('button', { name: `Decrease ${dish}`, exact: true });
    }

    menuQuantity(dish: string): Locator {
        return this.menuCard(dish).getByText(/^\d+$/);
    }

    menuInCartBadge(dish: string): Locator {
        return this.menuCard(dish).getByText(/^\d+ in cart$/);
    }

    menuPrice(dish: string): Locator {
        return this.menuCard(dish).getByText(/^₹[\d,.]+$/);
    }

    // ---------- Cart line ----------

    cartLine(dish: string): Locator {
        return this.cartLines.filter({
            has: this.page.getByRole('button', { name: `Increase ${dish}`, exact: true }),
        });
    }

    cartDishName(dish: string): Locator {
        return this.cartLine(dish).getByText(dish, { exact: true });
    }

    cartIncreaseButton(dish: string): Locator {
        return this.cartLine(dish).getByRole('button', { name: `Increase ${dish}`, exact: true });
    }

    cartDecreaseButton(dish: string): Locator {
        return this.cartLine(dish).getByRole('button', { name: `Decrease ${dish}`, exact: true });
    }

    cartQuantity(dish: string): Locator {
        return this.cartLine(dish).getByText(/^\d+$/);
    }

    cartLineTotal(dish: string): Locator {
        return this.cartLine(dish).getByText(/^₹[\d,.]+$/);
    }

    specialInstructionsButton(dish: string): Locator {
        return this.cartLine(dish).getByRole('button', { name: '+ Special instructions' });
    }

    editNoteButton(dish: string): Locator {
        return this.cartLine(dish).getByRole('button', { name: '✎ Edit note' });
    }

    noteBox(dish: string): Locator {
        return this.cartLine(dish).getByRole('textbox', { name: NOTE_PLACEHOLDER });
    }

    cartRemoveButton(dish: string): Locator {
        return this.cartLine(dish).getByRole('button', { name: 'Remove' });
    }

    // Totals rows have no role; match "<label><value>" in the cart text, e.g. "CGST 2.5%₹3.75".
    totalRowPattern(label: string, value: string): RegExp {
        return new RegExp(`${escapeRegExp(label)}\\s*${escapeRegExp(value)}`);
    }

    // ---------- Actions ----------

    async selectCategory(category: string): Promise<void> {
        await this.categoryButton(category).click();
    }

    async showAllCategories(): Promise<void> {
        await this.allCategoryButton.click();
    }

    async addDish(dish: string): Promise<void> {
        await this.menuAddButton(dish).click();
    }

    async addDishFromCategory(category: string, dish: string): Promise<void> {
        await this.selectCategory(category);
        await this.addDish(dish);
    }

    async getMenuPrice(dish: string): Promise<number> {
        return parseRupees(await this.menuPrice(dish).innerText());
    }

    async increaseFromMenu(dish: string): Promise<void> {
        await this.menuIncreaseButton(dish).click();
    }

    async decreaseFromMenu(dish: string): Promise<void> {
        await this.menuDecreaseButton(dish).click();
    }

    async increaseFromCart(dish: string): Promise<void> {
        await this.cartIncreaseButton(dish).click();
    }

    async decreaseFromCart(dish: string): Promise<void> {
        await this.cartDecreaseButton(dish).click();
    }

    async addSpecialInstructions(dish: string, note: string): Promise<void> {
        await this.specialInstructionsButton(dish).click();
        await this.noteBox(dish).fill(note);
    }

    async removeFromCart(dish: string): Promise<void> {
        await this.cartRemoveButton(dish).click();
    }

    async clearCart(): Promise<void> {
        const lines = await this.cartRemoveButtons.count();
        for (let i = 0; i < lines; i++) {
            await this.cartRemoveButtons.first().click();
        }
    }

    async goBackToTables(): Promise<void> {
        await this.backButton.click();
    }

    // Releases the table of an order that was never sent: empties the cart and goes Back.
    // Does nothing once the order has been sent (the editable cart is gone).
    async discardUnsentOrder(): Promise<void> {
        if (!(await this.sendToKitchenButton.isVisible())) {
            return;
        }
        await this.clearCart();
        await this.emptyCartHeading.waitFor();
        await this.goBackToTables();
    }

    // Adds the dish, raises it to `qty` from the menu card and types the note, if any.
    async addItem({ category, dish, qty = 1, note }: OrderItem): Promise<void> {
        await this.addDishFromCategory(category, dish);
        for (let i = 1; i < qty; i++) {
            await this.increaseFromMenu(dish);
        }
        if (note) {
            await this.addSpecialInstructions(dish, note);
        }
    }

    async addItems(items: OrderItem[]): Promise<void> {
        for (const item of items) {
            await this.addItem(item);
        }
    }

    async getTotals(): Promise<DisplayedTotals> {
        return parseCartTotals(await this.cart.innerText());
    }

    async getCartLineTotal(dish: string): Promise<string> {
        return (await this.cartLineTotal(dish).innerText()).trim();
    }

    async sendToKitchen(): Promise<SentOrderPage> {
        await this.sendToKitchenButton.click();
        return new SentOrderPage(this.page);
    }

    // Adds the items, sends them and waits until the sent view shows the order number.
    async addItemsAndSend(items: OrderItem[]): Promise<SentOrderPage> {
        await this.addItems(items);
        const sent = await this.sendToKitchen();
        await sent.orderNumber.waitFor();
        return sent;
    }
}
