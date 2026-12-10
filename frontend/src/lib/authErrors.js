/** Plain-language messages for Supabase Auth errors. */

export function describeSignInError(error) {
  switch (error?.code) {
    case 'invalid_credentials':
      return 'The email or password is not correct. Please check both and try again.'
    case 'user_banned':
      return 'This account has been deactivated. Please contact your school administrator.'
    case 'email_not_confirmed':
      return 'This email address has not been confirmed yet. Please contact your school administrator.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Please wait a few minutes and try again.'
    default:
      break
  }
  if (isNetworkError(error)) {
    return 'Cannot reach the sign-in service. Check your internet connection and try again.'
  }
  return 'Sign-in did not work. Please try again.'
}

export function describePasswordError(error) {
  switch (error?.code) {
    case 'same_password':
      return 'Please choose a password you have not used before.'
    case 'weak_password':
      return 'That password is too easy to guess. Try a longer one that mixes letters and numbers.'
    case 'over_request_rate_limit':
      return 'Too many attempts. Please wait a few minutes and try again.'
    default:
      break
  }
  if (isNetworkError(error)) {
    return 'Cannot reach the server. Check your internet connection and try again.'
  }
  return error?.message || 'The password could not be changed. Please try again.'
}

export function describeResetError(error) {
  if (error?.code === 'over_email_send_rate_limit' || error?.status === 429) {
    return 'Too many reset emails were requested. Please wait a while and try again, or ask your administrator for a temporary password.'
  }
  if (isNetworkError(error)) {
    return 'Cannot reach the server. Check your internet connection and try again.'
  }
  return 'The reset email could not be sent. Please try again later.'
}

function isNetworkError(error) {
  return (
    error?.name === 'AuthRetryableFetchError' ||
    error?.status === 0 ||
    /failed to fetch|network/i.test(error?.message ?? '')
  )
}
