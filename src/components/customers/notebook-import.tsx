"use client";

import { useMemo } from "react";
import { NotebookImportFlow, type NotebookFlowClient } from "@/components/galmee/notebook-import-flow";
import { createClient } from "@/lib/supabase/client";
import { readNotebookPage } from "@/actions/notebook";

export function NotebookImport({ lang, role, tenantId }: { lang: string; role: string; tenantId: string }) {
  // The import RPCs are newer than the generated types; the flow names exactly what it uses.
  const client = useMemo(() => createClient() as unknown as NotebookFlowClient, []);
  return <NotebookImportFlow lang={lang} role={role} tenantId={tenantId} client={client} read={readNotebookPage} />;
}
