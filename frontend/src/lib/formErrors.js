import { ApiError } from './apiClient'

/**
 * Show a backend error next to the right form field when possible.
 * Returns a message for the whole form only if it could not be placed on a field.
 *
 * @param {unknown} error
 * @param {(name: string, error: {message: string}) => void} setFieldError react-hook-form's setError
 * @param {string[]} fields names of fields that exist on this form
 */
export function applyApiErrorToForm(error, setFieldError, fields) {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'

  if (error.code === 'validation_error' && Array.isArray(error.details)) {
    let placed = false
    for (const { field, message } of error.details) {
      if (fields.includes(field)) {
        setFieldError(field, { message })
        placed = true
      }
    }
    if (placed) return null
  }
  if (error.status === 409 && fields.includes('email')) {
    setFieldError('email', { message: 'An account with this email address already exists.' })
    return null
  }
  return error.message
}
