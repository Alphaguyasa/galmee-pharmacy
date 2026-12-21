"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addisDay, formatEthDay, isoToEth, type EthLang } from "@/lib/galmee/eth-calendar";
import { dayFieldStrings, dayOutOfRange, startDay, yearAnchor } from "@/lib/galmee/eth-day-field";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { EthDateFields } from "./period-picker";

/**
 * A form field for one day, picked in the Ethiopian calendar (day, month, year), with the full date under it.
 * The form receives the Gregorian day (YYYY-MM-DD) in a hidden input called `name`, so it works in server actions
 * and plain GET forms alike. `min`/`max` are shown as a warning (the server still checks). An optional field
 * (`required={false}`) starts empty with a "Pick a day" button and can be cleared again.
 */
export function EthDayField({
  name,
  label,
  lang,
  defaultValue,
  min,
  max,
  required = true,
  today = addisDay(),
}: {
  name: string;
  label: string;
  lang: string;
  defaultValue?: string | null;
  min?: string;
  max?: string;
  required?: boolean;
  today?: string;
}) {
  const s = dayFieldStrings(lang);
  const [value, setValue] = useState(() => startDay({ value: defaultValue, required, min, max, today }));
  const out = value ? dayOutOfRange(value, min, max) : null;
  const l = lang as EthLang;
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={value} />
      {value ? (
        <>
          <EthDateFields legend={label} lang={lang} today={yearAnchor(today, max)} value={isoToEth(value)} onChange={(e) => setValue(fieldsToDay(e))} />
          <p className={`num text-sm ${out ? "font-semibold text-destructive" : "text-muted-foreground"}`} aria-live="polite">
            {out === "early" && min ? s.from(formatEthDay(min, l)) : out === "late" && max ? s.to(formatEthDay(max, l)) : formatEthDay(value, l)}
          </p>
          {!required ? (
            <Button type="button" variant="ghost" className="min-h-11 justify-self-start px-0 underline underline-offset-4" onClick={() => setValue("")}>
              {s.clear}
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-sm font-bold">{label}</p>
          <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setValue(startDay({ required: true, min, max, today }))}>
            {s.pick}
          </Button>
        </>
      )}
    </div>
  );
}
