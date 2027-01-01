import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { escapeRegExp, parseRupees } from "../utils/currency";

export type PaymentPart = 'whole' | 'half';

// Opened from the cashier's "💳 FINAL PAY" (dialog "Final pay") or, for a bar split bill, from
// "Pay Food Bill" / "Pay Alcohol Bill" (dialogs "Food Bill" / "Alcohol Bill"), after the "Continue to final payment?" confirm.
// Only one of them is open at a time.
export class FinalPayDialog extends BasePage {
    readonly dialog: Locator;
    readonly title: Locator;
    readonly orderHeading: Locator;
    readonly takePaymentHeading: Locator;
    readonly cashButton: Locator;
    readonly posButton: Locator;
    readonly freeButton: Locator;
    readonly amountBox: Locator;
    readonly halfButton: Locator;
    readonly fullButton: Locator;
    readonly cashReceivedBox: Locator;
    readonly recordCashButton: Locator;
    readonly splitPaymentNote: Locator;
    readonly posTestModeNote: Locator;
    readonly declineCheckbox: Locator;
    readonly chargePosButton: Locator;
    readonly waitingForPosHeading: Locator;
    readonly cancelPosPaymentButton: Locator;
    readonly paymentsHeading: Locator;
    readonly freeSummary: Locator;
    readonly freeReasonSelect: Locator;
    readonly freeApproverBox: Locator;
    readonly freeApproverRequiredError: Locator;
    readonly freeLimitsToday: Locator;
    readonly freeLimitsMonth: Locator;
    readonly makeBillFreeButton: Locator;
    readonly billIsZeroNote: Locator;
    readonly closeFreeBillButton: Locator;
    readonly paymentCompleteHeading: Locator;
    readonly paymentCompleteMessage: Locator;
    readonly invoiceText: Locator;
    readonly doneButton: Locator;
    readonly closeButton: Locator;

