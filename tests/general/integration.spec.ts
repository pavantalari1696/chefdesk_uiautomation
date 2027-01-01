import { test, expect } from '../../src/fixtures/pagefixtures';
import { HomePage } from '../../src/pages/HomePage';
import { SentOrderPage } from '../../src/pages/SentOrderPage';
import { CashierPage } from '../../src/pages/CashierPage';
import { sendAcceptAndRequestBill, sendOrder, sendSplitPart, splitAndSend } from '../../src/flows/order-flows';
import { billForItems, countItems } from '../../src/utils/bill-calculator';
import { escapeRegExp, formatRupees, toWholeRupees } from '../../src/utils/currency';
import data from '../data/integration-order.json';

const [IDLY, WATER] = data.mixedOrder;
const MIXED_BILL = billForItems(data.mixedOrder, data.taxRate);
const MIXED_ITEMS = countItems(data.mixedOrder);
const SPLIT_GUESTS = data.split.defaultGuests + data.split.increaseBy;

// Every scenario seats its own table and checks live counts across roles, so the scenarios run one at a time.
// Each test logs in up to three roles in separate contexts, waits on live WebSocket updates and settles its
// orders in teardown, which needs more than the 30 s default.
test.describe.configure({ mode: 'default', timeout: 240_000 });

