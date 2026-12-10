import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { ClassSelect } from './ClassSelect'
import { useCreateStudent, useUpdateStudent } from '../../hooks/useStudents'
import { todayLocal } from '../../lib/dates'
import { applyApiErrorToForm } from '../../lib/formErrors'
import { GENDER_OPTIONS } from '../../lib/studentOptions'

const optionalText = (max, message) => z.string().trim().max(max, message)
const optionalEmail = z
  .string()
  .trim()
  .max(254, 'That email is too long.')
  .refine((value) => value === '' || z.email().safeParse(value).success, 'Enter a valid email address.')

const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter the student’s full name.').max(120, 'That name is too long.'),
  gender: z.enum(['female', 'male', 'other']),
  date_of_birth: z.string(),
  roll_number: optionalText(30, 'That roll number is too long.'),
  class_id: z.string(),
  guardian_name: z.string().trim().min(2, 'Enter the parent or guardian’s name.').max(120, 'That name is too long.'),
  guardian_phone: z
    .string()
    .trim()
    .min(1, 'Enter a phone number for the parent or guardian.')
    .regex(/^\+?[0-9 ()-]{7,20}$/, 'Use digits, spaces, + and - only, for example 0300 1234567.'),
  guardian_email: optionalEmail,
  enrollment_date: z.string().min(1, 'Enter the date the student joined.'),
})

const FORM_FIELDS = [
  'full_name',
  'gender',
  'date_of_birth',
  'roll_number',
  'class_id',
  'guardian_name',
  'guardian_phone',
  'guardian_email',
  'enrollment_date',
]

/** Add (no `student`) or edit (`student`) a student record. */
export function StudentFormModal({ open, student, initialClassId = '', onClose, onSaved }) {
  if (!open) return null
  return (
    <StudentForm
      key={student?.id ?? 'new'}
      student={student}
      initialClassId={initialClassId}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

function StudentForm({ student, initialClassId, onClose, onSaved }) {
  const isEdit = Boolean(student)
  const create = useCreateStudent()
  const update = useUpdateStudent()
  const [formError, setFormError] = useState(null)
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: student?.full_name ?? '',
      gender: student?.gender ?? 'female',
      date_of_birth: student?.date_of_birth ?? '',
      roll_number: student?.roll_number ?? '',
      class_id: student?.class_id ?? initialClassId,
      guardian_name: student?.guardian_name ?? '',
      guardian_phone: student?.guardian_phone ?? '',
      guardian_email: student?.guardian_email ?? '',
      enrollment_date: student?.enrollment_date ?? todayLocal(),
    },
  })

  async function onSubmit(values) {
    setFormError(null)
    const payload = {
      ...values,
      roll_number: values.roll_number || null,
      class_id: values.class_id || null,
      date_of_birth: values.date_of_birth || null,
      guardian_email: values.guardian_email || null,
    }
    try {
      const saved = isEdit
        ? await update.mutateAsync({ id: student.id, ...payload })
        : await create.mutateAsync(payload)
      onSaved?.(saved)
      onClose()
    } catch (error) {
      setFormError(applyApiErrorToForm(error, setError, FORM_FIELDS))
    }
  }

  const formId = isEdit ? 'edit-student-form' : 'new-student-form'
  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${student.full_name}` : 'Add a student'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Add student'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {formError && <Alert tone="error">{formError}</Alert>}
        <fieldset className="space-y-4">
          <legend className="mb-1 text-lg font-bold text-brand-900">Student details</legend>
          <TextField label="Full name" data-autofocus error={errors.full_name?.message} {...register('full_name')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Gender" error={errors.gender?.message} {...register('gender')}>
              {GENDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
            <TextField label="Date of birth" type="date" optional max={todayLocal()} error={errors.date_of_birth?.message} {...register('date_of_birth')} />
            <TextField label="Roll number" optional error={errors.roll_number?.message} {...register('roll_number')} />
            <TextField label="Date joined" type="date" max={todayLocal()} error={errors.enrollment_date?.message} {...register('enrollment_date')} />
          </div>
          {/* ClassSelect loads its options asynchronously, so the value must be controlled. */}
          <Controller
            control={control}
            name="class_id"
            render={({ field }) => <ClassSelect label="Class" optional error={errors.class_id?.message} {...field} />}
          />
        </fieldset>
        <fieldset className="space-y-4 border-t border-paper-edge pt-5">
          <legend className="mb-1 text-lg font-bold text-brand-900">Parent or guardian</legend>
          <TextField label="Name" error={errors.guardian_name?.message} {...register('guardian_name')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Phone number"
              type="tel"
              hint="For example 0300 1234567"
              error={errors.guardian_phone?.message}
              {...register('guardian_phone')}
            />
            <TextField label="Email address" type="email" optional error={errors.guardian_email?.message} {...register('guardian_email')} />
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
