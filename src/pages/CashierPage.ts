import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { ConfirmDialog } from "./ConfirmDialog";
import { FinalPayDialog } from "./FinalPayDialog";
import { escapeRegExp, formatRupees, toWholeRupees } from "../utils/currency";
import { BillTotals } from "../utils/bill-calculator";

export type OrderRowSpec = {
    area: string;
    tableNumber: string;
    // Split parts show "Table NN-A" / "Table NN-B".
    part?: 'A' | 'B';
    orderNo: string;
    // Detail-style total ("₹126.00"); the row shows it in whole rupees.
    total: string;
    status: string;
    waiterName: string;
    items: number;
};

export type CashierTotals = {
    complimentary: string | null;
    subtotal: string;
    taxableValue: string;
    cgst: string;
    sgst: string;
    // null when the app hides the "Round off" row (value is 0).
    roundOff: string | null;
    totalPayable: string;
    balanceDue: string;
};

// Cashier billing screen (/cashier): order list on the left, order detail on the right.
export class CashierPage extends BasePage {
    readonly main: Locator;
    readonly liveStatus: Locator;
    readonly activeOrdersButton: Locator;
    readonly dineInButton: Locator;
    readonly allFilterButton: Locator;
    readonly billRequestedFilterButton: Locator;
    readonly searchBox: Locator;
    readonly detailHeading: Locator;
    readonly detailSubtitle: Locator;
    readonly markBillRequestedButton: Locator;
    readonly finalPayButton: Locator;
    readonly itemsTable: Locator;
    readonly closedTodayButton: Locator;
    readonly allServicesButton: Locator;
    readonly orderSubtitle: Locator;
    readonly splitBillButton: Locator;
    readonly payFoodBillButton: Locator;
    readonly payAlcoholBillButton: Locator;
    readonly viewFoodBillButton: Locator;
    readonly viewAlcoholBillButton: Locator;
    readonly foodBillSection: Locator;
    readonly alcoholBillSection: Locator;

