import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { classesApi } from '../../api/classes'
import { ApiError } from '../../lib/apiClient'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Card } from '../ui/Layout'

/** Teachers pick the classes they teach; picking one opens its students, attendance, scores and fees to them. */
export function ChooseClasses() {
  const queryClient = useQueryClient()
  const options = useQuery({ queryKey: ['classes', 'options'], queryFn: classesApi.options })
  const toggle = useMutation({
    mutationFn: ({ id, mine }) => (mine ? classesApi.leave(id) : classesApi.join(id)),
    onSuccess: (data) => {
      queryClient.setQueryData(['classes', 'options'], data)
      // Every class-scoped list (classes, students, attendance, scores, fees, risk) may change.
      queryClient.invalidateQueries()
    },
  })

  if (options.isPending || options.isError || options.data.length === 0) return null

  return (
    <Card className="mb-6">
      <h2 className="text-lg font-semibold text-brand-900">Choose the classes you teach</h2>
      <p className="text-sm text-ink-muted">
        Your chosen classes appear in Attendance, Scores and Fees, so you can mark them.
      </p>
      {toggle.isError && (
        <Alert tone="error" className="mt-3">
          {toggle.error instanceof ApiError ? toggle.error.message : 'That did not save. Please try again.'}
        </Alert>
      )}
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {options.data.map((item) => (
          <li key={item.id} className={`flex items-center justify-between gap-3 border px-3 py-2 ${item.mine ? 'border-brand-800 bg-brand-50' : 'border-paper-edge'}`}>
            <span className="min-w-0">
              <span className="block font-semibold text-brand-900">{item.label}</span>
              <span className="text-sm text-ink-muted">{item.academic_year}</span>
            </span>
            <Button
              size="sm"
              variant={item.mine ? 'secondary' : 'primary'}
              icon={item.mine ? Check : Plus}
              disabled={toggle.isPending}
              aria-label={item.mine ? `Remove ${item.label} from my classes` : `Add ${item.label} to my classes`}
              onClick={() => toggle.mutate(item)}
            >
              {item.mine ? 'My class' : 'Add'}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
