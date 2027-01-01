import { test, expect } from '../../src/fixtures/pagefixtures';
import { HomePage, TABLE_STATUSES } from '../../src/pages/HomePage';
import layout from '../data/waiter-layout.json';

// These tests only read the grid, so they also run when every table is taken.
test.use({ requireAvailableTable: false });

test.describe('Waiter home page — service tabs', () => {
  test('every service tab is enabled and opens its own panel @smoke @critical', async ({ waiter }) => {
    const homePage = new HomePage(waiter);

    await test.step('discover tabs; Dine-in is selected by default', async () => {
      await expect(homePage.serviceTabList).toBeVisible();
      await expect(homePage.serviceTabs.first()).toBeVisible();
      await expect(homePage.dineInTab).toHaveAttribute('aria-selected', 'true');
    });

    const tabs = await homePage.serviceTabs.all();
    expect(tabs.length).toBeGreaterThanOrEqual(1);

    for (const [index, tab] of tabs.entries()) {
      const label = await homePage.getTabLabel(tab);

      await test.step(`open "${label}" tab`, async () => {
        await expect(tab).toBeEnabled();

        await homePage.selectTab(tab);
        await expect(tab).toHaveAttribute('aria-selected', 'true');

        for (const [otherIndex, other] of tabs.entries()) {
          if (otherIndex !== index) {
            await expect(other).toHaveAttribute('aria-selected', 'false');
          }
        }

        await expect(homePage.panelHeadingFor(label)).toBeVisible();
      });
    }
  });
});

test.describe('Waiter home page — status cards vs table tiles', () => {
  for (const area of layout.areas) {
    test.describe(`area "${area}"`, () => {
      let homePage: HomePage;

      test.beforeEach(async ({ waiter }) => {
        homePage = new HomePage(waiter);
        await expect(homePage.dineInTab).toHaveAttribute('aria-selected', 'true');
        await expect(homePage.tablesHeading).toBeVisible();

        await test.step(`select area "${area}"`, async () => {
          await expect(homePage.areaButton(area)).toBeEnabled();
          await homePage.selectArea(area);
          // Area buttons expose no ARIA state. Tiles with an active order show order info instead of the area name,
          // so selection is confirmed by: some tile shows this area, and no tile shows any other configured area.
          await expect(homePage.tilesInArea(area).first()).toBeVisible();
          await expect(homePage.tilesInOtherAreas(area, layout.areas)).toHaveCount(0);
        });
      });

      test(`status card counts match the tiles in "${area}" @smoke @critical`, async () => {
        for (const status of TABLE_STATUSES) {
          await test.step(`"${status}" card count equals "${status}" tiles`, async () => {
            await expect(homePage.statusCard(status)).toBeVisible();
            // Live data (other waiters, kitchen) can change counts mid-read, so re-read both sides until they agree.
            await expect(async () => {
              const cardCount = await homePage.getStatusCardCount(status);
              const tileCount = await homePage.tilesWithStatus(status).count();
              expect(cardCount).toBeGreaterThanOrEqual(0);
              expect(tileCount).toBe(cardCount);
            }).toPass();
          });
        }
      });

      test(`each tile colour matches its status in "${area}" @regression`, async () => {
        for (const status of TABLE_STATUSES) {
          await test.step(`"${status}" tiles use the ${status} colour`, async () => {
            for (const tile of await homePage.tilesWithStatus(status).all()) {
              await expect(tile).toHaveCSS('background-image', HomePage.STATUS_COLOURS[status]);
            }
          });
        }
      });

      test(`every table in "${area}" is counted in exactly one status card @regression`, async () => {
        await expect(async () => {
          const tileCount = await homePage.tableTiles.count();
          const cardTotal = await homePage.getStatusCardTotal();
          expect(tileCount, 'total tiles should equal Available + Order Sent + Billing / Closed').toBe(cardTotal);
        }).toPass();
      });
    });
  }
});
