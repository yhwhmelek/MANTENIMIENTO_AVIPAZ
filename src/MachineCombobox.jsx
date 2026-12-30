import { useEffect, useId, useRef, useState } from 'react'
import { machineLabel, searchMachines } from './machineSearch'

const LIMIT = 50

// Selector de máquina con búsqueda por código o nombre mientras se escribe.
// Si no se eligió área, busca en toda la planta (o en todas) y onChange recibe
// la máquina completa para completar planta y área.
export default function MachineCombobox({ label, machines, towers, plantId, towerId, value, onChange, required, disabled, placeholder = 'Escribe código o nombre de la máquina' }) {
  const id = useId()
  const input = useRef(null)
  const [query, setQuery] = useState(null)
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const selected = machines.find(machine => String(machine.machine_id) === String(value))
  const matches = searchMachines(machines, query || '', { towers, plantId, towerId })
  const shown = matches.slice(0, LIMIT)

  useEffect(() => {
    input.current?.setCustomValidity(required && !selected ? 'Selecciona una máquina de la lista.' : '')
  }, [required, selected])

  function choose(machine) {
    onChange(machine)
    setQuery(null)
    setOpen(false)
  }

  return <div className="spare-part-combobox" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(null) }
  }}>
    <label htmlFor={id}>{label}</label>
    <input ref={input} id={id} type="search" role="combobox" autoComplete="off" aria-autocomplete="list"
      aria-expanded={open} aria-controls={`${id}-options`} disabled={disabled} required={required}
      aria-activedescendant={open && shown[highlighted] ? `${id}-option-${highlighted}` : undefined}
      placeholder={placeholder}
      value={query ?? (selected ? machineLabel(selected) : '')}
      onFocus={() => { setOpen(true); setHighlighted(0) }}
      onChange={event => { setQuery(event.target.value); if (selected) onChange(null); setHighlighted(0); setOpen(true) }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
          setHighlighted(index => !open ? 0 : Math.max(0, Math.min(shown.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))))
        } else if (event.key === 'Enter' && open) {
          event.preventDefault()
          if (shown[highlighted]) choose(shown[highlighted])
        } else if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
        }
      }} />
    {open && !disabled && <>
      <ul id={`${id}-options`} role="listbox" aria-label="Máquinas" className="spare-part-options">
        {shown.map((machine, index) => <li key={machine.machine_id} id={`${id}-option-${index}`}
          role="option" aria-selected={highlighted === index}
          ref={node => { if (node && highlighted === index) node.scrollIntoView({ block: 'nearest' }) }}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(machine)}>
          <strong>{machineLabel(machine)}</strong>
          {!towerId && <><br /><small>{towers.find(tower => String(tower.tower_id) === String(machine.tower_id))?.name || 'Sin área'}</small></>}
        </li>)}
      </ul>
      {matches.length > LIMIT && <p role="status">Mostrando {LIMIT} de {matches.length}. Escribe más para afinar.</p>}
      {!matches.length && <p role="status">No hay máquinas que coincidan.</p>}
    </>}
    <span className="field-help">Busca por código o nombre. Al elegirla se completan planta y área. Borra el texto para quitarla.</span>
  </div>
}
