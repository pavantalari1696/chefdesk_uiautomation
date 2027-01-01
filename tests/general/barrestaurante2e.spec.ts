import { test, expect } from '../../src/fixtures/pagefixtures';
import { HomePage } from '../../src/pages/HomePage';
import { CashierPage } from '../../src/pages/CashierPage';
import { FinalPayDialog } from '../../src/pages/FinalPayDialog';
import { OrderLine } from '../../src/pages/OrderPage';
import { OtherItem } from '../../src/pages/OtherItemDialog';
import { addAndSend, placeOrder, startOrder } from '../../src/flows/service-flows';
import { billForItems } from '../../src/utils/bill-calculator';
import { escapeRegExp, formatRupees, parseRupees, toWholeRupees } from '../../src/utils/currency';
import { line, roomLine } from '../../src/utils/order-lines';
import data from '../data/e2e-orders.json';

const BAR = data.barMenu;
const MENU = data.restaurantMenu;
const OTHER = data.otherItems;
const TAX = data.taxRate;
const FREE = data.complimentary;

// The bar's split bill: kitchen items go on the Food Bill, every non-kitchen item (liquor and non-kitchen
// "other" items) on the Alcohol Bill; each part is taxed and rounded on its own. worker =1
function splitBills(menu: OrderLine[], others: OtherItem[] = []) {
    const all = [...menu, ...others];
    return {
        food: billForItems(all.filter((i) => i.kitchen), TAX),
        alcohol: billForItems(all.filter((i) => !i.kitchen), TAX),
        whole: billForItems(all, TAX),
    };
}

// Each scenario logs in up to five roles, waits on live WebSocket updates and settles its orders in
// teardown, so the scenarios run one at a time and need far more than the 30 s default.
test.describe.configure({ mode: 'default', timeout: 300_000 });

