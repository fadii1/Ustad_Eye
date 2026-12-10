import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../context/authContext'

export const adminProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@school.test',
  full_name: 'Ayesha Khan',
  role: 'admin',
  must_change_password: false,
  school: { id: 's1', name: 'Green Valley School', is_demo: false },
}

export const teacherProfile = {
  ...adminProfile,
  id: '22222222-2222-4222-8222-222222222222',
  email: 'teacher@school.test',
  full_name: 'Sana Malik',
  role: 'teacher',
}

export function makeAuth(overrides = {}) {
  return {
    status: 'signedIn',
    profile: adminProfile,
    error: null,
    mustSetPassword: false,
    accessError: null,
    linkError: null,
    clearLinkError: vi.fn(),
    signIn: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn(),
    completePasswordChange: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

export function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } })
}

/** Render with router, query cache and a controllable auth state. */
export function renderWithProviders(ui, { route = '/', auth = {}, queryClient = makeQueryClient() } = {}) {
  const authValue = makeAuth(auth)
  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return { ...result, auth: authValue, queryClient }
}
