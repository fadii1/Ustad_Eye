import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { StudentSelect } from '../students/StudentSelect'
import { useCreateFee, useUpdateFee } from '../../hooks/useAcademicData'
import { todayLocal } from '../../lib/dates'
import { applyApiErrorToForm } from '../../lib/formErrors'
import { FEE_STATUS_OPTIONS, monthInputValue } from '../../lib/records'

const requiredNumber = (message) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : Number(value)),
    z.number({ error: message }).min(0, 'The amount cannot be negative.'),
  )

const schema = z
  .object({
    student_id: z.string().min(1, 'Choose a student.'),
    fee_month: z.string().min(1, 'Choose the fee month.'),
    amount_due: requiredNumber('Enter the amount due.'),
    amount_paid: requiredNumber('Enter the amount paid.'),
    due_date: z.string().min(1, 'Enter the due date.'),
    status: z.string(),
  })
  .refine((values) => values.amount_paid <= values.amount_due, {
    path: ['amount_paid'],
    message: 'Paid cannot be more than the amount due.',
  })

export function FeeFormModal({ open, record, onClose, onSaved }) {
  if (!open) return null
  return <FeeForm key={record?.id ?? 'new'} record={record} onClose={onClose} onSaved={onSaved} />
}

function FeeForm({ record, onClose, onSaved }) {
  const isEdit = Boolean(record)
  const create = useCreateFee()
  const update = useUpdateFee()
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
      fee_month: record ? monthInputValue(record.fee_month) : monthInputValue(todayLocal()),
      amount_due: record?.amount_due ?? '',
      amount_paid: record?.amount_paid ?? 0,
      due_date: record?.due_date ?? todayLocal(),
      status: 'auto',
    },
  })

  async function onSubmit(values) {
    setFormError(null)
    const common = {
      amount_due: Number(values.amount_due),
      amount_paid: Number(values.amount_paid),
      due_date: values.due_date,
    }
    try {
      let saved
      if (isEdit) {
        const payload = { ...common, ...(values.status === 'auto' ? {} : { status: values.status }) }
        saved = await update.mutateAsync({ id: record.id, ...payload })
      } else {
        saved = await create.mutateAsync({
          ...common,
          student_id: values.student_id,
          fee_month: `${values.fee_month}-01`,
        })
      }
      onSaved?.(saved)
      onClose()
    } catch (error) {
      setFormError(
        applyApiErrorToForm(error, setError, ['student_id', 'fee_month', 'amount_due', 'amount_paid', 'due_date']),
      )
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Fee for ${record.student_name}` : 'Add a fee record'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button type="submit" form="fee-form" loading={isSubmitting}>{isEdit ? 'Save changes' : 'Add fee'}</Button>
        </>
      }
    >
      <form id="fee-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        {isEdit ? (
          <p className="text-sm text-ink-muted">
            Month: <span className="font-semibold text-ink">{record.fee_month}</span> · Student:{' '}
            <span className="font-semibold text-ink">{record.student_name}</span>
          </p>
        ) : (
          <>
            <StudentSelect error={errors.student_id?.message} {...register('student_id', { required: 'Choose a student.' })} />
            <TextField label="Fee month" type="month" error={errors.fee_month?.message} {...register('fee_month')} />
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Amount due" type="number" min="0" step="0.01" error={errors.amount_due?.message} {...register('amount_due')} />
          <TextField label="Amount paid" type="number" min="0" step="0.01" error={errors.amount_paid?.message} {...register('amount_paid')} />
          <TextField label="Due date" type="date" error={errors.due_date?.message} {...register('due_date')} />
          {isEdit && (
            <SelectField
              label="Status"
              hint="Automatic uses the amounts and due date"
              {...register('status')}
            >
              <option value="auto">Automatic (currently {record.status})</option>
              {FEE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Set to {option.label}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        {!isEdit && (
          <p className="text-sm text-ink-muted">
            Status is worked out automatically: fully paid is Paid, an unpaid fee past its due date is Overdue,
            and everything else is Pending.
          </p>
        )}
      </form>
    </Modal>
  )
}
