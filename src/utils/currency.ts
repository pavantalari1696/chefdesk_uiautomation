export function parseRupees(text: string): number {
    return Number(text.replace(/[₹,\s]/g, ''));
}

// Matches the app's cart format, e.g. 120 -> "₹120.00", 2210 -> "₹2,210.00".
export function formatRupees(amount: number): string {
    return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Table tiles show the order total in whole rupees, e.g. 2200 -> "₹2,200".
export function formatWholeRupees(amount: number): string {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

// "₹126.00" -> "₹126": list rows and table tiles show whole rupees where the detail shows paise.
export function toWholeRupees(text: string): string {
    return formatWholeRupees(parseRupees(text));
}

export function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
}
