"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { BirrInput } from "@/components/galmee/birr-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";

export type SlipLine = { label: string; amount: number; minus?: boolean };
export type SlipData = {
  business: string;
  day: string;
  salesCount: number;
  methods: SlipLine[];
  credit: number;
  /** Money given back for returns, the part from the drawer on its own line. */
  returned: SlipLine[];
  moves: SlipLine[];
  drawer: number;
  /** Written down without internet and counted here although sent on another day: why this strip may differ from an earlier one. */
  late: SlipLine[];
  sellers: { name: string; salesCount: number; total: number }[];
};

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={bold ? "flex justify-between gap-3 font-bold" : "flex justify-between gap-3"}>
      <dt className="break-words">{label}</dt>
      <dd className="num shrink-0">{value}</dd>
    </div>
  );
}

/** The day on one 80 mm strip for the closing book: what came in, what should be in the drawer, what was counted. */
export function ClosingSlip({ data }: { data: SlipData }) {
  const t = useTranslations("reports");
  const locale = useLocale() as Locale;
  const [counted, setCounted] = useState("");
  const text = counted.replace(/[,\s]/g, "");
  const value = /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
  const diff = value === null ? null : (Math.round(value * 100) - Math.round(data.drawer * 100)) / 100;
  const birr = (n: number) => formatBirr(n, locale);
  const signed = (l: SlipLine) => (l.minus ? `−${birr(l.amount)}` : birr(l.amount));

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 print:hidden md:max-w-[80mm]">
        <div className="grid gap-1.5">
          <Label htmlFor="slip-counted">{t("countLabel")}</Label>
          <BirrInput id="slip-counted" unitLabel={locale === "am" ? "ብር" : "ETB"} value={counted} onChange={(e) => setCounted(e.target.value)} aria-describedby="slip-hint" />
          <p id="slip-hint" className="text-sm text-muted-foreground">{t("slipHint")}</p>
        </div>
        <Button type="button" size="lg" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t("slipPrint")}
        </Button>
      </div>

      <article className="buy-list-sheet buy-list-80 grid max-w-[80mm] gap-3 rounded-md border bg-card p-4 text-sm text-card-foreground">
        <header className="grid gap-0.5 border-b pb-2 text-center">
          <p className="font-bold break-words">{data.business}</p>
          <h2 className="text-base font-bold">{t("title")}</h2>
          <p className="num">{data.day}</p>
          <p className="num">{t("salesCount", { count: data.salesCount })}</p>
        </header>
        <dl className="grid gap-1">
          {data.methods.map((m) => (
            <Row key={m.label} label={m.label} value={birr(m.amount)} />
          ))}
          <Row label={t("creditGiven")} value={birr(data.credit)} />
          {data.returned.map((r) => (
            <Row key={r.label} label={r.label} value={signed(r)} />
          ))}
        </dl>
        {data.moves.length > 0 ? (
          <dl className="grid gap-1 border-t pt-2">
            {data.moves.map((m) => (
              <Row key={m.label} label={m.label} value={signed(m)} />
            ))}
          </dl>
        ) : null}
        <dl className="grid gap-1 border-t pt-2">
          <Row label={t("cashIn")} value={birr(data.drawer)} bold />
          <Row label={t("slipCounted")} value={value === null ? "............" : birr(value)} />
          <Row label={t("slipDifference")} value={diff === null ? "............" : diff === 0 ? birr(0) : `${diff > 0 ? "+" : "−"}${birr(Math.abs(diff))}`} bold={diff !== null && diff !== 0} />
        </dl>
        {data.late.length > 0 ? (
          <dl className="grid gap-1 border-t pt-2">
            {data.late.map((l) => (
              <Row key={l.label} label={l.label} value={birr(l.amount)} />
            ))}
          </dl>
        ) : null}
        {data.sellers.length > 1 ? (
          <section className="grid gap-1 border-t pt-2">
            <h3 className="font-bold">{t("bySeller")}</h3>
            <dl className="grid gap-1">
              {data.sellers.map((s, i) => (
                <Row key={i} label={`${s.name || t("unknownSeller")} (${s.salesCount})`} value={birr(s.total)} />
              ))}
            </dl>
          </section>
        ) : null}
        <div className="grid gap-6 border-t pt-6">
          {(["slipClosedBy", "slipCheckedBy"] as const).map((k) => (
            <p key={k} className="border-t border-foreground/50 pt-1 text-xs">{t(k)}</p>
          ))}
        </div>
      </article>
    </div>
  );
}
