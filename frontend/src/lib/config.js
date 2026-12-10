/**
 * Public configuration, read from Vite environment variables.
 * Only values meant for the browser belong here. There is deliberately no
 * service-role key anywhere in the frontend.
 */

const REQUIRED = {
  VITE_SUPABASE_URL: 'Supabase project URL',
  VITE_SUPABASE_ANON_KEY: 'Supabase anon (publishable) key',
  VITE_API_BASE_URL: 'Backend API address',
}

/** Returns the names of required variables that are missing or still placeholders. */
export function findMissingConfig(env = import.meta.env) {
  return Object.keys(REQUIRED).filter((name) => {
    const value = String(env[name] ?? '').trim()
    return !value || value.includes('YOUR-PROJECT-REF')
  })
}

export function describeVariable(name) {
  return REQUIRED[name] ?? name
}

export function readConfig(env = import.meta.env) {
  return {
    supabaseUrl: String(env.VITE_SUPABASE_URL ?? '').trim(),
    supabaseAnonKey: String(env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    apiBaseUrl: String(env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, ''),
  }
}

export const missingConfig = findMissingConfig()
export const config = readConfig()
