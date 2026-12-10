import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { useCreateClass, useUpdateClass } from '../../hooks/useClasses'
import { ACADEMIC_YEAR_PATTERN, currentAcademicYear } from '../../lib/academicYear'
import { applyApiErrorToForm } from '../../lib/formErrors'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a class name, for example Grade 8.').max(80, 'That name is too long.'),
  section: z.string().trim().max(20, 'That section is too long.'),
  academic_year: z
    .string()
    .trim()
    .regex(ACADEMIC_YEAR_PATTERN, 'Use a year like 2026-2027, or 2026.'),
})

/** Create (no `classItem`) or rename (`classItem`) a class. */
export function ClassFormModal({ open, classItem, onClose, onSaved }) {
  if (!open) return null
  return (
    <ClassForm
      key={classItem?.id ?? 'new'}
      classItem={classItem}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

function ClassForm({ classItem, onClose, onSaved }) {
  const isEdit = Boolean(classItem)
  const create = useCreateClass()
  const update = useUpdateClass()
  const [formError, setFormError] = useState(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: classItem?.name ?? '',
      section: classItem?.section ?? '',
      academic_year: classItem?.academic_year ?? currentAcademicYear(),
    },
  })

  async function onSubmit(values) {
    setFormError(null)
    const payload = { name: values.name, section: values.section || null, academic_year: values.academic_year }
    try {
      const saved = isEdit
        ? await update.mutateAsync({ id: classItem.id, ...payload })
        : await create.mutateAsync(payload)
      onSaved?.(saved)
      onClose()
    } catch (error) {
      setFormError(applyApiErrorToForm(error, setError, ['name', 'section', 'academic_year']))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${classItem.label}` : 'Add a class'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="class-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create class'}
          </Button>
        </>
      }
    >
      <form id="class-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="Class name"
          hint="For example Grade 8, or Class 5"
          data-autofocus
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField label="Section" optional hint="For example A or Blue" error={errors.section?.message} {...register('section')} />
        <TextField
          label="Academic year"
          hint="For example 2026-2027"
          error={errors.academic_year?.message}
          {...register('academic_year')}
        />
      </form>
    </Modal>
  )
}
