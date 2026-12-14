/**
 * Chaos profile for the offline queue: the network misbehaves on purpose and the books must still come out
 * exactly once. A fake server keeps a ledger and dedupes on `client_ref` the way the money RPCs do; a seeded
 * network in front of it drops requests, loses answers after the server wrote, delivers twice, and answers 5xx.
 * Scenarios: duplicate / lost-answer storm, out-of-order triggers, clock skew, a crash in the middle of a sync,
 * and the same sale voided from two tills (the duplicate-void case).
 * `npm test` runs a few seeds; CI runs the long profile with CHAOS_SEEDS=200.
 */
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOfflineQueue, type OfflineQueue } from "./offline-queue";
import { createSyncEngine, type RpcCall, type RpcResult } from "./offline-sync";

const SEEDS = Number(process.env.CHAOS_SEEDS ?? 12);

/** Small deterministic PRNG (mulberry32), so a failing seed can be replayed. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = { ref: string; rpc: string; sale?: string; seqAtServer: number };

/** The server side: idempotent on client_ref; a sale can be voided once, by whichever till gets there first. */
function fakeServer() {
  const ledger = new Map<string, Row>();
  const voidedBy = new Map<string, string>();
  let order = 0;
  const handle = (rpc: string, args: Record<string, unknown>): RpcResult => {
    const ref = String(args.p_client_ref ?? "");
    if (!ref) return { data: null, error: { message: "client_ref_required", code: "22023" }, status: 400 };
    const seen = ledger.get(ref);
    if (seen) return { data: { id: ref, replay: true }, error: null, status: 200 };
    if (rpc === "void_sale") {
      const sale = String(args.p_sale);
      if (voidedBy.has(sale)) return { data: null, error: { message: "already_voided", code: "P0001" }, status: 400 };
      voidedBy.set(sale, ref);
      ledger.set(ref, { ref, rpc, sale, seqAtServer: ++order });
      return { data: { id: ref }, error: null, status: 200 };
    }
    ledger.set(ref, { ref, rpc, seqAtServer: ++order });
    return { data: { id: ref }, error: null, status: 200 };
  };
  return { ledger, voidedBy, handle };
}

type Chaos = { drop: number; loseAnswer: number; twice: number; busy: number };

/** The network between till and server. `healthy()` turns the chaos off (the evening the shop gets signal back). */
function chaosNet(server: ReturnType<typeof fakeServer>, seed: number, chaos: Chaos) {
  const rnd = prng(seed);
  let on = true;
  const call: RpcCall = async (rpc, args) => {
    await Promise.resolve();
    if (!on) return server.handle(rpc, args);
    const r = rnd();
    if (r < chaos.drop) return { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 };
    if (r < chaos.drop + chaos.busy) return { data: null, error: { message: "upstream" }, status: 503 };
    const res = server.handle(rpc, args);
    if (rnd() < chaos.twice) server.handle(rpc, args); // a proxy retried the request
    if (rnd() < chaos.loseAnswer) return { data: null, error: { message: "TypeError: network changed" }, status: 0 };
    return res;
  };
  return { call, healthy: () => void (on = false) };
}

const open: OfflineQueue[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(open.splice(0).map((q) => q.close()));
});

let dbn = 0;
function till(call: RpcCall, opts: { dbName?: string; online?: { v: boolean }; ref?: () => string } = {}) {
  const dbName = opts.dbName ?? `chaos-${++dbn}`;
  const queue = createOfflineQueue({ dbName, rpcs: ["record_sale", "void_sale"] });
  open.push(queue);
  const online = opts.online ?? { v: true };
  const engine = createSyncEngine({ queue, call, isOnline: () => online.v, delays: [0, 0], sleep: async () => {}, newRef: opts.ref });
  return { queue, engine, online, dbName };
}

/** Replays until nothing is pending (bounded: a stuck queue fails the test instead of hanging). */
async function drain(engine: ReturnType<typeof createSyncEngine>, queue: OfflineQueue) {
  for (let i = 0; i < 50; i++) {
    if ((await queue.counts()).pending === 0) return;
    await engine.replayNow();
  }
  throw new Error("queue did not drain");
}

