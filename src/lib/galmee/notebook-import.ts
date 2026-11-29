/**
 * Notebook camera: photograph a page of the paper credit book (ዱቤ) or a stock count, shrink it on the phone,
 * upload it to the private `galmee-imports` bucket and record it as an import draft.
 *
 * Order matters: the photo is uploaded first, to "<tenant_id>/<uuid>.<ext>", then `import_draft_create` is called
 * with that same path. If the draft call fails the photo is removed again, so no orphan photos are left behind.
 * Nothing is imported into balances or stock here: later steps read the draft and show it for review.
 *
 * The server enforces the same rules (owner/manager only, own business folder, 1.5 MB, jpg/png/webp, at most
 * 30 open drafts); this file mirrors them so the screen never offers an upload the server would refuse.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { EthLang } from "./eth-calendar";

export const IMPORT_BUCKET = "galmee-imports";
/** Same cap as the bucket (file_size_limit). */
export const MAX_PHOTO_BYTES = 1_572_864;
/** Longest edge after shrinking; enough to read handwriting, small enough to upload on a slow connection. */
export const MAX_EDGE_PX = 2000;
export const MAX_OPEN_DRAFTS = 30;

export type ImportKind = "customer_balances" | "stock_count";
export type PhotoType = "image/webp" | "image/jpeg" | "image/png";

const EXT: Record<PhotoType, "webp" | "jpg" | "png"> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH_RE = new RegExp(`^${UUID}/${UUID}\\.(jpg|png|webp)$`);

export function canImport(role: string | null | undefined): boolean {
  return role === "owner" || role === "manager";
}

/** "<tenant>/<photo id>.<ext>", lower case; throws on anything the bucket policy would refuse. */
export function importPhotoPath(tenantId: string, photoId: string, type: PhotoType): string {
  const path = `${tenantId.toLowerCase()}/${photoId.toLowerCase()}.${EXT[type]}`;
  if (!PATH_RE.test(path)) throw new Error("invalid_photo_path");
  return path;
}

/** Width and height that fit inside maxEdge, keeping the aspect ratio (never enlarges). */
export function fitSize(width: number, height: number, maxEdge = MAX_EDGE_PX): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) throw new Error("bad_image_size");
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Encodes the (already loaded) picture at a size and quality. Returns null when the browser cannot encode. */
export type Encoder = (size: { width: number; height: number }, type: PhotoType, quality: number) => Promise<Blob | null>;

export type ShrinkResult = { ok: true; blob: Blob; type: PhotoType } | { ok: false; reason: "too_large" | "not_an_image" };

const QUALITIES = [0.82, 0.72, 0.6, 0.5];
const SCALES = [1, 0.8, 0.64];

/**
 * Tries webp first (smallest), then jpeg when the browser does not encode webp (older Safari hands back png
 * instead), stepping quality and size down until the photo is under the cap.
 */
export async function shrinkPhoto(
  original: { width: number; height: number },
  encode: Encoder,
  maxBytes = MAX_PHOTO_BYTES,
): Promise<ShrinkResult> {
  let base: { width: number; height: number };
  try {
    base = fitSize(original.width, original.height);
  } catch {
    return { ok: false, reason: "not_an_image" };
  }
  for (const type of ["image/webp", "image/jpeg"] as const) {
    let encoded = false;
    for (const s of SCALES) {
      const size = { width: Math.max(1, Math.round(base.width * s)), height: Math.max(1, Math.round(base.height * s)) };
      for (const q of QUALITIES) {
        const blob = await encode(size, type, q);
        if (!blob || blob.type !== type) break; // this type is not supported here
        encoded = true;
        if (blob.size <= maxBytes) return { ok: true, blob, type };
      }
      if (!encoded) break;
    }
  }
  return { ok: false, reason: "too_large" };
}

/** Browser encoder over a decoded bitmap (createImageBitmap honours the phone's EXIF rotation). */
export function canvasEncoder(bitmap: ImageBitmap): Encoder {
  return (size, type, quality) =>
    new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      canvas.toBlob((b) => resolve(b), type, quality);
    });
}

