import {useState} from 'react'
import {ArrowRight, FileSpreadsheet, FileText, Search} from 'lucide-react'
import {reportsFor} from './reportsCatalog'

const icon = code => code.includes('Excel') ? FileSpreadsheet : FileText

// Centro de informes: índice de todos los PDF, Excel y consultas, agrupados por tema.
export default function Reports({currentUser, onOpen}) {
  const [search, setSearch] = useState('')
  const groups = reportsFor(currentUser, search)
  return <section className="reports-center">
    <div className="page-heading"><div><p className="eyebrow">INFORMES</p><h1>Centro de informes</h1><p>Todos los PDF, Excel y consultas en un solo lugar. «Abrir» te lleva a la pantalla donde se genera cada uno.</p></div></div>
    <label className="reports-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Buscar informe</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar informe: compras, calibración, Excel…" /></label>
    {groups.map(group => <section key={group.key} className="reports-group" aria-labelledby={`reports-${group.key}`}>
      <h2 id={`reports-${group.key}`}>{group.title}</h2>
      <div className="reports-grid">{group.reports.map(report => { const Icon = icon(report.code); return <article key={report.key} className="report-card">
        <div className="report-card-head"><Icon size={20} aria-hidden="true" /><span className="report-format">{report.code}</span></div>
        <h3>{report.title}</h3>
        <p>{report.description}</p>
        <button type="button" className="secondary-action" onClick={() => onOpen(report.open)} aria-label={`Abrir ${report.title}`}>Abrir <ArrowRight size={16} aria-hidden="true" /></button>
      </article> })}</div>
    </section>)}
    {!groups.length && <p className="empty-state">No hay informes que coincidan con «{search}».</p>}
  </section>
}
