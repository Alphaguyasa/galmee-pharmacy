// @vitest-environment jsdom
/**
 * Accessibility check for the shared Galmee components: each one is rendered
 * the way a page renders it on the server, in all three languages, and run
 * through axe-core's WCAG 2.1 A/AA rules. Colour contrast is checked against
 * the design tokens elsewhere (no stylesheet is loaded here), so that rule is
 * off; everything else (names, labels, roles, ids, lists, tables) is on.
 */
import axe from "axe-core";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Wallet } from "lucide-react";
import { describe, expect, it } from "vitest";
import { billingBanner, parseBillingStatus } from "@/lib/galmee/billing";
import type { StaffInvite, StaffMember } from "@/lib/galmee/staff";
import { BillingBannerView } from "./billing-banner";
import { DataList } from "./data-list";
import { EmptyState } from "./empty-state";
import { EthDayField } from "./eth-day-field";
import { InviteSheet } from "./invite-sheet";
import { JoinForm } from "./join-form";
import { ListRow, ListSheet } from "./list-row";
import { MoneySummaryCard } from "./money-summary-card";
import { PeriodPicker } from "./period-picker";
import { PitchSheet } from "./pitch-sheet";
import { QueueSheet } from "./queue-sheet";
import { ReceiptPreview } from "./receipt-preview";
import { ReferralCard } from "./referral-card";
import { StaffList } from "./staff-list";
import { SubscriptionView } from "./subscription-screen";
import { SyncChip } from "./sync-chip";
import { SyncStatus } from "./sync-status";

// jsdom has no canvas; axe only uses it to spot icon-font ligatures, which the kit does not use.
HTMLCanvasElement.prototype.getContext = (() => null) as never;

const LANGS = ["en", "am", "om"] as const;
const NOW = Date.parse("2026-12-21T08:00:00Z");
const TODAY = "2026-12-21";

const members: StaffMember[] = [
  { user_id: "o1", full_name: "Owner", phone: null, role: "owner", active: true },
  { user_id: "s1", full_name: "Abebe", phone: "0911000000", role: "staff", active: true },
  { user_id: "x1", full_name: "Former", phone: null, role: "staff", active: false },
];
const invite: StaffInvite = {
  id: "i1",
  code: "K7P2QX",
  role: "staff",
  display_name: null,
  phone: null,
  expires_at: new Date(NOW + 40 * 3_600_000).toISOString(),
  used_at: null,
};

type Case = [name: string, el: (lang: string) => ReactElement];

