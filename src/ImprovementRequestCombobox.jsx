import { useId, useState } from 'react'
import { improvementLabel, searchImprovements } from './improvementSearch'

// Selector con búsqueda mientras se escribe; la vinculación es opcional.
export default function ImprovementRequestCombobox({ improvements, value, onChange }) {
  const id = useId()
  const [query, setQuery] = useState(null)
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const selected = improvements.find(row => row.id === Number(value))
  const matches = searchImprovements(improvements, query || '')

  function choose(row) {
    onChange(row.id)
    setQuery(null)
    setOpen(false)
  }

  return <div className="spare-part-combobox" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(null) }
  }}>
    <label htmlFor={id}>Solicitud de mejora técnica (opcional)</label>
    <input id={id} type="search" role="combobox" autoComplete="off" aria-autocomplete="list"
      aria-expanded={open} aria-controls={`${id}-options`}
      aria-activedescendant={open && matches[highlighted] ? `${id}-option-${highlighted}` : undefined}
      placeholder="Escribe número, área o descripción"
      value={query ?? (selected ? improvementLabel(selected) : '')}
      onFocus={() => { setOpen(true); setHighlighted(0) }}
      onChange={event => { setQuery(event.target.value); onChange(null); setHighlighted(0); setOpen(true) }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
          setHighlighted(index => !open ? 0 : Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))))
        } else if (event.key === 'Enter' && open) {
          event.preventDefault()
          if (matches[highlighted]) choose(matches[highlighted])
        } else if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
        }
      }} />
    {open && <>
      <ul id={`${id}-options`} role="listbox" aria-label="Solicitudes de mejora técnica" className="spare-part-options">
        {matches.map((row, index) => <li key={row.id} id={`${id}-option-${index}`}
          role="option" aria-selected={highlighted === index}
          ref={node => { if (node && highlighted === index) node.scrollIntoView({ block: 'nearest' }) }}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(row)}>
          <strong>{improvementLabel(row)}</strong>
          {row.request_data?.target_area && row.request_data?.description && <><br /><small>{row.request_data.description}</small></>}
        </li>)}
      </ul>
      {!matches.length && <p role="status">No hay solicitudes de mejora que coincidan.</p>}
    </>}
    <span className="field-help">Puedes asociar una máquina o, si no aplica, una solicitud de mejora. Borra el texto para quitar la vinculación.</span>
  </div>
}
