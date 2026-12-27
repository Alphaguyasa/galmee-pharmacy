"use client";

import { createOfflineQueue, type OfflineQueue } from "@/lib/galmee/offline-queue";
import { createLateReplay } from "@/lib/galmee/late-replay";
import { createSyncEngine, type RpcCall, type SyncEngine } from "@/lib/galmee/offline-sync";
import type { Json } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

/** Money RPCs that may wait on this phone for the network; each is idempotent on `p_client_ref`. */
export const QUEUEABLE_RPCS = ["ph_record_sale", "ph_record_repayment"] as const;

/** Says whether the pharmacy is read-only (unpaid after the grace days, or closed). Set by the signed-in frame. */
let writeLocked: () => boolean = () => false;
export function setWriteLock(check: (() => boolean) | null): void {
  writeLocked = check ?? (() => false);
}

let instance: { queue: OfflineQueue; engine: SyncEngine } | null = null;

/** One queue and one replay engine per browser tab. */
export function getOffline(): { queue: OfflineQueue; engine: SyncEngine } {
  if (instance) return instance;
  const supabase = createClient();
  const call: RpcCall = async (rpc, args) => {
    // The list above is the only way in; the queue refuses any other name.
    const { data, error, status } = await supabase.rpc(rpc as (typeof QUEUEABLE_RPCS)[number], args as never);
    return { data, error, status };
  };
  // Money of an earlier day goes with the time it was taken, so it counts on that day.
  const replay = createLateReplay({
    call,
    late: async (args) => {
      const { data, error, status } = await supabase.rpc("replay_entry", { ...args, p_args: args.p_args as Json });
      return { data, error, status };
    },
  });
  const queue = createOfflineQueue({ dbName: "galmee-pharmacy-queue", rpcs: QUEUEABLE_RPCS });
  instance = { queue, engine: createSyncEngine({ queue, call, replay, isClosed: () => writeLocked() }) };
  return instance;
}