    constructor(page: Page) {
        super(page);
        this.main = page.getByRole('main');
        // Connection chip in the banner ("Connecting…" → "Live") has no role of its own.
        this.liveStatus = page.getByRole('banner').getByText('Live', { exact: true });
        this.activeOrdersButton = this.main.getByRole('button', { name: /^Active orders · \d+$/ });
        this.dineInButton = this.main.getByRole('button', { name: /^🍽️ Dine-in · \d+$/ });
        this.allFilterButton = this.main.getByRole('button', { name: 'All', exact: true });
        this.billRequestedFilterButton = this.main.getByRole('button', { name: /^Bill requested( · \d+)?$/ });
        this.searchBox = this.main.getByRole('textbox', { name: /Search table, room, floor, token, guest, order #/ });
        this.detailHeading = this.main.getByRole('heading', { level: 2 });
        // Subtitle has no role: "🍽️ Dine-in · Waiter Ravi Kumar · 2 guests · opened 21 Dec, 03:58 pm[ · bill requested 04:02 pm]".
        this.detailSubtitle = this.main.getByText(/^🍽️ Dine-in · Waiter /);
        this.markBillRequestedButton = this.main.getByRole('button', { name: 'Mark bill requested' });
        this.finalPayButton = this.main.getByRole('button', { name: /FINAL PAY/ });
        this.itemsTable = this.main.getByRole('table');
        this.closedTodayButton = this.main.getByRole('button', { name: /^Closed today · \d+$/ });
        this.allServicesButton = this.main.getByRole('button', { name: /^All services · \d+$/ });
        // Any service's subtitle: "<icon> <Dine-in|Room service|Takeaway> · Waiter <name> · <g> guests · opened …[ · bill requested …]".
        this.orderSubtitle = this.main.getByText(/· Waiter .+ · \d+ guests · opened /);
        this.splitBillButton = this.main.getByRole('button', { name: 'Split Bill', exact: true });
        this.payFoodBillButton = this.main.getByRole('button', { name: 'Pay Food Bill', exact: true });
        this.payAlcoholBillButton = this.main.getByRole('button', { name: 'Pay Alcohol Bill', exact: true });
        this.viewFoodBillButton = this.main.getByRole('button', { name: 'View Food Bill', exact: true });
        this.viewAlcoholBillButton = this.main.getByRole('button', { name: 'View Alcohol Bill', exact: true });
        // Split sections are a heading plus plain-text rows; the smallest element holding the heading and the totals is the section.
        this.foodBillSection = this.main.getByText(/^Food Bill · Kitchen Items[\s\S]*Balance due\s*₹[\d,.]+/);
        this.alcoholBillSection = this.main.getByText(/^Alcohol Bill · Non-Kitchen Items[\s\S]*Balance due\s*₹[\d,.]+/);
    }

    // ---------- Locators ----------

    serviceFilter(service: 'Dine-in' | 'Room' | 'Takeaway'): Locator {
        return this.main.getByRole('button', { name: new RegExp(`${service} · \\d+$`) });
    }

    // "Total payable ₹315.00" / "Balance due ₹0.00" inside a split section.
    static sectionValue(sectionText: string, label: string): string | null {
        return sectionText.replace(/\s+/g, ' ').match(new RegExp(`${escapeRegExp(label)}\\s*(₹-?[\\d,.]+)`))?.[1] ?? null;
    }

    // Row name: "🍽️ Main Hall · Table 03 #560 ₹126 Sent to Kitchen 👤 Ravi Kumar · 3 items · just now".
    orderRow(orderNo: string): Locator {
        return this.main.getByRole('button', { name: new RegExp(`#${orderNo} `) });
    }

    detailHeadingFor(title: string): Locator {
        return this.main.getByRole('heading', { level: 2, name: title, exact: true });
    }

    finalPayButtonFor(total: string): Locator {
        return this.main.getByRole('button', { name: `💳 FINAL PAY · ${total}` });
    }

    // The Item cell's name is "<Veg|Non-Veg> <DISH>"; match the dish as a whole word sequence.
    itemRow(dish: string): Locator {
        return this.itemsTable.getByRole('row').filter({
            has: this.page.getByRole('cell', { name: new RegExp(`(^|\\s)${escapeRegExp(dish)}(\\s|$)`) }),
        });
    }

    // Toasts have no role.
    billRequestedToast(tableNumber: string): Locator {
        return this.page.getByText(`🧾 Table ${tableNumber} requested the bill.`, { exact: true });
    }

    static countIn(buttonName: string): number {
        return Number(buttonName.match(/· (\d+)\s*$/)?.[1] ?? 0);
    }

    // The filter drops its count when it is 0: "Bill requested" vs "Bill requested · 2".
    static billRequestedFilterName(count: number): string {
        return count === 0 ? 'Bill requested' : `Bill requested · ${count}`;
    }

    // Maps the waiter-style bill (same calculation) onto the cashier's labels.
    static expectedTotals(bill: BillTotals, complimentary: string | null = null): CashierTotals {
        return {
            complimentary,
            subtotal: bill.subtotal,
            taxableValue: bill.subtotal,
            cgst: bill.cgst,
            sgst: bill.sgst,
            roundOff: bill.roundOff,
            totalPayable: bill.total,
            balanceDue: bill.total,
        };
    }

    // Expected list-row name: "🍽️ <Area> · Table NN[-A] #<n> ₹<whole total> <Status> 👤 <Waiter> · <items> items".
    static orderRowName(row: OrderRowSpec): RegExp {
        return new RegExp(
            `${escapeRegExp(row.area)} · Table ${row.tableNumber}${row.part ? `-${row.part}` : ''} #${row.orderNo} ` +
            `${escapeRegExp(toWholeRupees(row.total))} ${escapeRegExp(row.status)}\\s*👤 ${escapeRegExp(row.waiterName)} · ${row.items} items`,
        );
    }

    // Expected items-table row name: "<DISH> <Status> <Qty> <Rate> <Amount>".
    static itemRowName(dish: string, status: string, qty: number, unitPrice: number, amount = formatRupees(unitPrice * qty)): RegExp {
        return new RegExp(`${escapeRegExp(dish)} ${escapeRegExp(status)} ${qty} ${escapeRegExp(formatRupees(unitPrice))} ${escapeRegExp(amount)}`);
    }

    async getActiveOrdersCount(): Promise<number> {
        return CashierPage.countIn(await this.activeOrdersButton.innerText());
    }

    async getClosedTodayCount(): Promise<number> {
        return CashierPage.countIn(await this.closedTodayButton.innerText());
    }

    // FINAL PAY → "Continue to final payment?" → the "Final pay" dialog.
    async openFinalPay(): Promise<FinalPayDialog> {
        await this.finalPayButton.click();
        return this.continueToPayment();
    }

    // Shows the bar's Food / Alcohol split (the button toggles, so it is only clicked while the split is hidden).
    async showSplitBill(): Promise<void> {
        if (!(await this.payFoodBillButton.or(this.viewFoodBillButton).first().isVisible())) {
            await this.splitBillButton.click();
        }
        await this.foodBillSection.waitFor();
    }

    async openFoodBill(): Promise<FinalPayDialog> {
        await this.showSplitBill();
        await this.payFoodBillButton.click();
        return this.continueToPayment();
    }

    async openAlcoholBill(): Promise<FinalPayDialog> {
        await this.showSplitBill();
        await this.payAlcoholBillButton.click();
        return this.continueToPayment();
    }

    private async continueToPayment(): Promise<FinalPayDialog> {
        await new ConfirmDialog(this.page).confirm('Continue');
        const dialog = new FinalPayDialog(this.page);
        await dialog.takePaymentHeading.waitFor();
        return dialog;
    }

    async getBillRequestedCount(): Promise<number> {
        return CashierPage.countIn(await this.billRequestedFilterButton.innerText());
    }

    // Opens the order's detail and waits for its heading.
    async openOrder(orderNo: string): Promise<void> {
        await this.orderRow(orderNo).click();
        await this.detailHeading.filter({ hasText: new RegExp(`Order #${orderNo}$`) }).waitFor();
    }

    async markBillRequested(): Promise<void> {
        await this.markBillRequestedButton.click();
    }

    async showBillRequested(): Promise<void> {
        await this.billRequestedFilterButton.click();
    }

    async showAll(): Promise<void> {
        await this.allFilterButton.click();
    }

    async getTotals(): Promise<CashierTotals> {
        const text = await this.main.innerText();
        const value = (label: string | RegExp): string | null => {
            const source = typeof label === 'string' ? escapeRegExp(label) : label.source;
            return text.match(new RegExp(`^${source}\\n(₹-?[\\d,.]+)$`, 'm'))?.[1] ?? null;
        };
        return {
            complimentary: value(/🎁 Complimentary \(\d+\) · not charged/),
            subtotal: value('Subtotal') ?? '',
            taxableValue: value('Taxable value') ?? '',
            cgst: value(/CGST @ [\d.]+%/) ?? '',
            sgst: value(/SGST @ [\d.]+%/) ?? '',
            roundOff: value('Round off'),
            totalPayable: value('Total payable') ?? '',
            balanceDue: value('Balance due') ?? '',
        };
    }

    // Teardown helper: settles an open order in cash so its table is freed. Returns false when the order
    // is already closed or cannot be paid (e.g. a ₹0 order whose FINAL PAY is disabled).
    async settleOrder(orderNo: string): Promise<boolean> {
        await this.showAll();
        if (!(await this.orderRow(orderNo).isVisible())) {
            return false;
        }
        await this.openOrder(orderNo);
        await this.detailHeading.filter({ hasText: `Order #${orderNo}` }).waitFor();
        if (await this.splitBillButton.isVisible()) {
            // Bar orders: a part already paid disables FINAL PAY, so settle whatever split part is still payable.
            await this.showSplitBill();
            for (const pay of [this.payFoodBillButton, this.payAlcoholBillButton]) {
                if (await pay.isVisible()) {
                    await pay.click();
                    await this.continueToPayment();
                    await new FinalPayDialog(this.page).payFullInCash();
                }
            }
            return true;
        }
        if (!(await this.finalPayButton.isEnabled())) {
            return false;
        }
        await this.openFinalPay();
        await new FinalPayDialog(this.page).payFullInCash();
        return true;
    }
}
