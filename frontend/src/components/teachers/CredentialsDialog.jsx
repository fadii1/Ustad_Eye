import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { CopyButton } from '../ui/CopyButton'
import { Modal } from '../ui/Modal'

/**
 * Shows the result of creating a teacher or resetting a password.
 * A temporary password exists only in this response, so the dialog cannot be dismissed
 * by accident: the administrator must press "Done".
 *
 * result: { kind: 'created' | 'reset', teacher: {full_name, email}, mode, temporaryPassword }
 */
export function CredentialsDialog({ result, onDone }) {
  if (!result) return null
  const { teacher, temporaryPassword, kind, mode } = result

  const title =
    kind === 'created'
      ? mode === 'invite'
        ? 'Invitation sent'
        : 'Account created'
      : mode === 'email'
        ? 'Reset email sent'
        : 'New temporary password'

  return (
    <Modal open dismissible={false} onClose={onDone} title={title} footer={<Button onClick={onDone} data-autofocus>Done</Button>}>
      <div className="space-y-4">
        {temporaryPassword ? (
          <>
            <p>
              Give this password to <strong>{teacher.full_name}</strong> ({teacher.email}). They will be asked to
              choose their own password the first time they sign in.
            </p>
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-saffron-400 bg-saffron-50 p-4">
              <code aria-label="Temporary password" className="select-all font-mono text-2xl font-bold tracking-wider text-brand-900">
                {temporaryPassword}
              </code>
              <CopyButton text={temporaryPassword} label="Copy password" />
            </div>
            <Alert tone="warning" title="This password is shown only once">
              It is not saved anywhere. Share it privately, in person or by phone, not in a group chat. If it is
              lost, use “Reset password” to make a new one.
            </Alert>
          </>
        ) : (
          <p>
            {mode === 'invite' ? 'An invitation' : 'A password reset link'} has been emailed to{' '}
            <strong>{teacher.email}</strong>. {mode === 'invite' ? 'They' : 'The teacher'} can use the link to
            choose a password. It may take a few minutes to arrive.
          </p>
        )}
      </div>
    </Modal>
  )
}
