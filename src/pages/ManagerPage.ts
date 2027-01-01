import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { escapeRegExp, parseRupees } from "../utils/currency";

export type ReportCategory = 'Both' | 'Restaurant' | 'Bar';
export type ReportService = 'All' | 'Dine-in' | 'Room service' | 'Takeaway';

export type ReportSummary = { totalBills: number; billAmount: number; cash: number; onlinePos: number };

// Manager dashboard (/manager): Overview, Alerts, Reports and Settings tabs.
export class ManagerPage extends BasePage {
    readonly main: Locator;
    readonly liveStatus: Locator;
    readonly overviewTab: Locator;
    readonly alertsTab: Locator;
    readonly reportsTab: Locator;
    readonly settingsTab: Locator;
    readonly complimentaryHeading: Locator;
    readonly complimentaryLogHeading: Locator;
    readonly logTodayButton: Locator;
    readonly logThisMonthButton: Locator;
    readonly complimentaryLogTable: Locator;
    readonly complimentaryLimitsHeading: Locator;
    readonly defaultMarkupBox: Locator;
    readonly dailyLimitBox: Locator;
    readonly monthlyLimitBox: Locator;
    readonly saveSettingsButton: Locator;
    readonly settingsSavedToast: Locator;
    readonly reportHeading: Locator;
    readonly applyDatesButton: Locator;
    readonly totalBillsLabel: Locator;
    readonly limitAlerts: Locator;
    readonly acknowledgeButtons: Locator;

    constructor(page: Page) {
        super(page);
        this.main = page.getByRole('main');
        // Connection chip in the banner ("Connecting…" → "Live") has no role of its own.
        this.liveStatus = page.getByRole('banner').getByText('Live', { exact: true });
        this.overviewTab = this.main.getByRole('button', { name: 'Overview', exact: true });
        // The tab gains the unacknowledged count when there is one: "Alerts 2".
        this.alertsTab = this.main.getByRole('button', { name: /^Alerts( \d+)?$/ });
        this.reportsTab = this.main.getByRole('button', { name: 'Reports', exact: true });
        this.settingsTab = this.main.getByRole('button', { name: 'Settings', exact: true });
        this.complimentaryHeading = this.main.getByRole('heading', { level: 3, name: 'Complimentary', exact: true });
        this.complimentaryLogHeading = this.main.getByRole('heading', { level: 3, name: 'Complimentary log' });
        this.logTodayButton = this.main.getByRole('button', { name: /^Today · \d+$/ });
        this.logThisMonthButton = this.main.getByRole('button', { name: /^This month · \d+$/ });
        this.complimentaryLogTable = this.main.getByRole('table');
        this.complimentaryLimitsHeading = this.main.getByRole('heading', { level: 3, name: 'Complimentary limits' });
        // The markup, "Per day (₹)" and "Per month (₹)" inputs have no linked labels, so they are the only
        // unnamed spinbuttons on Settings (every per-category box is named "<Category> %"), in that DOM order.
        const unnamedSpinbuttons = this.main.getByRole('spinbutton', { name: /^$/ });
        this.defaultMarkupBox = unnamedSpinbuttons.nth(0);
        this.dailyLimitBox = unnamedSpinbuttons.nth(1);
        this.monthlyLimitBox = unnamedSpinbuttons.nth(2);
        this.saveSettingsButton = this.main.getByRole('button', { name: '💾 Save settings' });
        // Toast has no role.
        this.settingsSavedToast = page.getByText('Settings saved — every screen updated', { exact: true });
        this.reportHeading = this.main.getByRole('heading', { level: 2, name: 'Sales & payment report' });
        this.applyDatesButton = this.main.getByRole('button', { name: 'Apply dates' });
        // Summary strip labels have no role; the strip renders only once the report data has loaded.
        this.totalBillsLabel = this.main.getByText('Total bills', { exact: true });
        // Alert entries are plain text blocks; each starts with "✓"/"!" then the alert title.
        this.limitAlerts = this.main.getByText(/complimentary limit exceeded/);
        this.acknowledgeButtons = this.main.getByRole('button', { name: 'Acknowledge', exact: true });
    }

    // ---------- Overview ----------

    async openOverview(): Promise<void> {
        await this.overviewTab.click();
        await this.complimentaryHeading.waitFor();
    }

