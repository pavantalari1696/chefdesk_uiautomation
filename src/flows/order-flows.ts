import { Page } from "@playwright/test";
import { HomePage } from "../pages/HomePage";
import { KitchenPage } from "../pages/KitchenPage";
import { OrderLine, OrderPage } from "../pages/OrderPage";
import { SentOrderPage } from "../pages/SentOrderPage";

// Cross-page waiter flows. Like page objects, they contain no assertions; each step waits for its own result.
// Every order sent is pushed onto `openOrders` so the fixture can settle it in teardown.

export type SentOrder = { tableNumber: string; area: string; orderNo: string; kotNo: string; sent: SentOrderPage };

export type SplitOrder = { orderNoB: string; kotNoB: string; sentB: SentOrderPage };

export async function sendItems(order: OrderPage, items: OrderLine[], openOrders: string[]): Promise<SentOrderPage> {
    const sent = await order.addItemsAndSend(items);
    openOrders.push(await sent.getSentOrderNumber());
    return sent;
}

// "Sent mixed order" setup: seat the first available table, add the items and send them.
// kotNo is '' when no item goes to the kitchen.
export async function sendOrder(waiter: Page, items: OrderLine[], openOrders: string[]): Promise<SentOrder> {
    const { tableNumber, area, order } = await new HomePage(waiter).seatFirstAvailableTable();
    const sent = await sendItems(order, items, openOrders);
    const orderNo = await sent.getSentOrderNumber();
    let kotNo = '';
    if (items.some((i) => i.kitchen)) {
        await sent.kotNumbers.first().waitFor();
        kotNo = await sent.getKotNumber();
    }
    return { tableNumber, area, orderNo, kotNo, sent };
}

// Sends the order, has the kitchen accept its KOT and the waiter request the bill.
export async function sendAcceptAndRequestBill(waiter: Page, kitchen: KitchenPage, items: OrderLine[], openOrders: string[]): Promise<SentOrder> {
    const order = await sendOrder(waiter, items, openOrders);
    await kitchen.accept(order.kotNo);
    await order.sent.kotStatus(order.kotNo, 'Accepted').waitFor();
    await order.sent.requestBillAndConfirm();
    return order;
}

// Splits part A's table, seats `extraGuests` more than the dialog default for part B and sends its items.
export async function splitAndSend(partA: SentOrder, extraGuests: number, items: OrderLine[], openOrders: string[]): Promise<SplitOrder> {
    const dialog = await partA.sent.splitTable();
    await dialog.increaseGuests(extraGuests);
    const order = await dialog.splitAndStartOrder();
    await order.emptyCartHeading.waitFor();
    return sendSplitPart(order, items, openOrders);
}

// Sends the first items of a freshly split part and reads its order and KOT numbers.
export async function sendSplitPart(order: OrderPage, items: OrderLine[], openOrders: string[]): Promise<SplitOrder> {
    const sentB = await sendItems(order, items, openOrders);
    await sentB.kotNumbers.first().waitFor();
    return { orderNoB: await sentB.getSentOrderNumber(), kotNoB: await sentB.getKotNumber(), sentB };
}
