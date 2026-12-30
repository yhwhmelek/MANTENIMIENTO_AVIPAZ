import {useEffect,useRef,useState} from 'react'
import {NICFields,PrioritySummary,checks,feasibility,conditions} from './RequestPriority'
import SparePartPlanningPicker from './SparePartPlanningPicker'
import PlanningSchedule from './PlanningSchedule'
import {assignmentGroups} from './workAssignment'
import {shortageMessage,stockShortages} from './planningStock'

const localInput=()=>{const date=new Date();return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}T${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`}
const roleLabel=role=>({ADMIN:'Administrador',USUARIO:'Usuario',OPERADOR:'Operador',MECANICO:'Mecánico',ELECTRICO:'Eléctrico',TECNICO:'Técnico'}[role]||role)
function savedDuration(plan){
  if(plan?.estimated_duration_days!=null||plan?.estimated_duration_minutes!=null)return {days:plan.estimated_duration_days||0,minutes:plan.estimated_duration_minutes||0}
  if(plan?.starts_at&&plan?.ends_at){const total=Math.max(1,Math.round((new Date(plan.ends_at)-new Date(plan.starts_at))/60000));return {days:Math.floor(total/1440),minutes:total%1440}}
  return {days:0,minutes:60}
}

export default function PriorityWorkflow({row,isAdmin,request,onSaved,initialMode='',onCancel,compact=false}){
  const [mode,setMode]=useState(''),[form,setForm]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [showParts,setShowParts]=useState(false)
  const [stock,setStock]=useState(null),[stockError,setStockError]=useState('')
  const [contractors,setContractors]=useState([]),[suppliers,setSuppliers]=useState([])
  const opened=useRef(false)
  const r=row.request_data,improvement=r.maintenance_type==='MEJORA_TECNICA'
  const favorableImprovement=!improvement||['PROCEDE','CON_MODIFICACIONES'].includes(r.priority_validation?.technical_review?.feasibility)
  const planningBlockedMessage=improvement&&!favorableImprovement?'Primero registra una evaluación técnica favorable: «Procede» o «Procede con modificaciones».':''
  async function start(kind){
    setError('')
    if(kind==='plan'&&planningBlockedMessage){setError(planningBlockedMessage);return}
    if(kind==='plan'&&!contractors.length){
      setBusy(true)
      try{const [external,providers]=await Promise.all([request('/contratistas'),request('/proveedores')]);setContractors(external.filter(item=>item.active));setSuppliers(providers.filter(item=>item.active))}catch(err){setError(err.message);setBusy(false);return}
      setBusy(false)
    }
    if(kind==='plan'){
      setStock(null);setStockError('')
      request('/stock-repuestos').then(items=>setStock(Object.fromEntries(items.map(item=>[item.spare_part_id,item.current_stock])))).catch(err=>setStockError(`No se pudo consultar el stock de bodega: ${err.message}. El servidor lo verificará al guardar.`))
    }
    setMode(kind)
    const duration=savedDuration(r.planning)
    const assignmentType=r.planning?.assignment_type==='CONTRACTOR'?'CONTRACTOR':assignmentGroups[r.planning?.assignment_type]?r.planning.assignment_type:assignmentGroups[r.planning?.responsible_role]?r.planning.responsible_role:'MECANICO_ELECTRICO'
    setForm(kind==='evaluate'?{factors:{...(r.priority_validation?.factors||r.preevaluation||{})},justification:'',technical_review:improvement?(r.priority_validation?.technical_review||{...Object.fromEntries(Object.keys(checks).map(k=>[k,{answer:'',notes:''}])),feasibility:''}):null,expected_revision:r.priority_revision||0}
      :{assignment_type:assignmentType,assigned_user_id:null,contractor_id:r.planning?.contractor_id||'',supplier_id:r.planning?.supplier_id||'',responsible:assignmentGroups[assignmentType]?.label||r.planning?.responsible||'',responsible_role:r.planning?.responsible_role||'',resources:r.planning?.resources||'',permits:r.planning?.permits||'',window:r.planning?.window||'',starts_at:r.planning?.starts_at?.slice(0,16)||localInput(),estimated_duration_days:duration.days,estimated_duration_minutes:duration.minutes,condition:r.planning?.condition||'ESPERA_RECURSOS',notes:r.planning?.notes||'',requested_parts:r.planning?.requested_parts||[],expected_revision:r.priority_revision||0})
  }
  function change(key,value){setForm(f=>({...f,[key]:value}))}
  const shortages=mode==='plan'?stockShortages(form.requested_parts,stock):[]
  const shortageText=shortageMessage(shortages)
  function selectResponsible(value){
    const [kind,id]=value.split(':')
    const selectedId=id?Number(id):null
    const selected=kind==='CONTRACTOR'?contractors.find(item=>item.id===selectedId):suppliers.find(item=>item.supplier_id===selectedId)
    setForm(current=>({...current,contractor_id:kind==='CONTRACTOR'?selectedId:null,supplier_id:kind==='SUPPLIER'?selectedId:null,responsible:selected?.name||'',responsible_role:'CONTRATISTA'}))
  }
  const selectedResponsible=form.contractor_id?`CONTRACTOR:${form.contractor_id}`:form.supplier_id?`SUPPLIER:${form.supplier_id}`:''
  async function save(e){
    e.preventDefault();if(busy)return
    if(mode==='plan'&&form.condition==='LISTA'&&shortages.length){setError(shortageText);return}
    setBusy(true);setError('')
    try{
      const {responsible_role,...planForm}=form
      const payload=mode==='plan'?{...planForm,assigned_user_id:form.assignment_type==='USER'&&form.assigned_user_id?Number(form.assigned_user_id):null,contractor_id:form.assignment_type==='CONTRACTOR'&&form.contractor_id?Number(form.contractor_id):null,supplier_id:form.assignment_type==='CONTRACTOR'&&form.supplier_id?Number(form.supplier_id):null,resources:form.resources.trim()||'N/A',permits:form.permits.trim()||'N/A',window:form.window.trim()||'N/A',notes:form.notes.trim()||'N/A',starts_at:form.starts_at||null,estimated_duration_days:Number(form.estimated_duration_days),estimated_duration_minutes:Number(form.estimated_duration_minutes),requested_parts:(form.requested_parts||[]).map(part=>({machine_spare_part_id:Number(part.machine_spare_part_id),quantity:String(part.quantity)}))}:form
      const controller=new AbortController()
      const timeout=window.setTimeout(()=>controller.abort(),30000)
      try{
        await request(`/solicitudes-mantenimiento/${row.id}/${mode==='plan'?'programar':'evaluar'}`,{method:'POST',body:JSON.stringify(payload),signal:controller.signal})
      } finally { window.clearTimeout(timeout) }
      setMode('');onSaved?.()
    }catch(err){setError(err.name==='AbortError'?'El servidor tardó demasiado en responder. Verifica la conexión y vuelve a intentarlo.':err.message)}finally{setBusy(false)}
  }
  useEffect(()=>{if(initialMode&&!opened.current){opened.current=true;start(initialMode)}},[initialMode,row.id])
  // Si faltan repuestos, la actividad no puede quedar «Lista para ejecutar».
  useEffect(()=>{if(mode==='plan'&&form.condition==='LISTA'&&shortages.length)setForm(f=>({...f,condition:'ESPERA_REPUESTOS'}))},[mode,form.condition,shortages.length])
  return <section className="request-detail">{!compact&&<PrioritySummary row={row}/>} 
    {showParts&&<SparePartPlanningPicker request={request} requestMachineId={r.machine_id} initial={form.requested_parts||[]} onChange={parts=>change('requested_parts',parts)} onClose={()=>setShowParts(false)}/>}
    {!compact&&isAdmin&&['PENDIENTE','EN_PROCESO'].includes(row.status)&&!mode&&<div className="request-toolbar"><button type="button" disabled={busy} onClick={()=>start('evaluate')}>{r.priority_validation?'Reevaluar prioridad':'Validar prioridad y evaluar'}</button><button type="button" disabled={busy||!r.priority_validation||Boolean(planningBlockedMessage)} title={planningBlockedMessage||'Programar actividad'} onClick={()=>start('plan')}>Programar actividad</button></div>}
    {!mode&&planningBlockedMessage&&<p role="status">{planningBlockedMessage}</p>}
    {error&&<p role="alert">{error}</p>}
    {mode&&<form onSubmit={save}><fieldset disabled={busy} className="request-fields"><h3>{mode==='evaluate'?'Evaluación oficial de Mantenimiento':'Programación de la actividad'}</h3>
      {mode==='evaluate'?<><p>Confirma o ajusta los factores. Los datos originales del solicitante se conservan.</p><NICFields value={form.factors} onChange={value=>change('factors',value)}/>
        {improvement&&<><h4>Verificación técnica</h4>{Object.entries(checks).map(([key,label])=><div className="motor-form-grid" key={key}><label>{label} *<select required value={form.technical_review[key].answer} onChange={e=>change('technical_review',{...form.technical_review,[key]:{...form.technical_review[key],answer:e.target.value}})}><option value="">Selecciona</option><option value="SI">Sí</option><option value="NO">No</option><option value="NA">No aplica</option></select></label><label>Observación<input maxLength={500} value={form.technical_review[key].notes} onChange={e=>change('technical_review',{...form.technical_review,[key]:{...form.technical_review[key],notes:e.target.value}})}/></label></div>)}
        <label>Viabilidad técnica *<select required value={form.technical_review.feasibility} onChange={e=>change('technical_review',{...form.technical_review,feasibility:e.target.value})}><option value="">Selecciona</option>{Object.entries(feasibility).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></>}
        <label>Observación técnica / justificación (opcional)<textarea maxLength={2000} rows={3} value={form.justification} onChange={e=>change('justification',e.target.value)}/></label>
      </>:<><p>Los repuestos y los campos descriptivos son opcionales. Si quedan vacíos se guardarán como N/A.</p><div className="full-field"><h4>Repuestos previstos</h4><button type="button" className="secondary-action" onClick={()=>setShowParts(true)}>Seleccionar repuestos de máquinas</button>{form.requested_parts?.length?<div className="table-scroll"><table><thead><tr><th>Repuesto</th><th>Máquina / elemento</th><th>Cantidad</th><th>En bodega</th><th>Acción</th></tr></thead><tbody>{form.requested_parts.map(part=>{const missing=shortages.some(item=>item.spare_part_id===part.spare_part_id);return <tr key={part.machine_spare_part_id}><td>{part.internal_code} · {part.description}</td><td>{part.machine_code}{part.element_name?` / ${part.element_name}`:''}</td><td>{part.quantity} {part.unit_of_measure}</td><td>{stock?<>{Number(stock[part.spare_part_id]??0).toLocaleString('es-EC',{maximumFractionDigits:2})} {part.unit_of_measure}{missing&&<><br/><span className="status-badge inactive">Insuficiente</span></>}</>:stockError?'No disponible':'Consultando…'}</td><td><button type="button" className="secondary-action" onClick={()=>change('requested_parts',form.requested_parts.filter(item=>item.machine_spare_part_id!==part.machine_spare_part_id))}>Quitar</button></td></tr>})}</tbody></table></div>:<p>No se han seleccionado repuestos del catálogo.</p>}{stockError&&<p role="status">{stockError}</p>}{shortageText&&<p role="alert" className="stock-shortage-alert">{shortageText}</p>}</div><div className="motor-form-grid"><label>Tipo de responsable *<select value={form.assignment_type} onChange={e=>setForm(current=>({...current,assignment_type:e.target.value,assigned_user_id:null,contractor_id:'',supplier_id:null,responsible:assignmentGroups[e.target.value]?.label||'',responsible_role:e.target.value}))}>{Object.entries(assignmentGroups).map(([key,group])=><option key={key} value={key}>{group.label}</option>)}<option value="CONTRACTOR">Contratista o proveedor</option></select></label>{form.assignment_type==='CONTRACTOR'?<label>Contratista o proveedor responsable *<select required value={selectedResponsible} onChange={e=>selectResponsible(e.target.value)}><option value="">Selecciona un contratista o proveedor</option>{contractors.length>0&&<optgroup label="Contratistas">{contractors.map(item=><option key={`contractor-${item.id}`} value={`CONTRACTOR:${item.id}`}>{item.name} · {roleLabel(item.specialty)}</option>)}</optgroup>}{suppliers.length>0&&<optgroup label="Proveedores de servicio">{suppliers.map(item=><option key={`supplier-${item.supplier_id}`} value={`SUPPLIER:${item.supplier_id}`}>{item.name}{item.supplier_code?` · ${item.supplier_code}`:''}</option>)}</optgroup>}</select><span className="field-help">Selecciona quién ejecutará el trabajo. El administrador inicia y registra la actividad.</span></label>:<p role="status">Se avisará a los integrantes del grupo asignados a la planta de la actividad. La primera persona que acepte e inicie el trabajo quedará como responsable.</p>}{[['resources','Otros recursos y personal (opcional)',1000],['permits','Permisos (opcional)',1000],['window','Ventana de intervención / parada (opcional)',1000]].map(([key,label,max])=><label key={key}>{label}<input placeholder="N/A" maxLength={max} value={form[key]} onChange={e=>change(key,e.target.value)}/></label>)}
        <label>Condición *<select value={form.condition} onChange={e=>change('condition',e.target.value)}>{Object.entries(conditions).map(([key,label])=><option key={key} value={key} disabled={key==='LISTA'&&shortages.length>0}>{key==='LISTA'&&shortages.length?`${label} (faltan repuestos en bodega)`:label}</option>)}</select>{shortages.length>0&&<span className="field-help">«Lista para ejecutar» se habilita cuando haya existencias de todos los repuestos previstos.</span>}</label>
        <p className="full-field">La fecha de inicio se completa con el momento actual y puede modificarse. Indica cuánto se estima que durará la actividad; el fin previsto se calcula automáticamente.</p>
        <label>Inicio programado<input type="datetime-local" required value={form.starts_at} onChange={e=>change('starts_at',e.target.value)}/></label>
        <label>Duración estimada: días<input type="number" min="0" max="3650" step="1" required value={form.estimated_duration_days} onChange={e=>change('estimated_duration_days',e.target.value)}/></label>
        <label>Duración estimada: minutos adicionales<input type="number" min="0" max="1439" step="1" required value={form.estimated_duration_minutes} onChange={e=>change('estimated_duration_minutes',e.target.value)}/><span className="field-help">Entre 0 y 1439 minutos, adicionales a los días.</span></label>
        <PlanningSchedule request={request} row={row} form={form} onSelect={value=>change('starts_at',value)}/>
        <label>Observaciones / condición pendiente (opcional)<textarea placeholder="N/A" maxLength={1000} value={form.notes} onChange={e=>change('notes',e.target.value)}/></label></div></>}
      <div className="modal-actions"><button type="button" onClick={()=>{setMode('');onCancel?.()}}>Cancelar</button><button className="primary-action">{busy?'Guardando…':'Guardar'}</button></div>
    </fieldset></form>}
    {!!r.priority_history?.length&&<details><summary>Historial de evaluaciones ({r.priority_history.length})</summary>{r.priority_history.map((v,i)=><p key={i}>{v.at} · {v.name} · N {v.factors.n}, I {v.factors.i}, C {v.factors.c} · {v.justification}</p>)}</details>}
    {!!r.planning_history?.length&&<details><summary>Historial de programación ({r.planning_history.length})</summary>{r.planning_history.map((p,i)=>{const duration=savedDuration(p);return <div key={i}><p>{p.at} · {p.name} · {p.responsible} · {conditions[p.condition]} · Inicio: {p.starts_at||'Sin fecha'} · Duración: {duration.days} día(s) y {duration.minutes} minuto(s) · Recursos: {p.resources} · Permisos: {p.permits} · Ventana: {p.window} · {p.notes}</p>{!!p.requested_parts?.length&&<ul>{p.requested_parts.map(part=><li key={part.machine_spare_part_id}>{part.internal_code} · {part.description}: {part.quantity} {part.unit_of_measure}</li>)}</ul>}</div>})}</details>}
  </section>
}
