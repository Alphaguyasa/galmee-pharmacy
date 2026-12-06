import { describe, expect, it } from "vitest";
import { formatMessageQty, orderMessage, smsHref, smsPhone, telegramShareHref } from "./supplier-order-message";

const lines = [
  { name: "Paracetamol 500mg", qty: 10, unit: "box" },
  { name: " ORS ", qty: 2.5, unit: "pack" },
];

describe("orderMessage", () => {
  it("lists every line with quantity and unit, numbered, in English", () => {
    const text = orderMessage({ lang: "en", pharmacyName: "Ras Pharmacy", supplierName: "Kebede Trading", date: "Hidar 27, 2019", lines });
    expect(text).toBe(
      ["Order: Kebede Trading", "From: Ras Pharmacy", "Date: Hidar 27, 2019", "", "1. Paracetamol 500mg — 10 box", "2. ORS — 2.5 pack", "", "Thank you."].join("\n"),
    );
  });
  it("adds the needed-by date and notes when given, in Amharic and Oromo", () => {
    const am = orderMessage({ lang: "am", pharmacyName: "ራስ", supplierName: "ከበደ", date: "ኅዳር 27", expected: "ኅዳር 30", lines, notes: " ቶሎ " });
    expect(am).toContain("የሚጠበቅበት ቀን: ኅዳር 30");
    expect(am).toContain("\nቶሎ\n");
    expect(am.endsWith("እናመሰግናለን።")).toBe(true);
    const om = orderMessage({ lang: "om", pharmacyName: "Ras", supplierName: "Tulu", date: "Sadaasa 27", lines });
    expect(om.startsWith("Ajaja: Tulu\nIrraa: Ras")).toBe(true);
    expect(om).not.toContain("Guyyaa eegamu");
  });
});

describe("helpers", () => {
  it("formats quantities without trailing decimals", () => {
    expect(formatMessageQty(3)).toBe("3");
    expect(formatMessageQty(1.25)).toBe("1.25");
    expect(formatMessageQty(0.3333333)).toBe("0.333");
  });
  it("normalises Ethiopian mobile numbers for SMS links", () => {
    expect(smsPhone("0911 22 33 44")).toBe("+251911223344");
    expect(smsPhone("+251-711-223344")).toBe("+251711223344");
    expect(smsPhone("251911223344")).toBe("+251911223344");
    expect(smsPhone("0111223344")).toBeNull();
    expect(smsPhone(null)).toBeNull();
  });
  it("encodes the text in sms: and Telegram share links", () => {
    expect(smsHref("+251911223344", "a b\n&")).toBe("sms:+251911223344?body=a%20b%0A%26");
    expect(telegramShareHref("x&y")).toContain("&text=x%26y");
  });
});