describe("offline chaos profile", () => {
  it(`duplicates and lost answers never double-count a sale (${SEEDS} seeds)`, async () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const server = fakeServer();
      const net = chaosNet(server, seed, { drop: 0.2, loseAnswer: 0.2, twice: 0.15, busy: 0.1 });
      let r = 0;
      const t = till(net.call, { ref: () => `s${seed}-${++r}` });
      const refs: string[] = [];
      for (let i = 0; i < 40; i++) {
        const res = await t.engine.callOrQueue("record_sale", { p_lines: [{ item: "x", qty: 1 }] });
        expect(res.status, `seed ${seed}: a sale is never refused by the network`).not.toBe("rejected");
        refs.push(res.client_ref);
      }
      net.healthy();
      await drain(t.engine, t.queue);
      expect(server.ledger.size, `seed ${seed}`).toBe(40);
      expect(new Set(refs).size).toBe(40);
      for (const ref of refs) expect(server.ledger.has(ref), `seed ${seed} ${ref}`).toBe(true);
      expect(await t.queue.counts()).toEqual({ pending: 0, dead: 0 });
    }
  });

  it("sales reach the server in the order they were rung up, even with triggers racing", async () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const server = fakeServer();
      const net = chaosNet(server, seed, { drop: 0.3, loseAnswer: 0.1, twice: 0.1, busy: 0.1 });
      let r = 0;
      const t = till(net.call, { ref: () => `o${seed}-${++r}` });
      t.online.v = false;
      const refs: string[] = [];
      for (let i = 0; i < 15; i++) refs.push((await t.engine.callOrQueue("record_sale", { p_lines: [] })).client_ref);
      t.online.v = true;
      // the online event, the visibility event and the interval all fire at once, while the cashier keeps selling
      const racing = [t.engine.replayNow(), t.engine.replayNow(), t.engine.replayNow()];
      for (let i = 0; i < 5; i++) refs.push((await t.engine.callOrQueue("record_sale", { p_lines: [] })).client_ref);
      await Promise.all(racing);
      net.healthy();
      await drain(t.engine, t.queue);
      const landed = [...server.ledger.values()].sort((a, b) => a.seqAtServer - b.seqAtServer).map((x) => x.ref);
      expect(landed, `seed ${seed}`).toEqual(refs);
    }
  });

  it("a till clock that jumps back or forward does not reorder or lose sales", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const server = fakeServer();
    let r = 0;
    const t = till(async (rpc, args) => server.handle(rpc, args), { ref: () => `k-${++r}` });
    t.online.v = false;
    const times = ["2026-12-14T09:00:00Z", "2026-12-13T21:00:00Z", "2027-03-01T00:00:00Z", "2026-12-14T08:59:59Z", "2019-01-01T00:00:00Z"];
    const refs: string[] = [];
    for (const at of times) {
      vi.setSystemTime(new Date(at));
      refs.push((await t.engine.callOrQueue("record_sale", { p_lines: [] })).client_ref);
    }
    t.online.v = true;
    await drain(t.engine, t.queue);
    expect([...server.ledger.values()].sort((a, b) => a.seqAtServer - b.seqAtServer).map((x) => x.ref)).toEqual(refs);
  });

  it("a crash after the server wrote but before the till forgot the entry replays once, not twice", async () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const server = fakeServer();
      const rnd = prng(seed);
      const crashAt = 1 + Math.floor(rnd() * 8);
      let calls = 0;
      // the tab dies right after the server answered call number `crashAt` (the answer never reaches the queue)
      const dying: RpcCall = async (rpc, args) => {
        const res = server.handle(rpc, args);
        if (++calls === crashAt) throw new Error("tab closed");
        return res;
      };
      let r = 0;
      const first = till(dying, { ref: () => `c${seed}-${++r}` });
      first.online.v = false;
      const refs: string[] = [];
      for (let i = 0; i < 8; i++) refs.push((await first.engine.callOrQueue("record_sale", { p_lines: [] })).client_ref);
      first.online.v = true;
      await first.engine.replayNow();
      await first.queue.close();
      open.splice(open.indexOf(first.queue), 1);
      // the app opens again: a new queue on the same database, a healthy network
      const again = till(async (rpc, args) => server.handle(rpc, args), { dbName: first.dbName });
      await drain(again.engine, again.queue);
      expect(server.ledger.size, `seed ${seed} crash at ${crashAt}`).toBe(8);
      expect([...server.ledger.keys()].sort()).toEqual([...refs].sort());
      expect(await again.queue.counts()).toEqual({ pending: 0, dead: 0 });
    }
  });

  it("the same sale voided from two tills is voided once; the late till sees why, nothing is lost silently", async () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const server = fakeServer();
      server.handle("record_sale", { p_client_ref: "sale-1" });
      const netA = chaosNet(server, seed, { drop: 0.2, loseAnswer: 0.3, twice: 0.2, busy: 0 });
      const netB = chaosNet(server, seed + 1000, { drop: 0.2, loseAnswer: 0.3, twice: 0.2, busy: 0 });
      let a = 0;
      let b = 0;
      const tillA = till(netA.call, { ref: () => `va${seed}-${++a}` });
      const tillB = till(netB.call, { ref: () => `vb${seed}-${++b}` });
      tillA.online.v = false;
      tillB.online.v = false;
      await tillA.engine.callOrQueue("void_sale", { p_sale: "sale-1", p_reason: "wrong item" });
      await tillB.engine.callOrQueue("void_sale", { p_sale: "sale-1", p_reason: "customer returned" });
      tillA.online.v = true;
      tillB.online.v = true;
      await Promise.all([tillA.engine.replayNow(), tillB.engine.replayNow()]);
      netA.healthy();
      netB.healthy();
      await drain(tillA.engine, tillA.queue);
      await drain(tillB.engine, tillB.queue);
      const voids = [...server.ledger.values()].filter((x) => x.rpc === "void_sale");
      expect(voids.length, `seed ${seed}`).toBe(1);
      const dead = [...(await tillA.queue.list("dead")), ...(await tillB.queue.list("dead"))];
      expect(dead.length, `seed ${seed}: the losing till keeps its void as a dead letter`).toBe(1);
      expect(dead[0].error).toBe("already_voided");
      expect(dead[0].client_ref).not.toBe(server.voidedBy.get("sale-1"));
    }
  });
});
