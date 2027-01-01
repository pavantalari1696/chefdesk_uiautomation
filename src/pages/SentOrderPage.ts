import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { DisplayedTotals, parseCartTotals } from "../utils/bill-calculator";
import { escapeRegExp } from "../utils/currency";
import { ConfirmDialog } from "./ConfirmDialog";
import { OrderItem, OrderPage } from "./OrderPage";
import { SplitTableDialog } from "./SplitTableDialog";

export type LineStatus = 'Sent' | 'Accepted' | 'Cancelled';
export type KotStatus = 'New' | 'Accepted' | 'Cancelled';

// The order panel after "SEND TO KITCHEN": KOT blocks replace the editable cart and the menu is hidden.
export class SentOrderPage extends BasePage {
    readonly cart: Locator;
    readonly tableHeading: Locator;
    readonly sentToKitchenToast: Locator;
    readonly kotNumbers: Locator;
    readonly kotNewStatus: Locator;
    readonly unsavedBadge: Locator;
    readonly menuSearchBox: Locator;
    readonly addMoreItemsButton: Locator;
    readonly requestBillButton: Locator;
    readonly splitTableButton: Locator;
    readonly tablesButton: Locator;
    readonly orderNumber: Locator;
    readonly reRequestBillButton: Locator;
    readonly billRequestedBanner: Locator;
    readonly cashierNotifiedToast: Locator;
    readonly itemCancelledToast: Locator;
    readonly additionalKotToast: Locator;
    readonly nonKitchenBlock: Locator;
    readonly roundOffLabel: Locator;

