import { createClient } from '@supabase/supabase-js'
import { config, missingConfig } from './config'

/**
 * Supabase is used in the browser ONLY for signing in/out and keeping the session fresh.
 * All school data goes through the FastAPI backend.
 * Created only when configuration is complete, so a missing .env shows a friendly
 * setup screen instead of crashing the page.
 */
export const supabase =
  missingConfig.length === 0
    ? createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true, // handles invite and password-reset links
        },
      })
    : null
