import { describe, expect, it, vi } from 'vitest'
import { describePasswordError, describeResetError, describeSignInError } from './authErrors'
import { findMissingConfig, readConfig } from './config'
import { applyApiErrorToForm } from './formErrors'
import { ApiError } from './apiClient'
import { readLinkError } from './linkError'
import { newPasswordSchema } from './passwordRules'

describe('findMissingConfig', () => {
  const complete = { VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'key', VITE_API_BASE_URL: 'http://localhost:8000' }

  it('accepts a complete configuration', () => {
    expect(findMissingConfig(complete)).toEqual([])
  })
  it('lists missing, blank and placeholder values', () => {
    expect(findMissingConfig({ VITE_SUPABASE_URL: 'https://YOUR-PROJECT-REF.supabase.co', VITE_SUPABASE_ANON_KEY: '  ' })).toEqual([
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
      'VITE_API_BASE_URL',
    ])
  })
  it('strips trailing slashes from the API address', () => {
    expect(readConfig({ ...complete, VITE_API_BASE_URL: 'http://localhost:8000//' }).apiBaseUrl).toBe('http://localhost:8000')
  })
})

describe('readLinkError', () => {
  const at = (hash = '', search = '') => ({ hash, search })

  it('is null for normal URLs', () => {
    expect(readLinkError(at())).toBeNull()
    expect(readLinkError(at('#access_token=abc&type=invite'))).toBeNull()
  })
  it('explains expired links', () => {
    const message = readLinkError(at('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'))
    expect(message).toMatch(/expired or was already used/i)
  })
  it('reads errors from the query string too', () => {
    expect(readLinkError(at('', '?error_code=otp_expired'))).toMatch(/expired/i)
  })
  it('has a generic message for other link errors', () => {
    expect(readLinkError(at('#error_description=Something+odd'))).toMatch(/could not be used/i)
  })
})

describe('auth error messages', () => {
  it('maps sign-in errors to plain language', () => {
    expect(describeSignInError({ code: 'invalid_credentials' })).toMatch(/not correct/i)
    expect(describeSignInError({ code: 'user_banned' })).toMatch(/deactivated/i)
    expect(describeSignInError({ code: 'over_request_rate_limit' })).toMatch(/too many/i)
    expect(describeSignInError({ name: 'AuthRetryableFetchError' })).toMatch(/internet/i)
    expect(describeSignInError(new Error('???'))).toMatch(/did not work/i)
  })
  it('does not reveal whether the email or the password was wrong', () => {
    expect(describeSignInError({ code: 'invalid_credentials' })).toMatch(/email or password/i)
  })
  it('maps password and reset errors', () => {
    expect(describePasswordError({ code: 'same_password' })).toMatch(/not used before/i)
    expect(describePasswordError({ code: 'weak_password' })).toMatch(/too easy/i)
    expect(describeResetError({ status: 429 })).toMatch(/too many/i)
  })
})

describe('newPasswordSchema', () => {
  it.each([
    ['short1', false],
    ['onlyletterslong', false],
    ['1234567890123', false],
    ['abcdef12345', true],
    ['Kx7m-Qp2d-Rt9h', true],
  ])('%s -> %s', (value, ok) => {
    expect(newPasswordSchema.safeParse(value).success).toBe(ok)
  })
})

describe('applyApiErrorToForm', () => {
  it('places validation errors on the matching fields', () => {
    const setError = vi.fn()
    const error = new ApiError('Some fields are invalid.', {
      status: 422,
      code: 'validation_error',
      details: [{ field: 'email', message: 'bad email' }, { field: 'unknown', message: 'x' }],
    })
    expect(applyApiErrorToForm(error, setError, ['email', 'full_name'])).toBeNull()
    expect(setError).toHaveBeenCalledWith('email', { message: 'bad email' })
    expect(setError).toHaveBeenCalledTimes(1)
  })
  it('places duplicate-email conflicts on the email field', () => {
    const setError = vi.fn()
    expect(applyApiErrorToForm(new ApiError('dup', { status: 409 }), setError, ['email'])).toBeNull()
    expect(setError).toHaveBeenCalledWith('email', { message: expect.stringMatching(/already exists/i) })
  })
  it('falls back to a form-level message', () => {
    expect(applyApiErrorToForm(new ApiError('Server said no', { status: 500 }), vi.fn(), ['email'])).toBe('Server said no')
    expect(applyApiErrorToForm(new Error('boom'), vi.fn(), ['email'])).toMatch(/something went wrong/i)
  })
})
