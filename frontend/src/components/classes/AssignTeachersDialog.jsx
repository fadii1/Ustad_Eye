import { useMemo, useState } from 'react'
import { Search, Users } from 'lucide-react'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/Layout'
import { Modal } from '../ui/Modal'
import { PageLoader } from '../ui/Spinner'
import { useSetClassTeachers } from '../../hooks/useClasses'
import { useTeachers } from '../../hooks/useTeachers'
import { ApiError } from '../../lib/apiClient'

/** Pick the teachers who teach a class. Saving replaces the whole list. */
export function AssignTeachersDialog({ classItem, onClose, onSaved }) {
  const open = Boolean(classItem)
  return open && <AssignTeacherForm key={classItem.id} classItem={classItem} onClose={onClose} onSaved={onSaved} />
}

function AssignTeacherForm({ classItem, onClose, onSaved }) {
  const save = useSetClassTeachers()
  const teachers = useTeachers({ page: 1, page_size: 100 })
  const [selected, setSelected] = useState(() => new Set(classItem.teachers.map((teacher) => teacher.id)))
  const [search, setSearch] = useState('')
  const [error, setError] = useState(null)

  const sorted = useMemo(() => {
    const list = [...(teachers.data?.items ?? [])].sort((a, b) => a.full_name.localeCompare(b.full_name))
    const term = search.trim().toLowerCase()
    return term ? list.filter((t) => t.full_name.toLowerCase().includes(term) || t.email.includes(term)) : list
  }, [teachers.data, search])

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function saveNow() {
    setError(null)
    try {
      const updated = await save.mutateAsync({ classId: classItem.id, teacherIds: [...selected] })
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
      title={`Teachers for ${classItem.label}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={saveNow} loading={save.isPending}>
            Save teachers ({selected.size})
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-ink-muted">Choose everyone who teaches this class. Teachers can see the students in their classes.</p>
        {teachers.isPending ? (
          <PageLoader label="Loading teachers…" />
        ) : teachers.isError ? (
          <Alert tone="error">We could not load the teachers. {teachers.error?.message ?? ''}</Alert>
        ) : (teachers.data?.items?.length ?? 0) === 0 ? (
          <EmptyState icon={Users} title="No teachers yet">
            Add teacher accounts first, then assign them to this class.
          </EmptyState>
        ) : (
          <>
            <label className="relative block">
              <span className="sr-only">Search teachers</span>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-5 text-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Type a name or email"
                className="block min-h-11 w-full rounded-lg border border-brand-300 bg-white py-2 pl-10 pr-3"
              />
            </label>
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {sorted.map((teacher) => (
                <li key={teacher.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-paper-edge p-3 hover:bg-brand-50">
                    <input
                      type="checkbox"
                      checked={selected.has(teacher.id)}
                      onChange={() => toggle(teacher.id)}
                      className="size-5 accent-brand-800"
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold">{teacher.full_name}</span>
                      <span className="block truncate text-sm text-ink-muted">
                        {teacher.email}
                        {!teacher.is_active && ' · Deactivated'}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
              {sorted.length === 0 && <li className="py-4 text-center text-ink-muted">No teachers match your search.</li>}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}
