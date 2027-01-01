import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";

// Kitchen display (/kitchen). KOT cards and columns are plain divs with no role, label or data-test-id,
// so they are scoped with getByText on a regex that spans the whole card; the smallest matching element is the card.
export class KitchenPage extends BasePage {
    readonly main: Locator;
    readonly liveStatus: Locator;
    readonly newOrdersHeading: Locator;
    readonly acceptedHeading: Locator;

    constructor(page: Page) {
        super(page);
        this.main = page.getByRole('main');
        // Connection chip in the banner ("Connecting…" → "Live") has no role of its own.
        this.liveStatus = page.getByRole('banner').getByText('Live', { exact: true });
        this.newOrdersHeading = this.main.getByRole('heading', { level: 3, name: /New orders/ });
        this.acceptedHeading = this.main.getByRole('heading', { level: 3, name: /Accepted/ });
    }

    // Card text is "KOT #<k>Order #<n> · <Area> · Table NN👤 …<qty>×<DISH>…"; "×" only appears in the item lines.
    kotCard(kotNo: string): Locator {
        return this.main.getByText(new RegExp(`^KOT #${kotNo}(?!\\d)[\\s\\S]*×`));
    }

    // The column holding the card; the text between the heading and the card must not cross into the other column.
    kotCardInNewOrders(kotNo: string): Locator {
        return this.main.getByText(new RegExp(`^🆕 New orders((?!✅ Accepted)[\\s\\S])*KOT #${kotNo}(?!\\d)`));
    }

    kotCardInAccepted(kotNo: string): Locator {
        return this.main.getByText(new RegExp(`^✅ Accepted[\\s\\S]*KOT #${kotNo}(?!\\d)`));
    }

    acceptButton(kotNo: string): Locator {
        return this.kotCard(kotNo).getByRole('button', { name: '✔ ACCEPT ORDER' });
    }

    acceptedButton(kotNo: string): Locator {
        return this.kotCard(kotNo).getByRole('button', { name: 'Accepted', exact: true });
    }

    reprintButton(kotNo: string): Locator {
        return this.kotCard(kotNo).getByRole('button', { name: '🖨 Reprint KOT' });
    }

    static countIn(headingName: string): number {
        return Number(headingName.match(/(\d+)\s*$/)?.[1] ?? NaN);
    }

    async getNewOrdersCount(): Promise<number> {
        return KitchenPage.countIn(await this.newOrdersHeading.innerText());
    }

    async getAcceptedCount(): Promise<number> {
        return KitchenPage.countIn(await this.acceptedHeading.innerText());
    }

    // Accepts the KOT and waits until its button turns into the disabled "Accepted".
    async accept(kotNo: string): Promise<void> {
        await this.acceptButton(kotNo).click();
        await this.acceptedButton(kotNo).waitFor();
    }
}