test.describe('Group 1 — waiter places a mixed order and the KOT is generated', () => {
  test('1.1 send a kitchen + non-kitchen order and get a KOT @regression @smoke @critical', async ({ waiter, openOrders }) => {
    const { tableNumber, area, order } = await test.step('seat the first available table', async () => {
      const seated = await new HomePage(waiter).seatFirstAvailableTable();
      await expect(seated.order.tableHeading).toHaveText(`${seated.area} · Table ${seated.tableNumber}`);
      await expect(seated.order.cart.getByText('Order #', { exact: true })).toBeVisible();
      await expect(seated.order.sendToKitchenButton).toBeDisabled();
      return seated;
    });

    await test.step('add 2 × IDLY (increase in the cart)', async () => {
      await order.addDishFromCategory(IDLY.category, IDLY.dish);
      await order.increaseFromCart(IDLY.dish);
      await expect(order.cartQuantity(IDLY.dish)).toHaveText(String(IDLY.qty));
      await expect(order.cartLineTotal(IDLY.dish)).toHaveText(formatRupees(IDLY.price * IDLY.qty));
    });

    await test.step('add 1 × MINERAL WATER and check the cart totals', async () => {
      await order.addDishFromCategory(WATER.category, WATER.dish);
      await expect(order.cartQuantity(WATER.dish)).toHaveText(String(WATER.qty));
      await expect(order.cartLineTotal(WATER.dish)).toHaveText(formatRupees(WATER.price * WATER.qty));
      await expect.poll(() => order.getTotals()).toMatchObject(MIXED_BILL);
      await expect(order.roundOffLabel).toBeHidden();
    });

    const sent = await test.step('send to kitchen', async () => {
      const page = await order.sendToKitchen();
      await expect(page.sentToKitchenToast).toHaveText(/^KOT #\d+ sent to kitchen$/);
      await expect(page.orderNumber).toBeVisible();
      openOrders.push(await page.getSentOrderNumber());
      return page;
    });
    const kotNo = await sent.getToastKotNumber();

    await test.step('KOT holds only the kitchen item; water is in Direct service', async () => {
      await expect(sent.tableHeading).toHaveText(`${area} · Table ${tableNumber}`);
      await expect(sent.kotStatus(kotNo, 'New')).toBeVisible();
      const idly = sent.kotItemLine(kotNo, IDLY.qty, IDLY.dish);
      await expect(sent.lineAmount(idly)).toHaveText(formatRupees(IDLY.price * IDLY.qty));
      const water = sent.nonKitchenLine(WATER.qty, WATER.dish);
      await expect(sent.nonKitchenBlock).toContainText(/Direct service/i);
      await expect(sent.lineAmount(water)).toHaveText(formatRupees(WATER.price * WATER.qty));
      await expect(sent.kotBlock(kotNo)).not.toContainText(WATER.dish);
    });

    await test.step('totals are unchanged after sending and the footer actions are shown', async () => {
      await expect.poll(() => sent.getTotals()).toMatchObject(MIXED_BILL);
      await expect(sent.addMoreItemsButton).toBeVisible();
      await expect(sent.requestBillButton).toBeEnabled();
      await expect(sent.tablesButton).toBeVisible();
    });
  });
});

test.describe('Group 2 — kitchen receives the order in New orders', () => {
  test('2.1 the KOT shows in New orders with kitchen items only @regression @critical', async ({ kitchen, waiter, openOrders }) => {
    const before = await kitchen.getNewOrdersCount();

    const order = await test.step('waiter sends the mixed order', () => sendOrder(waiter, data.mixedOrder, openOrders));

    await test.step('kitchen gets the card live in New orders', async () => {
      await expect(kitchen.kotCardInNewOrders(order.kotNo)).toBeVisible();
      await expect(kitchen.newOrdersHeading).toHaveText(new RegExp(`New orders\\s*${before + 1}$`));
    });

    await test.step('card shows the KOT, order, waiter, guests and kitchen items only', async () => {
      const card = kitchen.kotCard(order.kotNo);
      await expect(card).toContainText(`KOT #${order.kotNo}`);
      await expect(card).toContainText(`Order #${order.orderNo} · ${order.area} · Table ${order.tableNumber}`);
      await expect(card).toContainText(`👤 ${data.waiterName}`);
      await expect(card).toContainText(`${data.defaultGuests} guests`);
      await expect(card).toContainText(`${IDLY.qty}×${IDLY.dish}`);
      await expect(card).not.toContainText(WATER.dish);
      await expect(kitchen.acceptButton(order.kotNo)).toBeEnabled();
      await expect(kitchen.reprintButton(order.kotNo)).toBeVisible();
    });
  });
});

test.describe('Group 3 — cashier sees the order with the same prices', () => {
  test('3.1 the order is in Active orders with matching lines and totals @regression @critical', async ({ cashier, waiter, openOrders }) => {
    const activeBefore = await cashier.getActiveOrdersCount();

    const order = await test.step('waiter sends the mixed order', () => sendOrder(waiter, data.mixedOrder, openOrders));

    await test.step('row appears live in Active orders', async () => {
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({
        ...order, total: MIXED_BILL.total, status: 'Sent to Kitchen', waiterName: data.waiterName, items: MIXED_ITEMS,
      }));
      await expect(cashier.activeOrdersButton).toHaveText(`Active orders · ${activeBefore + 1}`);
    });

    await test.step('detail shows the header, items and totals', async () => {
      await cashier.openOrder(order.orderNo);
      await expect(cashier.detailHeadingFor(`${order.area} · Table ${order.tableNumber} · Order #${order.orderNo}`)).toBeVisible();
      await expect(cashier.detailSubtitle).toContainText(`Waiter ${data.waiterName} · ${data.defaultGuests} guests`);
      await expect(cashier.itemRow(IDLY.dish)).toHaveAccessibleName(CashierPage.itemRowName(IDLY.dish, 'Sent', IDLY.qty, IDLY.price));
      await expect(cashier.itemRow(WATER.dish)).toHaveAccessibleName(CashierPage.itemRowName(WATER.dish, 'Sent', WATER.qty, WATER.price));
      await expect.poll(() => cashier.getTotals()).toEqual(CashierPage.expectedTotals(MIXED_BILL));
      await expect(cashier.markBillRequestedButton).toBeVisible();
      await expect(cashier.finalPayButtonFor(MIXED_BILL.total)).toBeVisible();
    });
  });
});

