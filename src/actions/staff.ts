"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INVITE_CODE, normalizeCode, type RedeemStatus } from "@/lib/galmee/staff";
import { hasRecentAuth } from "@/server/dal/reauth";
import { getSession } from "@/server/dal/session";
import {
  createInvite,
  redeemInvite,
  revokeInvite,
  setStaffActive,
  setStaffRole,
  signOutEverywhere,
  type StaffActionResult,
} from "@/server/dal/staff";

const uuid = z.string().uuid();
const inviteSchema = z.object({
  role: z.enum(["manager", "staff"]),
  name: z.string().trim().max(80).optional().default(""),
  phone: z.string().trim().max(20).regex(/^[+0-9 ]*$/).optional().default(""),
});

/** Role, active state and signing others out also need a recent password (re-auth, 15 minutes). */
/** Owner and manager only here as well; the RPCs check the same and which role each may invite. */
async function canInvite() {
  const { profile } = await getSession();
  return profile.role === "owner" || profile.role === "manager";
}
async function isOwner() {
  const { profile } = await getSession();
  return profile.role === "owner";
}

export async function inviteStaff(input: unknown): Promise<StaffActionResult<{ code: string; expires_at: string }>> {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canInvite())) return { ok: false, code: "forbidden" };
  const result = await createInvite(parsed.data);
  if (result.ok) revalidatePath("/staff");
  return result;
}

export async function revokeStaffInvite(id: unknown): Promise<StaffActionResult> {
  const parsed = uuid.safeParse(id);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canInvite())) return { ok: false, code: "forbidden" };
  const result = await revokeInvite(parsed.data);
  if (result.ok) revalidatePath("/staff");
  return result;
}

export async function changeStaffRole(userId: unknown, role: unknown): Promise<StaffActionResult> {
  const parsed = z.object({ userId: uuid, role: z.enum(["owner", "manager", "staff"]) }).safeParse({ userId, role });
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await isOwner())) return { ok: false, code: "forbidden" };
  if (!(await hasRecentAuth())) return { ok: false, code: "reauth" };
  const result = await setStaffRole(parsed.data.userId, parsed.data.role);
  if (result.ok) revalidatePath("/staff");
  return result;
}

export async function changeStaffActive(userId: unknown, active: unknown): Promise<StaffActionResult> {
  const parsed = z.object({ userId: uuid, active: z.boolean() }).safeParse({ userId, active });
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await isOwner())) return { ok: false, code: "forbidden" };
  if (!(await hasRecentAuth())) return { ok: false, code: "reauth" };
  const result = await setStaffActive(parsed.data.userId, parsed.data.active);
  if (result.ok) revalidatePath("/staff");
  return result;
}

/** Sign one account out on every device: an owner for anyone in the business, anyone for themselves. */
export async function signOutAllDevices(userId: unknown): Promise<StaffActionResult<{ devices: number; self: boolean }>> {
  const parsed = uuid.safeParse(userId);
  if (!parsed.success) return { ok: false, code: "generic" };
  const { userId: me, profile } = await getSession();
  const self = parsed.data === me;
  if (!self && profile.role !== "owner") return { ok: false, code: "forbidden" };
  // Signing someone else out is an owner action on another account: ask for the password again.
  if (!self && !(await hasRecentAuth())) return { ok: false, code: "reauth" };
  const result = await signOutEverywhere(self ? null : parsed.data);
  return result.ok ? { ok: true, data: { devices: result.data.devices, self } } : result;
}

/** Join with a code. The caller has an account but no business yet (checked by the RPC). */
export async function joinWithCode(code: unknown, fullName: unknown): Promise<RedeemStatus> {
  const parsed = z
    .object({ code: z.string().transform(normalizeCode).pipe(z.string().regex(INVITE_CODE)), fullName: z.string().trim().max(80) })
    .safeParse({ code, fullName });
  if (!parsed.success) return "bad_code";
  return redeemInvite(parsed.data.code, parsed.data.fullName);
}
