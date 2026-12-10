import { createContext, useContext } from 'react'

/**
 * Shape of the value provided by AuthProvider:
 *  status: 'loading' | 'signedOut' | 'signedIn' | 'error'
 *  profile: { id, email, full_name, role, must_change_password, school: { id, name, is_demo } } | null
 *  mustSetPassword: true when the user has to choose a new password before using the app
 *  error: ApiError when status === 'error'
 *  accessError / linkError: messages for the sign-in page
 */
export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