test.describe('Group 4 — kitchen accepts and the status reaches the waiter and cashier', () => {
  test('4.1 kitchen accepts the KOT and the card moves to Accepted @regression @critical', async ({ kitchen, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.mixedOrder, openOrders);
    await expect(kitchen.kotCardInNewOrders(order.kotNo)).toBeVisible();
    const newBefore = await kitchen.getNewOrdersCount();
    const acceptedBefore = await kitchen.getAcceptedCount();

    await kitchen.accept(order.kotNo);

    await expect(kitchen.kotCardInNewOrders(order.kotNo)).toHaveCount(0);
    await expect(kitchen.newOrdersHeading).toHaveText(new RegExp(`New orders\\s*${newBefore - 1}$`));
    await expect(kitchen.kotCardInAccepted(order.kotNo)).toBeVisible();
    await expect(kitchen.acceptedHeading).toHaveText(new RegExp(`Accepted\\s*${acceptedBefore + 1}$`));
    await expect(kitchen.acceptedButton(order.kotNo)).toBeDisabled();
  });

  test('4.2 accepted status reaches the cashier live @regression @critical', async ({ cashier, kitchen, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.mixedOrder, openOrders);
    const row = { ...order, total: MIXED_BILL.total, waiterName: data.waiterName, items: MIXED_ITEMS };

    await test.step('cashier shows Sent to Kitchen before accept', async () => {
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({ ...row, status: 'Sent to Kitchen' }));
      await cashier.openOrder(order.orderNo);
      await expect(cashier.itemRow(IDLY.dish)).toHaveAccessibleName(CashierPage.itemRowName(IDLY.dish, 'Sent', IDLY.qty, IDLY.price));
    });

    await test.step('kitchen accepts', () => kitchen.accept(order.kotNo));

    await test.step('cashier updates live; non-kitchen item stays Sent', async () => {
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({ ...row, status: 'Accepted' }));
      await expect(cashier.itemRow(IDLY.dish)).toHaveAccessibleName(CashierPage.itemRowName(IDLY.dish, 'Accepted', IDLY.qty, IDLY.price));
      await expect(cashier.itemRow(WATER.dish)).toHaveAccessibleName(CashierPage.itemRowName(WATER.dish, 'Sent', WATER.qty, WATER.price));
      await expect.poll(() => cashier.getTotals()).toEqual(CashierPage.expectedTotals(MIXED_BILL));
    });
  });

  test('4.3 accepted status reaches the waiter sent-order page live @regression @critical', async ({ kitchen, waiter, openOrders }) => {
    const { sent, kotNo } = await sendOrder(waiter, data.mixedOrder, openOrders);
    const idly = sent.kotItemLine(kotNo, IDLY.qty, IDLY.dish);
    const water = sent.nonKitchenLine(WATER.qty, WATER.dish);

    await test.step('before accept: KOT New, IDLY Sent with Cancel item', async () => {
      await expect(sent.kotStatus(kotNo, 'New')).toBeVisible();
      await expect(sent.lineStatus(idly, 'Sent')).toBeVisible();
      await expect(sent.lineCancelButton(idly)).toBeVisible();
    });

    await test.step('kitchen accepts', () => kitchen.accept(kotNo));

    await test.step('waiter updates live', async () => {
      await expect(sent.kotStatus(kotNo, 'Accepted')).toBeVisible();
      await expect(sent.lineStatus(idly, 'Accepted')).toBeVisible();
      await expect(sent.lineCancelButton(idly)).toHaveCount(0);
      await expect(sent.lineStatus(water, 'Sent')).toBeVisible();
      await expect(sent.lineCancelButton(water)).toBeVisible();
      await expect.poll(() => sent.getTotals()).toMatchObject(MIXED_BILL);
    });
  });
});