export async function shrinkFile(file: Blob): Promise<ShrinkResult> {
  if (!file.type.startsWith("image/")) return { ok: false, reason: "not_an_image" };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, reason: "not_an_image" };
  }
  try {
    return await shrinkPhoto({ width: bitmap.width, height: bitmap.height }, canvasEncoder(bitmap));
  } finally {
    bitmap.close();
  }
}

/** The small part of the Supabase client this needs, so tests can pass a fake. */
export interface ImportClient {
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: Blob,
        opts: { contentType: string; upsert: boolean; cacheControl?: string },
      ): Promise<{ error: { message: string; statusCode?: string | number } | null }>;
      remove(paths: string[]): Promise<{ error: unknown }>;
    };
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ImportFailure = "not_allowed" | "too_many_open" | "too_large" | "offline" | "failed";
export type ImportResult = { ok: true; draftId: string; path: string } | { ok: false; reason: ImportFailure };

export function importFailure(err: { message?: string; code?: string; statusCode?: string | number } | null | undefined): ImportFailure {
  const m = `${err?.message ?? ""}`.toLowerCase();
  const code = `${err?.code ?? err?.statusCode ?? ""}`;
  if (code === "54000" || m.includes("too_many_open_drafts")) return "too_many_open";
  if (code === "42501" || code === "403" || m.includes("not_allowed") || m.includes("row-level security")) return "not_allowed";
  if (code === "413" || m.includes("exceeded the maximum allowed size") || m.includes("payload too large")) return "too_large";
  if (m.includes("failed to fetch") || m.includes("network") || m.includes("load failed")) return "offline";
  return "failed";
}

function newId(): string {
  return crypto.randomUUID().toLowerCase();
}

