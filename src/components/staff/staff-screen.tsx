"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { InviteSheet, type InviteRequest } from "@/components/galmee/invite-sheet";
import { ReauthSheet } from "@/components/galmee/reauth-sheet";
import { StaffList } from "@/components/galmee/staff-list";
import { staffStrings, type StaffErrorKey, type StaffInvite, type StaffMember, type StaffRole } from "@/lib/galmee/staff";
import { changeStaffActive, changeStaffRole, inviteStaff, revokeStaffInvite, signOutAllDevices } from "@/actions/staff";
import { logout } from "@/actions/auth";
import { confirmPassword } from "@/actions/reauth";
import { steadily } from "@/lib/galmee/steady";

/** Settings → Staff: the kit's staff list and invite sheet, wired to this app's server actions. */
export function StaffScreen({
  lang,
  business,
  myRole,
  myUserId,
  members,
  invites,
}: {
  lang: string;
  business: string;
  myRole: StaffRole;
  myUserId: string;
  members: StaffMember[];
  invites: StaffInvite[];
}) {
  const s = staffStrings(lang);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ code: string; expires_at: string } | null>(null);
  const [origin, setOrigin] = useState("");
  const [now, setNow] = useState(0);

  // A change refused with "reauth" waits here while the password sheet is open, then runs again.
  const [retry, setRetry] = useState<(() => void) | null>(null);

  const say = (code: StaffErrorKey) => s.errors[code] ?? s.errors.generic;

  function memberChange(userId: string, run: () => ReturnType<typeof changeStaffRole>) {
    setBusyUserId(userId);
    setListError(null);
    setNotice(null);
    startTransition(steadily(async () => {
      const result = await run();
      setBusyUserId(null);
      if (!result.ok && result.code === "reauth") return setRetry(() => () => memberChange(userId, run));
      if (!result.ok) setListError(say(result.code));
      router.refresh();
    }));
  }

  function signOutAll(userId: string) {
    setBusyUserId(userId);
    setListError(null);
    setNotice(null);
    startTransition(steadily(async () => {
      const result = await signOutAllDevices(userId);
      setBusyUserId(null);
      if (!result.ok && result.code === "reauth") return setRetry(() => () => signOutAll(userId));
      if (!result.ok) return setListError(say(result.code));
      // Signing yourself out ends this session too: clear its cookies and go to sign-in.
      if (result.data.self) return void (await logout());
      setNotice(s.signOutAllDone(result.data.devices));
    }));
  }

  return (
    <>
      <StaffList
        lang={lang}
        members={members}
        myRole={myRole}
        myUserId={myUserId}
        busyUserId={busyUserId}
        error={listError}
        onInvite={() => {
          // The share link needs the real origin, and "open" invites the current time: both read on open.
          setOrigin(window.location.origin);
          setNow(Date.now());
          setCreated(null);
          setSheetError(null);
          setSheetOpen(true);
        }}
        onSetRole={(userId, role) => memberChange(userId, () => changeStaffRole(userId, role))}
        onSetActive={(userId, active) => memberChange(userId, () => changeStaffActive(userId, active))}
        notice={notice}
        onSignOutAll={signOutAll}
      />
      <ReauthSheet
        open={retry !== null}
        lang={lang}
        confirm={confirmPassword}
        onClose={() => setRetry(null)}
        onConfirmed={() => {
          const run = retry;
          setRetry(null);
          run?.();
        }}
      />
      <InviteSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        lang={lang}
        myRole={myRole}
        business={business}
        origin={origin}
        invites={invites}
        created={created}
        busy={pending}
        error={sheetError}
        now={now}
        onCreate={(req: InviteRequest) => {
          setSheetError(null);
          startTransition(steadily(async () => {
            const result = await inviteStaff(req);
            if (result.ok) setCreated(result.data);
            else setSheetError(say(result.code));
            router.refresh();
          }));
        }}
        onRevoke={(id) => {
          setSheetError(null);
          startTransition(steadily(async () => {
            const result = await revokeStaffInvite(id);
            if (!result.ok) setSheetError(say(result.code));
            router.refresh();
          }));
        }}
        onReset={() => setCreated(null)}
      />
    </>
  );
}