test.describe('Group 5 — bill request between waiter and cashier', () => {
  test('5.1 waiter requests the bill and the cashier is notified @regression @critical', async ({ cashier, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.mixedOrder, openOrders);
    const { sent } = order;
    await expect(cashier.orderRow(order.orderNo)).toBeVisible();
    const billRequestedBefore = await cashier.getBillRequestedCount();

    await test.step('waiter confirms the bill request', async () => {
      const dialog = await sent.requestBill();
      await expect(dialog.message).toHaveText(`Request the bill for ${order.area} · Table ${order.tableNumber}? The cashier will be notified.`);
      await dialog.confirm('Request bill');
    });

    await test.step('waiter: toast, banner and Re-request bill button', async () => {
      await expect(sent.cashierNotifiedToast).toBeVisible();
      await expect(sent.billRequestedBanner).toBeVisible();
      await expect(sent.reRequestBillButton).toBeEnabled();
      await expect(sent.requestBillButton).toHaveCount(0);
    });

    await test.step('cashier is notified live', async () => {
      await expect(cashier.billRequestedToast(order.tableNumber)).toBeVisible();
      await expect(cashier.billRequestedFilterButton).toHaveText(CashierPage.billRequestedFilterName(billRequestedBefore + 1));
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({
        ...order, total: MIXED_BILL.total, status: 'Bill Requested', waiterName: data.waiterName, items: MIXED_ITEMS,
      }));
      await cashier.showBillRequested();
      await expect(cashier.orderRow(order.orderNo)).toBeVisible();
      await cashier.showAll();
    });

    await test.step('cashier detail reflects the request', async () => {
      await cashier.openOrder(order.orderNo);
      await expect(cashier.detailSubtitle).toContainText('· bill requested');
      await expect(cashier.markBillRequestedButton).toBeHidden();
      await expect(cashier.finalPayButtonFor(MIXED_BILL.total)).toBeVisible();
    });

    await test.step('waiter grid shows the table as Billing', async () => {
      await sent.goToTables();
      await expect(new HomePage(waiter).tableTile(order.tableNumber)).toHaveAccessibleName(`Table ${order.tableNumber}, Billing`);
    });
  });

  test('5.2 cashier marks the bill requested and the waiter page updates @regression @critical', async ({ cashier, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.mixedOrder, openOrders);
    const { sent } = order;
    await expect(sent.requestBillButton).toBeEnabled();
    await expect(cashier.orderRow(order.orderNo)).toBeVisible();
    const billRequestedBefore = await cashier.getBillRequestedCount();

    await test.step('cashier marks the bill requested', async () => {
      await cashier.openOrder(order.orderNo);
      await expect(cashier.markBillRequestedButton).toBeVisible();
      await cashier.markBillRequested();
    });

    await test.step('cashier updates', async () => {
      await expect(cashier.billRequestedToast(order.tableNumber)).toBeVisible();
      await expect(cashier.billRequestedFilterButton).toHaveText(CashierPage.billRequestedFilterName(billRequestedBefore + 1));
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({
        ...order, total: MIXED_BILL.total, status: 'Bill Requested', waiterName: data.waiterName, items: MIXED_ITEMS,
      }));
      await expect(cashier.detailSubtitle).toContainText('· bill requested');
      await expect(cashier.markBillRequestedButton).toBeHidden();
    });

    await test.step('waiter updates live; lines and totals unchanged', async () => {
      await expect(sent.billRequestedBanner).toBeVisible();
      await expect(sent.reRequestBillButton).toBeEnabled();
      await expect(sent.kotItemLine(order.kotNo, IDLY.qty, IDLY.dish)).toBeVisible();
      await expect(sent.nonKitchenLine(WATER.qty, WATER.dish)).toBeVisible();
      await expect.poll(() => sent.getTotals()).toMatchObject(MIXED_BILL);
    });
  });
});