    constructor(page: Page) {
        super(page);
        this.cart = page.getByRole('complementary');
        this.tableHeading = this.cart.getByRole('heading', { level: 2 });
        // Toast has no role; it is short-lived, so assert it straight after sending.
        this.sentToKitchenToast = page.getByText(/KOT #\d+ sent to kitchen/);
        // "KOT #511" is a bare text node; its element also holds the "New" and "just now" chips.
        this.kotNumbers = this.cart.getByText(/^KOT #\d+/);
        this.kotNewStatus = this.cart.getByText('New', { exact: true });
        this.unsavedBadge = this.cart.getByText('Unsaved', { exact: true });
        this.menuSearchBox = page.getByRole('textbox', { name: /Search dishes/ });
        this.addMoreItemsButton = this.cart.getByRole('button', { name: /ADD MORE ITEMS/ });
        this.requestBillButton = this.cart.getByRole('button', { name: /Request bill/ });
        this.splitTableButton = this.cart.getByRole('button', { name: /Split table/ });
        this.tablesButton = this.cart.getByRole('button', { name: 'Tables', exact: true });
        // Header text node next to the table heading: "Order #584".
        this.orderNumber = this.cart.getByText(/^Order #\d+$/);
        // Shown instead of "🧾 Request bill" once the bill was requested and the order is not reopened.
        this.reRequestBillButton = this.cart.getByRole('button', { name: '🧾 Re-request bill' });
        // Banners, toasts and blocks below have no role, label or data-test-id; they are matched on their static copy.
        this.billRequestedBanner = this.cart.getByText('Bill requested — adding items will reopen the order for the kitchen.');
        this.cashierNotifiedToast = page.getByText('Cashier notified', { exact: true });
        this.itemCancelledToast = page.getByText('Item cancelled', { exact: true });
        this.additionalKotToast = page.getByText(/^KOT #\d+ sent to kitchen \(additional items\)$/);
        this.nonKitchenBlock = this.cart.getByText(/^Non-kitchen items[\s\S]*₹/i);
        this.roundOffLabel = this.cart.getByText('Round off', { exact: true });
    }

    // ---------- KOT blocks and lines ----------
    // KOT blocks and item lines are plain divs. getByText with a regex that spans the block returns the
    // smallest element containing all of it, which is the block (or line) itself.

    // "KOT #658" is a bare text node in the header that also holds the status chip, elapsed time and Reprint button.
    kotHeader(kotNo: string): Locator {
        return this.cart.getByText(new RegExp(`^KOT #${kotNo}(?!\\d)`));
    }

    kotBlock(kotNo: string): Locator {
        return this.cart.getByText(new RegExp(`^KOT #${kotNo}(?!\\d)[\\s\\S]*₹`));
    }

    kotStatus(kotNo: string, status: KotStatus): Locator {
        return this.kotHeader(kotNo).getByText(status, { exact: true });
    }

    reprintKotButton(kotNo: string): Locator {
        return this.kotHeader(kotNo).getByRole('button', { name: '🖨 Reprint KOT' });
    }

    static linePattern(qty: number, dish: string): RegExp {
        return new RegExp(`^${qty} × ${escapeRegExp(dish)}[\\s\\S]*₹`);
    }

    kotItemLine(kotNo: string, qty: number, dish: string): Locator {
        return this.kotBlock(kotNo).getByText(SentOrderPage.linePattern(qty, dish));
    }

    nonKitchenLine(qty: number, dish: string): Locator {
        return this.nonKitchenBlock.getByText(SentOrderPage.linePattern(qty, dish));
    }

    lineStatus(line: Locator, status: LineStatus): Locator {
        return line.getByText(status, { exact: true });
    }

    lineAmount(line: Locator): Locator {
        return line.getByText(/^₹[\d,.]+$/);
    }

    lineCancelButton(line: Locator): Locator {
        return line.getByRole('button', { name: 'Cancel item' });
    }

    async getSentOrderNumber(): Promise<string> {
        return (await this.orderNumber.innerText()).replace(/\D/g, '');
    }

    async getKotNumberFromToast(toast: Locator): Promise<string> {
        return this.extractKotNumber(await toast.innerText());
    }

    // ---------- Actions ----------

    async requestBill(): Promise<ConfirmDialog> {
        await this.requestBillButton.click();
        return new ConfirmDialog(this.page);
    }

    // Requests the bill and confirms; waits until the footer button turns into "🧾 Re-request bill".
    async requestBillAndConfirm(): Promise<void> {
        const dialog = await this.requestBill();
        await dialog.confirm('Request bill');
        await this.reRequestBillButton.waitFor();
    }

    // Reopens the menu, adds the items and sends them as an additional KOT; returns the new KOT number.
    async addMoreAndSend(items: OrderItem[]): Promise<string> {
        const more = await this.addMoreItems();
        await more.addItems(items);
        await more.sendToKitchen();
        await this.additionalKotToast.waitFor();
        return this.getKotNumberFromToast(this.additionalKotToast);
    }

    async cancelItem(line: Locator): Promise<ConfirmDialog> {
        await this.lineCancelButton(line).click();
        return new ConfirmDialog(this.page);
    }

    async addMoreItems(): Promise<OrderPage> {
        await this.addMoreItemsButton.click();
        return new OrderPage(this.page);
    }

    async splitTable(): Promise<SplitTableDialog> {
        await this.splitTableButton.click();
        return new SplitTableDialog(this.page);
    }

    kotLine(qty: number, dish: string): Locator {
        return this.cart.getByText(`${qty} × ${dish}`, { exact: true });
    }

    kotNote(note: string): Locator {
        return this.cart.getByText(new RegExp(`^[“"]${escapeRegExp(note)}[”"]$`));
    }

    async getToastKotNumber(): Promise<string> {
        return this.extractKotNumber(await this.sentToKitchenToast.innerText());
    }

    async getKotNumber(): Promise<string> {
        return this.extractKotNumber(await this.kotNumbers.first().innerText());
    }

    async getTotals(): Promise<DisplayedTotals> {
        return parseCartTotals(await this.cart.innerText());
    }

    async goToTables(): Promise<void> {
        await this.tablesButton.click();
    }

    private extractKotNumber(text: string): string {
        const match = text.match(/KOT #(\d+)/);
        if (!match) {
            throw new Error(`No KOT number in "${text}"`);
        }
        return match[1];
    }
}
