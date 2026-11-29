import { describe, expect, it } from "vitest";
import {
  canImport,
  fitSize,
  type Encoder,
  type ImportClient,
  importFailure,
  importPhotoPath,
  importStrings,
  IMPORT_BUCKET,
  MAX_PHOTO_BYTES,
  shrinkPhoto,
  uploadImportPhoto,
} from "./notebook-import";

const T = "3f1c2b9a-7d4e-4c1a-9b2f-0a1b2c3d4e5f";
const P = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

function blobOf(size: number, type: string) {
  return new Blob([new Uint8Array(size)], { type });
}

function fakeClient(opts: { uploadError?: { message: string; statusCode?: string }; rpc?: { data: unknown; error: { message: string; code?: string } | null }; throwRpc?: boolean } = {}) {
  const calls = { uploads: [] as { bucket: string; path: string; type: string; upsert: boolean }[], removed: [] as string[], rpc: [] as unknown[] };
  const client: ImportClient = {
    storage: {
      from(bucket) {
        return {
          async upload(path, _body, o) {
            calls.uploads.push({ bucket, path, type: o.contentType, upsert: o.upsert });
            return { error: opts.uploadError ?? null };
          },
          async remove(paths) {
            calls.removed.push(...paths);
            return { error: null };
          },
        };
      },
    },
    async rpc(fn, args) {
      calls.rpc.push({ fn, args });
      if (opts.throwRpc) throw new TypeError("Failed to fetch");
      return opts.rpc ?? { data: "d-1", error: null };
    },
  };
  return { client, calls };
}

describe("importPhotoPath", () => {
  it("builds <tenant>/<id>.<ext> in lower case", () => {
    expect(importPhotoPath(T.toUpperCase(), P, "image/webp")).toBe(`${T}/${P}.webp`);
    expect(importPhotoPath(T, P, "image/jpeg")).toBe(`${T}/${P}.jpg`);
  });
  it("refuses anything the bucket policy would refuse", () => {
    expect(() => importPhotoPath("../x", P, "image/png")).toThrow("invalid_photo_path");
    expect(() => importPhotoPath(T, `x/${P}`, "image/png")).toThrow("invalid_photo_path");
  });
});

describe("rules", () => {
  it("only owners and managers import", () => {
    expect(canImport("owner")).toBe(true);
    expect(canImport("manager")).toBe(true);
    expect(canImport("staff")).toBe(false);
    expect(canImport(null)).toBe(false);
  });
  it("fits the long edge and never enlarges", () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(3000, 4000)).toEqual({ width: 1500, height: 2000 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(() => fitSize(0, 10)).toThrow();
  });
});

describe("shrinkPhoto", () => {
  it("uses webp at the first quality that fits", async () => {
    const seen: string[] = [];
    const enc: Encoder = async (s, type, q) => {
      seen.push(`${type}@${q}:${s.width}`);
      return blobOf(q > 0.75 ? MAX_PHOTO_BYTES + 1 : 1000, type);
    };
    const r = await shrinkPhoto({ width: 4000, height: 3000 }, enc);
    expect(r.ok && r.type).toBe("image/webp");
    expect(seen).toEqual(["image/webp@0.82:2000", "image/webp@0.72:2000"]);
  });
  it("falls back to jpeg when the browser hands back png for webp", async () => {
    const enc: Encoder = async (_s, type) => blobOf(500, type === "image/webp" ? "image/png" : type);
    const r = await shrinkPhoto({ width: 1000, height: 1000 }, enc);
    expect(r.ok && r.type).toBe("image/jpeg");
  });
  it("steps the size down when quality alone is not enough", async () => {
    const enc: Encoder = async (s, type) => blobOf(s.width > 1300 ? MAX_PHOTO_BYTES * 2 : 10, type);
    const r = await shrinkPhoto({ width: 4000, height: 3000 }, enc);
    expect(r.ok).toBe(true);
  });
  it("gives up with too_large", async () => {
    const enc: Encoder = async (_s, type) => blobOf(MAX_PHOTO_BYTES * 3, type);
    expect(await shrinkPhoto({ width: 4000, height: 3000 }, enc)).toEqual({ ok: false, reason: "too_large" });
  });
  it("rejects an empty picture", async () => {
    const enc: Encoder = async (_s, type) => blobOf(1, type);
    expect(await shrinkPhoto({ width: 0, height: 0 }, enc)).toEqual({ ok: false, reason: "not_an_image" });
  });
});