test.describe('Group 6 — add more items after a bill request', () => {
  const ALL = [...data.mixedOrder, data.addMoreItem];
  const ALL_BILL = billForItems(ALL, data.taxRate);

  test('6.1 adding items after a bill request reopens the order @regression @critical', async ({ kitchen, waiter, openOrders }) => {
    const order = await sendAcceptAndRequestBill(waiter, kitchen, data.mixedOrder, openOrders);
    await expect(order.sent.billRequestedBanner).toBeVisible();

    const more = await test.step('ADD MORE ITEMS opens the menu with an empty cart', async () => {
      const page = await order.sent.addMoreItems();
      await expect(page.allCategoryButton).toBeVisible();
      await expect(page.emptyCartHeading).toBeVisible();
      await expect(order.sent.billRequestedBanner).toBeVisible();
      await expect(page.sendToKitchenButton).toBeDisabled();
      return page;
    });

    await test.step('add VADA; running totals include sent and new lines', async () => {
      await more.addItem(data.addMoreItem);
      await expect(more.newItemsLabel).toBeVisible();
      await expect(more.cartLineTotal(data.addMoreItem.dish)).toHaveText(formatRupees(data.addMoreItem.price));
      await expect.poll(() => more.getTotals()).toMatchObject(ALL_BILL);
    });

    const sent = await more.sendToKitchen();

    await test.step('additional KOT is sent and the order is reopened', async () => {
      await expect(sent.additionalKotToast).toBeVisible();
      const kot2 = await sent.getKotNumberFromToast(sent.additionalKotToast);
      expect(kot2).not.toBe(order.kotNo);
      await expect(sent.kotHeader(kot2)).toContainText('additional');
      await expect(sent.kotStatus(kot2, 'New')).toBeVisible();
      const vada = sent.kotItemLine(kot2, data.addMoreItem.qty, data.addMoreItem.dish);
      await expect(sent.lineStatus(vada, 'Sent')).toBeVisible();
      await expect(sent.lineAmount(vada)).toHaveText(formatRupees(data.addMoreItem.price));
      await expect(sent.kotStatus(order.kotNo, 'Accepted')).toBeVisible();
      await expect(sent.billRequestedBanner).toBeHidden();
      await expect(sent.requestBillButton).toBeEnabled();
      await expect.poll(() => sent.getTotals()).toMatchObject(ALL_BILL);
    });
  });

  test('6.2 the reopened order reaches the cashier and the kitchen @regression @critical', async ({ cashier, kitchen, waiter, openOrders }) => {
    const order = await sendAcceptAndRequestBill(waiter, kitchen, data.mixedOrder, openOrders);
    const row = { ...order, waiterName: data.waiterName };

    await cashier.openOrder(order.orderNo);
    await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({
      ...row, total: MIXED_BILL.total, status: 'Bill Requested', items: MIXED_ITEMS,
    }));
    await expect(cashier.markBillRequestedButton).toBeHidden();
    const billRequestedBefore = await cashier.getBillRequestedCount();

    const kot2 = await test.step('waiter adds VADA and sends', () => order.sent.addMoreAndSend([data.addMoreItem]));

    await test.step('cashier: status drops back from Bill Requested', async () => {
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(CashierPage.orderRowName({
        ...row, total: ALL_BILL.total, status: 'Accepted', items: countItems(ALL),
      }));
      await expect(cashier.billRequestedFilterButton).toHaveText(CashierPage.billRequestedFilterName(billRequestedBefore - 1));
      await expect(cashier.markBillRequestedButton).toBeVisible();
      await expect(cashier.finalPayButtonFor(ALL_BILL.total)).toBeVisible();
      await expect(cashier.itemRow(data.addMoreItem.dish)).toHaveAccessibleName(
        CashierPage.itemRowName(data.addMoreItem.dish, 'Sent', data.addMoreItem.qty, data.addMoreItem.price),
      );
      await expect.poll(() => cashier.getTotals()).toEqual(CashierPage.expectedTotals(ALL_BILL));
    });

    await test.step('kitchen: additional KOT card in New orders', async () => {
      await expect(kitchen.kotCardInNewOrders(kot2)).toBeVisible();
      const card = kitchen.kotCard(kot2);
      await expect(card).toContainText(`Order #${order.orderNo} · ${order.area} · Table ${order.tableNumber}`);
      await expect(card).toContainText(`${data.addMoreItem.qty}×${data.addMoreItem.dish}`);
      await expect(card).toContainText('ADDITIONAL ORDER · KOT 2 of order');
    });
  });
});

