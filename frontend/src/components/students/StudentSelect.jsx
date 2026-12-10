import { SelectField } from '../ui/Fields'
import { useStudents } from '../../hooks/useStudents'

/** Student picker for record forms. RLS already limits the list to students the user can see. */
export function StudentSelect({ label = 'Student', ...props }) {
  const query = useStudents({ page: 1, page_size: 100 })
  const students = query.data?.items ?? []
  return (
    <SelectField
      label={label}
      hint={query.isLoading ? 'Loading students…' : undefined}
      {...props}
    >
      <option value="">Choose a student</option>
      {students.map((student) => (
        <option key={student.id} value={student.id}>
          {student.full_name}
          {student.class_label ? ` · ${student.class_label}` : ' · No class'}
        </option>
      ))}
    </SelectField>
  )
}
