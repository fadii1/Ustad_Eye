import { useState } from 'react'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { useChangeStudentStatus } from '../../hooks/useStudents'
import { ApiError } from '../../lib/apiClient'
import { todayLocal } from '../../lib/dates'
import { STATUS_OPTIONS } from '../../lib/studentOptions'

const DESCRIPTIONS = {
  active: 'The student is enrolled and attending school.',
  dropped_out: 'The student has left school before completing it.',
  transferred: 'The student has moved to another school.',
  graduated: 'The student has completed their studies here.',
}

/** Record whether a student is still enrolled. Not deleted: records are kept. */
export function StudentStatusDialog({ student, onClose, onSaved }) {
  if (!student) return null
  return <StatusForm key={student.id} student={student} onClose={onClose} onSaved={onSaved} />
}

function StatusForm({ student, onClose, onSaved }) {
  const change = useChangeStudentStatus()
  const [status, setStatus] = useState(student.status)
  const [date, setDate] = useState(student.status_changed_on ?? todayLocal())
  const [error, setError] = useState(null)

  async function save() {
    setError(null)
    try {
      const updated = await change.mutateAsync({
        id: student.id,
        status,
        status_changed_on: status === 'active' ? null : date || null,
      })
      onSaved?.(updated)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Status for ${student.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={change.isPending}>
            Cancel
          </Button>
          <Button onClick={save} loading={change.isPending}>
            Save status
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <fieldset>
          <legend className="mb-2 font-semibold">Enrollment status</legend>
          <div className="space-y-2">
            {STATUS_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-paper-edge p-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50"
              >
                <input
                  type="radio"
                  name="status"
                  value={option.value}
                  checked={status === option.value}
                  onChange={() => setStatus(option.value)}
                  className="mt-1 size-4 accent-brand-800"
                />
                <span>
                  <span className="block font-semibold">{option.label}</span>
                  <span className="block text-sm text-ink-muted">{DESCRIPTIONS[option.value]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {status !== 'active' && (
          <TextField
            label="Date of this change"
            type="date"
            max={todayLocal()}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        )}
        {status === 'dropped_out' && (
          <Alert tone="warning">
            Dropout records are kept permanently and may be used as the real outcome when training the risk model
            later. Only choose this when you are sure the student has left school.
          </Alert>
        )}
      </div>
    </Modal>
  )
}
