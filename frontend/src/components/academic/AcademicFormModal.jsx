import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { StudentSelect } from '../students/StudentSelect'
import { useCreateAcademic, useUpdateAcademic } from '../../hooks/useAcademicData'
import { todayLocal } from '../../lib/dates'
import { applyApiErrorToForm } from '../../lib/formErrors'
import { ASSESSMENT_OPTIONS } from '../../lib/records'

const requiredNumber = (requiredMessage, minimum, minimumMessage) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : Number(value)),
    z.number({ error: requiredMessage }).min(minimum, minimumMessage),
  )

const schema = z
  .object({
    student_id: z.string().min(1, 'Choose a student.'),
    subject: z.string().trim().min(1, 'Enter the subject.').max(80, 'That subject is too long.'),
    assessment_type: z.enum(['quiz', 'test']),
    title: z.string().trim().min(1, 'Enter a title, for example Week 2 Quiz.').max(120, 'That title is too long.'),
    score: requiredNumber('Enter the score.', 0, 'The score cannot be negative.'),
    max_score: requiredNumber('Enter the maximum score.', Number.EPSILON, 'The maximum must be more than 0.'),
    assessed_on: z.string().min(1, 'Enter the assessment date.'),
  })
  .refine((values) => values.score <= values.max_score, {
    path: ['score'],
    message: 'The score cannot be more than the maximum score.',
  })

export function AcademicFormModal({ open, record, onClose, onSaved }) {
  if (!open) return null
  return <AcademicForm key={record?.id ?? 'new'} record={record} onClose={onClose} onSaved={onSaved} />
}

function AcademicForm({ record, onClose, onSaved }) {
  const isEdit = Boolean(record)
  const create = useCreateAcademic()
  const update = useUpdateAcademic()
  const [formError, setFormError] = useState(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      student_id: record?.student_id ?? '',
      subject: record?.subject ?? '',
      assessment_type: record?.assessment_type ?? 'quiz',
      title: record?.title ?? '',
      score: record?.score ?? '',
      max_score: record?.max_score ?? 100,
      assessed_on: record?.assessed_on ?? todayLocal(),
    },
  })

  const fields = ['student_id', 'subject', 'assessment_type', 'title', 'score', 'max_score', 'assessed_on']

  async function onSubmit(values) {
    setFormError(null)
    const payload = { ...values, score: Number(values.score), max_score: Number(values.max_score) }
    try {
      const saved = isEdit
        ? await update.mutateAsync({ id: record.id, ...payload })
        : await create.mutateAsync(payload)
      onSaved?.(saved)
      onClose()
    } catch (error) {
      setFormError(applyApiErrorToForm(error, setError, fields))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${record.title}` : 'Add a quiz or test score'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="academic-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Add score'}
          </Button>
        </>
      }
    >
      <form id="academic-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        {isEdit ? (
          <p className="text-sm text-ink-muted">
            Student: <span className="font-semibold text-ink">{record.student_name}</span> (cannot be changed)
          </p>
        ) : (
          <StudentSelect error={errors.student_id?.message} {...register('student_id')} />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Subject" data-autofocus error={errors.subject?.message} {...register('subject')} />
          <SelectField label="Type" error={errors.assessment_type?.message} {...register('assessment_type')}>
            {ASSESSMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField label="Title" hint="For example Week 2 Quiz or Midterm Test" error={errors.title?.message} {...register('title')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Score" type="number" min="0" step="0.01" error={errors.score?.message} {...register('score')} />
          <TextField label="Out of" type="number" min="0" step="0.01" error={errors.max_score?.message} {...register('max_score')} />
          <TextField label="Date" type="date" max={todayLocal()} error={errors.assessed_on?.message} {...register('assessed_on')} />
        </div>
      </form>
    </Modal>
  )
}
