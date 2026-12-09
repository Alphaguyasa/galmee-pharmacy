"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseNotifySettings, type NotifySettings } from "@/lib/galmee/notify-settings";
import {
  createMyTelegramLink,
  revokeTelegramLink,
  saveNotifySettings,
  type TelegramLinkResult,
} from "@/server/dal/telegram";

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

export async function saveMessageTimes(input: NotifySettings): Promise<boolean> {
  const parsed = parseNotifySettings(input ?? {});
  if (!parsed) return false;
  const ok = await saveNotifySettings(parsed);
  if (ok) revalidatePath("/telegram");
  return ok;
}
