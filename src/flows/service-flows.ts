import { Page } from "@playwright/test";
import { HomePage, ServiceTab } from "../pages/HomePage";
import { OrderLine, OrderPage } from "../pages/OrderPage";
import { OtherItem } from "../pages/OtherItemDialog";
import { SentOrderPage } from "../pages/SentOrderPage";

// Waiter flows for every service (dine-in, room service, takeaway). Like page objects, they contain no assertions.

export type StartedOrder = {
    order: OrderPage;
    service: ServiceTab;
    // Cart heading once the order is sent: "<Area> · Table NN" / "Room NNN · <Floor>" / not checked for takeaway.
    place: string;
    tableNumber?: string;
    roomNo?: string;
};

export type PlacedOrder = StartedOrder & { orderNo: string; kotNo: string; sent: SentOrderPage };

// Opens a new empty order: the first Available table, the first free room, or a new takeaway.
export async function startOrder(waiter: Page, service: ServiceTab, guestName?: string): Promise<StartedOrder> {
    const home = new HomePage(waiter);
    if (service === 'Dine-in') {
        await home.serviceTab('Dine-in').click();
        const { tableNumber, area, order } = await home.seatFirstAvailableTable();
        return { order, service, place: `${area} · Table ${tableNumber}`, tableNumber };
    }
    if (service === 'Room service') {
        const { roomNo, floor, dialog } = await home.openFirstFreeRoom();
        const order = await dialog.startOrder(guestName);
        return { order, service, place: `Room ${roomNo} · ${floor}`, roomNo };
    }
    const order = await home.startTakeaway();
    return { order, service, place: 'Takeaway' };
}

// Sends whatever is in the cart, records the order for teardown and reads its KOT number when it has kitchen items.
export async function sendStarted(started: StartedOrder, openOrders: string[], hasKitchenItems: boolean): Promise<PlacedOrder> {
    const sent = await started.order.sendToKitchen();
    await sent.orderNumber.waitFor();
    const orderNo = await sent.getSentOrderNumber();
    openOrders.push(orderNo);
    let kotNo = '';
    if (hasKitchenItems) {
        await sent.kotNumbers.first().waitFor();
        kotNo = await sent.getKotNumber();
    }
    return { ...started, orderNo, kotNo, sent };
}

// Adds the menu items and the "other" items to an open cart, sends them and records the order for teardown.
export async function addAndSend(started: StartedOrder, menu: OrderLine[], others: OtherItem[], openOrders: string[]): Promise<PlacedOrder> {
    await started.order.addItems(menu);
    await started.order.addOtherItems(others);
    return sendStarted(started, openOrders, menu.some((i) => i.kitchen) || others.some((i) => i.kitchen));
}

export async function placeOrder(
    waiter: Page,
    service: ServiceTab,
    menu: OrderLine[],
    others: OtherItem[],
    openOrders: string[],
    guestName?: string,
): Promise<PlacedOrder> {
    return addAndSend(await startOrder(waiter, service, guestName), menu, others, openOrders);
}
