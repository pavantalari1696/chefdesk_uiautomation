export type MenuEntry = { category: string; dish: string; price: number };

// Unit price of a dish from a menu data file.
export function priceOf(menu: MenuEntry[], dish: string): number {
    const entry = menu.find((m) => m.dish === dish);
    if (!entry) {
        throw new Error(`No price for "${dish}" in the menu data`);
    }
    return entry.price;
}