test.describe('Group 7 — cancel item', () => {
  test('7.1 waiter cancels an unaccepted kitchen item and all roles update @regression @critical', async ({ kitchen, cashier, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.mixedOrder, openOrders);
    const { sent, kotNo } = order;
    const remaining = billForItems([WATER], data.taxRate);

    await cashier.openOrder(order.orderNo);
    await expect(kitchen.kotCardInNewOrders(kotNo)).toBeVisible();
    const newBefore = await kitchen.getNewOrdersCount();
    const idly = sent.kotItemLine(kotNo, IDLY.qty, IDLY.dish);

    await test.step('waiter cancels IDLY with a reason', async () => {
      const dialog = await sent.cancelItem(idly);
      await expect(dialog.message).toHaveText(`Cancel ${IDLY.qty} × ${IDLY.dish}? The kitchen has not accepted it yet.`);
      await expect(dialog.reasonBox).toBeVisible();
      await dialog.fillReason(data.cancelReason);
      await dialog.confirm('Cancel item');
    });

    await test.step('waiter: line and KOT cancelled, totals exclude IDLY', async () => {
      await expect(sent.itemCancelledToast).toBeVisible();
      await expect(sent.lineStatus(idly, 'Cancelled')).toBeVisible();
      await expect(sent.lineCancelButton(idly)).toHaveCount(0);
      await expect(sent.kotStatus(kotNo, 'Cancelled')).toBeVisible();
      await expect(sent.reprintKotButton(kotNo)).toHaveCount(0);
      await expect.poll(() => sent.getTotals()).toMatchObject(remaining);
    });

    await test.step('kitchen: card removed live', async () => {
      await expect(kitchen.kotCard(kotNo)).toHaveCount(0);
      await expect(kitchen.newOrdersHeading).toHaveText(new RegExp(`New orders\\s*${newBefore - 1}$`));
    });

    await test.step('cashier: IDLY cancelled, totals exclude it', async () => {
      await expect(cashier.itemRow(IDLY.dish)).toHaveAccessibleName(CashierPage.itemRowName(IDLY.dish, 'Cancelled', IDLY.qty, IDLY.price));
      await expect.poll(() => cashier.getTotals()).toEqual(CashierPage.expectedTotals(remaining));
      await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(
        new RegExp(`#${order.orderNo} ${escapeRegExp(toWholeRupees(remaining.total))} .*· ${WATER.qty} items`),
      );
    });
  });

  test('7.2 dismissing the cancel dialog keeps the item @regression', async ({ waiter, openOrders }) => {
    const { sent, kotNo } = await sendOrder(waiter, data.mixedOrder, openOrders);
    const idly = sent.kotItemLine(kotNo, IDLY.qty, IDLY.dish);

    for (const dismiss of ['cancel', 'close'] as const) {
      await test.step(`dismiss with ${dismiss}`, async () => {
        const dialog = await sent.cancelItem(idly);
        await expect(dialog.dialog).toBeVisible();
        await (dismiss === 'cancel' ? dialog.cancel() : dialog.close());
        await expect(dialog.dialog).toBeHidden();
        await expect(sent.lineStatus(idly, 'Sent')).toBeVisible();
        await expect(sent.lineCancelButton(idly)).toBeVisible();
        await expect(sent.kotStatus(kotNo, 'New')).toBeVisible();
        await expect.poll(() => sent.getTotals()).toMatchObject(MIXED_BILL);
      });
    }
  });

  test('7.3 an accepted kitchen item cannot be cancelled by the waiter @regression', async ({ kitchen, waiter, openOrders }) => {
    const { sent, kotNo } = await sendOrder(waiter, data.mixedOrder, openOrders);
    await kitchen.accept(kotNo);

    const idly = sent.kotItemLine(kotNo, IDLY.qty, IDLY.dish);
    await expect(sent.lineStatus(idly, 'Accepted')).toBeVisible();
    await expect(sent.kotBlock(kotNo).getByRole('button', { name: 'Cancel item' })).toHaveCount(0);
    await expect(sent.lineCancelButton(sent.nonKitchenLine(WATER.qty, WATER.dish))).toBeVisible();
  });

  test('7.4 cancelling a non-kitchen item after a bill request resets the bill request @regression', async ({ cashier, waiter, openOrders }) => {
    const order = await sendOrder(waiter, data.nonKitchenOrder, openOrders);
    const { sent } = order;
    const [tea, softDrink] = data.nonKitchenOrder;
    const remaining = billForItems([softDrink], data.taxRate);

    await sent.requestBillAndConfirm();
    await expect(sent.billRequestedBanner).toBeVisible();
    await expect(cashier.orderRow(order.orderNo)).toHaveAccessibleName(/ Bill Requested /);
    const billRequestedBefore = await cashier.getBillRequestedCount();
    const teaLine = sent.nonKitchenLine(tea.qty, tea.dish);

    await test.step('cancel TEA (no kitchen sentence in the dialog)', async () => {
      const dialog = await sent.cancelItem(teaLine);
      await expect(dialog.message).toHaveText(`Cancel ${tea.qty} × ${tea.dish}?`);
      await dialog.confirm('Cancel item');
    });

    await test.step('waiter: TEA cancelled and the bill request is cleared', async () => {
      await expect(sent.itemCancelledToast).toBeVisible();
      await expect(sent.lineStatus(teaLine, 'Cancelled')).toBeVisible();
      await expect.poll(() => sent.getTotals()).toMatchObject(remaining);
      await expect(sent.roundOffLabel).toBeHidden();
      await expect(sent.billRequestedBanner).toBeHidden();
      await expect(sent.reRequestBillButton).toHaveCount(0);
      await expect(sent.requestBillButton).toBeEnabled();
    });

    await test.step('cashier: total drops and the order leaves Bill requested', async () => {
      const row = cashier.orderRow(order.orderNo);
      await expect(row).toHaveAccessibleName(new RegExp(`#${order.orderNo} ${escapeRegExp(toWholeRupees(remaining.total))} `));
      await expect(row).not.toHaveAccessibleName(/Bill Requested/);
      await expect(cashier.billRequestedFilterButton).toHaveText(CashierPage.billRequestedFilterName(billRequestedBefore - 1));
      await cashier.openOrder(order.orderNo);
      await expect(cashier.detailSubtitle).not.toContainText('bill requested');
      await expect(cashier.markBillRequestedButton).toBeVisible();
      await expect(cashier.finalPayButtonFor(remaining.total)).toBeVisible();
      await expect(cashier.itemRow(tea.dish)).toHaveAccessibleName(new RegExp(`${escapeRegExp(tea.dish)} Cancelled`));
    });
  });

  test('7.5 cancelling every item frees the order and table @regression', async ({ cashier, waiter, openOrders }) => {
    test.info().annotations.push({ type: 'defect', description: data.defects.emptyOrderStuck });
    // Known defect: the ₹0 order stays in Active orders with FINAL PAY disabled and the table stays occupied.
    test.fail(true, data.defects.emptyOrderStuck);

    const order = await sendOrder(waiter, [data.singleKitchenItem], openOrders);
    const { sent, kotNo } = order;
    const line = sent.kotItemLine(kotNo, data.singleKitchenItem.qty, data.singleKitchenItem.dish);

    const dialog = await sent.cancelItem(line);
    await dialog.confirm('Cancel item');
    await expect(sent.itemCancelledToast).toBeVisible();
    await expect(sent.kotStatus(kotNo, 'Cancelled')).toBeVisible();

    await expect(cashier.orderRow(order.orderNo)).toHaveCount(0);
    await sent.goToTables();
    await expect(new HomePage(waiter).tableTile(order.tableNumber, 'Available')).toBeVisible();
  });
});

