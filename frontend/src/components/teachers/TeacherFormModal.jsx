import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { RadioCards, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { applyApiErrorToForm } from '../../lib/formErrors'
import { useCreateTeacher, useUpdateTeacher } from '../../hooks/useTeachers'

const PHONE = /^\+?[0-9 ()-]{7,20}$/

const nameRule = z.string().trim().min(2, 'Enter the teacher’s full name.').max(120, 'That name is too long.')
const phoneRule = z
  .string()
  .trim()
  .refine((value) => value === '' || PHONE.test(value), 'Use digits, spaces, + and - only, for example 0300 1234567.')

const createSchema = z.object({
  full_name: nameRule,
  email: z.string().trim().min(1, 'Enter an email address.').pipe(z.email('Enter a valid email address.')),
  phone: phoneRule,
  onboarding: z.enum(['temporary_password', 'invite']),
})
const editSchema = z.object({ full_name: nameRule, phone: phoneRule })

const ONBOARDING_OPTIONS = [
  {
    value: 'temporary_password',
    label: 'Give them a temporary password',
    description: 'You will see a one-time password to pass on in person or by phone. Works without email.',
  },
  {
    value: 'invite',
    label: 'Email them an invitation link',
    description: 'They choose their own password from the link. Needs email delivery set up in Supabase.',
  },
]

/** Create (no `teacher`) or edit (`teacher`) a teacher account. */
export function TeacherFormModal({ open, teacher, onClose, onCreated }) {
  const isEdit = Boolean(teacher)
  // Remount the form whenever it opens for a different teacher so old values never linger.
  return (
    open && (
      <TeacherForm key={teacher?.id ?? 'new'} teacher={teacher} isEdit={isEdit} onClose={onClose} onCreated={onCreated} />
    )
  )
}

function TeacherForm({ teacher, isEdit, onClose, onCreated }) {
  const create = useCreateTeacher()
  const update = useUpdateTeacher()
  const [formError, setFormError] = useState(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(isEdit ? editSchema : createSchema),
    defaultValues: isEdit
      ? { full_name: teacher.full_name, phone: teacher.phone ?? '' }
      : { full_name: '', email: '', phone: '', onboarding: 'temporary_password' },
  })

  const fields = isEdit ? ['full_name', 'phone'] : ['full_name', 'email', 'phone', 'onboarding']

  async function onSubmit(values) {
    setFormError(null)
    try {
      if (isEdit) {
        await update.mutateAsync({ id: teacher.id, full_name: values.full_name, phone: values.phone || null })
        onClose()
      } else {
        const created = await create.mutateAsync({ ...values, phone: values.phone || null })
        onCreated(created)
      }
    } catch (error) {
      setFormError(applyApiErrorToForm(error, setError, fields))
    }
  }

  const formId = 'teacher-form'
  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${teacher.full_name}` : 'Add a teacher'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create account'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField label="Full name" autoComplete="off" data-autofocus error={errors.full_name?.message} {...register('full_name')} />
        {isEdit ? (
          <p className="text-sm text-ink-muted">
            Email address: <span className="font-semibold text-ink">{teacher.email}</span> (cannot be changed here)
          </p>
        ) : (
          <TextField
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="off"
            hint="This is what they use to sign in."
            error={errors.email?.message}
            {...register('email')}
          />
        )}
        <TextField
          label="Phone number"
          type="tel"
          optional
          autoComplete="off"
          error={errors.phone?.message}
          {...register('phone')}
        />
        {!isEdit && <RadioCards legend="How should they get access?" name="onboarding" options={ONBOARDING_OPTIONS} register={register} />}
      </form>
    </Modal>
  )
}
