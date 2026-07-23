import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

const isConfigured =
  supabaseUrl.length > 0 &&
  !supabaseUrl.includes("your-project") &&
  supabaseAnonKey.length > 0 &&
  supabaseAnonKey !== "your-anon-key";

let client: ReturnType<typeof createBrowserClient> | null = null;

export function getSupabaseClient() {
  if (!isConfigured) return null as unknown as ReturnType<typeof createBrowserClient>;
  if (!client) {
    client = createBrowserClient(supabaseUrl, supabaseAnonKey);
  }
  return client;
}

export { isConfigured as supabaseConfigured };
