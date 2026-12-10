import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, setUnauthorizedHandler } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import { readLinkError } from '../lib/linkError'
import { supabase } from '../lib/supabaseClient'
import { AuthContext } from './authContext'

const SESSION_ENDED = 'Your session has ended. Please sign in again.'
const NO_RESULT = { userId: null, profile: null, error: null }

/**
 * Owns the login session and the signed-in person's profile.
 *
 * Supabase proves WHO the user is. The backend's /auth/me says what they are allowed
 * to do (role, school). Both must succeed before the app treats someone as signed in.
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [profileResult, setProfileResult] = useState(NO_RESULT)
  const [reloadKey, setReloadKey] = useState(0)
  const [recovery, setRecovery] = useState(false)
  const [accessError, setAccessError] = useState(null)
  const [linkError, setLinkError] = useState(() => readLinkError())

  const userId = session?.user?.id ?? null

  // 1. Follow the Supabase session (also fires for sign-out in another browser tab).
  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setSessionReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      setSessionReady(true)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') {
        setRecovery(false)
        setProfileResult(NO_RESULT)
        // Never leave one person's data in memory for the next person on a shared computer.
        queryClient.clear()
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [queryClient])

  // 2. The backend rejected our token mid-session: end it cleanly.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAccessError(SESSION_ENDED)
      supabase.auth.signOut()
    })
    return () => setUnauthorizedHandler(() => {})
  }, [])

  // 3. Load the profile whenever the signed-in person changes (not on every token refresh).
  useEffect(() => {
    if (!userId) return undefined
    let cancelled = false
    api.get('/auth/me').then(
      (profile) => {
        if (!cancelled) setProfileResult({ userId, profile, error: null })
      },
      (error) => {
        if (cancelled) return
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          // Valid login, but no usable account here (deactivated, or no profile yet).
          setAccessError(error.message)
          supabase.auth.signOut()
        } else {
          setProfileResult({ userId, profile: null, error })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [userId, reloadKey])

  const profileReady = userId !== null && profileResult.userId === userId
  const profile = profileReady ? profileResult.profile : null
  const profileError = profileReady ? profileResult.error : null

  let status = 'loading'
  if (sessionReady && !session) status = 'signedOut'
  else if (sessionReady && profile) status = 'signedIn'
  else if (sessionReady && profileError) status = 'error'

  const signIn = useCallback(async (email, password) => {
    setAccessError(null)
    setLinkError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const retry = useCallback(() => {
    setProfileResult(NO_RESULT)
    setReloadKey((key) => key + 1)
  }, [])

  /** Used by the "choose a new password" page. */
  const completePasswordChange = useCallback(
    async (newPassword) => {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      await api.post('/auth/me/password-changed')
      setRecovery(false)
      const refreshed = await api.get('/auth/me')
      setProfileResult({ userId, profile: refreshed, error: null })
    },
    [userId],
  )

  const value = useMemo(
    () => ({
      status,
      profile,
      error: profileError,
      mustSetPassword: recovery || Boolean(profile?.must_change_password),
      accessError,
      linkError,
      clearLinkError: () => setLinkError(null),
      signIn,
      signOut,
      retry,
      completePasswordChange,
    }),
    [status, profile, profileError, recovery, accessError, linkError, signIn, signOut, retry, completePasswordChange],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
