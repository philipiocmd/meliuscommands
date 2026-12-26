// Supabase browser configuration.
// Use your Project URL and anon/publishable key. NEVER put a service_role key here.
export const SUPABASE_URL = "https://pxfkiayipoanwzffskhr.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_7knYiZM3pyKzR3CAmwQC_A_SzZvdkHD";

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("YOUR-PROJECT") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE");

let client = null;
if (configured) {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}
export const supabase = client;
export const isConfigured = Boolean(client);
