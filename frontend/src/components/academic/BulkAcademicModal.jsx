import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Fields'
import { Modal } from '../ui/Modal'
import { PageLoader } from '../ui/Spinner'
import { useAllClasses } from '../../hooks/useClasses'
import { useStudents } from '../../hooks/useStudents'
import { useCreateAcademicBulk } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { todayLocal } from '../../lib/dates'
import { ASSESSMENT_OPTIONS } from '../../lib/records'

const schema = z.object({
  class_id: z.string().min(1, 'Choose a class.'),
  subject: z.string().trim().min(1, 'Enter the subject.').max(80),
  assessment_type: z.enum(['quiz', 'test']),
  title: z.string().trim().min(1, 'Enter a title.').max(120),
  max_score: z.coerce.number({ invalid_type_error: 'Enter the maximum score.' }).gt(0, 'The maximum must be more than 0.'),
  assessed_on: z.string().min(1, 'Enter the date.'),
})

/** Enter the same assessment for a whole class at once. Blank scores are skipped. */
export function BulkAcademicModal({ open, onClose, onSaved }) {
  if (!open) return null
  return <BulkForm onClose={onClose} onSaved={onSaved} />
}

function BulkForm({ onClose, onSaved }) {
  const classes = useAllClasses()
  const create = useCreateAcademicBulk()
  const [classId, setClassId] = useState('')
  const [scores, setScores] = useState({})
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const students = useStudents({ class_id: classId || undefined, status: 'active', page: 1, page_size: 100 })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      class_id: '', subject: '', assessment_type: 'quiz', title: '', max_score: 100, assessed_on: todayLocal(),
    },
  })
  const classRegistration = register('class_id')

  async function onSubmit(values) {
    setError(null)
    const records = (students.data?.items ?? [])
      .filter((student) => scores[student.id] !== undefined && scores[student.id] !== '')
      .map((student) => ({
        student_id: student.id,
        subject: values.subject,
        assessment_type: values.assessment_type,
        title: values.title,
        score: Number(scores[student.id]),
        max_score: Number(values.max_score),
        assessed_on: values.assessed_on,
      }))
    if (records.length === 0) {
      setError('Enter at least one student’s score.')
      return
    }
    if (records.some((record) => Number.isNaN(record.score) || record.score < 0 || record.score > record.max_score)) {
      setError('Scores must be between 0 and the maximum score.')
      return
    }
    try {
      const saved = await create.mutateAsync(records)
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
      title="Enter scores for a class"
      size="lg"
      footer={
        result ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" form="bulk-academic-form" loading={isSubmitting}>Save scores</Button>
          </>
        )
      }
    >
      {result ? (
        <Alert tone="success" title="Scores saved">
          {result.saved} {result.saved === 1 ? 'score was' : 'scores were'} added. You can find them in the list.
        </Alert>
      ) : (
        <form id="bulk-academic-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Class"
              error={errors.class_id?.message}
              {...classRegistration}
              onChange={(event) => {
                classRegistration.onChange(event)
                setClassId(event.target.value)
                setScores({})
              }}
            >
              <option value="">Choose a class</option>
              {(classes.data?.items ?? []).map((item) => (
                <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>
              ))}
            </SelectField>
            <TextField label="Subject" error={errors.subject?.message} {...register('subject')} />
            <SelectField label="Type" error={errors.assessment_type?.message} {...register('assessment_type')}>
              {ASSESSMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectField>
            <TextField label="Title" error={errors.title?.message} {...register('title')} />
            <TextField label="Out of" type="number" min="0" step="0.01" error={errors.max_score?.message} {...register('max_score')} />
            <TextField label="Date" type="date" max={todayLocal()} error={errors.assessed_on?.message} {...register('assessed_on')} />
          </div>

          {classId && (
            students.isPending ? (
              <PageLoader label="Loading students…" />
            ) : students.data?.items.length === 0 ? (
              <Alert tone="info">There are no active students in this class.</Alert>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-paper-edge">
                <table className="w-full text-left">
                  <caption className="sr-only">Enter a score for each student. Leave blank to skip.</caption>
                  <thead className="bg-brand-50 text-sm">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-bold">Student</th>
                      <th scope="col" className="px-3 py-2 font-bold">Roll no.</th>
                      <th scope="col" className="px-3 py-2 font-bold">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.data.items.map((student) => (
                      <tr key={student.id} className="border-t border-paper-edge">
                        <th scope="row" className="px-3 py-2 font-semibold">{student.full_name}</th>
                        <td className="px-3 py-2">{student.roll_number ?? '-'}</td>
                        <td className="px-3 py-2">
                          <label className="sr-only" htmlFor={`score-${student.id}`}>Score for {student.full_name}</label>
                          <input
                            id={`score-${student.id}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={scores[student.id] ?? ''}
                            onChange={(event) => setScores((current) => ({ ...current, [student.id]: event.target.value }))}
                            placeholder="Skip"
                            className="min-h-10 w-28 rounded-lg border border-brand-300 px-3 py-1"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </form>
      )}
    </Modal>
  )
}
