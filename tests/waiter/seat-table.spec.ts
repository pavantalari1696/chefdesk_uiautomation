import { test, expect } from '../../src/fixtures/pagefixtures';
import { HomePage } from '../../src/pages/HomePage';
import { OrderPage } from '../../src/pages/OrderPage';
import { formatRupees, formatWholeRupees, parseRupees } from '../../src/utils/currency';
import { BillTotals, calculateBill, sumRupees, toPaise } from '../../src/utils/bill-calculator';
import { priceOf } from '../../src/utils/menu';
import seatData from '../data/seat-table.json';
import menuData from '../data/waiter-menu.json';
import billData from '../data/waiter-bill.json';

const price = (dish: string): number => priceOf(menuData.categories, dish);

test.describe('Waiter — seat a table and start an order', () => {
  let homePage: HomePage;

  test.beforeEach(async ({ waiter }) => {
    homePage = new HomePage(waiter);
    await expect(homePage.tablesHeading).toBeVisible();
  });

  // An order started with an empty cart is released by going Back, so a failed run does not use up a table.
  test.afterEach(async ({ waiter }) => {
    const order = new OrderPage(waiter);
    if (await order.emptyCartHeading.isVisible()) {
      await order.goBackToTables();
    }
  });

  test('seat an available table with a changed guest count and start an order @smoke @critical', async () => {
    const tableNumber = await homePage.pickAvailableTableNumber();
    const expectedGuests = seatData.defaultGuests + seatData.increaseBy - seatData.decreaseBy;

    const seat = await test.step(`open Table ${tableNumber}`, async () => {
      const dialog = await homePage.openTable(homePage.tableTile(tableNumber, 'Available'));
      await expect(dialog.dialog).toBeVisible();
      await expect(dialog.heading).toHaveText(`Seat Table ${tableNumber}`);
      await expect(dialog.areaName).not.toBeEmpty();
      await expect(dialog.guestsLabel).toBeVisible();
      await expect(dialog.guestCount).toHaveText(String(seatData.defaultGuests));
      return dialog;
    });

    const area = await seat.getAreaName();

    await test.step('adjust guests with + and −', async () => {
      await seat.increaseGuests(seatData.increaseBy);
      await expect(seat.guestCount).toHaveText(String(seatData.defaultGuests + seatData.increaseBy));
      await seat.decreaseGuests(seatData.decreaseBy);
      await expect(seat.guestCount).toHaveText(String(expectedGuests));
    });

    const order = await test.step('start the order', async () => {
      const orderPage = await seat.startOrder();
      await expect(seat.dialog).toBeHidden();
      return orderPage;
    });

    await test.step('order screen shows the table, guests and an empty cart', async () => {
      await expect(order.tableHeading).toHaveText(`${area} · Table ${tableNumber}`);
      await expect(order.emptyCartHeading).toBeVisible();
      await expect(order.sendToKitchenButton).toBeDisabled();
      await expect(order.allCategoryButton).toBeVisible();
      await expect(order.addDishButtons.first()).toBeVisible();
    });

    await test.step('going back with an empty cart releases the table', async () => {
      await order.goBackToTables();
      await expect(homePage.tableTile(tableNumber, 'Available')).toBeVisible();
    });
  });

  test('guest count cannot go below the minimum @smoke @critical', async () => {
    const tableNumber = await homePage.pickAvailableTableNumber();
    const seat = await homePage.openTable(homePage.tableTile(tableNumber, 'Available'));
    await expect(seat.guestCount).toHaveText(String(seatData.defaultGuests));

    await seat.decreaseGuests(seatData.defaultGuests - seatData.minGuests);
    await expect(seat.guestCount).toHaveText(String(seatData.minGuests));

    // Decrease stays enabled at the minimum; clicking it is a no-op.
    await seat.decreaseGuests();
    await expect(seat.guestCount).toHaveText(String(seatData.minGuests));

    await seat.cancel();
    await expect(seat.dialog).toBeHidden();
  });

  test('cancel or close the seat dialog leaves the table available @smoke @critical', async () => {
    const tableNumber = await homePage.pickAvailableTableNumber();
    const tile = homePage.tableTile(tableNumber, 'Available');

    const seat = await test.step('cancel after changing guests', async () => {
      const dialog = await homePage.openTable(tile);
      await dialog.increaseGuests(seatData.increaseBy);
      await expect(dialog.guestCount).toHaveText(String(seatData.defaultGuests + seatData.increaseBy));
      await dialog.cancel();
      await expect(dialog.dialog).toBeHidden();
      await expect(tile).toBeVisible();
      return dialog;
    });

    await test.step('reopen shows the default guest count, then close with ✕', async () => {
      await homePage.openTable(tile);
      await expect(seat.dialog).toBeVisible();
      await expect(seat.guestCount).toHaveText(String(seatData.defaultGuests));
      await seat.close();
      await expect(seat.dialog).toBeHidden();
      await expect(tile).toBeVisible();
      await expect(homePage.tablesHeading).toBeVisible();
    });
  });
});

