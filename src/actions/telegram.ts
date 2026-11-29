"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createMyTelegramLink, revokeTelegramLink, type TelegramLinkResult } from "@/server/dal/telegram";

export async function connectMyTelegram(): Promise<TelegramLinkResult> {
  return createMyTelegramLink();
}

export async function disconnectTelegram(id: unknown): Promise<boolean> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return false;
  const ok = await revokeTelegramLink(parsed.data);
  if (ok) revalidatePath("/telegram");
  return ok;
}
