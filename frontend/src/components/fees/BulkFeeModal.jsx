import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { useAllClasses } from '../../hooks/useClasses'
import { useCreateFeeBulk } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { defaultDueDate, monthInputValue } from '../../lib/records'

const requiredAmount = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : Number(value)),
  z.number({ error: 'Enter the amount.' }).min(0, 'The amount cannot be negative.'),
)

const schema = z.object({
  class_id: z.string().min(1, 'Choose a class.'),
  fee_month: z.string().min(1, 'Choose the fee month.'),
  amount_due: requiredAmount,
  due_date: z.string().min(1, 'Enter the due date.'),
})

/** Create the same monthly fee for every active student in a class. */
export function BulkFeeModal({ open, onClose, onSaved }) {
  if (!open) return null
  return <BulkFeeForm onClose={onClose} onSaved={onSaved} />
}

function BulkFeeForm({ onClose, onSaved }) {
  const classes = useAllClasses()
  const create = useCreateFeeBulk()
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      class_id: '',
      fee_month: monthInputValue(new Date().toISOString().slice(0, 7)),
      amount_due: '',
      due_date: defaultDueDate(monthInputValue(new Date().toISOString().slice(0, 7))),
    },
  })
  const monthRegistration = register('fee_month')

  async function onSubmit(values) {
    setError(null)
    try {
      const saved = await create.mutateAsync({
        class_id: values.class_id,
        fee_month: `${values.fee_month}-01`,
        amount_due: Number(values.amount_due),
        due_date: values.due_date,
      })
      setResult(saved)
      onSaved?.(saved)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Generate a fee for a class"
      footer={
        result ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" form="bulk-fee-form" loading={isSubmitting}>Generate fees</Button>
          </>
        )
      }
    >
      {result ? (
        <Alert tone="success" title="Fees created">
          {result.saved} {result.saved === 1 ? 'fee was' : 'fees were'} created.
          {result.skipped > 0 && ` ${result.skipped} already had this month and were left unchanged.`}
        </Alert>
      ) : (
        <form id="bulk-fee-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <p className="text-ink-muted">
            Creates one fee for each active student in the class. Students who already have a fee for this month are
            skipped, so you can safely run it again.
          </p>
          <SelectField label="Class" error={errors.class_id?.message} {...register('class_id')}>
            <option value="">Choose a class</option>
            {(classes.data?.items ?? []).map((item) => (
              <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>
            ))}
          </SelectField>
          <TextField
            label="Fee month"
            type="month"
            error={errors.fee_month?.message}
            {...monthRegistration}
            onChange={(event) => {
              monthRegistration.onChange(event)
              setValue('due_date', defaultDueDate(event.target.value))
            }}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Amount due per student" type="number" min="0" step="0.01" error={errors.amount_due?.message} {...register('amount_due')} />
            <TextField label="Due date" type="date" error={errors.due_date?.message} {...register('due_date')} />
          </div>
        </form>
      )}
    </Modal>
  )
}
