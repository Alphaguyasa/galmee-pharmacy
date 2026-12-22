import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Puts the demo pharmacy back to its starting state. Refused for any other business. */
export async function resetDemo(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_demo_reset");
  return !error;
}
