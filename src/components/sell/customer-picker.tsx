"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type Buyer, buyerLabel, PICK_ROWS, pickBuyers, SEARCH_FROM, sharedNames } from "@/lib/customer-pick";

/** Who takes the medicine on credit. A long list is narrowed by typing a name or a phone. */
export function CustomerPicker({ customers, value, disabled, onChange }: { customers: readonly Buyer[]; value: string; disabled: boolean; onChange: (customer: string) => void }) {
  const t = useTranslations("sell");
  const tCustomers = useTranslations("customers");
  const [typed, setTyped] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const shared = useMemo(() => sharedNames(customers), [customers]);
  const searchable = customers.length >= SEARCH_FROM;
  const { shown, count } = pickBuyers(customers, searchable ? typed : "", value);

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="sell-customer">{t("customer")}</Label>
      {searchable ? (
        <Input
          type="search"
          aria-label={tCustomers("searchLabel")}
          aria-controls="sell-customer"
          placeholder={tCustomers("searchPlaceholder")}
          value={typed}
          disabled={disabled}
          onChange={(e) => setTyped(e.target.value)}
          // Enter goes to the list instead of recording the sale; with one match it takes that one.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (count === 1) onChange(shown[shown.length - 1].id);
            select.current?.focus();
          }}
          autoComplete="off"
          enterKeyHint="next"
          className="h-12"
        />
      ) : null}
      <select ref={select} id="sell-customer" className="h-12 w-full min-w-0 rounded-md border bg-background px-3" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("chooseCustomer")}</option>
        {shown.map((c) => (
          <option key={c.id} value={c.id}>
            {buyerLabel(c, shared)}
          </option>
        ))}
      </select>
      {searchable && !value && (count === 0 || count > shown.length) ? (
        <p role="status" className="text-sm text-muted-foreground">
          {count === 0 ? tCustomers("noResults") : tCustomers("capped", { count: PICK_ROWS })}
        </p>
      ) : null}
    </div>
  );
}
