import { Locator, Page } from "@playwright/test";
import { BasePage } from "./BasePage";
import { SeatTableDialog } from "./SeatTableDialog";
import { OrderPage } from "./OrderPage";
import { SentOrderPage } from "./SentOrderPage";
import { RoomServiceDialog } from "./RoomServiceDialog";

export type ServiceTab = 'Dine-in' | 'Room service' | 'Takeaway';

export type TableStatus = 'Available' | 'Order Sent' | 'Billing / Closed';

export const TABLE_STATUSES: TableStatus[] = ['Available', 'Order Sent', 'Billing / Closed'];

export class HomePage extends BasePage {

    readonly signOutButton: Locator;
    readonly banner: Locator;
    readonly dineInTab: Locator;
    readonly tablesHeading: Locator;
    readonly newOrdersHeading: Locator;
    readonly acceptedHeading: Locator;
    readonly cashierSearchBox: Locator;
    readonly activeOrdersButton: Locator;
    readonly serviceTabList: Locator;
    readonly serviceTabs: Locator;
    readonly tableTiles: Locator;
    readonly liveStatus: Locator;
    readonly freeRoomTiles: Locator;
    readonly newTakeawayButton: Locator;
    readonly takeawayTiles: Locator;

    // Tile accessible names are "Table <NN>, <Status>"; the Billing / Closed label is unconfirmed, so accept either word.
    static readonly STATUS_TILE_PATTERN: Record<TableStatus, string> = {
        'Available': 'Available',
        'Order Sent': 'Order Sent',
        'Billing / Closed': '(Billing|Closed)',
    };

    // Gradient start colours per status (Billing / Closed confirmed 2026-12-17 on "Table 01, Billing").
    static readonly STATUS_COLOURS: Record<TableStatus, RegExp> = {
        'Available': /rgb\(34, 197, 94\)/,
        'Order Sent': /rgb\(251, 146, 60\)/,
        'Billing / Closed': /rgb\(148, 163, 184\)/,
    };

    constructor(page: Page) {
        super(page);
        this.signOutButton = page.getByRole('button', { name: 'Sign out' });
        this.banner = page.getByRole('banner');
        this.dineInTab = page.getByRole('tab', { name: /Dine-in/ });
        this.tablesHeading = page.getByRole('heading', { name: 'Tables', level: 2 });
        this.newOrdersHeading = page.getByRole('heading', { name: /New orders/, level: 3 });
        this.acceptedHeading = page.getByRole('heading', { name: /Accepted/, level: 3 });
        this.cashierSearchBox = page.getByRole('textbox', { name: 'Search table, room, floor, token, guest, order #, invoice…' });
        this.activeOrdersButton = page.getByRole('button', { name: /^Active orders/ });
        this.serviceTabList = page.getByRole('tablist');
        this.serviceTabs = this.serviceTabList.getByRole('tab');
        this.tableTiles = page.getByRole('button', { name: /^Table \d+, / });
        // Connection chip in the banner ("Connecting…" → "Live") has no role of its own.
        this.liveStatus = page.getByRole('banner').getByText('Live', { exact: true });
        // Only rooms with no open order are buttons named "Room NNN"; occupied rooms show their order buttons instead.
        this.freeRoomTiles = page.getByRole('main').getByRole('button', { name: /^Room \d+$/ });
        this.newTakeawayButton = page.getByRole('main').getByRole('button', { name: '＋ New takeaway' });
        // Open takeaway tiles: "TOKEN <t> <Status> ₹<amount>".
        this.takeawayTiles = page.getByRole('main').getByRole('button', { name: /^TOKEN \d+ / });
    }

    // Service tabs carry a live count badge ("🛎️ Room service 1").
    serviceTab(service: ServiceTab): Locator {
        return this.serviceTabList.getByRole('tab', { name: new RegExp(escapeRegExp(service)) });
    }

    // ---------- Room service ----------

    roomTile(roomNo: string): Locator {
        return this.page.getByRole('main').getByRole('button', { name: `Room ${roomNo}`, exact: true });
    }

    // An open room-service order: "🛎 <guest> #<n> · <Status> · <elapsed> ₹<amount>".
    roomOrderTile(orderNo: string): Locator {
        return this.page.getByRole('main').getByRole('button', { name: new RegExp(`#${orderNo} · `) });
    }

    // Opens the first free room's "New room-service order" dialog; the tile text is "<Type> ROOM NNN No open order <Floor> Tap to order".
    async openFirstFreeRoom(): Promise<{ roomNo: string; floor: string; dialog: RoomServiceDialog }> {
        await this.serviceTab('Room service').click();
        const tile = this.freeRoomTiles.first();
        await tile.waitFor();
        const text = (await tile.innerText()).replace(/\s+/g, ' ');
        const match = text.match(/ROOM (\d+) No open order (.+?) Tap to order/i);
        if (!match) {
            throw new Error(`Unexpected room tile text: "${text}"`);
        }
        await tile.click();
        const dialog = new RoomServiceDialog(this.page);
        await dialog.dialog.waitFor();
        return { roomNo: match[1], floor: match[2], dialog };
    }

    // ---------- Takeaway ----------

    async startTakeaway(): Promise<OrderPage> {
        await this.serviceTab('Takeaway').click();
        await this.newTakeawayButton.click();
        const order = new OrderPage(this.page);
        await order.emptyCartHeading.waitFor();
        return order;
    }

    areaButton(area: string): Locator {
        return this.page.getByRole('button', { name: area, exact: true });
    }

