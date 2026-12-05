import type { NextConfig } from "next";

// Keep the existing Vercel environment variable names during the framework migration.
// These values are the public Supabase project URL/key and preview-only mode flag.
const nextConfig: NextConfig = {
  env: {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL ?? "",
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY ?? "",
    VITE_PREVIEW_MODE: process.env.VITE_PREVIEW_MODE ?? "",
  },
};

export default nextConfig;
