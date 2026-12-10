import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { RadioCards } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { useResetTeacherPassword } from '../../hooks/useTeachers'
import { ApiError } from '../../lib/apiClient'

const OPTIONS = [
  {
    value: 'temporary_password',
    label: 'Make a new temporary password',
    description: 'You will see it once and pass it on. Their old password stops working immediately.',
  },
  {
    value: 'email',
    label: 'Email them a reset link',
    description: 'Needs email delivery set up in Supabase. Their old password keeps working until they use the link.',
  },
]

export function ResetPasswordDialog({ teacher, onClose, onDone }) {
  const reset = useResetTeacherPassword()
  const [error, setError] = useState(null)
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({ defaultValues: { mode: 'temporary_password' } })

  if (!teacher) return null

  async function onSubmit({ mode }) {
    setError(null)
    try {
      const result = await reset.mutateAsync({ id: teacher.id, mode })
      onDone({ kind: 'reset', teacher, mode: result.mode, temporaryPassword: result.temporary_password })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Reset password for ${teacher.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="reset-form" loading={isSubmitting}>
            Reset password
          </Button>
        </>
      }
    >
      <form id="reset-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <RadioCards legend="How should they get a new password?" name="mode" options={OPTIONS} register={register} />
      </form>
    </Modal>
  )
}