    tableTile(tableNumber: string, status?: TableStatus): Locator {
        const statusPattern = status ? HomePage.STATUS_TILE_PATTERN[status] : '.+';
        return this.page.getByRole('button', { name: new RegExp(`^Table ${tableNumber}, ${statusPattern}$`) });
    }

    // The tile's accessible name comes from aria-label "Table <NN>, <Status>".
    async getTableNumber(tile: Locator): Promise<string> {
        const label = (await tile.getAttribute('aria-label')) ?? '';
        const match = label.match(/^Table (\d+),/);
        if (!match) {
            throw new Error(`Unexpected table tile label: "${label}"`);
        }
        return match[1];
    }

    async openTable(tile: Locator): Promise<SeatTableDialog> {
        await tile.click();
        return new SeatTableDialog(this.page);
    }

    // Seats the first Available table with the default guest count and opens its empty order.
    async seatFirstAvailableTable(): Promise<{ tableNumber: string; area: string; order: OrderPage }> {
        return this.seatAvailableTable(0);
    }

    // Seats the `pick`-th Available table (wrapped by the count), e.g. a worker index so parallel workers spread out.
    async seatAvailableTable(pick: number): Promise<{ tableNumber: string; area: string; order: OrderPage }> {
        const tableNumber = await this.pickAvailableTableNumber(pick);
        const seat = await this.openTable(this.tableTile(tableNumber, 'Available'));
        await seat.dialog.waitFor();
        const area = await seat.getAreaName();
        const order = await seat.startOrder();
        await order.emptyCartHeading.waitFor();
        return { tableNumber, area, order };
    }

    async pickAvailableTableNumber(pick = 0): Promise<string> {
        const available = this.tilesWithStatus('Available');
        const count = await available.count();
        if (count === 0) {
            throw new Error('No available table');
        }
        return this.getTableNumber(available.nth(pick % count));
    }

    async selectArea(area: string): Promise<void> {
        await this.areaButton(area).click();
    }

    tilesInArea(area: string): Locator {
        return this.tableTiles.filter({ hasText: area });
    }

    // Tiles that show any configured area other than `area` (none should remain once `area` is selected).
    tilesInOtherAreas(area: string, allAreas: string[]): Locator {
        const others = allAreas.filter((name) => name !== area).map(escapeRegExp);
        return others.length === 0 ? this.tableTiles.filter({ hasText: /$^/ }) : this.tableTiles.filter({ hasText: new RegExp(others.join('|')) });
    }

    // After a split the single tile becomes "Table NN part A, <Status>" / "Table NN part B, <Status>" buttons.
    splitPartTile(tableNumber: string, part: 'A' | 'B', status?: string): Locator {
        const statusPattern = status ? escapeRegExp(status) : '.+';
        return this.page.getByRole('button', { name: new RegExp(`^Table ${tableNumber} part ${part}, ${statusPattern}$`) });
    }

    // The parts sit in a container labelled "Table NN, split into 2 parts".
    splitTable(tableNumber: string): Locator {
        return this.page.getByLabel(`Table ${tableNumber}, split into 2 parts`, { exact: true });
    }

    seatAnotherPartyButton(tableNumber: string): Locator {
        return this.splitTable(tableNumber).getByRole('button', { name: '＋ Seat another party' });
    }

    async openSplitPart(tableNumber: string, part: 'A' | 'B'): Promise<SentOrderPage> {
        await this.splitPartTile(tableNumber, part).click();
        return new SentOrderPage(this.page);
    }


    // Status cards have no role; getByText on their static "<Status> · N" copy is the only accessible hook.
    // The Billing / Closed card is labelled "Billing" (seen 2026-12-21), so it reuses the tile pattern.
    statusCard(status: TableStatus): Locator {
        return this.page.getByText(new RegExp(`^${HomePage.STATUS_TILE_PATTERN[status]} · \\d+$`));
    }

    async getStatusCardCount(status: TableStatus): Promise<number> {
        const text = await this.statusCard(status).innerText();
        return Number(text.match(/(\d+)\s*$/)?.[1] ?? NaN);
    }

    tilesWithStatus(status: TableStatus): Locator {
        const pattern = HomePage.STATUS_TILE_PATTERN[status];
        return this.page.getByRole('button', { name: new RegExp(`^Table \\d+, ${pattern}$`) });
    }

    async getStatusCardTotal(): Promise<number> {
        let total = 0;
        for (const status of TABLE_STATUSES) {
            total += await this.getStatusCardCount(status);
        }
        return total;
    }

    // Tab names carry an emoji prefix and an optional live count badge ("🍽️ Dine-in 2"); keep only the text label.
    async getTabLabel(tab: Locator): Promise<string> {
        const text = await tab.innerText();
        return text.replace(/[^\p{L}\s\/-]/gu, ' ').replace(/\s+/g, ' ').trim();
    }

    panelHeadingFor(label: string): Locator {
        const heading = /dine-in/i.test(label) ? 'Tables' : label;
        return this.page.getByRole('heading', { name: heading, level: 2, exact: true });
    }

    async selectTab(tab: Locator): Promise<void> {
        await tab.click();
    }

    async isLogoutBtnExists(): Promise<boolean> {
        await this.signOutButton.waitFor({ state: 'visible', timeout: 5000 });
        return await this.signOutButton.isVisible();
    }

    async doSignout(): Promise<void>{
        await this.signOutButton.click();
    }

}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
}
