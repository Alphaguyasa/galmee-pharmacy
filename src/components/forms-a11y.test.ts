// @vitest-environment jsdom
/**
 * Accessibility check for the pharmacy forms: each form is rendered the way
 * its page renders it, in all three languages, and run through axe-core's
 * WCAG 2.1 A/AA rules (labels, names, ids, roles). Colour contrast is checked
 * on the tokens by src/lib/galmee/contrast.test.ts.
 */
import { createElement, type FC, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import om from "../../messages/om.json";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { CustomerForm } from "./customers/customer-form";
import { RepaymentForm } from "./customers/repayment-form";
import { ReceiveOrderForm } from "./orders/receive-order-form";
import { CashGiven } from "./galmee/cash-given";
import { HeldSales } from "./sell/held-sales";
import { PaidNow } from "./sell/paid-now";
import { ItemForm } from "./stock/item-form";
import { WalkoutQuickLog } from "./walkouts/walkout-quick-log";

// Forms post to server actions and use the app router; the check only renders them.
vi.mock("@/actions/customers", () => ({ addCustomer: async () => undefined, repay: async () => undefined }));
vi.mock("@/actions/stock", () => ({ addItem: async () => undefined, receiveOrder: async () => undefined }));
vi.mock("@/actions/walkouts", () => ({ recordWalkout: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/" }));

const MESSAGES = { en, am, om } as const;
const LANGS = ["en", "am", "om"] as const;
const Intl = NextIntlClientProvider as unknown as FC<{ locale: string; messages: object; timeZone: string; children?: ReactNode }>;

const cases: [string, () => ReactElement][] = [
  ["CustomerForm", () => createElement(CustomerForm)],
  ["RepaymentForm", () => createElement(RepaymentForm, { customerId: "c1", balance: 120 })],
  ["ItemForm", () => createElement(ItemForm)],
  [
    "Till: cash given and sales put aside",
    () =>
      createElement("div", null,
        createElement(HeldSales, {
          held: [{ at: 0, sale: { lines: [{ item: { itemId: "i1", names: { en: "ORS", am: null, om: null }, sku: null, unit: "sachet", price: 15, qtyOnHand: 9, daysLeft: 90 }, qty: 2 }], payment: "cash", customerId: "", clientRef: "r1", courses: {}, unanswered: false } }],
          locale: "en", disabled: false, onOpen: () => undefined, onDrop: () => undefined,
        }),
        createElement(CashGiven, { total: 47.5, lang: "en", birr: (n: number) => String(n) }),
        createElement(PaidNow, { total: 100, text: "60", method: "cash", disabled: false, locale: "en", onText: () => undefined, onMethod: () => undefined })),
  ],
  ["WalkoutQuickLog", () => createElement(WalkoutQuickLog)],
  [
    "ReceiveOrderForm",
    () =>
      createElement(ReceiveOrderForm, {
        orderId: "o1",
        lines: [
          { id: "l1", itemId: "i1", names: { en: "Amoxicillin 500 mg", am: null, om: null }, unit: "box", tracksExpiry: true, qty: 10, receivedQty: 4, unitCost: 25000, price: 20, batchNo: null, expiryDate: null },
          { id: "l2", itemId: "i2", names: { en: "ORS", am: null, om: null }, unit: "sachet", tracksExpiry: false, qty: 50, receivedQty: 0, unitCost: 500, price: 20, batchNo: null, expiryDate: null },
        ],
      }),
  ],
];

const render = (el: ReactElement, lang: (typeof LANGS)[number]) =>
  renderToStaticMarkup(createElement(Intl, { locale: lang, messages: MESSAGES[lang], timeZone: "Africa/Addis_Ababa" }, el));

describe("pharmacy forms pass axe (WCAG 2.1 A/AA, contrast checked on the tokens)", () => {
  for (const [name, el] of cases) {
    it(name, async () => {
      for (const lang of LANGS) {
        const html = render(el(), lang);
        expect(html, `${name} (${lang}) renders a field`).toMatch(/<(input|select|textarea)\b/);
        expect(await axeViolations(html, lang), `${name} (${lang})`).toEqual([]);
      }
    });
  }
});
