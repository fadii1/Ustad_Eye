import { createApiClient } from './apiClient'
import { config } from './config'
import { supabase } from './supabaseClient'

/** Hooks the API client into the Supabase session. */
let unauthorizedHandler = () => {}

/** AuthContext registers what to do when the backend says the session is no longer valid. */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}

export const api = createApiClient({
  baseUrl: config.apiBaseUrl,
  getAccessToken: async () => {
    if (!supabase) return null
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? null
  },
  onUnauthorized: () => unauthorizedHandler(),
})
