"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@rm/db";
import { CHANNEL_HEADERS, SUPABASE_KEY, SUPABASE_URL } from "./env";

export const createClient = () =>
  createBrowserClient<Database>(SUPABASE_URL, SUPABASE_KEY, { global: { headers: CHANNEL_HEADERS } });
