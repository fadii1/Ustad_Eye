import { useAllClasses } from '../../hooks/useClasses'
import { SelectField } from '../ui/Fields'

/** Class dropdown. Values are class ids; "" means no class. */
export function ClassSelect({ label = 'Class', hint, error, optional = true, id, ...props }) {
  const query = useAllClasses()
  const classes = query.data?.items ?? []
  return (
    <SelectField id={id} label={label} hint={hint ?? (query.isLoading ? 'Loading classes…' : undefined)} error={error} optional={optional} {...props}>
      <option value="">No class assigned</option>
      {classes.map((item) => (
        <option key={item.id} value={item.id}>
          {item.label} · {item.academic_year}
        </option>
      ))}
    </SelectField>
  )
}