/** Uploads the shrunk photo and records the draft; removes the photo again when the draft cannot be recorded. */
export async function uploadImportPhoto(opts: {
  client: ImportClient;
  tenantId: string;
  kind: ImportKind;
  photo: Blob;
  type: PhotoType;
  online?: boolean;
  makeId?: () => string;
}): Promise<ImportResult> {
  if (opts.online === false) return { ok: false, reason: "offline" };
  if (opts.photo.size > MAX_PHOTO_BYTES) return { ok: false, reason: "too_large" };
  const path = importPhotoPath(opts.tenantId, (opts.makeId ?? newId)(), opts.type);
  const bucket = opts.client.storage.from(IMPORT_BUCKET);
  let up: Awaited<ReturnType<typeof bucket.upload>>;
  try {
    up = await bucket.upload(path, opts.photo, { contentType: opts.type, upsert: false, cacheControl: "3600" });
  } catch (e) {
    return { ok: false, reason: importFailure({ message: e instanceof Error ? e.message : String(e) }) };
  }
  if (up.error) return { ok: false, reason: importFailure(up.error) };
  let res: { data: unknown; error: { message: string; code?: string } | null };
  try {
    res = await opts.client.rpc("import_draft_create", { p_kind: opts.kind, p_photo_path: path });
  } catch (e) {
    res = { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
  }
  if (res.error || typeof res.data !== "string") {
    await bucket.remove([path]).catch(() => undefined);
    return { ok: false, reason: importFailure(res.error) };
  }
  return { ok: true, draftId: res.data, path };
}

export type ImportStrings = {
  title: string;
  intro: string;
  kindLabel: string;
  kinds: Record<ImportKind, string>;
  takePhoto: string;
  retake: string;
  send: string;
  shrinking: string;
  sending: string;
  sent: string;
  sentHint: string;
  another: string;
  ownerOnly: string;
  errors: Record<ImportFailure | "not_an_image", string>;
};

const STRINGS: Record<EthLang, ImportStrings> = {
  en: {
    title: "Photograph your notebook",
    intro: "Take one clear photo per page, flat and in good light. You check every line before anything is saved.",
    kindLabel: "What is on this page?",
    kinds: { customer_balances: "Customer credit (who owes what)", stock_count: "Stock count" },
    takePhoto: "Take photo",
    retake: "Take again",
    send: "Send page",
    shrinking: "Preparing photo…",
    sending: "Sending…",
    sent: "Page received",
    sentHint: "We will read it and show you the lines to check.",
    another: "Next page",
    ownerOnly: "Only the owner or a manager can add notebook pages.",
    errors: {
      not_allowed: "Only the owner or a manager can add notebook pages.",
      too_many_open: `You already have ${MAX_OPEN_DRAFTS} pages waiting. Check those first.`,
      too_large: "This photo is too large. Take it again a little further away.",
      offline: "No connection. Send the page when you are back online.",
      failed: "The page could not be sent. Try again.",
      not_an_image: "This file is not a photo.",
    },
  },
  am: {
    title: "ደብተርዎን ፎቶ ያንሱ",
    intro: "ለእያንዳንዱ ገጽ አንድ ግልጽ ፎቶ፣ ጠፍጣፋ አድርገው በጥሩ ብርሃን ያንሱ። ምንም ከመቀመጡ በፊት እያንዳንዱን መስመር ያረጋግጣሉ።",
    kindLabel: "በዚህ ገጽ ላይ ምን አለ?",
    kinds: { customer_balances: "የደንበኛ ዱቤ (ማን ምን ያህል ዕዳ አለበት)", stock_count: "የዕቃ ቆጠራ" },
    takePhoto: "ፎቶ አንሳ",
    retake: "እንደገና አንሳ",
    send: "ገጹን ላክ",
    shrinking: "ፎቶው እየተዘጋጀ ነው…",
    sending: "እየተላከ ነው…",
    sent: "ገጹ ደርሷል",
    sentHint: "አንብበን የሚረጋገጡትን መስመሮች እናሳይዎታለን።",
    another: "ቀጣይ ገጽ",
    ownerOnly: "የደብተር ገጽ መጨመር የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ናቸው።",
    errors: {
      not_allowed: "የደብተር ገጽ መጨመር የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ናቸው።",
      too_many_open: `${MAX_OPEN_DRAFTS} ገጾች እየጠበቁ ናቸው። መጀመሪያ እነሱን ያረጋግጡ።`,
      too_large: "ፎቶው በጣም ትልቅ ነው። ትንሽ ራቅ ብለው እንደገና ያንሱ።",
      offline: "ግንኙነት የለም። ኢንተርኔት ሲመለስ ገጹን ይላኩ።",
      failed: "ገጹ መላክ አልተቻለም። እንደገና ይሞክሩ።",
      not_an_image: "ይህ ፋይል ፎቶ አይደለም።",
    },
  },
  om: {
    title: "Galmee keessan suuraa kaasaa",
    intro: "Fuula tokkoof suuraa ifa ta'e tokko, diriirsaa ifa gaarii keessatti kaasaa. Waan tokkollee osoo hin olkaa'amin sarara hunda ni mirkaneessitu.",
    kindLabel: "Fuula kana irra maaltu jira?",
    kinds: { customer_balances: "Liqii maamiltootaa (eenyu hammam qaba)", stock_count: "Lakkoofsa meeshaa" },
    takePhoto: "Suuraa kaasi",
    retake: "Irra deebi'i kaasi",
    send: "Fuula ergi",
    shrinking: "Suuraan qophaa'aa jira…",
    sending: "Ergamaa jira…",
    sent: "Fuulli ga'eera",
    sentHint: "Dubbisnee sararoota mirkanaa'uu qaban isiniif agarsiisna.",
    another: "Fuula itti aanu",
    ownerOnly: "Fuula galmee kan dabaluu danda'an abbaa qabeenyaa ykn hoggantoota qofa.",
    errors: {
      not_allowed: "Fuula galmee kan dabaluu danda'an abbaa qabeenyaa ykn hoggantoota qofa.",
      too_many_open: `Fuulli ${MAX_OPEN_DRAFTS} eegaa jira. Dursa isaan mirkaneessaa.`,
      too_large: "Suuraan kun baay'ee guddaa dha. Xiqqoo fagaattanii irra deebi'aa kaasaa.",
      offline: "Walqunnamtiin hin jiru. Yeroo interneetiin deebi'u fuula ergaa.",
      failed: "Fuulli erguu hin dandeenye. Irra deebi'aa yaalaa.",
      not_an_image: "Faayiliin kun suuraa miti.",
    },
  },
};

export function importStrings(lang: string): ImportStrings {
  return STRINGS[(lang === "am" || lang === "om" ? lang : "en") as EthLang];
}