test.describe('Group 4 — bar dine-in (bar waiter → kitchen → bar cashier)', () => {
  test('4.1 liquor + food + other item; liquor bypasses the kitchen @regression @smoke @critical', async ({ barWaiter, kitchen, barCashier, cashier, openBarOrders }) => {
    const menu = [line(BAR.redLabel), line(BAR.chicken65)];
    const others = [OTHER.iceBucket];
    const bill = billForItems([...menu, ...others], TAX);

    const started = await test.step('seat a bar table and add liquor, food and a non-kitchen other item', async () => {
      const s = await startOrder(barWaiter, 'Dine-in');
      await s.order.addItems(menu);
      await s.order.addOtherItems(others);
      await expect.poll(() => s.order.getTotals()).toMatchObject(bill);
      return s;
    });

    const placed = await test.step('send: only food goes on the KOT', async () => {
      const p = await addAndSend(started, [], [], openBarOrders);
      const kotNo = await p.sent.getKotNumber();
      await expect(p.sent.tableHeading).toHaveText(started.place);
      await expect(p.sent.kotItemLine(kotNo, 1, BAR.chicken65.dish)).toBeVisible();
      await expect(p.sent.nonKitchenLine(1, BAR.redLabel.dish)).toBeVisible();
      await expect(p.sent.nonKitchenLine(1, OTHER.iceBucket.dish)).toBeVisible();
      await expect(p.sent.kotBlock(kotNo)).not.toContainText(BAR.redLabel.dish);
      await expect(p.sent.splitTableButton).toBeVisible();
      return { ...p, kotNo };
    });

    await test.step('the shared kitchen gets the bar KOT without liquor', async () => {
      const card = kitchen.kotCard(placed.kotNo);
      await expect(card).toContainText(`Order #${placed.orderNo} · ${started.place}`);
      await expect(card).toContainText(`👤 ${data.staff.barWaiter}`);
      await expect(card).toContainText(new RegExp(`1×\\s*${escapeRegExp(BAR.chicken65.dish)}`));
      await expect(card).not.toContainText(BAR.redLabel.dish);
    });

    await test.step('only the bar cashier lists the order', async () => {
      await expect(barCashier.orderRow(placed.orderNo)).toHaveAccessibleName(
        new RegExp(`${escapeRegExp(started.place)} #${placed.orderNo} ${escapeRegExp(toWholeRupees(bill.total))} Sent to Kitchen 👤 ${data.staff.barWaiter}`));
      await expect(cashier.activeOrdersButton).toBeVisible();
      await expect(cashier.orderRow(placed.orderNo)).toHaveCount(0);
      await barCashier.openOrder(placed.orderNo);
      await expect.poll(() => barCashier.getTotals()).toMatchObject(CashierPage.expectedTotals(bill));
      await expect(barCashier.splitBillButton).toBeVisible();
    });
  });

  test('4.2 kitchen accepts, paid fully in cash without splitting @regression @critical', async ({ barWaiter, kitchen, barCashier, manager, openBarOrders }) => {
    const menu = [line(BAR.redLabel), line(BAR.chicken65)];
    const others = [OTHER.iceBucket];
    const bill = billForItems([...menu, ...others], TAX);
    await manager.filterReport('Bar', 'Dine-in');
    const before = await manager.getReportSummary();

    const placed = await placeOrder(barWaiter, 'Dine-in', menu, others, openBarOrders);
    await kitchen.accept(placed.kotNo);
    await expect(placed.sent.kotStatus(placed.kotNo, 'Accepted')).toBeVisible();

    await test.step('bar cashier pays FINAL PAY in cash', async () => {
      await barCashier.openOrder(placed.orderNo);
      await expect(barCashier.finalPayButtonFor(bill.total)).toBeVisible();
      const pay = await barCashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });

    await test.step('the bar table is free and the bar report books the cash', async () => {
      // Closing the bill returns the waiter to the table grid on its own.
      await expect(new HomePage(barWaiter).tableTile(placed.tableNumber!, 'Available')).toBeVisible();
      await expect.poll(async () => {
        await manager.filterReport('Bar', 'Dine-in');
        return (await manager.getReportSummary()).cash - before.cash;
      }).toBe(parseRupees(bill.total));
    });
  });

  test('4.3 split bill: food by POS, alcohol by cash, kitchen not accepted @regression @critical', async ({ barWaiter, barCashier, openBarOrders }) => {
    const menu = [line(BAR.redLabel), line(BAR.chicken65)];
    const others = [OTHER.iceBucket];
    const bills = splitBills(menu, others);
    const placed = await placeOrder(barWaiter, 'Dine-in', menu, others, openBarOrders);
    await barCashier.openOrder(placed.orderNo);

    await test.step('Split Bill shows separate food and alcohol bills', async () => {
      await barCashier.showSplitBill();
      await expect(barCashier.foodBillSection).toContainText(BAR.chicken65.dish);
      await expect(barCashier.foodBillSection).not.toContainText(BAR.redLabel.dish);
      await expect(barCashier.alcoholBillSection).toContainText(BAR.redLabel.dish);
      await expect(barCashier.alcoholBillSection).toContainText(OTHER.iceBucket.dish);
      expect(CashierPage.sectionValue(await barCashier.foodBillSection.innerText(), 'Total payable')).toBe(bills.food.total);
      expect(CashierPage.sectionValue(await barCashier.alcoholBillSection.innerText(), 'Total payable')).toBe(bills.alcohol.total);
      expect(parseRupees(bills.food.total) + parseRupees(bills.alcohol.total)).toBe(parseRupees(bills.whole.total));
    });

    await test.step('food bill by POS leaves the order open with the alcohol bill to pay', async () => {
      const pay = await barCashier.openFoodBill();
      await expect(pay.title).toHaveText('Food Bill');
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.paymentCompleteMessage).toContainText('Food Bill settled.');
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeVisible();
      await expect(barCashier.viewFoodBillButton).toBeVisible();
      await expect(barCashier.payAlcoholBillButton).toBeVisible();
      await expect(barCashier.finalPayButton).toBeDisabled();
      await expect(barCashier.foodBillSection).toContainText(/Balance due\s*₹0\.00/);
    });

    await test.step('alcohol bill in cash closes the order', async () => {
      const pay = await barCashier.openAlcoholBill();
      await expect(pay.title).toHaveText('Alcohol Bill');
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await expect(pay.paymentCompleteMessage).toContainText('Alcohol Bill settled.');
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('4.4 split bill: alcohol half cash + POS, food made free @regression', async ({ barWaiter, barCashier, manager, openBarOrders }) => {
    const menu = [line(BAR.imperialBlue), line(BAR.chicken65)];
    const bills = splitBills(menu);
    const { rest } = FinalPayDialog.halfSplit(bills.alcohol.total);
    const placed = await placeOrder(barWaiter, 'Dine-in', menu, [], openBarOrders);
    await barCashier.openOrder(placed.orderNo);

    await test.step('alcohol bill: half cash then POS', async () => {
      const pay = await barCashier.openAlcoholBill();
      await pay.payCash('half');
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(formatRupees(rest));
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('food bill made 100% free', async () => {
      const pay = await barCashier.openFoodBill();
      await pay.openFree();
      await expect(pay.freeSummary).toHaveText(`🎁 Food Bill (${bills.food.total}) will be set to ₹0 (100% Free).`);
      await pay.fillFreeApproval(FREE.reason, FREE.approver);
      await pay.makeBillFreeButton.click();
      await pay.closeFreeBillButton.click();
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });

    await test.step('manager log has the food item as complimentary', async () => {
      await manager.openOverview();
      await expect(manager.complimentaryLogRows(placed.orderNo)).toContainText(BAR.chicken65.dish);
    });
  });

  test('4.5 cancel a liquor item, then pay the split bill in cash @regression', async ({ barWaiter, barCashier, openBarOrders }) => {
    const kept = [line(BAR.redLabel), line(BAR.chicken65)];
    const bills = splitBills(kept);
    const placed = await placeOrder(barWaiter, 'Dine-in', [...kept, line(BAR.imperialBlue, 2)], [], openBarOrders);

    await test.step('bar waiter cancels the Imperial Blue', async () => {
      const whisky = placed.sent.nonKitchenLine(2, BAR.imperialBlue.dish);
      const dialog = await placed.sent.cancelItem(whisky);
      await expect(dialog.message).toHaveText(`Cancel 2 × ${BAR.imperialBlue.dish}?`);
      await dialog.confirm('Cancel item');
      await expect(placed.sent.lineStatus(whisky, 'Cancelled')).toBeVisible();
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(bills.whole);
    });

    await test.step('the alcohol bill leaves the cancelled whisky out', async () => {
      await barCashier.openOrder(placed.orderNo);
      await barCashier.showSplitBill();
      await expect(barCashier.alcoholBillSection).not.toContainText(BAR.imperialBlue.dish);
      await expect.poll(async () => CashierPage.sectionValue(await barCashier.alcoholBillSection.innerText(), 'Total payable')).toBe(bills.alcohol.total);
    });

    await test.step('both parts paid in cash', async () => {
      for (const open of [() => barCashier.openFoodBill(), () => barCashier.openAlcoholBill()]) {
        const pay = await open();
        await pay.payCash('whole');
        await expect(pay.paymentCompleteHeading).toBeVisible();
        await pay.done();
      }
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });
});

test.describe('Group 5 — bar room service', () => {
  test('5.1 liquor + food at room prices, kitchen accepts, split bill cash + POS @regression @critical', async ({ barWaiter, kitchen, barCashier, openBarOrders }) => {
    const menu = [roomLine(BAR.redLabel), roomLine(BAR.chicken65)];
    const others = [OTHER.iceBucket];
    const bills = splitBills(menu, others);

    const placed = await test.step('room-service order at marked-up bar prices', async () => {
      const started = await startOrder(barWaiter, 'Room service', data.guestName);
      await expect(started.order.roomPricesBanner).toBeVisible();
      await started.order.addItems(menu);
      await expect(started.order.menuPrice(BAR.chicken65.dish)).toHaveText(`₹${BAR.chicken65.roomPrice}`);
      await expect(started.order.cartLineTotal(BAR.redLabel.dish)).toHaveText(formatRupees(BAR.redLabel.roomPrice));
      await started.order.addOtherItems(others);
      await expect.poll(() => started.order.getTotals()).toMatchObject(bills.whole);
      return addAndSend(started, [], [], openBarOrders).then(async (p) => ({ ...p, kotNo: await p.sent.getKotNumber() }));
    });

    await test.step('kitchen gets a room-service card with food only and accepts', async () => {
      await expect(kitchen.kotCard(placed.kotNo)).toContainText(`🛎 ROOM SERVICE · ${data.guestName}`);
      await expect(kitchen.kotCard(placed.kotNo)).not.toContainText(BAR.redLabel.dish);
      await kitchen.accept(placed.kotNo);
    });

    await test.step('food in cash, alcohol by POS', async () => {
      await barCashier.openOrder(placed.orderNo);
      const food = await barCashier.openFoodBill();
      await expect.poll(() => food.getSummaryValue('Total payable')).toBe(bills.food.total);
      await food.payCash('whole');
      await expect(food.paymentCompleteHeading).toBeVisible();
      await food.done();
      const alcohol = await barCashier.openAlcoholBill();
      await expect.poll(() => alcohol.getSummaryValue('Total payable')).toBe(bills.alcohol.total);
      await alcohol.payByPos('whole');
      await expect(alcohol.paymentCompleteHeading).toBeVisible();
      await alcohol.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('5.2 without accept, cancel the food item, pay the rest in full cash @regression', async ({ barWaiter, kitchen, barCashier, openBarOrders }) => {
    const reducedBill = billForItems([roomLine(BAR.blackGold)], TAX);
    const placed = await placeOrder(barWaiter, 'Room service', [roomLine(BAR.blackGold), roomLine(BAR.chicken65)], [], openBarOrders, data.guestName);
    await expect(kitchen.kotCard(placed.kotNo)).toBeVisible();

    await test.step('bar waiter cancels the only kitchen item', async () => {
      const chicken = placed.sent.kotItemLine(placed.kotNo, 1, BAR.chicken65.dish);
      const dialog = await placed.sent.cancelItem(chicken);
      await dialog.confirm('Cancel item');
      await expect(placed.sent.kotStatus(placed.kotNo, 'Cancelled')).toBeVisible();
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(reducedBill);
      await expect(kitchen.kotCard(placed.kotNo)).toBeHidden();
    });

    await test.step('bar cashier pays the brandy in cash', async () => {
      await barCashier.openOrder(placed.orderNo);
      await expect(barCashier.finalPayButtonFor(reducedBill.total)).toBeVisible();
      const pay = await barCashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('5.3 the manager daily limit applies to a bar room-service Free and alerts when exceeded @regression', async ({ barWaiter, barCashier, manager, dailyLimit, openBarOrders }) => {
    const value = BAR.blackGold.roomPrice;
    const alcoholBill = billForItems([roomLine(BAR.blackGold)], TAX);
    await manager.openOverview();
    const used = (await manager.getComplimentaryToday()).used;
    const limit = Math.floor(used) + 1;
    await dailyLimit.set(limit);

    const placed = await placeOrder(barWaiter, 'Room service', [roomLine(BAR.blackGold), roomLine(BAR.chicken65)], [], openBarOrders, data.guestName);

    await test.step('the alcohol bill Free panel uses the manager limit', async () => {
      await barCashier.openOrder(placed.orderNo);
      const pay = await barCashier.openAlcoholBill();
      await pay.openFree();
      await expect(pay.freeSummary).toHaveText(`🎁 Alcohol Bill (${alcoholBill.total}) will be set to ₹0 (100% Free).`);
      await expect(pay.freeLimitsToday).toContainText(`of ${formatRupees(limit)}`);
      await pay.fillFreeApproval(FREE.reason, FREE.approver);
      await pay.makeBillFreeButton.click();
      await pay.closeFreeBillButton.click();
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('manager is alerted that the bar cashier went over the limit', async () => {
      await manager.openAlerts();
      const alert = manager.limitAlertFor(placed.orderNo);
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(`by ${data.staff.barCashier}`);
      await expect(alert).toContainText(`over by ${formatRupees(used + value - limit)}`);
      const pending = await manager.acknowledgeButtons.count();
      await manager.acknowledgeNewestAlert();
      await expect(manager.acknowledgeButtons).toHaveCount(pending - 1);
    });
  });
});

test.describe('Group 6 — bar takeaway', () => {
  test('6.1 liquor + food + other item, accepted, split bill POS + cash @regression @critical', async ({ barWaiter, kitchen, barCashier, openBarOrders }) => {
    const menu = [line(BAR.imperialBlue, 2), line(BAR.chicken65)];
    const others = [OTHER.iceBucket];
    const bills = splitBills(menu, others);
    const placed = await placeOrder(barWaiter, 'Takeaway', menu, others, openBarOrders);

    await test.step('kitchen gets a takeaway pack with food only and accepts', async () => {
      await expect(kitchen.kotCard(placed.kotNo)).toContainText('🥡 TAKEAWAY · PACK');
      await expect(kitchen.kotCard(placed.kotNo)).not.toContainText(BAR.imperialBlue.dish);
      await kitchen.accept(placed.kotNo);
    });

    await test.step('bar cashier lists the token and settles food by POS, alcohol in cash', async () => {
      await expect(barCashier.orderRow(placed.orderNo)).toHaveAccessibleName(new RegExp(`Takeaway #\\d+ #${placed.orderNo} `));
      await barCashier.openOrder(placed.orderNo);
      const food = await barCashier.openFoodBill();
      await expect.poll(() => food.getSummaryValue('Total payable')).toBe(bills.food.total);
      await food.payByPos('whole');
      await expect(food.paymentCompleteHeading).toBeVisible();
      await food.done();
      const alcohol = await barCashier.openAlcoholBill();
      await expect.poll(() => alcohol.getSummaryValue('Total payable')).toBe(bills.alcohol.total);
      await alcohol.payCash('whole');
      await expect(alcohol.paymentCompleteHeading).toBeVisible();
      await alcohol.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });
  });

  test('6.2 without accept, full POS payment booked in the bar takeaway report @regression', async ({ barWaiter, barCashier, manager, openBarOrders }) => {
    const menu = [line(BAR.redLabel), line(BAR.chicken65)];
    const bill = billForItems(menu, TAX);
    await manager.filterReport('Bar', 'Takeaway');
    const before = await manager.getReportSummary();
    const placed = await placeOrder(barWaiter, 'Takeaway', menu, [], openBarOrders);

    await test.step('bar cashier charges FINAL PAY on POS', async () => {
      await barCashier.openOrder(placed.orderNo);
      const pay = await barCashier.openFinalPay();
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
      await expect(barCashier.orderRow(placed.orderNo)).toBeHidden();
    });

    await test.step('report books it under Online / POS', async () => {
      await expect.poll(async () => {
        await manager.filterReport('Bar', 'Takeaway');
        return (await manager.getReportSummary()).onlinePos - before.onlinePos;
      }).toBe(parseRupees(bill.total));
    });
  });

  test('6.3 cancel the liquor, a declined POS charge leaves the bill unpaid, cash settles it @regression', async ({ barWaiter, barCashier, openBarOrders }) => {
    const reducedBill = billForItems([line(BAR.chicken65)], TAX);
    const placed = await placeOrder(barWaiter, 'Takeaway', [line(BAR.redLabel), line(BAR.chicken65)], [], openBarOrders);

    await test.step('bar waiter cancels the Red Label', async () => {
      const whisky = placed.sent.nonKitchenLine(1, BAR.redLabel.dish);
      const dialog = await placed.sent.cancelItem(whisky);
      await dialog.confirm('Cancel item');
      await expect.poll(() => placed.sent.getTotals()).toMatchObject(reducedBill);
    });

    await barCashier.openOrder(placed.orderNo);
    const pay = await barCashier.openFinalPay();

    await test.step('declined POS charge', async () => {
      await pay.payByPos('whole', true);
      await expect(pay.paymentCompleteHeading).toBeHidden();
      await expect.poll(() => pay.getSummaryValue('Balance due')).toBe(reducedBill.total);
    });

    await test.step('cash settles the food-only total', async () => {
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });
  });
});

test.describe('Group 7 — cross-line manager checks', () => {
  test('7.2 manager overview and reports split restaurant and bar payments @regression', async ({ waiter, cashier, barWaiter, barCashier, manager, openOrders, openBarOrders }) => {
    const restaurantBill = billForItems([line(MENU.idly)], TAX);
    const barBill = billForItems([line(BAR.redLabel)], TAX);

    const baseline = await test.step('note the overview and report figures', async () => {
      await manager.openOverview();
      const collected = await manager.getCollectedToday();
      await manager.filterReport('Restaurant');
      const restaurant = await manager.getReportSummary();
      await manager.filterReport('Bar');
      const bar = await manager.getReportSummary();
      return { collected, restaurant, bar };
    });

    await test.step('restaurant dine-in paid in cash', async () => {
      const placed = await placeOrder(waiter, 'Dine-in', [line(MENU.idly)], [], openOrders);
      await cashier.openOrder(placed.orderNo);
      const pay = await cashier.openFinalPay();
      await pay.payCash('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('bar takeaway paid by POS', async () => {
      const placed = await placeOrder(barWaiter, 'Takeaway', [line(BAR.redLabel)], [], openBarOrders);
      await barCashier.openOrder(placed.orderNo);
      const pay = await barCashier.openFinalPay();
      await pay.payByPos('whole');
      await expect(pay.paymentCompleteHeading).toBeVisible();
      await pay.done();
    });

    await test.step('each category books only its own bill and method', async () => {
      const restaurantTotal = parseRupees(restaurantBill.total);
      const barTotal = parseRupees(barBill.total);
      await expect.poll(async () => {
        await manager.filterReport('Restaurant');
        const now = await manager.getReportSummary();
        return { bills: now.totalBills - baseline.restaurant.totalBills, cash: now.cash - baseline.restaurant.cash };
      }).toEqual({ bills: 1, cash: restaurantTotal });
      await expect.poll(async () => {
        await manager.filterReport('Bar');
        const now = await manager.getReportSummary();
        return { bills: now.totalBills - baseline.bar.totalBills, pos: now.onlinePos - baseline.bar.onlinePos };
      }).toEqual({ bills: 1, pos: barTotal });
      await expect.poll(async () => {
        await manager.openOverview();
        const now = await manager.getCollectedToday();
        return { amount: now.amount - baseline.collected.amount, bills: now.bills - baseline.collected.bills };
      }).toEqual({ amount: restaurantTotal + barTotal, bills: 2 });
    });
  });
});