const cases: Case[] = [
  ["EmptyState", () => createElement(EmptyState, { icon: Wallet, message: "No sales yet", action: createElement("a", { href: "/sell" }, "Sell") })],
  [
    "ListSheet + ListRow",
    () =>
      createElement(
        ListSheet,
        null,
        createElement(ListRow, { title: "Abebe", sub: "0911000000", right: "120.00", href: "/customers/1" }),
        createElement(ListRow, { title: "Chaltu", sub: "Owes", right: "40.00" }),
      ),
  ],
  ["MoneySummaryCard", () => createElement(MoneySummaryCard, { label: "Owed to you", figure: "1,240.00 ETB", sub: "12 customers", tone: "owed", href: "/customers" })],
  ["SyncStatus", () => createElement(SyncStatus, { state: "queued", label: "3 sales waiting" })],
  ["SyncChip", (lang) => createElement(SyncChip, { state: { pending: 2, dead: 1, syncing: false }, lang, onOpen: () => {} })],
  [
    "DataList",
    () =>
      createElement(DataList<{ id: string; name: string; total: string }>, {
        caption: "Sales",
        columns: [
          { key: "name", header: "Item", cell: (r) => r.name },
          { key: "total", header: "Total", num: true, cell: (r) => r.total },
        ],
        rows: [{ id: "1", name: "Paracetamol", total: "60.00" }],
        rowKey: (r) => r.id,
      }),
  ],
  ["EthDayField", (lang) => createElement(EthDayField, { name: "day", label: "Day", lang, defaultValue: TODAY, today: TODAY })],
  ["PeriodPicker", (lang) => createElement(PeriodPicker, { lang, today: TODAY, value: { kind: "week" }, onChange: () => {} })],
  [
    "ReceiptPreview",
    () =>
      createElement(ReceiptPreview, {
        tenantName: "Abebe Pharmacy",
        title: "Receipt",
        dateLabel: "12 Tahsas 2019",
        lines: [{ name: "Paracetamol 500 mg", qty: "2", amount: "60.00" }],
        totals: [{ label: "Total", amount: "60.00" }],
      }),
  ],
  ["ReferralCard", (lang) => createElement(ReferralCard, { code: "PH-K4T9", lang, trade: "pharmacy", botUsername: "GalmeeBot" })],
  ["PitchSheet", (lang) => createElement(PitchSheet, { trade: "pharmacy", lang, code: "PH-K4T9" })],
  ["StaffList", (lang) => createElement(StaffList, { lang, members, myRole: "owner", myUserId: "o1", onInvite: () => {}, onSetRole: () => {}, onSetActive: () => {} })],
  [
    "InviteSheet",
    (lang) =>
      createElement(InviteSheet, {
        open: true,
        onClose: () => {},
        lang,
        myRole: "owner",
        business: "Bole Pharmacy",
        origin: "https://example.test/",
        invites: [invite],
        created: { code: "K7P2QX", expires_at: invite.expires_at },
        now: NOW,
        onCreate: () => {},
        onRevoke: () => {},
        onReset: () => {},
      }),
  ],
  [
    "JoinForm",
    (lang) => createElement(JoinForm, { lang, initialCode: "K7P2QX", signedIn: true, loginHref: "/login", signupHref: "/signup", onRedeem: async () => "ok" as const }),
  ],
  [
    "QueueSheet",
    (lang) =>
      createElement(QueueSheet, {
        open: true,
        onClose: () => {},
        lang,
        entries: [],
        role: "owner",
        online: true,
        now: 5 * 60000,
        summarize: () => "Sale",
        describeError: (m: string) => m,
        onSendNow: () => {},
        onRetry: () => {},
        onDiscard: () => {},
      }),
  ],
  [
    "BillingBannerView",
    (lang) => {
      const status = parseBillingStatus({ plan: "basic", status: "grace", paid_until: "2026-12-10", days_left: 3, grace_days: 7 });
      return createElement(BillingBannerView, { banner: billingBanner(status), lang, howToPayHref: "/settings/subscription" });
    },
  ],
  [
    "SubscriptionView",
    (lang) =>
      createElement(SubscriptionView, {
        lang,
        status: parseBillingStatus({ plan: "basic", status: "grace", paid_until: "2026-11-20", days_left: 4, grace_days: 7 }),
        prices: { basic: 450, plus: 900 },
        payTo: "Galmee (0911 000 000)",
        role: "owner",
        payments: [],
        onSubmit: async () => ({ ok: true as const }),
      }),
  ],
];

async function violations(el: ReactElement, lang: string) {
  document.documentElement.lang = lang;
  document.body.innerHTML = `<main>${renderToStaticMarkup(el)}</main>`;
  // Sheets open with showModal() after hydration; open them here so their content is checked too.
  for (const d of document.querySelectorAll("dialog")) d.setAttribute("open", "");
  const res = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe("the axe check itself", () => {
  it("catches an unlabelled field and an unnamed icon button", async () => {
    const found = await violations(
      createElement("form", null, createElement("input", { type: "text" }), createElement("button", { type: "button" }, createElement(Wallet, { "aria-hidden": true }))),
      "en",
    );
    expect(found.map((v) => v.split(":")[0]).sort()).toEqual(["button-name", "label"]);
  });
});

describe("kit components pass axe (WCAG 2.1 A/AA, contrast checked elsewhere)", () => {
  for (const [name, el] of cases) {
    it(name, async () => {
      for (const lang of LANGS) expect(await violations(el(lang), lang), `${name} (${lang})`).toEqual([]);
    });
  }
});
