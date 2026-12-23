import { z } from "zod";
import { isIsoDay } from "@/lib/ethiopian-date";
import { DOSE_UNITS, FOOD_RELATIONS } from "@/lib/galmee/dose-label";
import { ITEM_UNITS } from "@/lib/item-units";
import { ADJUST_REASONS } from "@/lib/medicine";
import { RETURN_METHODS } from "@/lib/sale-return";
import { plainTyped } from "@/lib/galmee/typed-number";

/** Numbers as people type them: "1,250.50" and "12,5". */
const typed = <T extends z.ZodType>(number: T) => z.preprocess(plainTyped, number);

export const MIN_PASSWORD = 10;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(128),
});

export const signupSchema = credentialsSchema.extend({
  password: z.string().min(MIN_PASSWORD).max(128),
});

// Ethiopian mobile/landline: 09xxxxxxxx, 07xxxxxxxx or +2519xxxxxxxx; spaces and dashes allowed.
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+251|0)[1-9]\d{8}$/));

export const onboardingSchema = z.object({
  pharmacyName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
});

export function formToObject(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? ""]));
}

const positiveNumber = z.number().finite().positive().max(10_000_000);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const supplierSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
});

export const supplierUpdateSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean(),
});

export const deliverySchema = z.object({
  supplierId: z.uuid(),
  clientRef: z.uuid(),
  lines: z
    .array(
      z.object({
        itemId: z.uuid(),
        qty: positiveNumber,
        unitCost: z.number().finite().min(0).max(10_000_000),
        batchNo: z.string().trim().max(60).optional(),
        expiryDate: isoDate.optional(),
      }),
    )
    .min(1)
    .max(200),
});

export const purchaseOrderSchema = z.object({
  supplierId: z.uuid(),
  clientRef: z.uuid(),
  expectedDate: isoDate.optional(),
  lines: z
    .array(
      z.object({
        itemId: z.uuid(),
        qty: positiveNumber,
        unitCost: z.number().finite().min(0).max(10_000_000),
      }),
    )
    .min(1)
    .max(200),
});

export const orderIdSchema = z.object({ orderId: z.uuid() });

export const receiveOrderSchema = z.object({
  orderId: z.uuid(),
  seen: z.record(z.uuid(), z.number().finite().min(0).max(10_000_000)),
  lines: z
    .array(
      z.object({
        lineId: z.uuid(),
        qty: positiveNumber,
        unitCost: z.number().finite().min(0).max(10_000_000),
        batchNo: z.string().trim().max(60).optional(),
        expiryDate: isoDate.optional(),
      }),
    )
    .min(1)
    .max(200),
});

const moneyField = typed(z.coerce.number().finite().min(0).max(10_000_000));
const optionalName = z
  .string()
  .trim()
  .max(120)
  .transform((v) => v || undefined);

export { ITEM_UNITS };

export const itemSchema = z.object({
  nameEn: z.string().trim().min(2).max(120),
  nameAm: optionalName,
  nameOm: optionalName,
  sku: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v || undefined),
  unit: z.enum(ITEM_UNITS),
  price: moneyField,
  cost: moneyField,
  reorderLevel: moneyField,
  tracksExpiry: z.boolean(),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.union([z.literal(""), phoneSchema]).transform((v) => v || undefined),
  creditLimit: z.number().finite().min(0).max(10_000_000).optional(),
  notes: z.string().trim().max(500).optional().transform((v) => v || undefined),
});

/** Goods taken on credit from a supplier, or money paid to him. */
export const supplierEntrySchema = z.object({
  supplier: z.uuid(),
  kind: z.enum(["bill", "payment"]),
  clientRef: z.uuid(),
  amount: typed(z.coerce.number().positive().max(100_000_000).multipleOf(0.01)),
  day: z.string().refine(isIsoDay),
  due: z.union([z.literal(""), z.string().refine(isIsoDay)]).transform((v) => v || null),
  method: z.union([z.literal(""), z.enum(["cash", "telebirr", "cbe_birr", "bank"])]).transform((v) => v || null),
  note: z.string().trim().max(200).transform((v) => v || null),
});

export const PAY_METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;

export const repaymentSchema = z.object({
  customerId: z.uuid(),
  amount: z.number().finite().positive().max(10_000_000),
  method: z.enum(PAY_METHODS),
  reference: z.string().trim().max(60).optional(),
  clientRef: z.uuid(),
});

