import type { TrustChecklist } from "@/lib/galmee/trust";

/**
 * Claims checklist for the trust page of this app. A feature is `live` only when it has
 * shipped here and the evidence named next to it passes. Repo paths are checked by
 * `trust-claims.test.ts`; database facts are re-read before a feature is switched on.
 * When a pending feature ships, set it live in the same commit as its test.
 */
export const TRUST_CHECKLIST: TrustChecklist = {
  tenant_isolation: {
    live: true,
    evidence: "supabase/tests/core_rls_test.sql supabase/tests/ph_rls_test.sql supabase/tests/ph_sale_rls_test.sql",
  },
  staff_logins: { live: true, evidence: "src/components/galmee/staff.test.ts" },
  ledger_no_edit: {
    live: true,
    evidence: "database: no UPDATE policy and no UPDATE grant on sales, sale_lines, payments, stock_movements (since 2026-11-17)",
  },
  // Owners can still delete a sale row (the deletion is written to the audit log). Not claimed until that is closed.
  ledger_no_delete: { live: false, evidence: "" },
  server_copy: { live: true, evidence: "src/lib/offline-sale.test.ts" },
  // Needs the sign-out-everywhere database change to be live; the staff screen button already says "not switched on yet".
  sign_out_everywhere: { live: false, evidence: "" },
  offline_queue: { live: true, evidence: "src/lib/galmee/offline-chaos.test.ts src/lib/galmee/offline-queue.test.ts" },
  // Backup job and restore drill are written but not running yet.
  nightly_backups: { live: false, evidence: "" },
  restore_drills: { live: false, evidence: "" },
  csv_export: { live: true, evidence: "src/lib/tenant-export.test.ts" },
  deletion_on_request: { live: false, evidence: "" },
  message_caps: { live: true, evidence: "notification sender: per-business daily cap, rows over the cap are skipped" },
  no_custody: { live: true, evidence: "the app records cash and Telebirr payments; it has no payment collection code" },
  disclosure: { live: true, evidence: "src/lib/galmee/trust.test.ts src/app/.well-known/security.txt/route.ts" },
  monday_numbers: { live: false, evidence: "" },
};

/** Where security reports go (shown on the trust page and in security.txt). */
export const SECURITY_CONTACT = "alphaguyasa@gmail.com";
