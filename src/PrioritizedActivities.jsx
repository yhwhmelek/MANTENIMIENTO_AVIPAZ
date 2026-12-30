import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {PriorityBadge,levels,conditions} from './RequestPriority'
import {filterPrioritizedActivities} from './prioritizedActivityFilter'
import PrioritizedActivitiesPrint from './PrioritizedActivitiesPrint'
import PriorityWorkflow from './PriorityWorkflow'
import RequestWorkDescription from './RequestWorkDescription'
import RequestPhotos from './RequestPhotos'
import MachinePhoto from './MachinePhoto'
import {activityDateEntries,formatActivityDate,latestActivityDate} from './activityDates'

const typeLabel={MEJORA_TECNICA:'Mejora técnica',CORRECTIVO:'Correctivo',PREVENTIVO:'Preventivo'}

export default function PrioritizedActivities({rows,plants,towers,plantFilter,setPlantFilter,statusFilter,apiUrl,token,onOpen,onEdit,canEdit,isAdmin,onSaved,busy}){
  const [level,setLevel]=useState(''),[type,setType]=useState(''),[towerId,setTowerId]=useState(''),[activityStatus,setActivityStatus]=useState(statusFilter||''),[search,setSearch]=useState('')
  const [report,setReport]=useState(null),[printBusy,setPrintBusy]=useState(false),[printError,setPrintError]=useState('')
  const [planningRow,setPlanningRow]=useState(null)
  const printAbort=useRef(null)
  const planningDialog=useRef(null)
  const scope=filterPrioritizedActivities(rows,{plantId:plantFilter,towerId,status:activityStatus,search})
  const [dateOrder,setDateOrder]=useState('latest')
  const filtered=filterPrioritizedActivities(rows,{level,type,plantId:plantFilter,towerId,status:activityStatus,search})
  const canPlanRow=row=>row.request_data.maintenance_type!=='MEJORA_TECNICA'||['PROCEDE','CON_MODIFICACIONES'].includes(row.request_data.priority_validation?.technical_review?.feasibility)
  const sorted=[...filtered].sort((a,b)=>{
    const difference=latestActivityDate(a)-latestActivityDate(b)
    return (dateOrder==='oldest'?difference:-difference)||a.id-b.id
  })
  const availableTowers=towers.filter(t=>!plantFilter||String(t.plant_id)===String(plantFilter))

  useEffect(()=>()=>printAbort.current?.abort(),[])
  useEffect(()=>{
    const dialog=planningDialog.current
    if(!dialog)return
    if(planningRow&&!dialog.open)dialog.showModal()
    if(!planningRow&&dialog.open)dialog.close()
  },[planningRow])

  async function request(path,options={}){
    const response=await fetch(`${apiUrl}${path}`,{...options,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(Array.isArray(data.detail)?'Revisa los datos ingresados.':data.detail||'No se pudo actualizar la programación.')
    return data
  }
  function closePlanning(){
    if(planningDialog.current?.open)planningDialog.current.close()
    setPlanningRow(null)
  }
  function planningSaved(){
    closePlanning()
    onSaved?.()
  }

  useEffect(()=>{
    if(!report)return
    let cancelled=false
    document.body.classList.add('priority-report-printing')
    const finish=()=>{document.body.classList.remove('priority-report-printing');setReport(null)}
    window.addEventListener('afterprint',finish)
    const images=[...document.querySelectorAll('.priority-report-print img')]
    Promise.all([document.fonts?.ready,...images.map(img=>img.decode().catch(()=>{}))])
      .then(()=>{if(!cancelled)window.print()})
    return()=>{
      cancelled=true
      window.removeEventListener('afterprint',finish)
      document.body.classList.remove('priority-report-printing')
      Object.values(report.photos).flat().filter(Boolean).forEach(url=>URL.revokeObjectURL(url))
    }
  },[report])

  async function printPdf(){
    if(!sorted.length||printBusy)return
    setPrintBusy(true);setPrintError('')
    const controller=new AbortController()
    printAbort.current=controller
    const photos={}
    const photoRows=sorted.flatMap(row=>{
      const paths=row.request_data.image_paths?.length?row.request_data.image_paths:row.request_data.image_path?[row.request_data.image_path]:[]
      photos[row.id]=Array(paths.length).fill(null)
      return paths.map((_,index)=>({row,index}))
    })
    let next=0,failed=0
    try{
      await Promise.all(Array.from({length:Math.min(4,photoRows.length)},async()=>{
        while(next<photoRows.length&&!controller.signal.aborted){
          const {row,index}=photoRows[next++]
          try{
            const response=await fetch(`${apiUrl}/solicitudes-mantenimiento/${row.id}/imagenes/${index}`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
            if(!response.ok)throw new Error('Foto no disponible')
            photos[row.id][index]=URL.createObjectURL(await response.blob())
          }catch{if(!controller.signal.aborted)failed++}
        }
      }))
      if(controller.signal.aborted){Object.values(photos).flat().filter(Boolean).forEach(url=>URL.revokeObjectURL(url));return}
      const plantName=plants.find(p=>String(p.plant_id)===String(plantFilter))?.name||'Todas'
      const towerName=towerId==='SIN_TORRE'?'Sin área':towers.find(t=>String(t.tower_id)===String(towerId))?.name||'Todas'
      setReport({rows:[...sorted],photos,createdAt:new Date().toLocaleString('es-EC'),
        filters:`Planta: ${plantName} · Área: ${towerName} · Prioridad: ${levels[level]|| (level==='SIN_VALIDAR'?'Sin validar':'Todas')} · Tipo: ${typeLabel[type]||'Todos'} · Estado: ${statusFilter?statusFilter.replaceAll('_',' '):'Todos los abiertos'}`})
      if(failed)setPrintError(`${failed} foto${failed===1?' no estuvo disponible':'s no estuvieron disponibles'} para el PDF.`)
    }catch(error){
      Object.values(photos).flat().filter(Boolean).forEach(url=>URL.revokeObjectURL(url))
      setPrintError(error.message||'No se pudo preparar el PDF')
    }finally{if(printAbort.current===controller)printAbort.current=null;setPrintBusy(false)}
  }

  return <section><h3>Lista única de actividades priorizadas</h3>
    <p>Orden: primero las actividades por programar y después las programadas. Dentro de cada grupo se conserva el orden de prioridad: solicitudes sin validar primero y luego prioridad final de mayor a menor.</p>
    <p>Ante peligro inminente o exigencia legal, controla la condición de inmediato según los procedimientos de seguridad aplicables, sin esperar la programación.</p>
    <div className="request-toolbar">{Object.entries(levels).map(([key,label])=><span key={key} className={`priority-badge priority-${key}`}>{label}: {scope.filter(r=>r.priority?.level===key).length}</span>)}<span>Sin validar: {scope.filter(r=>!r.priority).length}</span></div>
    <div className="request-toolbar">
      <label>Estado<select value={activityStatus} onChange={e=>setActivityStatus(e.target.value)}><option value="">Todos</option><option value="PENDIENTE">Pendiente</option><option value="EN_PROCESO">En proceso</option><option value="POR_RECIBIR">Por recibir</option><option value="CERRADA">Cerrada</option></select></label>
      <label>Planta<select value={plantFilter} onChange={e=>{setPlantFilter(e.target.value);setTowerId('')}}><option value="">Todas</option>{plants.map(p=><option key={p.plant_id} value={p.plant_id}>{p.name}</option>)}</select></label>
      <label>Área<select value={towerId} onChange={e=>setTowerId(e.target.value)}><option value="">Todas</option><option value="SIN_TORRE">Sin área</option>{availableTowers.map(t=><option key={t.tower_id} value={t.tower_id}>{t.name}</option>)}</select></label>
      <label>Prioridad<select value={level} onChange={e=>setLevel(e.target.value)}><option value="">Todas</option>{Object.entries(levels).map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="SIN_VALIDAR">Sin validar</option></select></label>
      <label>Tipo<select value={type} onChange={e=>setType(e.target.value)}><option value="">Todos</option>{Object.entries(typeLabel).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Buscar solicitud<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="N.º de solicitud" /></label>
      <label>Ordenar por fecha<select value={dateOrder} onChange={e=>setDateOrder(e.target.value)}><option value="latest">Última fecha: más reciente</option><option value="oldest">Última fecha: más antigua</option></select></label>
      <button type="button" disabled={!sorted.length||printBusy} onClick={printPdf}>{printBusy?'Preparando fotos…':'Imprimir / guardar PDF'}</button>
    </div>
    {printError&&<p role="status">{printError}</p>}
    <p role="status">{sorted.length} actividades con los filtros seleccionados.</p>
    <div className="table-scroll activity-table-with-photos"><table className="prioritized-activities-table prioritized-activities-table-with-photos"><colgroup><col style={{width:'9%'}}/><col style={{width:'10%'}}/><col style={{width:'10%'}}/><col style={{width:'15%'}}/><col style={{width:'10%'}}/><col style={{width:'9%'}}/><col style={{width:'16%'}}/><col style={{width:'10%'}}/><col style={{width:'11%'}}/></colgroup><thead><tr><th>Acción</th><th>Foto</th><th>Orden / solicitud</th><th>Actividad</th><th>Prioridad oficial</th><th>N / I / C validados</th><th>Fechas del flujo</th><th>Estado</th><th>Programación</th></tr></thead><tbody>{sorted.map((row,index)=>{const r=row.request_data,v=r.priority_validation?.factors,p=r.planning,hasPhoto=Boolean(r.image_path||r.image_paths?.length);return <tr key={`foto-row-${row.id}`}><td><button disabled={busy} onClick={()=>onOpen(row.id)}>Ver actividad</button>{isAdmin&&<button type="button" className="secondary-action" disabled={busy||row.status!=='PENDIENTE'||!r.priority_validation} title={row.status!=='PENDIENTE'?'La programación se bloquea después de iniciar':!r.priority_validation?'Primero valida la prioridad':'Editar fecha, duración y responsable'} onClick={()=>setPlanningRow(row)}>{p?'Editar programación':'Programar'}</button>}{r.maintenance_type==='MEJORA_TECNICA'&&<button className="secondary-action" disabled={busy||!canEdit||row.status!=='PENDIENTE'} title={!canEdit?'Solo el personal de mantenimiento puede modificar':row.status!=='PENDIENTE'?'Solo se modifican solicitudes pendientes':'Modificar solicitud'} onClick={()=>onEdit(row.id)}>Modificar</button>}</td><td className="activity-photo-cell">{hasPhoto?<RequestPhotos apiUrl={apiUrl} token={token} singlePhoto work={{...row,request_data:{...r,machine_id:null}}}/>:r.machine_id?<MachinePhoto apiUrl={apiUrl} token={token} machineId={r.machine_id} name={r.machine_name} fallback={<span>Sin foto</span>}/>:<span>Sin foto</span>}</td><td>{index+1}. #{row.id}<br/>{formatActivityDate(row.requested_at)}</td><td>{typeLabel[r.maintenance_type]||r.maintenance_type}<br/>{r.target_area||r.machine_name}<br/>{[r.plant_name,r.tower_name].filter(Boolean).join(' / ')}<br/>{r.description}</td><td><PriorityBadge priority={row.priority}/>{row.priority?.escalated&&<p>C = 4: mínimo ALTO</p>}</td><td>{v?`${v.n} / ${v.i} / ${v.c}`:'Sin validar'}</td><td className="activity-dates-cell">{activityDateEntries(row).map(({label,value})=><div key={label}><strong>{label}:</strong> {formatActivityDate(value)}</div>)}</td><td>{row.status==='POR_RECIBIR'?'Pendiente de aceptación':row.status==='EN_PROCESO'?'En proceso':row.status==='CERRADA'?'Cerrada':'Pendiente'}</td><td>{p?<>{p.responsible}<br/>{conditions[p.condition]}<br/>{p.starts_at?.replace('T',' ')||'Sin fecha'}<br/>{p.notes}</>:'Por programar'}</td></tr>})}</tbody></table></div>
    <div className="table-scroll"><table className="prioritized-activities-table"><colgroup><col style={{width:'11%'}}/><col style={{width:'13%'}}/><col style={{width:'22%'}}/><col style={{width:'13%'}}/><col style={{width:'11%'}}/><col style={{width:'11%'}}/><col style={{width:'19%'}}/></colgroup><thead><tr><th>Acción</th><th>Orden / solicitud</th><th>Actividad</th><th>Prioridad oficial</th><th>N / I / C validados</th><th>Estado</th><th>Programación</th></tr></thead><tbody>{sorted.map((row,index)=>{const r=row.request_data,v=r.priority_validation?.factors,p=r.planning;return <tr key={row.id}><td><button disabled={busy} onClick={()=>onOpen(row.id)}>Ver actividad</button>{isAdmin&&<button type="button" className="secondary-action" disabled={busy||row.status!=='PENDIENTE'||!r.priority_validation} title={row.status!=='PENDIENTE'?'La programación se bloquea después de iniciar':!r.priority_validation?'Primero valida la prioridad':'Editar fecha, duración y responsable'} onClick={()=>setPlanningRow(row)}>{p?'Editar programación':'Programar'}</button>}{r.maintenance_type==='MEJORA_TECNICA'&&<button className="secondary-action" disabled={busy||!canEdit||row.status!=='PENDIENTE'} title={!canEdit?'Solo el personal de mantenimiento puede modificar':row.status!=='PENDIENTE'?'Solo se modifican solicitudes pendientes':'Modificar solicitud'} onClick={()=>onEdit(row.id)}>Modificar</button>}</td><td>{index+1}. #{row.id}<br/>{row.requested_at ? String(row.requested_at).replace('T',' ').slice(0,16) : 'Sin fecha registrada'}</td><td>{typeLabel[r.maintenance_type]||r.maintenance_type}<br/>{r.target_area||r.machine_name}<br/>{[r.plant_name,r.tower_name].filter(Boolean).join(' / ')}<br/>{r.description}</td><td><PriorityBadge priority={row.priority}/>{row.priority?.escalated&&<p>C = 4: mínimo ALTO</p>}</td><td>{v?`${v.n} / ${v.i} / ${v.c}`:'Sin validar'}</td><td>{row.status==='POR_RECIBIR'?'Pendiente de aceptación':row.status==='EN_PROCESO'?'En proceso':'Pendiente'}</td><td>{p?<>{p.responsible}<br/>{conditions[p.condition]}<br/>{p.starts_at?.replace('T',' ')||'Sin fecha'}<br/>{p.notes}</>:'Por programar'}</td></tr>})}</tbody></table></div>
    {!sorted.length&&<p>No hay actividades con estos filtros.</p>}
    <PrioritizedActivitiesPrint report={report}/>
    {createPortal(<dialog ref={planningDialog} className="request-workspace" aria-labelledby="planning-dialog-title" onCancel={event=>{event.preventDefault();event.stopPropagation();closePlanning()}} onClose={event=>{event.stopPropagation();setPlanningRow(null)}}>{planningRow&&<><div className="modal-header"><h2 id="planning-dialog-title">{planningRow.request_data.planning?'Editar programación':'Programar actividad'} · Solicitud #{planningRow.id}</h2><button type="button" aria-label="Cerrar programación" onClick={closePlanning}>Cerrar</button></div><p>Cambia la fecha de inicio, el tiempo estimado y el responsable antes de iniciar el trabajo.</p><RequestWorkDescription row={planningRow}/><PriorityWorkflow key={planningRow.id} row={planningRow} isAdmin={isAdmin} request={request} initialMode="plan" compact onCancel={closePlanning} onSaved={planningSaved}/></>}</dialog>,document.body)}
  </section>
}