export const SALE_PAYMENTS = [...PAY_METHODS, "credit"] as const;
export const saleSchema = z
  .object({
    lines: z
      .array(z.object({ itemId: z.uuid(), qty: z.number().finite().positive().max(100_000) }))
      .min(1)
      .max(100),
    payment: z.enum(SALE_PAYMENTS),
    customerId: z.uuid().optional(),
    clientRef: z.uuid(),
    // Only owners and managers may use it; the database checks the role itself.
    overrideReason: z.string().trim().min(3).max(200).optional(),
    paidNow: z.object({ amount: z.number().finite().positive().max(10_000_000).multipleOf(0.01), method: z.enum(PAY_METHODS) }).optional(),
  })
  .refine((v) => v.paidNow === undefined || v.payment === "credit", { path: ["paidNow"] })
  .refine((v) => v.payment !== "credit" || v.customerId !== undefined, { path: ["customerId"] })
  .refine((v) => v.overrideReason === undefined || v.payment === "credit", { path: ["overrideReason"] })
  .refine((v) => new Set(v.lines.map((l) => l.itemId)).size === v.lines.length, { path: ["lines"] });

export const sellSearchSchema = z.string().trim().min(1).max(80);

export const writeOffSchema = z.object({ itemId: z.uuid() });

export const itemIdSchema = z.uuid();

export const itemActiveSchema = z.object({ itemId: z.uuid(), active: z.boolean() });

export const priceChangeSchema = z.object({
  itemId: z.uuid(),
  expected: z.number().finite().min(0),
  price: z.number().finite().positive().max(10_000_000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6),
});

const stockQty = z
  .number()
  .finite()
  .min(0)
  .max(9_999_999)
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6);

/** `expectedQty` is the count the screen showed: a sale made meanwhile must not be overwritten. */
export const adjustBatchSchema = z.object({
  itemId: z.uuid(),
  batchId: z.uuid(),
  expectedQty: stockQty,
  newQty: stockQty,
  reason: z.enum(ADJUST_REASONS),
});

/** The differences of a shelf count. One count of a big pharmacy stays far below this. */
export const shelfCountSchema = z.object({
  lines: z
    .array(z.object({ itemId: z.uuid(), batchId: z.uuid(), expectedQty: stockQty, newQty: stockQty }))
    .min(1)
    .max(1000),
});

const levelQty = z.number().finite().min(0).max(1_000_000);
export const levelsSchema = z.object({
  lines: z.array(z.object({ itemId: z.uuid(), expected: levelQty, level: levelQty })).min(1).max(1000),
});

export const walkoutSchema = z.object({
  label: z.string().trim().min(1).max(80),
  itemId: z.uuid().optional(),
  qty: z.number().int().min(1).max(999).default(1),
});

export const walkoutIdSchema = z.uuid();

/** One dose label as the form sends it; checkDoseLabel then applies the same limits as the database. */
export const dosePresetSchema = z.object({
  id: z.uuid().nullable(),
  qty: z.number().finite().positive().max(20),
  unit: z.enum(DOSE_UNITS),
  timesPerDay: z.number().int().min(1).max(6),
  food: z.enum(FOOD_RELATIONS),
  days: z.number().int().min(1).max(90).nullable(),
  sort: z.number().int().min(0).max(10000),
});

export const doseLabelSchema = z.object({
  saleId: z.uuid(),
  saleLineId: z.uuid(),
  patient: z.string().trim().min(1).max(60),
  qty: z.number().finite().positive().max(20),
  unit: z.enum(DOSE_UNITS),
  timesPerDay: z.number().int().min(1).max(6),
  food: z.enum(FOOD_RELATIONS),
  days: z.number().int().min(1).max(90).nullable(),
  note: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .transform((v) => (v ? v : null)),
  lang: z.enum(["am", "om", "en"]),
});

export const saleReturnSchema = z.object({
  saleId: z.uuid(),
  lines: z.array(z.object({ lineId: z.uuid(), qty: positiveNumber })).min(1).max(200),
  reason: z.string().trim().min(3).max(200),
  restock: z.boolean(),
  method: z.enum(RETURN_METHODS).optional(),
  clientRef: z.uuid(),
});