test.describe('Group 9 — split table', () => {
  const ITEM_B = data.split.item;
  const BILL_B = billForItems([ITEM_B], data.taxRate);

  test('9.1 splitting a table seats a second party with its own order and KOT @regression @critical', async ({ kitchen, cashier, waiter, openOrders }) => {
    const partA = await sendOrder(waiter, data.mixedOrder, openOrders);
    await expect(cashier.orderRow(partA.orderNo)).toBeVisible();
    const activeBefore = await cashier.getActiveOrdersCount();

    const orderB = await test.step('split dialog seats a second party', async () => {
      const dialog = await partA.sent.splitTable();
      await expect(dialog.heading(partA.tableNumber)).toBeVisible();
      await expect(dialog.areaName).toHaveText(partA.area);
      await expect(dialog.explanation).toBeVisible();
      await expect(dialog.guestCount).toHaveText(String(data.split.defaultGuests));
      await dialog.increaseGuests(data.split.increaseBy);
      await expect(dialog.guestCount).toHaveText(String(SPLIT_GUESTS));
      const order = await dialog.splitAndStartOrder();
      await expect(order.tableHeading).toHaveText(`${partA.area} · Table ${partA.tableNumber}-?`);
      await expect(order.emptyCartHeading).toBeVisible();
      await expect(order.sendToKitchenButton).toBeDisabled();
      return order;
    });

    const { orderNoB, kotNoB, sentB } = await test.step('send part B', () => sendSplitPart(orderB, [ITEM_B], openOrders));

    await test.step('waiter: part B has its own order, KOT and totals', async () => {
      await expect(sentB.tableHeading).toHaveText(`${partA.area} · Table ${partA.tableNumber}-B`);
      expect(orderNoB).not.toBe(partA.orderNo);
      await expect(sentB.kotStatus(kotNoB, 'New')).toBeVisible();
      const line = sentB.kotItemLine(kotNoB, ITEM_B.qty, ITEM_B.dish);
      await expect(sentB.lineAmount(line)).toHaveText(formatRupees(ITEM_B.price));
      // Part B's cart briefly shows the item twice after the first send; poll until it settles.
      await expect.poll(() => sentB.getTotals()).toMatchObject(BILL_B);
    });

    await test.step('kitchen: part B card and part A relabelled', async () => {
      const cardB = kitchen.kotCard(kotNoB);
      await expect(cardB).toContainText(`Order #${orderNoB} · ${partA.area} · Table ${partA.tableNumber}-B`);
      await expect(cardB).toContainText(`${SPLIT_GUESTS} guests`);
      await expect(cardB).toContainText(`${ITEM_B.qty}×${ITEM_B.dish}`);
      await expect(kitchen.kotCard(partA.kotNo)).toContainText(`Table ${partA.tableNumber}-A`);
    });

    await test.step('cashier: two rows, each with its own FINAL PAY', async () => {
      await expect(cashier.orderRow(partA.orderNo)).toHaveAccessibleName(
        new RegExp(`Table ${partA.tableNumber}-A #${partA.orderNo} ${escapeRegExp(toWholeRupees(MIXED_BILL.total))} `),
      );
      await expect(cashier.orderRow(orderNoB)).toHaveAccessibleName(CashierPage.orderRowName({
        area: partA.area, tableNumber: partA.tableNumber, part: 'B', orderNo: orderNoB,
        total: BILL_B.total, status: 'Sent to Kitchen', waiterName: data.waiterName, items: ITEM_B.qty,
      }));
      await expect(cashier.activeOrdersButton).toHaveText(`Active orders · ${activeBefore + 1}`);
      await cashier.openOrder(orderNoB);
      await expect(cashier.finalPayButtonFor(BILL_B.total)).toBeVisible();
      await cashier.openOrder(partA.orderNo);
      await expect(cashier.finalPayButtonFor(MIXED_BILL.total)).toBeVisible();
    });
  });

  test('9.2 the split table shows both parts on the waiter grid @regression', async ({ waiter, openOrders }) => {
    const partA = await sendOrder(waiter, data.mixedOrder, openOrders);
    const { orderNoB, sentB } = await splitAndSend(partA, data.split.increaseBy, [ITEM_B], openOrders);
    const home = new HomePage(waiter);
    const nn = partA.tableNumber;

    await test.step('grid shows part A, part B and Seat another party', async () => {
      await expect.poll(() => sentB.getTotals()).toMatchObject(BILL_B);
      await sentB.goToTables();
      await expect(home.tableTile(nn)).toHaveCount(0);
      const tileA = home.splitPartTile(nn, 'A', 'Order Sent');
      await expect(tileA).toContainText(`#${partA.orderNo} · ${data.defaultGuests} guests · ${data.waiterName}`);
      await expect(tileA).toContainText(toWholeRupees(MIXED_BILL.total));
      const tileB = home.splitPartTile(nn, 'B', 'Order Sent');
      await expect(tileB).toContainText(`#${orderNoB} · ${SPLIT_GUESTS} guests · ${data.waiterName}`);
      await expect(tileB).toContainText(toWholeRupees(BILL_B.total));
      await expect(home.seatAnotherPartyButton(nn)).toBeVisible();
    });

    await test.step('part B tile opens part B', async () => {
      const opened: SentOrderPage = await home.openSplitPart(nn, 'B');
      await expect(opened.tableHeading).toHaveText(`${partA.area} · Table ${nn}-B`);
      await expect(opened.orderNumber).toHaveText(`Order #${orderNoB}`);
    });
  });
});