    constructor(page: Page) {
        super(page);
        this.dialog = page.getByRole('dialog', { name: /^(Final pay|Food Bill|Alcohol Bill)$/ });
        this.title = this.dialog.getByRole('heading', { level: 3 }).first();
        this.orderHeading = this.dialog.getByRole('heading', { level: 3, name: /Order #\d+$/ });
        // "Take payment", then "Take payment · split 2" once a part payment is recorded.
        this.takePaymentHeading = this.dialog.getByRole('heading', { level: 3, name: /^Take payment/ });
        this.cashButton = this.dialog.getByRole('button', { name: '💵 Cash' });
        this.posButton = this.dialog.getByRole('button', { name: '🖲️ POS Machine' });
        this.freeButton = this.dialog.getByRole('button', { name: '🎁 Free' });
        this.amountBox = this.dialog.getByRole('spinbutton', { name: /^Amount for this payment/ });
        this.halfButton = this.dialog.getByRole('button', { name: '½', exact: true });
        this.fullButton = this.dialog.getByRole('button', { name: 'Full', exact: true });
        this.cashReceivedBox = this.dialog.getByRole('spinbutton', { name: 'Cash received' });
        this.recordCashButton = this.dialog.getByRole('button', { name: /^Record cash/ });
        // Static copy with no role.
        // The amount inside the note is its own element, so only the static start is matched here.
        this.splitPaymentNote = this.dialog.getByText(/^Split payment:/);
        this.posTestModeNote = this.dialog.getByText(/TEST MODE — the payment is sent to a simulated terminal/);
        this.declineCheckbox = this.dialog.getByRole('checkbox', { name: 'Simulate a declined transaction (test)' });
        this.chargePosButton = this.dialog.getByRole('button', { name: /^Charge POS Machine/ });
        this.waitingForPosHeading = this.dialog.getByRole('heading', { name: 'Waiting for POS Machine confirmation…' });
        this.cancelPosPaymentButton = this.dialog.getByRole('button', { name: 'Cancel this payment' });
        this.paymentsHeading = this.dialog.getByRole('heading', { level: 4, name: 'Payments on this bill' });
        this.freeSummary = this.dialog.getByText(/will be set to ₹0 \(100% Free\)\./);
        // The "Reason *" label is not linked to the select; it is the only combobox in the dialog.
        this.freeReasonSelect = this.dialog.getByRole('combobox');
        this.freeApproverBox = this.dialog.getByRole('textbox', { name: 'Name of manager / supervisor' });
        this.freeApproverRequiredError = this.dialog.getByText('Enter who approved the complimentary bill.');
        this.freeLimitsToday = this.dialog.getByText(/Today: ₹[\d,.]+ → ₹[\d,.]+ of ₹[\d,.]+/);
        this.freeLimitsMonth = this.dialog.getByText(/This month: ₹[\d,.]+ → ₹[\d,.]+ of ₹[\d,.]+/);
        this.makeBillFreeButton = this.dialog.getByRole('button', { name: /Make full bill ₹0 \(100% Free\)/ });
        this.billIsZeroNote = this.dialog.getByText(/Bill is now ₹0\. Close the bill to issue the invoice\./);
        this.closeFreeBillButton = this.dialog.getByRole('button', { name: /Close bill · ₹0 — Issue invoice/ });
        this.paymentCompleteHeading = this.dialog.getByRole('heading', { name: 'Payment complete' });
        this.paymentCompleteMessage = this.dialog.getByRole('paragraph').filter({ hasText: /^Order #\d+ / });
        // "GST invoice" and the invoice number are sibling text elements with no role.
        this.invoiceText = this.dialog.getByText(/^GST invoice/).first();
        this.doneButton = this.dialog.getByRole('button', { name: 'Done' });
        this.closeButton = this.dialog.getByRole('button', { name: 'Close' });
    }

    // A totals row in the dialog summary, e.g. "Balance due" → "₹315.00".
    async getSummaryValue(label: string): Promise<string | null> {
        const text = (await this.dialog.innerText()).replace(/\s+/g, ' ');
        return text.match(new RegExp(`${escapeRegExp(label)}\\s*(₹-?[\\d,.]+)`))?.[1] ?? null;
    }

    // "Total paid" and its amount are adjacent elements; the dialog text may join them with no space.
    static totalPaidPattern(amount: string): RegExp {
        return new RegExp(`Total paid\\s*${escapeRegExp(amount)}`);
    }

    // "½" takes half of the balance rounded to whole rupees, halves going up (₹95.00 → ₹48 now, ₹47 left).
    static halfSplit(total: string): { first: number; rest: number } {
        const amount = parseRupees(total);
        const first = Math.round(amount / 2);
        return { first, rest: Math.round((amount - first) * 100) / 100 };
    }

    // A recorded payment entry, e.g. "🖲️ POS Machine · TEST… success ₹289.00" or "💵 Cash … ₹289.00".
    paymentEntry(method: 'POS Machine' | 'Cash', amount: string): Locator {
        return this.dialog.getByText(new RegExp(`${method}[\\s\\S]*${escapeRegExp(amount)}`)).last();
    }

    async choosePart(part: PaymentPart): Promise<void> {
        await (part === 'half' ? this.halfButton : this.fullButton).click();
    }

    // Selects cash for the whole balance or half of it (leaving the rest for another payment).
    async startCash(part: PaymentPart = 'whole'): Promise<void> {
        await this.cashButton.click();
        await this.choosePart(part);
    }

    async enterCashReceived(amount: number | string): Promise<void> {
        await this.cashReceivedBox.fill(String(amount));
    }

    async recordCash(): Promise<void> {
        await this.recordCashButton.click();
    }

    // Cash for the whole balance or half of it; `received` defaults to the exact amount.
    async payCash(part: PaymentPart = 'whole', received?: number): Promise<void> {
        await this.startCash(part);
        await this.enterCashReceived(received ?? (await this.amountBox.inputValue()));
        await this.recordCash();
    }

    // Charges the simulated terminal and waits for it to answer (it confirms "in a few seconds").
    async payByPos(part: PaymentPart = 'whole', simulateDecline = false): Promise<void> {
        await this.posButton.click();
        await this.choosePart(part);
        if (simulateDecline) {
            await this.declineCheckbox.check();
        }
        await this.chargePosButton.click();
        await this.waitingForPosHeading.waitFor();
        // The simulated terminal answers after a few seconds; allow more than the default action timeout.
        await this.waitingForPosHeading.waitFor({ state: 'hidden', timeout: 30_000 });
    }

    async openFree(): Promise<void> {
        await this.freeButton.click();
    }

    // Typed key by key: a plain fill() was seen not to update the app's approver binding.
    async fillFreeApproval(reason: string, approver: string): Promise<void> {
        await this.freeReasonSelect.selectOption({ label: reason });
        await this.freeApproverBox.clear();
        await this.freeApproverBox.pressSequentially(approver);
    }

    // Sets the bill to ₹0 and closes it, which issues the ₹0 invoice.
    async payAsFree(reason: string, approver: string): Promise<void> {
        await this.openFree();
        await this.fillFreeApproval(reason, approver);
        await this.makeBillFreeButton.click();
        await this.closeFreeBillButton.click();
    }

    async done(): Promise<void> {
        await this.doneButton.click();
        await this.dialog.waitFor({ state: 'hidden' });
    }

    async close(): Promise<void> {
        await this.closeButton.click();
        await this.dialog.waitFor({ state: 'hidden' });
    }

    // Pays the full balance in cash and closes the receipt.
    async payFullInCash(): Promise<void> {
        await this.payCash('whole');
        await this.paymentCompleteHeading.waitFor();
        await this.done();
    }
}