// Every describe below starts an empty order on an Available table. Parallel workers pick different tables
// so they don't collide on the shared dev environment, and an unsent order is discarded afterwards.
test.describe('Waiter — order screen', () => {
  let order: OrderPage;
  let tableNumber: string;

  test.beforeEach(async ({ waiter }) => {
    ({ order, tableNumber } = await new HomePage(waiter).seatAvailableTable(test.info().parallelIndex));
    await expect(order.emptyCartHeading).toBeVisible();
  });

  test.afterEach(async () => {
    await order?.discardUnsentOrder();
  });

  test.describe('build an order (menu, cart, quantity, notes)', () => {
    test('add one dish from every menu category @smoke @critical', async () => {
      const breakfastDish = menuData.categories[0].dish;

      for (const { category, dish } of menuData.categories) {
        await test.step(`${category}: add ${dish}`, async () => {
          await order.selectCategory(category);
          await expect(order.menuDishImage(dish)).toBeVisible();
          if (dish !== breakfastDish) {
            await expect(order.menuDishImage(breakfastDish)).toBeHidden();
          }

          await order.addDish(dish);
          await expect(order.menuAddButton(dish)).toBeHidden();
          await expect(order.menuIncreaseButton(dish)).toBeVisible();
          await expect(order.menuQuantity(dish)).toHaveText('1');
          await expect(order.menuInCartBadge(dish)).toHaveText('1 in cart');
        });
      }

      await test.step('cart holds one line per category', async () => {
        await expect(order.cartLines).toHaveCount(menuData.categories.length);
        for (const { dish } of menuData.categories) {
          await expect(order.cartDishName(dish)).toBeVisible();
        }
      });

      await test.step('All view shows an "in cart" badge on every added dish', async () => {
        await order.showAllCategories();
        await expect(order.inCartBadges).toHaveCount(menuData.categories.length);
        await expect(order.sendToKitchenButton).toBeEnabled();
      });
    });

    test('cart line shows the same dish name and price as the menu card @smoke @critical', async () => {
      const { category, dish } = menuData.cartMatchDish;
      await order.selectCategory(category);
      const menuPrice = await order.getMenuPrice(dish);

      await order.addDish(dish);

      await expect(order.cartLines).toHaveCount(1);
      await expect(order.cartDishName(dish)).toBeVisible();
      await expect(order.cartQuantity(dish)).toHaveText('1');
      await expect(order.cartLineTotal(dish)).toHaveText(formatRupees(menuPrice));
      await expect(order.cart).toContainText(order.totalRowPattern('Subtotal', formatRupees(menuPrice)));
      await expect(order.newItemsLabel).toBeVisible();
      await expect(order.unsavedBadge).toBeVisible();
    });

    test('increase quantity from the menu card @smoke @critical', async () => {
      const { category, dish, afterMenuIncrease } = menuData.quantityDish;
      await order.addDishFromCategory(category, dish);

      await order.increaseFromMenu(dish);

      await expect(order.menuQuantity(dish)).toHaveText(String(afterMenuIncrease.qty));
      await expect(order.menuInCartBadge(dish)).toHaveText(`${afterMenuIncrease.qty} in cart`);
      await expect(order.cartQuantity(dish)).toHaveText(String(afterMenuIncrease.qty));
      await expect(order.cartLineTotal(dish)).toHaveText(afterMenuIncrease.lineTotal);
      await expect(order.cart).toContainText(order.totalRowPattern('Subtotal', afterMenuIncrease.subtotal));
    });

    test('increase quantity from the cart keeps the menu card in sync @smoke @critical', async () => {
      const { category, dish, afterMenuIncrease, afterCartIncrease: expected } = menuData.quantityDish;

      await test.step(`add ${dish} and raise it to ${afterMenuIncrease.qty} from the menu`, async () => {
        await order.addDishFromCategory(category, dish);
        await order.increaseFromMenu(dish);
        await expect(order.cartQuantity(dish)).toHaveText(String(afterMenuIncrease.qty));
      });

      await test.step('increase from the cart', async () => {
        await order.increaseFromCart(dish);
        await expect(order.cartQuantity(dish)).toHaveText(String(expected.qty));
        await expect(order.cartLineTotal(dish)).toHaveText(expected.lineTotal);
      });

      await test.step('menu card mirrors the cart quantity', async () => {
        await expect(order.menuQuantity(dish)).toHaveText(String(expected.qty));
        await expect(order.menuInCartBadge(dish)).toHaveText(`${expected.qty} in cart`);
      });

      await test.step('totals are recalculated', async () => {
        await expect(order.cart).toContainText(order.totalRowPattern('Subtotal', expected.subtotal));
        await expect(order.cart).toContainText(order.totalRowPattern('CGST 2.5%', expected.cgst));
        await expect(order.cart).toContainText(order.totalRowPattern('SGST 2.5%', expected.sgst));
        await expect(order.cart).toContainText(order.totalRowPattern('Round off', expected.roundOff));
        await expect(order.cart).toContainText(order.totalRowPattern('Total', expected.total));
      });
    });

    test('add special instructions to a cart line @smoke @critical', async () => {
      const { category, dish, note } = menuData.notes[0];
      await order.addDishFromCategory(category, dish);

      await test.step('open the note box and type the instruction', async () => {
        await order.addSpecialInstructions(dish, note);
        await expect(order.noteBox(dish)).toHaveValue(note);
      });

      await test.step('note survives switching the menu category', async () => {
        await order.selectCategory(menuData.noteSwitchCategory);
        await expect(order.noteBox(dish)).toHaveValue(note);
        await expect(order.editNoteButton(dish)).toBeVisible();
        await expect(order.specialInstructionsButton(dish)).toBeHidden();
      });
    });

    test('each dish keeps its own special instructions @smoke @critical', async () => {
      const plain = menuData.cartMatchDish;

      await test.step('add dishes with notes and one without', async () => {
        await order.addItems(menuData.notes);
        await order.addDishFromCategory(plain.category, plain.dish);
      });

      await test.step('every note stays on its own line', async () => {
        for (const { dish, note } of menuData.notes) {
          await expect(order.noteBox(dish)).toHaveValue(note);
          await expect(order.editNoteButton(dish)).toBeVisible();
        }
        await expect(order.specialInstructionsButton(plain.dish)).toBeVisible();
        await expect(order.noteBox(plain.dish)).toBeHidden();
      });
    });
  });

  test.describe('remove items from the cart', () => {
    test('remove an item with the cart Remove button @smoke @critical', async () => {
      const { category, dish } = billData.removal.removeButton;
      const allDishes = menuData.categories.map(({ category: c, dish: d }) => ({ category: c, dish: d }));
      const subtotalAfter = menuData.categories.reduce((sum, c) => sum + c.price, 0) - price(dish);

      await test.step('add one sample dish from every category', async () => {
        await order.addItems(allDishes);
        await expect(order.cartLines).toHaveCount(allDishes.length);
      });

      const { taxRate } = await order.getTotals();

      await test.step(`remove ${dish} with Remove`, async () => {
        await order.removeFromCart(dish);
        await expect(order.cartLine(dish)).toHaveCount(0);
        await expect(order.cartLines).toHaveCount(allDishes.length - 1);
      });

      await test.step('totals are recalculated without the removed dish', async () => {
        await expect.poll(() => order.getTotals()).toMatchObject(calculateBill(subtotalAfter, taxRate));
      });

      await test.step(`${category} card shows "+ Add" again`, async () => {
        await order.selectCategory(category);
        await expect(order.menuAddButton(dish)).toBeVisible();
        await expect(order.menuInCartBadge(dish)).toBeHidden();
      });
    });

    test('remove an item by decreasing it to 0 from the menu @smoke @critical', async () => {
      const { category, dish } = billData.removal.menuDecrease;
      const companion = billData.removal.companion;
      await order.addItems([companion, { category, dish }]);
      await expect(order.cart).toContainText(order.totalRowPattern('Subtotal', formatRupees(price(companion.dish) + price(dish))));

      await order.decreaseFromMenu(dish);

      await expect(order.menuAddButton(dish)).toBeVisible();
      await expect(order.cartLine(dish)).toHaveCount(0);
      await expect.poll(async () => (await order.getTotals()).subtotal).toBe(formatRupees(price(companion.dish)));
    });

    test('remove an item by decreasing it to 0 from the cart @smoke @critical', async () => {
      const { category, dish } = billData.removal.cartDecrease;
      const companion = billData.removal.companion;
      await order.addItems([companion, { category, dish }]);
      await expect(order.cart).toContainText(order.totalRowPattern('Subtotal', formatRupees(price(companion.dish) + price(dish))));

      await order.decreaseFromCart(dish);

      await expect(order.cartLine(dish)).toHaveCount(0);
      await expect(order.menuAddButton(dish)).toBeVisible();
      await expect.poll(async () => (await order.getTotals()).subtotal).toBe(formatRupees(price(companion.dish)));
    });

    test('removing the last item restores the empty cart @smoke @critical', async () => {
      const item = billData.removal.lastItem;
      await order.addItem(item);
      await expect(order.cartLines).toHaveCount(1);

      await order.removeFromCart(item.dish);

      await expect(order.emptyCartHeading).toBeVisible();
      await expect(order.cartLines).toHaveCount(0);
      await expect.poll(() => order.getTotals()).toMatchObject(billData.emptyTotals);
      await expect(order.roundOffLabel).toBeHidden();
      await expect(order.sendToKitchenButton).toBeDisabled();
    });
  });

  test.describe('bill calculation', () => {
    test('totals match the calculation rule for a multi-item cart @smoke @critical', async () => {
      const { dish: raisedDish, qty: raisedQty } = billData.multiItem.raise;
      const items = menuData.categories.map(({ category, dish }) => ({ category, dish, qty: dish === raisedDish ? raisedQty : 1 }));

      await test.step('add every sample dish and raise one of them', async () => {
        await order.addItems(items);
        await expect(order.cartLines).toHaveCount(items.length);
        await expect(order.cartQuantity(raisedDish)).toHaveText(String(raisedQty));
      });

      await test.step('every line total = unit price × qty', async () => {
        for (const { dish, qty } of items) {
          await expect(order.cartLineTotal(dish)).toHaveText(formatRupees(price(dish) * qty));
        }
      });

      await test.step('totals follow the GST and rounding rule', async () => {
        const lineTotals: string[] = [];
        for (const { dish } of items) {
          lineTotals.push(await order.getCartLineTotal(dish));
        }
        const displayed = await order.getTotals();
        const expected: BillTotals = calculateBill(sumRupees(lineTotals), displayed.taxRate);

        expect(displayed).toMatchObject(expected);

        const gross = toPaise(parseRupees(displayed.subtotal)) + toPaise(parseRupees(displayed.cgst)) + toPaise(parseRupees(displayed.sgst));
        const total = toPaise(parseRupees(displayed.total));
        expect(total % 100, 'Total is a whole rupee').toBe(0);
        expect(displayed.roundOff === null ? 0 : toPaise(parseRupees(displayed.roundOff))).toBe(total - gross);
        if (displayed.roundOff === null) {
          await expect(order.roundOffLabel).toBeHidden();
        }
      });
    });

    for (const { name, items, expected } of billData.roundingCases) {
      test(`rounding boundary: ${name} @smoke @critical`, async () => {
        await order.addItems(items);
        await expect(order.cartLines).toHaveCount(items.length);

        await expect.poll(() => order.getTotals()).toMatchObject(expected);
        if (expected.roundOff === null) {
          await expect(order.roundOffLabel).toBeHidden();
        }

        const { taxRate } = await order.getTotals();
        expect(calculateBill(parseRupees(expected.subtotal), taxRate), 'expected data agrees with the helper').toEqual(expected);
      });
    }
  });

  test.describe('send to kitchen', () => {
    // Creates a real order; `openOrders` settles it in teardown so the table is freed.
    test('send the order to the kitchen @smoke @critical', async ({ waiter, openOrders }) => {
      const homePage = new HomePage(waiter);
      const { items } = billData.sendOrder;

      const preSendTotals = await test.step('build the cart', async () => {
        await order.addItems(items);
        await expect(order.cartLines).toHaveCount(items.length);
        await expect(order.sendToKitchenButton).toBeEnabled();
        return order.getTotals();
      });

      const sent = await test.step('send to kitchen', async () => {
        const sentOrder = await order.sendToKitchen();
        await expect(sentOrder.sentToKitchenToast).toBeVisible();
        await expect(sentOrder.orderNumber).toBeVisible();
        openOrders.push(await sentOrder.getSentOrderNumber());
        return sentOrder;
      });
      const toastKot = await sent.getToastKotNumber();

      await test.step('order panel shows one new KOT with every dish and note', async () => {
        await expect(sent.kotNumbers).toHaveCount(1);
        await expect(sent.kotNumbers).toHaveText(new RegExp(`^KOT #${toastKot}\\b`));
        await expect(sent.kotNewStatus).toBeVisible();
        for (const { dish, qty = 1, note } of items) {
          await expect(sent.kotLine(qty, dish)).toBeVisible();
          await expect(sent.cart).toContainText(formatRupees(price(dish) * qty));
          if (note) {
            await expect(sent.kotNote(note)).toBeVisible();
          }
        }
      });

      const orderNumber = await test.step('header, totals and actions switch to the sent state', async () => {
        await expect(sent.orderNumber).toHaveText(/^Order #\d+$/);
        expect(await sent.getTotals()).toEqual(preSendTotals);
        await expect(sent.menuSearchBox).toBeHidden();
        await expect(sent.unsavedBadge).toBeHidden();
        await expect(sent.addMoreItemsButton).toBeVisible();
        await expect(sent.requestBillButton).toBeVisible();
        await expect(sent.splitTableButton).toBeVisible();
        return sent.getSentOrderNumber();
      });

      await test.step('tables grid shows the table as Order Sent', async () => {
        await sent.goToTables();
        await expect(homePage.tablesHeading).toBeVisible();
        const tile = homePage.tableTile(tableNumber, 'Order Sent');
        await expect(tile).toBeVisible();
        await expect(tile).toContainText(`Order #${orderNumber} · ${seatData.waiterName}`);
        await expect(tile).toContainText(formatWholeRupees(parseRupees(preSendTotals.total)));
      });
    });

    test('send to kitchen is disabled with an empty cart @smoke @critical', async () => {
      const item = billData.removal.lastItem;
      await expect(order.sendToKitchenButton).toBeDisabled();

      await order.addItem(item);
      await expect(order.sendToKitchenButton).toBeEnabled();

      await order.removeFromCart(item.dish);
      await expect(order.emptyCartHeading).toBeVisible();
      await expect(order.sendToKitchenButton).toBeDisabled();
    });
  });
});
