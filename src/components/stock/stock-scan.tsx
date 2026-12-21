"use client";

import { useRouter } from "next/navigation";
import { BarcodeScanner } from "@/components/sell/barcode-scanner";

/** Camera scan on the stock list: searches the list for the scanned code (names and codes are both searched). */
export function StockScan({ filter }: { filter: string }) {
  const router = useRouter();
  return (
    <BarcodeScanner
      onCode={(code) => {
        const params = new URLSearchParams({ q: code.trim().slice(0, 80) });
        if (filter !== "all") params.set("filter", filter);
        router.push(`/stock?${params.toString()}`);
      }}
    />
  );
}
