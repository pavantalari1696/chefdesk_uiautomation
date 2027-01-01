import { test, expect } from '../../src/fixtures/pagefixtures';
import { HomePage } from '../../src/pages/HomePage';
import { CashierPage } from '../../src/pages/CashierPage';
import { FinalPayDialog } from '../../src/pages/FinalPayDialog';
import { addAndSend, placeOrder, startOrder } from '../../src/flows/service-flows';
import { billForItems } from '../../src/utils/bill-calculator';
import { escapeRegExp, formatRupees, parseRupees, toWholeRupees } from '../../src/utils/currency';
import { line, roomLine } from '../../src/utils/order-lines';
import data from '../data/e2e-orders.json';

const MENU = data.restaurantMenu;
const OTHER = data.otherItems;
const TAX = data.taxRate;
const FREE = data.complimentary;

// Each scenario logs in up to four roles, waits on live WebSocket updates and settles its orders in
// teardown, so the scenarios run one at a time and need far more than the 30 s default. worker=1
test.describe.configure({ mode: 'default', timeout: 300_000 });

test.describe('Group 1 — restaurant dine-in (waiter → kitchen → cashier)', () => {
  test('1.1 menu + other item, kitchen accepts, paid fully in cash @regression @smoke @critical', async ({ waiter, kitchen, cashier, openOrders }) => {
    const menu = [line(MENU.idly, 2), line(MENU.water)];
    const others = [OTHER.kitchenCurry];
    const bill = billForItems([...menu, ...others], TAX);

    const started = await test.step('seat the first available table', async () => {
      const s = await startOrder(waiter, 'Dine-in');
      await expect(s.order.sendToKitchenButton).toBeDisabled();
      return s;
    });

    await test.step('add the menu items and a kitchen "other" item', async () => {
      await started.order.addItems(menu);
      const dialog = await started.order.openOtherItem();
      await expect(dialog.priceNote).toBeVisible();
      await dialog.add(OTHER.kitchenCurry);
      await expect(started.order.cartQuantity(OTHER.kitchenCurry.dish)).toHaveText(String(OTHER.kitchenCurry.qty));
      await expect(started.order.cartLineTotal(OTHER.kitchenCurry.dish)).toHaveText(formatRupees(OTHER.kitchenCurry.price * OTHER.kitchenCurry.qty));
      await expect.poll(() => started.order.getTotals()).toMatchObject(bill);
    });

    const placed = await test.step('send to kitchen', () => addAndSend(started, [], [], openOrders).then(async (p) => {
      await expect(p.sent.tableHeading).toHaveText(started.place);
      return { ...p, kotNo: await p.sent.getKotNumber() };
    }));

    await test.step('kitchen gets kitchen items only and accepts', async () => {
      const card = kitchen.kotCard(placed.kotNo);
      await expect(card).toContainText(/2×\s*IDLY/);
      await expect(card).toContainText(/2×\s*QA SPECIAL CURRY/);
      await expect(card).not.toContainText(MENU.water.dish);
      await kitchen.accept(placed.kotNo);
      await expect(placed.sent.kotStatus(placed.kotNo, 'Accepted')).toBeVisible();
    });

    const closedBefore = await test.step('cashier sees the same bill', async () => {
      await cashier.openOrder(placed.orderNo);
      await expect.poll(() => cashier.getTotals()).toMatchObject(CashierPage.expectedTotals(bill));
      await expect(cashier.itemRow(OTHER.kitchenCurry.dish)).toContainText(formatRupees(200));
      return cashier.getClosedTodayCount();
    });

    await test.step('cashier pays the full bill in cash', async () => {
      const pay = await cashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.paymentCompleteMessage).toContainText(`Order #${placed.orderNo}`);
      await expect(pay.invoiceText).toBeVisible();
      await expect(pay.dialog).toContainText(/GST invoice\s*\S+\/\d+/);
      await expect(pay.dialog).toContainText(FinalPayDialog.totalPaidPattern(bill.total));
      await pay.done();
      await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
      await expect(cashier.closedTodayButton).toHaveText(`Closed today · ${closedBefore + 1}`);
    });

    await test.step('the waiter sees the table free again', async () => {
      // Closing the bill returns the waiter to the table grid on its own.
      await expect(new HomePage(waiter).tableTile(placed.tableNumber!, 'Available')).toBeVisible();
    });
  });

  test('1.2 paid by POS without the kitchen accepting @regression @critical', async ({ waiter, cashier, openOrders }) => {
    const menu = [line(MENU.idly), line(MENU.tea)];
    const others = [OTHER.napkins];
    const bill = billForItems([...menu, ...others], TAX);
    const placed = await test.step('send dine-in order with a non-kitchen other item', () => placeOrder(waiter, 'Dine-in', menu, others, openOrders));

    await test.step('the non-kitchen other item is served directly', async () => {
      await expect(placed.sent.nonKitchenLine(OTHER.napkins.qty, OTHER.napkins.dish)).toBeVisible();
      await expect(placed.sent.kotBlock(placed.kotNo)).not.toContainText(OTHER.napkins.dish);
      await expect(placed.sent.kotStatus(placed.kotNo, 'New')).toBeVisible();
    });

    await test.step('cashier charges the full bill on the POS terminal', async () => {
      await cashier.openOrder(placed.orderNo);
      const pay = await cashier.openFinalPay();
      await pay.posButton.click();
      await expect(pay.posTestModeNote).toBeVisible();
      await expect(pay.chargePosButton).toHaveText(`Charge POS Machine ${bill.total}`);
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.dialog).toContainText(/POS Machine · TEST\w+/);
      await pay.done();
      await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('1.3 a declined POS charge leaves the bill unpaid, then cash settles it @regression', async ({ waiter, cashier, openOrders }) => {
    const menu = [line(MENU.idly)];
    const bill = billForItems(menu, TAX);
    const placed = await placeOrder(waiter, 'Dine-in', menu, [], openOrders);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();

    await test.step('simulate a declined POS charge', async () => {
      await pay.payByPos('whole', true);
      await expect(pay.paymentCompleteHeading).toBeHidden();
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(bill.total);
    });

    await test.step('retry in cash', async () => {
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });
  });

  test('1.4 split payment: half cash with change, rest by POS @regression @critical', async ({ waiter, cashier, manager, openOrders }) => {
    const menu = [line(MENU.idly, 2), line(MENU.water)];
    const bill = billForItems(menu, TAX);
    const { first: half, rest } = FinalPayDialog.halfSplit(bill.total);

    const before = await test.step('note the restaurant dine-in report', async () => {
      await manager.filterReport('Restaurant', 'Dine-in');
      return manager.getReportSummary();
    });
    const placed = await placeOrder(waiter, 'Dine-in', menu, [], openOrders);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();

    await test.step('record half in cash from a ₹500 note', async () => {
      await pay.startCash('half');
      await expect(pay.amountBox).toHaveValue(String(half));
      await expect(pay.splitPaymentNote).toBeVisible();
      await expect(pay.dialog).toContainText(new RegExp(`Split payment:\\s*${escapeRegExp(formatRupees(rest))}\\s*will remain for another method\\.`));
      await pay.enterCashReceived(data.cashTendered);
      await expect.poll(() => pay.getSummaryValue('Change')).toBe(formatRupees(data.cashTendered - half));
      await expect(pay.recordCashButton).toHaveText(`Record cash ${formatRupees(half)}`);
      await pay.recordCash();
      await expect(pay.takePaymentHeading).toHaveText(/split 2/);
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(formatRupees(rest));
      await expect(pay.paymentCompleteHeading).toBeHidden();
    });

    await test.step('charge the rest on POS', async () => {
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('manager report books half as cash and half as POS', async () => {
      await expect.poll(async () => {
        await manager.filterReport('Restaurant', 'Dine-in');
        const now = await manager.getReportSummary();
        return { cash: now.cash - before.cash, pos: now.onlinePos - before.onlinePos };
      }).toEqual({ cash: half, pos: rest });
    });
  });

  test('1.5 full bill free needs an approver and is logged for the manager @regression', async ({ waiter, cashier, manager, openOrders }) => {
    const menu = [line(MENU.tea)];
    const bill = billForItems(menu, TAX);
    await manager.openOverview();
    const usedBefore = (await manager.getComplimentaryToday()).used;
    const placed = await placeOrder(waiter, 'Dine-in', menu, [], openOrders);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();

    await test.step('Free without an approver is rejected', async () => {
      await pay.openFree();
      await expect(pay.freeSummary).toHaveText(`🎁 Entire bill (${bill.total}) will be set to ₹0 (100% Free).`);
      await pay.makeBillFreeButton.click();
      await expect(pay.freeApproverRequiredError).toBeVisible();
      await expect(pay.closeFreeBillButton).toBeHidden();
    });

    await test.step('with a reason and approver the bill becomes ₹0 and closes', async () => {
      await pay.fillFreeApproval(FREE.reason, FREE.approver);
      await pay.makeBillFreeButton.click();
      await expect(pay.billIsZeroNote).toBeVisible();
      await expect.poll(() => pay.getSummaryValue('Total payable')).toBe(formatRupees(0));
      await pay.closeFreeBillButton.click();
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.dialog).toContainText(FinalPayDialog.totalPaidPattern(formatRupees(0)));
      await pay.done();
      await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
    });

    await test.step('manager sees the complimentary value and log row', async () => {
      await expect.poll(async () => {
        await manager.openOverview();
        return (await manager.getComplimentaryToday()).used;
      }).toBe(usedBefore + MENU.tea.price);
      const row = manager.complimentaryLogRows(placed.orderNo);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(MENU.tea.dish);
      await expect(row).toContainText(formatRupees(MENU.tea.price));
      await expect(row).toContainText(FREE.logReason);
    });
  });

  test('1.6 cancel an item before the kitchen accepts, then pay the reduced bill @regression @critical', async ({ waiter, kitchen, cashier, openOrders }) => {
    const menu = [line(MENU.idly, 2), line(MENU.water)];
    const curry = { ...OTHER.kitchenCurry, qty: 1 };
    const fullBill = billForItems([...menu, curry], TAX);
    const reducedBill = billForItems(menu, TAX);
    const placed = await placeOrder(waiter, 'Dine-in', menu, [curry], openOrders);
    await expect.poll(() => placed.sent.getTotals()).toMatchObject(fullBill);

    await test.step('waiter cancels the other item', async () => {
      const curryLine = placed.sent.kotItemLine(placed.kotNo, 1, curry.dish);
      const dialog = await placed.sent.cancelItem(curryLine);
      await expect(dialog.message).toHaveText(new RegExp(`^Cancel 1 × ${escapeRegExp(curry.dish)}.*The kitchen has not accepted it yet\\.$`));
      await dialog.fillReason(data.cancelReason);
      await dialog.confirm('Cancel item');
      await expect(placed.sent.itemCancelledToast).toBeVisible();
      await expect(placed.sent.lineStatus(curryLine, 'Cancelled')).toBeVisible();
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(reducedBill);
    });

    await test.step('kitchen marks the line cancelled and accepts the rest', async () => {
      await expect(kitchen.kotCard(placed.kotNo)).toContainText(new RegExp(`${escapeRegExp(curry.dish)}[\\s\\S]*CANCELLED`));
      await kitchen.accept(placed.kotNo);
    });

    await test.step('cashier charges only the remaining items', async () => {
      await cashier.openOrder(placed.orderNo);
      await expect(cashier.itemRow(curry.dish)).toContainText('Cancelled');
      await expect(cashier.finalPayButtonFor(reducedBill.total)).toBeVisible();
      const pay = await cashier.openFinalPay();
      await expect.poll(() => pay.getSummaryValue('Total payable')).toBe(reducedBill.total);
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });
  });
});

test.describe('Group 2 — restaurant room service and the manager complimentary limits', () => {
  test('2.1 room-service prices are marked up; an other item is not @regression @critical', async ({ waiter, kitchen, cashier, openOrders }) => {
    const menu = [roomLine(MENU.idly), roomLine(MENU.water)];
    const others = [OTHER.kitchenCurry];
    const bill = billForItems([...menu, ...others], TAX);

    const started = await test.step('open a room-service order for a free room', async () => {
      const s = await startOrder(waiter, 'Room service', data.guestName);
      await expect(s.order.roomPricesBanner).toBeVisible();
      return s;
    });

    const placed = await test.step('add the items at room prices and send', async () => {
      await started.order.addItems(menu);
      await expect(started.order.menuPrice(MENU.water.dish)).toHaveText(`₹${MENU.water.roomPrice}`);
      await expect(started.order.cartLineTotal(MENU.idly.dish)).toHaveText(formatRupees(MENU.idly.roomPrice));
      await started.order.addOtherItems(others);
      await expect(started.order.cartLineTotal(OTHER.kitchenCurry.dish)).toHaveText(formatRupees(OTHER.kitchenCurry.price * OTHER.kitchenCurry.qty));
      await expect.poll(() => started.order.getTotals()).toMatchObject(bill);
      const p = await addAndSend(started, [], [], openOrders);
      await expect(p.sent.tableHeading).toHaveText(started.place);
      return { ...p, kotNo: await p.sent.getKotNumber() };
    });

    await test.step('kitchen card is tagged as room service for the guest', async () => {
      const card = kitchen.kotCard(placed.kotNo);
      await expect(card).toContainText(`🛎 ROOM SERVICE · ${data.guestName}`);
      await expect(card).toContainText(`Room: ${placed.roomNo}`);
      await expect(card).not.toContainText(MENU.water.dish);
    });

    await test.step('cashier lists the room order with the guest and the same total', async () => {
      await expect(cashier.orderRow(placed.orderNo)).toHaveAccessibleName(
        new RegExp(`Room ${placed.roomNo} #${placed.orderNo} ${escapeRegExp(toWholeRupees(bill.total))}[\\s\\S]*${data.guestName}`));
      await cashier.openOrder(placed.orderNo);
      await expect(cashier.orderSubtitle).toContainText(`Room service · Waiter ${data.staff.waiter} · 1 guests`);
      await expect.poll(() => cashier.getTotals()).toMatchObject(CashierPage.expectedTotals(bill));
    });
  });

  test('2.2 room service: kitchen accepts, paid by POS, room freed @regression @critical', async ({ waiter, kitchen, cashier, openOrders }) => {
    const menu = [roomLine(MENU.idly), roomLine(MENU.water)];
    const bill = billForItems(menu, TAX);
    const placed = await placeOrder(waiter, 'Room service', menu, [], openOrders, data.guestName);

    await test.step('kitchen accepts', async () => {
      await kitchen.accept(placed.kotNo);
      await expect(placed.sent.kotStatus(placed.kotNo, 'Accepted')).toBeVisible();
    });

    await test.step('cashier opens payment, which marks the bill requested for the waiter', async () => {
      await cashier.openOrder(placed.orderNo);
      await expect(cashier.orderRow(placed.orderNo)).toHaveAccessibleName(/ Accepted /);
      const pay = await cashier.openFinalPay();
      await expect(placed.sent.reRequestBillButton).toBeVisible();
      await expect(pay.chargePosButton.or(pay.posButton).first()).toBeVisible();
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect.poll(() => pay.dialog.innerText()).toContain(bill.total);
      await pay.done();
    });

    await test.step('the room is free again for the waiter', async () => {
      // Closing the bill returns the waiter to the room list on its own.
      await expect(new HomePage(waiter).roomTile(placed.roomNo!)).toBeVisible();
    });
  });

  test('2.3 room service without accept, paid half + half in cash @regression', async ({ waiter, cashier, openOrders }) => {
    const menu = [roomLine(MENU.idly), roomLine(MENU.water)];
    const bill = billForItems(menu, TAX);
    const { rest } = FinalPayDialog.halfSplit(bill.total);
    const placed = await placeOrder(waiter, 'Room service', menu, [], openOrders, data.guestName);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();

    await test.step('first half in cash', async () => {
      await pay.payCash('half');
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(formatRupees(rest));
      await expect(pay.paymentCompleteHeading).toBeHidden();
    });

    await test.step('second half in cash completes the payment', async () => {
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.dialog).toContainText(FinalPayDialog.totalPaidPattern(bill.total));
      await pay.done();
      await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('2.4 room service: cancel an item, then pay @regression', async ({ waiter, cashier, openOrders }) => {
    const menu = [roomLine(MENU.idly), roomLine(MENU.water)];
    const reducedBill = billForItems([roomLine(MENU.idly)], TAX);
    const placed = await placeOrder(waiter, 'Room service', menu, [], openOrders, data.guestName);

    await test.step('waiter cancels the water', async () => {
      const water = placed.sent.nonKitchenLine(1, MENU.water.dish);
      const dialog = await placed.sent.cancelItem(water);
      await expect(dialog.message).toHaveText(`Cancel 1 × ${MENU.water.dish}?`);
      await dialog.confirm('Cancel item');
      await expect(placed.sent.lineStatus(water, 'Cancelled')).toBeVisible();
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(reducedBill);
    });

    await test.step('cashier charges the reduced bill', async () => {
      await cashier.openOrder(placed.orderNo);
      await expect(cashier.finalPayButtonFor(reducedBill.total)).toBeVisible();
      const pay = await cashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });
  });

  test('2.5 the manager daily complimentary limit is used by the room-service Free payment @regression @critical', async ({ waiter, cashier, manager, dailyLimit, openOrders }) => {
    const newLimit = dailyLimit.original + 1;

    await test.step('manager changes the daily limit', async () => {
      await dailyLimit.set(newLimit);
      await expect.poll(async () => {
        await manager.openOverview();
        return (await manager.getComplimentaryToday()).limit;
      }).toBe(newLimit);
    });

    const placed = await placeOrder(waiter, 'Room service', [roomLine(MENU.tea)], [], openOrders, data.guestName);

    await test.step('the cashier Free panel shows the new limit', async () => {
      await cashier.openOrder(placed.orderNo);
      const pay = await cashier.openFinalPay();
      await pay.openFree();
      await expect(pay.freeLimitsToday).toContainText(`of ${formatRupees(newLimit)}`);
      await expect(pay.freeLimitsMonth).toBeVisible();
      await pay.close();
    });
  });

  test('2.6 going over the daily limit on a room-service bill alerts the manager @regression', async ({ waiter, cashier, manager, dailyLimit, openOrders }) => {
    const value = MENU.tea.roomPrice;
    await manager.openOverview();
    const used = (await manager.getComplimentaryToday()).used;
    const limit = Math.floor(used) + 1;
    await dailyLimit.set(limit);

    const placed = await placeOrder(waiter, 'Room service', [roomLine(MENU.tea)], [], openOrders, data.guestName);

    await test.step('cashier still gives the whole bill free above the limit', async () => {
      await cashier.openOrder(placed.orderNo);
      const pay = await cashier.openFinalPay();
      await pay.payAsFree(FREE.reason, FREE.approver);
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('manager is alerted with the overage', async () => {
      await manager.openAlerts();
      const alert = manager.limitAlertFor(placed.orderNo);
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(/Daily complimentary limit exceeded/);
      await expect(alert).toContainText(new RegExp(`Room ${placed.roomNo}`));
      await expect(alert).toContainText(`by ${data.staff.cashier}`);
      await expect(alert).toContainText(`over by ${formatRupees(used + value - limit)}`);
    });

    await test.step('manager acknowledges the alert', async () => {
      const pending = await manager.acknowledgeButtons.count();
      await manager.acknowledgeNewestAlert();
      await expect(manager.acknowledgeButtons).toHaveCount(pending - 1);
      await expect(manager.limitAlertFor(placed.orderNo)).toContainText(/Acknowledged by Somanadh/);
    });
  });
});

test.describe('Group 3 — restaurant takeaway', () => {
  test('3.1 takeaway with menu + other item, accepted, paid in cash @regression @critical', async ({ waiter, kitchen, cashier, openOrders }) => {
    const menu = [line(MENU.idly, 2), line(MENU.tea)];
    const others = [{ ...OTHER.kitchenCurry, qty: 1 }];
    const bill = billForItems([...menu, ...others], TAX);

    const placed = await test.step('takeaway uses dine-in prices', async () => {
      const started = await startOrder(waiter, 'Takeaway');
      await started.order.addItems(menu);
      await expect(started.order.menuPrice(MENU.tea.dish)).toHaveText(`₹${MENU.tea.price}`);
      await started.order.addOtherItems(others);
      await expect.poll(() => started.order.getTotals()).toMatchObject(bill);
      return addAndSend(started, [], [], openOrders).then(async (p) => ({ ...p, kotNo: await p.sent.getKotNumber() }));
    });

    await test.step('kitchen card is a takeaway pack; kitchen accepts', async () => {
      await expect(kitchen.kotCard(placed.kotNo)).toContainText('🥡 TAKEAWAY · PACK');
      await expect(kitchen.kotCard(placed.kotNo)).toContainText(new RegExp(`Order #${placed.orderNo} · Takeaway #\\d+`));
      await kitchen.accept(placed.kotNo);
    });

    await test.step('cashier lists the token and takes cash', async () => {
      await expect(cashier.orderRow(placed.orderNo)).toHaveAccessibleName(
        new RegExp(`Takeaway #\\d+ #${placed.orderNo} ${escapeRegExp(toWholeRupees(bill.total))}`));
      await cashier.openOrder(placed.orderNo);
      await expect.poll(() => cashier.getTotals()).toMatchObject(CashierPage.expectedTotals(bill));
      const pay = await cashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
      await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('3.2 takeaway without accept, paid by POS @regression', async ({ waiter, cashier, openOrders }) => {
    const placed = await placeOrder(waiter, 'Takeaway', [line(MENU.idly)], [], openOrders);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();
    await pay.payByPos('whole');
    await expect(pay.paymentCompleteHeading).toBeVisible();
    await pay.done();
    await expect(cashier.orderRow(placed.orderNo)).toBeHidden();
  });

  test('3.3 takeaway: cancel one item, pay half cash + rest POS @regression', async ({ waiter, cashier, openOrders }) => {
    const kept = [line(MENU.idly, 2), line(MENU.water)];
    const reducedBill = billForItems(kept, TAX);
    const { rest } = FinalPayDialog.halfSplit(reducedBill.total);
    const placed = await placeOrder(waiter, 'Takeaway', [...kept, line(MENU.plainDosa)], [], openOrders);

    await test.step('waiter cancels the dosa', async () => {
      const dosa = placed.sent.kotItemLine(placed.kotNo, 1, MENU.plainDosa.dish);
      const dialog = await placed.sent.cancelItem(dosa);
      await dialog.confirm('Cancel item');
      await expect(placed.sent.lineStatus(dosa, 'Cancelled')).toBeVisible();
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(reducedBill);
    });

    await test.step('half cash then POS for the reduced bill', async () => {
      await cashier.openOrder(placed.orderNo);
      const pay = await cashier.openFinalPay();
      await expect.poll(() => pay.getSummaryValue('Total payable')).toBe(reducedBill.total);
      await pay.payCash('half');
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(formatRupees(rest));
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.dialog).toContainText(FinalPayDialog.totalPaidPattern(reducedBill.total));
      await pay.done();
    });
  });

  test('3.4 takeaway full bill free @regression', async ({ waiter, cashier, manager, openOrders }) => {
    const placed = await placeOrder(waiter, 'Takeaway', [line(MENU.tea)], [], openOrders);
    await cashier.openOrder(placed.orderNo);
    const pay = await cashier.openFinalPay();
    await pay.payAsFree(FREE.reason, FREE.approver);
    await expect(pay.paymentCompleteHeading).toBeVisible();
    await pay.done();
    await manager.openOverview();
    await expect(manager.complimentaryLogRows(placed.orderNo)).toContainText(/Takeaway/);
  });
});

test.describe('Group 7 — cross-role checks (restaurant)', () => {
  test('7.1 opening the payment dialog marks the bill requested for the waiter @regression', async ({ waiter, cashier, openOrders }) => {
    const placed = await placeOrder(waiter, 'Dine-in', [line(MENU.idly)], [], openOrders);
    await expect(placed.sent.requestBillButton).toBeEnabled();
    await cashier.openOrder(placed.orderNo);
    await expect(cashier.markBillRequestedButton).toBeVisible();

    await test.step('cashier continues to payment and closes it without paying', async () => {
      const pay = await cashier.openFinalPay();
      await pay.close();
    });

    await test.step('the order is now "bill requested" on both screens', async () => {
      await expect(cashier.orderSubtitle).toContainText('· bill requested');
      await expect(cashier.markBillRequestedButton).toBeHidden();
      await expect(placed.sent.billRequestedBanner).toBeVisible();
      await expect(placed.sent.reRequestBillButton).toBeVisible();
    });
  });
});
