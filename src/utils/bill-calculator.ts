import { escapeRegExp, formatRupees, parseRupees } from "./currency";

export type BillTotals = {
    subtotal: string;
    cgst: string;
    sgst: string;
    // null when the app hides the "Round off" row (value is 0).
    roundOff: string | null;
    total: string;
};

export type DisplayedTotals = BillTotals & {
    taxRate: number;
};

export function toPaise(rupees: number): number {
    return Math.round(rupees * 100);
}

// Each GST line is rounded half-up to the paisa on its own; the total is then rounded to the whole rupee.
export function calculateBill(subtotalRupees: number, taxRatePercent: number): BillTotals {
    const subtotal = toPaise(subtotalRupees);
    const tax = Math.round((subtotal * taxRatePercent) / 100);
    const gross = subtotal + 2 * tax;
    const total = Math.round(gross / 100) * 100;
    const roundOff = total - gross;
    return {
        subtotal: formatRupees(subtotal / 100),
        cgst: formatRupees(tax / 100),
        sgst: formatRupees(tax / 100),
        roundOff: roundOff === 0 ? null : formatRupees(roundOff / 100),
        total: formatRupees(total / 100),
    };
}

// Reads the cart totals block, rendered as "<label>\n<value>" lines, e.g. "CGST 2.5%\n₹1.25".
export function parseCartTotals(cartText: string): DisplayedTotals {
    const value = (label: string): string | null =>
        cartText.match(new RegExp(`^${escapeRegExp(label)}\\n(₹-?[\\d,.]+)$`, 'm'))?.[1] ?? null;
    const rate = (tax: string): string | null => cartText.match(new RegExp(`^${tax} ([\\d.]+)%$`, 'm'))?.[1] ?? null;

    const cgstRate = rate('CGST');
    const sgstRate = rate('SGST');
    if (cgstRate === null || cgstRate !== sgstRate) {
        throw new Error(`Unexpected GST labels in cart: CGST ${cgstRate}% / SGST ${sgstRate}%`);
    }

    return {
        subtotal: value('Subtotal') ?? '',
        cgst: value(`CGST ${cgstRate}%`) ?? '',
        sgst: value(`SGST ${sgstRate}%`) ?? '',
        roundOff: value('Round off'),
        total: value('Total') ?? '',
        taxRate: Number(cgstRate),
    };
}

export function sumRupees(values: string[]): number {
    return values.reduce((acc, v) => acc + toPaise(parseRupees(v)), 0) / 100;
}

export type PricedLine = { price: number; qty: number };

// Expected bill for a set of order lines (unit price × qty), with the same rounding the app uses.
export function billForItems(items: PricedLine[], taxRatePercent: number): BillTotals {
    return calculateBill(sumRupees(items.map((i) => formatRupees(i.price * i.qty))), taxRatePercent);
}

export function countItems(items: PricedLine[]): number {
    return items.reduce((n, i) => n + i.qty, 0);
}
