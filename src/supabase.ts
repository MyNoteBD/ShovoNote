import { createClient } from "@supabase/supabase-js";
// The existing Vercel environment variables are intentionally retained during migration.
const url = process.env.VITE_SUPABASE_URL as string;
const key = process.env.VITE_SUPABASE_ANON_KEY as string;
export const supabase = createClient(url, key);
