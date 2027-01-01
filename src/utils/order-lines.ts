import { OrderLine } from "../pages/OrderPage";

// A menu entry from the data file: dine-in / takeaway price and the room-service (marked-up) price.
export type MenuItem = { category: string; dish: string; price: number; roomPrice: number; kitchen: boolean };

// An order line at the dine-in / takeaway price.
export function line(item: MenuItem, qty = 1): OrderLine {
    return { category: item.category, dish: item.dish, qty, price: item.price, kitchen: item.kitchen };
}

// An order line at the room-service price.
export function roomLine(item: MenuItem, qty = 1): OrderLine {
    return { ...line(item, qty), price: item.roomPrice };
}
