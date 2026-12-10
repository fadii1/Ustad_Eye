/**
 * Supabase redirects back to the app with an error in the URL when an invite or
 * password-reset link is expired or already used, e.g.
 *   /set-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired
 * Turn that into a message a school administrator can act on.
 */
export function readLinkError(location = window.location) {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(location.search)
  const code = params.get('error_code') ?? query.get('error_code')
  const description = params.get('error_description') ?? query.get('error_description')
  if (!code && !description) return null

  if (code === 'otp_expired' || /expired|invalid/i.test(description ?? '')) {
    return 'This link has expired or was already used. Ask your administrator to send a new one, or use "Forgot your password?" on the sign-in page.'
  }
  return 'This link could not be used. Ask your administrator to send a new one.'
}