    // "Today ₹280.00 / ₹1,696.00 ₹1,416.00 left" → used and limit in rupees.
    async getComplimentaryToday(): Promise<{ used: number; limit: number }> {
        const text = (await this.main.innerText()).replace(/\s+/g, ' ');
        const match = text.match(/Today\s*(₹[\d,.]+)\s*\/\s*(₹[\d,.]+)/);
        if (!match) {
            throw new Error('Complimentary "Today" figures not found on Overview');
        }
        return { used: parseRupees(match[1]), limit: parseRupees(match[2]) };
    }

    async getCollectedToday(): Promise<{ amount: number; bills: number }> {
        const text = (await this.main.innerText()).replace(/\s+/g, ' ');
        const match = text.match(/Collected today\s*(₹[\d,.]+)\s*(\d+) bills?/);
        if (!match) {
            throw new Error('"Collected today" not found on Overview');
        }
        return { amount: parseRupees(match[1]), bills: Number(match[2]) };
    }

    // One row per complimentary item: "<time> #<n> · <place> <item> <qty> ₹<value> <reason> <approved by> <marked by>".
    complimentaryLogRows(orderNo: string): Locator {
        return this.complimentaryLogTable.getByRole('row').filter({ hasText: new RegExp(`#${orderNo} · `) });
    }

    async showLogToday(): Promise<void> {
        await this.logTodayButton.click();
    }

    // ---------- Settings ----------

    async openSettings(): Promise<void> {
        await this.settingsTab.click();
        await this.complimentaryLimitsHeading.waitFor();
    }

    async getDailyLimit(): Promise<number> {
        await this.openSettings();
        return Number(await this.dailyLimitBox.inputValue());
    }

    async setDailyLimit(limit: number): Promise<void> {
        await this.openSettings();
        await this.dailyLimitBox.fill(String(limit));
        await this.saveSettingsButton.click();
        await this.settingsSavedToast.waitFor();
    }

    // ---------- Alerts ----------

    async openAlerts(): Promise<void> {
        await this.alertsTab.click();
    }

    // Alerts are listed newest first, each unacknowledged one followed by its own "Acknowledge" button.
    async acknowledgeNewestAlert(): Promise<void> {
        await this.acknowledgeButtons.first().click();
    }

    // The alert entry naming the order: "… Order #<n> · <place> · <scope> made complimentary (₹x) by <cashier>. …".
    limitAlertFor(orderNo: string): Locator {
        return this.main.getByText(new RegExp(`complimentary limit exceeded[\\s\\S]*Order #${orderNo} · `));
    }

    // ---------- Reports ----------

    async openReports(): Promise<void> {
        await this.reportsTab.click();
        await this.reportHeading.waitFor();
    }

    categoryTypeButton(category: ReportCategory): Locator {
        return this.main.getByRole('group', { name: 'Category type' }).getByRole('button', { name: category, exact: true });
    }

    serviceTypeButton(service: ReportService): Locator {
        return this.main.getByRole('group', { name: 'Service type' }).getByRole('button', { name: service, exact: true });
    }

    // Selects the filters and re-applies today's date range so the figures are fetched again.
    async filterReport(category: ReportCategory, service: ReportService = 'All'): Promise<void> {
        await this.openReports();
        await this.categoryTypeButton(category).click();
        await this.serviceTypeButton(service).click();
        await this.applyDatesButton.click();
        await this.totalBillsLabel.waitFor();
    }

    // Summary strip: "Total bills <n> Bill amount ₹x Cash ₹y Online / POS ₹z".
    async getReportSummary(): Promise<ReportSummary> {
        // Labels and values are adjacent inline elements, so innerText may join them with no space ("Total bills4").
        const text = (await this.main.innerText()).replace(/\s+/g, ' ');
        const value = (label: string): string => {
            const match = text.match(new RegExp(`${escapeRegExp(label)}\\s*(₹?[\\d,.]+)`));
            if (!match) {
                throw new Error(`"${label}" not found in the report summary`);
            }
            return match[1];
        };
        return {
            totalBills: Number(value('Total bills')),
            billAmount: parseRupees(value('Bill amount')),
            cash: parseRupees(value('Cash')),
            onlinePos: parseRupees(value('Online / POS')),
        };
    }
}
