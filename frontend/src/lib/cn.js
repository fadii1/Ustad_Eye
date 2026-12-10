/** Join class names, ignoring falsy values. */
export function cn(...parts) {
  return parts.filter(Boolean).join(' ')
}