describe("uploadImportPhoto", () => {
  const photo = blobOf(2000, "image/webp");
  it("uploads to the private bucket, then records the draft with the same path", async () => {
    const { client, calls } = fakeClient();
    const r = await uploadImportPhoto({ client, tenantId: T, kind: "customer_balances", photo, type: "image/webp", makeId: () => P });
    expect(r).toEqual({ ok: true, draftId: "d-1", path: `${T}/${P}.webp` });
    expect(calls.uploads).toEqual([{ bucket: IMPORT_BUCKET, path: `${T}/${P}.webp`, type: "image/webp", upsert: false }]);
    expect(calls.rpc).toEqual([{ fn: "import_draft_create", args: { p_kind: "customer_balances", p_photo_path: `${T}/${P}.webp` } }]);
    expect(calls.removed).toEqual([]);
  });
  it("removes the photo again when the draft is refused", async () => {
    const { client, calls } = fakeClient({ rpc: { data: null, error: { message: "too_many_open_drafts", code: "54000" } } });
    const r = await uploadImportPhoto({ client, tenantId: T, kind: "stock_count", photo, type: "image/webp", makeId: () => P });
    expect(r).toEqual({ ok: false, reason: "too_many_open" });
    expect(calls.removed).toEqual([`${T}/${P}.webp`]);
  });
  it("removes the photo when the draft call drops off the network", async () => {
    const { client, calls } = fakeClient({ throwRpc: true });
    const r = await uploadImportPhoto({ client, tenantId: T, kind: "stock_count", photo, type: "image/webp", makeId: () => P });
    expect(r).toEqual({ ok: false, reason: "offline" });
    expect(calls.removed).toHaveLength(1);
  });
  it("does not record a draft when the upload is refused", async () => {
    const { client, calls } = fakeClient({ uploadError: { message: "new row violates row-level security policy", statusCode: "403" } });
    const r = await uploadImportPhoto({ client, tenantId: T, kind: "stock_count", photo, type: "image/webp", makeId: () => P });
    expect(r).toEqual({ ok: false, reason: "not_allowed" });
    expect(calls.rpc).toEqual([]);
  });
  it("stops before uploading when offline or over the cap", async () => {
    const { client, calls } = fakeClient();
    expect(await uploadImportPhoto({ client, tenantId: T, kind: "stock_count", photo, type: "image/webp", online: false })).toEqual({ ok: false, reason: "offline" });
    expect(await uploadImportPhoto({ client, tenantId: T, kind: "stock_count", photo: blobOf(MAX_PHOTO_BYTES + 1, "image/webp"), type: "image/webp" })).toEqual({ ok: false, reason: "too_large" });
    expect(calls.uploads).toEqual([]);
  });
});

describe("importFailure + strings", () => {
  it("maps server errors", () => {
    expect(importFailure({ message: "not_allowed", code: "42501" })).toBe("not_allowed");
    expect(importFailure({ message: "The object exceeded the maximum allowed size", statusCode: "413" })).toBe("too_large");
    expect(importFailure({ message: "boom" })).toBe("failed");
    expect(importFailure(null)).toBe("failed");
  });
  it("has every string in am, om and en", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v).map((x) => `${k}.${x}`) : [k]));
    const en = keys(importStrings("en")).sort();
    for (const l of ["am", "om"]) {
      expect(keys(importStrings(l)).sort()).toEqual(en);
      expect(importStrings(l).title).not.toBe(importStrings("en").title);
    }
    expect(importStrings("fr").title).toBe(importStrings("en").title);
  });
});
