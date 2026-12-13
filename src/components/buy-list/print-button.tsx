"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { noteActionFromSummary } from "@/components/galmee/habit-ping";

export function BuyListPrintButton({ label }: { label: string }) {
  function print() {
    noteActionFromSummary();
    window.print();
  }
  return (
    <Button type="button" size="lg" onClick={print}>
      <Printer aria-hidden />
      {label}
    </Button>
  );
}
