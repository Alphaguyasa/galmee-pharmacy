/** What the business owes to its suppliers: goods taken on credit (bills) and money paid to them. Pure, sums in cents. */
export type SupplierEntry = {
  id: string;
  kind: "bill" | "payment";
  amount: number;
  /** Addis Ababa day, 'YYYY-MM-DD'. */
  day: string;
  createdAt: string;
  dueDay: string | null;
  method: string | null;
  note: string | null;
  voidReason: string | null;
};

const cents = (n: number) => Math.round(n * 100);

/** The book newest first, each row with what was owed after it. A struck out row changes nothing and has no balance. */
export function supplierBook(entries: readonly SupplierEntry[]): (SupplierEntry & { after: number | null })[] {
  const inOrder = [...entries].sort((a, b) => a.day.localeCompare(b.day) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  let owed = 0;
  return inOrder
    .map((e) => {
      if (e.voidReason !== null) return { ...e, after: null };
      owed += e.kind === "bill" ? cents(e.amount) : -cents(e.amount);
      return { ...e, after: owed / 100 };
    })
    .reverse();
}

export type SupplierBalance = { id: string; name: string; phone: string | null; active: boolean; balance: number; nextDue: string | null; openSince: string | null };

export type DueState = "late" | "soon" | "later" | null;
export const SOON_DAYS = 7;

/** `soonDay` is the last day that still counts as soon. A supplier without a pay-by day is never late. */
export function dueState(balance: number, nextDue: string | null, today: string, soonDay: string): DueState {
  if (balance <= 0 || nextDue === null) return null;
  return nextDue < today ? "late" : nextDue <= soonDay ? "soon" : "later";
}

/** Late first, then by pay-by day, then by what is owed; suppliers with nothing open last, by name. */
export function sortSuppliers<T extends SupplierBalance>(list: readonly T[]): T[] {
  return [...list].sort(
    (a, b) =>
      Number(b.balance > 0) - Number(a.balance > 0) ||
      (a.balance > 0 ? (a.nextDue ?? "9999").localeCompare(b.nextDue ?? "9999") || b.balance - a.balance : 0) ||
      a.name.localeCompare(b.name),
  );
}

/** How many suppliers are past their day to pay, and how many come due soon. */
export function dueCounts(list: readonly { balance: number; nextDue: string | null }[], today: string, soonDay: string): { late: number; soon: number } {
  const states = list.map((s) => dueState(s.balance, s.nextDue, today, soonDay));
  return { late: states.filter((x) => x === "late").length, soon: states.filter((x) => x === "soon").length };
}

/** What is owed in all, and what was paid ahead. One supplier's advance does not make another's bill smaller. */
export function supplierTotals(list: readonly { balance: number }[]): { owed: number; owedTo: number; ahead: number } {
  let owed = 0;
  let owedTo = 0;
  let ahead = 0;
  for (const s of list) {
    if (s.balance > 0) {
      owed += cents(s.balance);
      owedTo++;
    } else ahead += -cents(s.balance);
  }
  return { owed: owed / 100, owedTo, ahead: ahead / 100 };
}

export const SUPPLIER_ERRORS = ["errorAmount", "errorDay", "errorDue", "errorReason", "errorReused", "errorLocked", "errorRole", "errorSave"] as const;
export type SupplierError = (typeof SUPPLIER_ERRORS)[number];

/** The database's refusal as a message of the form. */
export function supplierError(message: string): SupplierError {
  if (/^bad_amount/.test(message)) return "errorAmount";
  if (/^bad_day/.test(message)) return "errorDay";
  if (/^bad_due/.test(message)) return "errorDue";
  if (/^reason_required/.test(message)) return "errorReason";
  if (/^client_ref_reused/.test(message)) return "errorReused";
  if (/^(locked|paused)$/.test(message)) return "errorLocked";
  if (/^not_allowed/.test(message)) return "errorRole";
  return "errorSave";
}
