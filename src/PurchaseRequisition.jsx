import { DEFAULT_MAIL_CC, DEFAULT_MAIL_TO, requisitionCc } from './requisitionCc.js'
import { formatUnitPrice, priceText } from './unitPrice'
import { supplierPrice } from './supplierPrice'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import RequisitionHistory from './RequisitionHistory'
import SparePartCombobox from './SparePartCombobox'
import ImprovementRequestCombobox from './ImprovementRequestCombobox'
import signatureImage from './firma_correo.jpg'

const newItem = () => ({ item_type:'MATERIAL',description:'',quantity:'1',unit:'UNIDAD',specifications:'',consumable_id:null,unit_price:null })
const fileBase64 = file => new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve({filename:file.name,content_base64:reader.result.split(',')[1]})
  reader.onerror=()=>reject(new Error(`No se pudo leer ${file.name}. Selecciona el archivo nuevamente.`))
  reader.onabort=()=>reject(new Error('Se cancelo la lectura del archivo.'))
  reader.readAsDataURL(file)
})
const today = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}

export default function PurchaseRequisition({ apiUrl, token, currentUser, initialRequestType='MATERIAL', initialView='form' }) {
  const [form,setForm]=useState({department:'Mantenimiento',supplier:'',requested_on:today(),delivery_on:'',urgent:false,machine_codes:'',observations:'',requester:currentUser.nombre_completo || currentUser.nombre,items:[{...newItem(),item_type:initialRequestType}]})
  const [catalog,setCatalog]=useState({parts:[],suppliers:[],machines:[],towers:[],consumables:[]})
  const [improvements,setImprovements]=useState([])
  const [machineParts,setMachineParts]=useState({})
  const [partSuppliers,setPartSuppliers]=useState({})
  const [consumableSuppliers,setConsumableSuppliers]=useState({})
  const [requestType,setRequestType]=useState(initialRequestType)
  const [selectedTower,setSelectedTower]=useState('')
  const [selectedMachine,setSelectedMachine]=useState('')
  const [machineSearch,setMachineSearch]=useState('')
  const [catalogError,setCatalogError]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
  const [revision,setRevision]=useState(0)
  const [editing,setEditing]=useState(null)
  const [view,setView]=useState(initialView)
  const editor=useRef(null)
  const saved=useRef(null)
  const submitting=useRef(false)
  const [mailDraft,setMailDraft]=useState(null)
  const [attachments,setAttachments]=useState([])
  useEffect(()=>{if(!mailDraft)setAttachments([])},[mailDraft])
  useEffect(()=>{if(mailDraft)setMail(current=>({...current,to:current.to||DEFAULT_MAIL_TO,cc:current.cc||DEFAULT_MAIL_CC}))},[mailDraft])
  function addAttachments(event){
    const files=[...attachments,...Array.from(event.target.files||[])]
    event.target.value=''
    if(files.length>10){setError('Puedes adjuntar hasta 10 archivos.');return}
    if(files.some(file=>!file.size||file.size>5*1024*1024)){setError('Cada archivo debe contener datos y pesar como maximo 5 MB.');return}
    if(files.reduce((total,file)=>total+file.size,0)>15*1024*1024){setError('Los adjuntos no pueden superar 15 MB en total.');return}
    setAttachments(files);setError('')
  }
  const [mail,setMail]=useState({to:'',cc:'',subject:'Requisición de compra - Mantenimiento',body:'Estimados,\n\nAdjunto la requisición de compra para su revisión y gestión. Agradezco confirmar la recepción e informar la disponibilidad y el plazo estimado de entrega.\n\nSaludos cordiales,'})
  const [recipients,setRecipients]=useState([]),[recipientsError,setRecipientsError]=useState('')
  useEffect(()=>{
    if(!mailDraft)return
    const controller=new AbortController()
    fetch(`${apiUrl}/contactos-correo`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.detail||'No se pudieron cargar los contactos.');setRecipients(data);setRecipientsError('')})
      .catch(err=>{if(err.name!=='AbortError')setRecipientsError(err.message)})
    return()=>controller.abort()
  },[apiUrl,token,mailDraft])
  function addRecipient(field,email){
    if(!email)return
    setMail(current=>{
      const addresses=current[field].split(/[,;\s]+/).map(value=>value.trim()).filter(Boolean)
      if(!addresses.some(value=>value.toLowerCase()===email.toLowerCase()))addresses.push(email)
      return {...current,[field]:addresses.join(', ')}
    })
  }
  async function sendMail(event){
    event.preventDefault();if(submitting.current)return
    if(mailDraft?.items?.[0]?.item_type==='MATERIAL_LIBRE'&&!attachments.length){setError('Adjunta al menos una cotización para una requisición de material sin inventario.');return}
    if(!window.confirm(`¿Enviar la requisición Excel${attachments.length?` y ${attachments.length} archivo(s) adjunto(s)`:''} a los destinatarios y copias indicados?`))return
    submitting.current=true;setBusy(true);setError('');setMessage('')
    const addresses=value=>value.split(/[,;\s]+/).map(v=>v.trim()).filter(Boolean)
    try{
      const files=await Promise.all(attachments.map(fileBase64))
      const response=await fetch(`${apiUrl}/requisiciones-compra/enviar`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requisition:mailDraft,requisition_id:saved.current?.id||null,...mail,to:addresses(mail.to),cc:addresses(mail.cc),attachments:files})})
      const data=await response.json()
      if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Revisa los correos, el asunto y los datos de la requisición.')
      setMessage(data.message);setMailDraft(null)
    }catch(err){setError(err.message)}finally{submitting.current=false;setBusy(false)}
  }
  useEffect(()=>{
    const controller=new AbortController()
    Promise.all(['/repuestos','/proveedores','/maquinas','/torres','/consumibles'].map(async path=>{
      const response=await fetch(`${apiUrl}${path}`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
      if(!response.ok)throw new Error('No se pudieron cargar los catálogos. Puedes completar los datos manualmente.')
      return response.json()
    })).then(([parts,suppliers,machines,towers,consumables])=>setCatalog({parts:parts.filter(p=>p.active),suppliers:suppliers.filter(p=>p.active),machines,towers,consumables:consumables.filter(item=>item.active)}))
      .catch(err=>{if(err.name!=='AbortError')setCatalogError(err.message)})
    return()=>controller.abort()
  },[apiUrl,token])
  useEffect(()=>{
    const controller=new AbortController()
    fetch(`${apiUrl}/solicitudes-mantenimiento`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error('No se pudieron cargar las solicitudes de mejora.');setImprovements((Array.isArray(data)?data:[]).filter(row=>row.request_data?.maintenance_type==='MEJORA_TECNICA'))})
      .catch(err=>{if(err.name!=='AbortError')setCatalogError(err.message)})
    return()=>controller.abort()
  },[apiUrl,token])
  function editRequisition(row){
    if(submitting.current)return
    setEditing(row);setForm({...row.requisition,delivery_on:row.requisition.delivery_on||'',items:row.requisition.items.map(i=>({...i,consumable_id:i.consumable_id||null}))})
    const first=row.requisition.items[0]||{}
    setRequestType(first.item_type||'MATERIAL');setSelectedTower(first.tower_id?String(first.tower_id):'');setSelectedMachine(first.machine_id?String(first.machine_id):'')
    const machine=catalog.machines.find(item=>String(item.machine_id)===String(first.machine_id));setMachineSearch(machine?`${machine.asset_code} · ${machine.name}`:'')
    if(first.machine_id)loadMachineParts(String(first.machine_id))
    if(first.consumable_id)loadConsumableSuppliers(String(first.consumable_id))
    saved.current=null;setMailDraft(null);setError('');setMessage('');setView('form')
    editor.current?.scrollIntoView({behavior:'smooth',block:'start'})
  }
  function newRequisition(){
    setEditing(null);saved.current=null;setMailDraft(null);setError('');setMessage('')
    setForm({department:'Mantenimiento',supplier:'',requested_on:today(),delivery_on:'',urgent:false,machine_codes:'',improvement_request_id:null,observations:'',requester:currentUser.nombre_completo || currentUser.nombre,items:[{...newItem(),item_type:initialRequestType}]})
    setRequestType(initialRequestType);setSelectedTower('');setSelectedMachine('');setMachineSearch('')
  }
  function change(key,value){setForm(f=>({...f,[key]:value}))}
  function itemChange(index,key,value){setForm(f=>({...f,items:f.items.map((item,i)=>i===index?{...item,[key]:value}:item)}))}
  function usePart(index,id){
    const part=catalog.parts.find(p=>String(p.spare_part_id)===id)
    if(!part)return
    loadPartSuppliers(part.spare_part_id)
    setForm(f=>({...f,items:f.items.map((item,i)=>i===index?{...item,spare_part_id:part.spare_part_id,supplier_id:null,unit_price:null,description:part.description.slice(0,160),unit:part.unit_of_measure,specifications:[part.internal_code,part.brand,part.model,part.part_number].filter(Boolean).join(' · ').slice(0,500)}:item)}))
  }
  function defaultConsumablePrice(item){
    const price=(consumableSuppliers[item.consumable_id]||[]).find(s=>String(s.supplier_id)===String(item.supplier_id))?.current_price
    return price==null?null:price
  }
  function useConsumableSupplier(index,consumableId,supplierId){
    const relation=(consumableSuppliers[consumableId]||[]).find(s=>String(s.supplier_id)===String(supplierId))
    setForm(f=>({...f,items:f.items.map((item,i)=>i===index?{...item,supplier_id:supplierId,unit_price:relation?.current_price!=null?priceText(relation.current_price):null}:item)}))
  }
  function usePartSupplier(index,partId,supplierId){
    const price=supplierPrice(partSuppliers[partId],supplierId)
    setForm(f=>({...f,items:f.items.map((item,i)=>i===index?{...item,supplier_id:supplierId,unit_price:supplierId&&price!=null?priceText(price):null}:item)}))
  }
  function useConsumable(index,id){
    const consumable=catalog.consumables.find(item=>String(item.consumable_id)===String(id))
    if(!consumable)return
    loadConsumableSuppliers(consumable.consumable_id)
    setForm(f=>({...f,items:f.items.map((item,i)=>i===index?{...item,consumable_id:consumable.consumable_id,supplier_id:null,unit_price:null,description:consumable.name,unit:consumable.unit_of_measure,specifications:consumable.description||''}:item)}))
  }
  async function loadMachineParts(machineId){
    if(!machineId||machineParts[machineId])return
    try{const response=await fetch(`${apiUrl}/maquinas/${machineId}/repuestos`,{headers:{Authorization:`Bearer ${token}`}});const data=await response.json();if(!response.ok)throw new Error(data.detail||'No se pudieron cargar los repuestos de la máquina.');setMachineParts(current=>({...current,[machineId]:data}))}catch(err){setError(err.message)}
  }
  async function loadPartSuppliers(partId){
    if(!partId||partSuppliers[partId])return
    try{const response=await fetch(`${apiUrl}/repuestos/${partId}/proveedores`,{headers:{Authorization:`Bearer ${token}`}});const data=await response.json();if(!response.ok)throw new Error(data.detail||'No se pudieron cargar los proveedores del repuesto.');setPartSuppliers(current=>({...current,[partId]:data}))}catch(err){setError(err.message)}
  }
  async function loadConsumableSuppliers(consumableId){
    if(!consumableId||consumableSuppliers[consumableId])return
    try{const response=await fetch(`${apiUrl}/consumibles/${consumableId}/proveedores`,{headers:{Authorization:`Bearer ${token}`}});const data=await response.json();if(!response.ok)throw new Error(data.detail||'No se pudieron cargar los proveedores del consumible.');setConsumableSuppliers(current=>({...current,[consumableId]:data}))}catch(err){setError(err.message)}
  }
  function selectContextMachine(machineId){
    const machine=catalog.machines.find(item=>String(item.machine_id)===String(machineId))
    setSelectedMachine(String(machineId));setMachineSearch(machine?`${machine.asset_code} · ${machine.name}`:'');loadMachineParts(machineId)
    setForm(current=>({...current,items:current.items.map(item=>({...item,tower_id:machine?.tower_id||null,machine_id:Number(machineId)||null,spare_part_id:null,supplier_id:null}))}))
  }
  function searchContextMachine(value){
    setMachineSearch(value)
    const machine=catalog.machines.find(item=>String(item.tower_id)===String(selectedTower)&&(`${item.asset_code} · ${item.name}`.toLowerCase()===value.trim().toLowerCase()||item.asset_code?.toLowerCase()===value.trim().toLowerCase()||item.name?.toLowerCase()===value.trim().toLowerCase()))
    if(machine)selectContextMachine(String(machine.machine_id))
    else {setSelectedMachine('');setForm(current=>({...current,items:current.items.map(item=>({...item,machine_id:null,spare_part_id:null,supplier_id:null}))}))}
  }
  function selectRequestType(type){
    setRequestType(type);setSelectedTower('');setSelectedMachine('');setMachineSearch('')
    setForm(current=>({...current,improvement_request_id:null,items:current.items.map(item=>({...item,item_type:type,tower_id:null,machine_id:null,spare_part_id:null,supplier_id:null,consumable_id:null,unit:type==='SERVICIO'?'SERVICIO':'UNIDAD'}))}))
  }
  async function generate(event){
    event.preventDefault();if(submitting.current)return
    const action=event.nativeEvent.submitter?.value
    submitting.current=true;setBusy(true);setError('');setMessage('')
    try{
       if(requestType==='MATERIAL_LIBRE'&&!selectedMachine&&!form.improvement_request_id)throw new Error('Para material sin inventario selecciona una máquina o vincula una solicitud de mejora técnica.')
      const contextMachine=catalog.machines.find(machine=>String(machine.machine_id)===String(selectedMachine))
      const relations=requestType==='MATERIAL'?partSuppliers:consumableSuppliers
       const supplierNames=[...new Set(form.items.map(item=>requestType==='SERVICIO'
        ?catalog.suppliers.find(s=>String(s.supplier_id)===String(item.supplier_id))?.name
         :requestType==='MATERIAL_LIBRE'||requestType==='COMPRA_MENOR'
           ?catalog.suppliers.find(s=>String(s.supplier_id)===String(item.supplier_id))?.name
        :(relations[item.spare_part_id||item.consumable_id]||[]).find(s=>String(s.supplier_id)===String(item.supplier_id))?.supplier_name
      ).filter(Boolean))]
       const usesMachine=requestType==='MATERIAL'||requestType==='MATERIAL_LIBRE'
       const payload={...form,supplier:supplierNames.length===1?supplierNames[0]:supplierNames.length>1?'Varios proveedores':form.supplier,machine_codes:contextMachine?.asset_code||'',improvement_request_id:requestType==='MATERIAL_LIBRE'&&form.improvement_request_id?Number(form.improvement_request_id):null,delivery_on:form.urgent?null:form.delivery_on||null,items:form.items.map(item=>({...item,item_type:requestType,tower_id:usesMachine&&selectedTower?Number(selectedTower):null,machine_id:usesMachine&&selectedMachine?Number(selectedMachine):null,spare_part_id:requestType==='MATERIAL'?item.spare_part_id:null,supplier_id:item.supplier_id||null,consumable_id:requestType==='CONSUMIBLE'?item.consumable_id:null,unit_price:(requestType==='CONSUMIBLE'||requestType==='COMPRA_MENOR'||requestType==='MATERIAL')&&item.unit_price!==''&&item.unit_price!=null?Number(item.unit_price):null,unit:requestType==='SERVICIO'?item.unit||'SERVICIO':item.unit}))}
      const fingerprint=JSON.stringify(payload)
      let id=saved.current?.fingerprint===fingerprint?saved.current.id:null
      if(!id){
        const result=await fetch(`${apiUrl}/requisiciones-compra${editing?`/${editing.id}`:''}`,{method:editing?'PUT':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:editing?JSON.stringify({original:editing.requisition,requisition:payload}):fingerprint})
        const data=await result.json()
        if(!result.ok)throw new Error(typeof data.detail==='string'?data.detail:'Revisa los datos de la requisición.')
        if(editing)setEditing(row=>({...row,requisition:payload,status:data.status}))
        id=data.id;saved.current={id,fingerprint};setRevision(v=>v+1);window.dispatchEvent(new Event('requisitions-updated'))
      }
      setMessage(`Requisición #${id} guardada. ${editing?.status==='RECIBIDA'?'Los datos de compra e inventario se conservan.':'Pendiente de recepción por un administrador.'}`)
      if(action==='email'){setMail(current=>({...current,to:DEFAULT_MAIL_TO,cc:requisitionCc(DEFAULT_MAIL_TO, DEFAULT_MAIL_CC, payload, catalog.suppliers)}));setMailDraft(payload);return}
      if(action!=='excel')return
      const response=await fetch(`${apiUrl}/requisiciones-compra/${id}/archivo`,{headers:{Authorization:`Bearer ${token}`}})
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(typeof data.detail==='string'?data.detail:'Revisa los campos, las fechas y las cantidades ingresadas.')}
      const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a')
      a.href=url;a.download=`CO-01-01_Requisicion_${form.requested_on}.xlsx`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
      setMessage(`Requisición #${id} guardada y Excel generado.`)
    }catch(err){setError(err.message)}finally{submitting.current=false;setBusy(false)}
  }
  return <>
    <div className="page-heading"><div><p className="eyebrow">{initialRequestType==='CONSUMIBLE'?'ENERGÍA / CONSUMIBLES':'ADQUISICIONES'}</p><h1>{initialRequestType==='CONSUMIBLE'?'Energía y consumibles':'Requisición de compra'}</h1><p>{initialRequestType==='CONSUMIBLE'?'Registra GLP, diésel, gasolina, energía eléctrica, agua y otros consumibles.':'Guarda el pedido, consulta su historial y confirma la llegada para ingresar la compra al inventario.'}</p></div></div>
    <nav className="spare-parts-nav requests-nav" aria-label="Secciones de requisiciones">
      <button type="button" aria-current={view==='form'?'page':undefined} onClick={()=>setView('form')}>{editing?`Editando requisición #${editing.id}`:'Nueva requisición'}</button>
      <button type="button" aria-current={view==='list'?'page':undefined} onClick={()=>setView('list')}>Listado de requisiciones</button>
    </nav>
    <div hidden={view!=='form'}>
    <p>La requisición queda pendiente hasta que un administrador confirme la recepción con las cantidades y precios reales. Puedes incluir hasta 11 ítems.</p>
    {catalogError&&<p role="status">{catalogError}</p>}
    <div ref={editor}/>
    {editing&&<p role="status">Editando requisición #{editing.id}. {editing.status==='RECIBIDA'?'Ya fue recibida: estos cambios modifican el documento; las compras, la factura y el inventario conservan los datos de la recepción original.':'Los cambios se guardan en la misma requisición pendiente.'}</p>}
    {editing&&<button type="button" disabled={busy} onClick={newRequisition}>Salir de edición / Nueva requisición</button>}
    <form onSubmit={generate}><fieldset disabled={busy} className="request-fields"><div className="motor-form-grid">
      <label>Departamento *<input required maxLength={80} value={form.department} onChange={e=>change('department',e.target.value)}/></label>
      <label>Fecha del pedido *<input required type="date" value={form.requested_on} onChange={e=>change('requested_on',e.target.value)}/></label>
      <label>Fecha de entrega {form.urgent?'(urgente)':'*'}<input type="date" required={!form.urgent} disabled={form.urgent} min={form.requested_on} value={form.delivery_on} onChange={e=>change('delivery_on',e.target.value)}/></label>
      <label className="checkbox-field"><input type="checkbox" checked={form.urgent} onChange={e=>setForm(f=>({...f,urgent:e.target.checked,delivery_on:e.target.checked?'':f.delivery_on}))}/> Entrega urgente / ASAP</label>
      <label>Tipo de requisición *<select value={requestType} onChange={e=>selectRequestType(e.target.value)}><option value="MATERIAL">Repuestos del inventario</option><option value="MATERIAL_LIBRE">Material sin inventario</option><option value="SERVICIO">Servicios</option><option value="CONSUMIBLE">Energía / consumibles</option><option value="COMPRA_MENOR">Compras menores (uso general)</option></select></label>
      {requestType==='COMPRA_MENOR'&&<p className="full-field field-help">Para productos de uso general (limpieza, oficina, EPP, ferretería menor) que no ingresan al inventario ni se vinculan a una máquina o solicitud de mejora. Se reciben y costean igual que las demás requisiciones.</p>}
      {(requestType==='MATERIAL'||requestType==='MATERIAL_LIBRE')&&<><label>Área<select value={selectedTower} onChange={e=>{setSelectedTower(e.target.value);setSelectedMachine('');setMachineSearch('');setForm(current=>({...current,items:current.items.map(item=>({...item,tower_id:e.target.value?Number(e.target.value):null,machine_id:null,spare_part_id:null,supplier_id:null}))}))}}><option value="">Selecciona un área</option>{catalog.towers.map(t=><option key={t.tower_id} value={t.tower_id}>{t.plant_name} · {t.name}</option>)}</select></label><label>Máquina<input list="requisition-context-machine" disabled={!selectedTower} value={machineSearch} placeholder={selectedTower?'Escribe código o nombre de máquina':'Selecciona primero un área'} onChange={e=>searchContextMachine(e.target.value)}/><datalist id="requisition-context-machine">{catalog.machines.filter(m=>String(m.tower_id)===String(selectedTower)).map(m=><option key={m.machine_id} value={`${m.asset_code} · ${m.name}`} />)}</datalist></label></>}
      {requestType==='MATERIAL_LIBRE'&&<ImprovementRequestCombobox improvements={improvements} value={form.improvement_request_id} onChange={id=>change('improvement_request_id',id)}/>}
      <label>Nombre del solicitante *<input required maxLength={201} value={form.requester} onChange={e=>change('requester',e.target.value)}/></label>
    </div>
    <h2>Productos, bienes o servicios</h2>
    {form.items.map((item,index)=><section className="request-detail" key={index}><div className="request-toolbar"><strong>Ítem {index+1}</strong><button type="button" className="secondary-action" disabled={form.items.length===1} onClick={()=>change('items',form.items.filter((_,i)=>i!==index))}>Quitar ítem</button></div><div className="motor-form-grid">
      {requestType==='MATERIAL'&&<>
        {selectedMachine?<SparePartCombobox parts={(machineParts[selectedMachine]||[]).map(p=>({...p,active:true}))} value={item.spare_part_id||''} onChange={id=>id?usePart(index,id):(itemChange(index,'spare_part_id',null),itemChange(index,'supplier_id',null))} />:<p className="full-field field-help">Selecciona una máquina al inicio para buscar sus repuestos específicos.</p>}
        <label className="full-field">Otros repuestos del inventario<select value="" onChange={e=>usePart(index,e.target.value)}><option value="">Selecciona un repuesto general</option>{catalog.parts.filter(p=>!(machineParts[selectedMachine]||[]).some(mp=>mp.spare_part_id===p.spare_part_id)).map(p=><option key={p.spare_part_id} value={p.spare_part_id}>{[`${p.internal_code} · ${p.description}`,[p.brand,p.model].filter(Boolean).join(' / '),p.part_number&&`N.º parte ${p.part_number}`].filter(Boolean).join(' · ')}</option>)}</select></label>
        {item.spare_part_id&&<label>Proveedor del repuesto<select value={item.supplier_id||''} onChange={e=>usePartSupplier(index,item.spare_part_id,e.target.value)}><option value="">Selecciona un proveedor</option>{(partSuppliers[item.spare_part_id]||[]).map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}{s.preferred_supplier?' · Preferido':''}</option>)}</select><span className="field-help">Solo se muestran proveedores asociados a este repuesto.</span></label>}
        {item.spare_part_id&&item.supplier_id&&<label>Precio unitario estimado<input type="number" min="0" step="0.0001" value={item.unit_price??''} placeholder="Sin precio por defecto" onChange={e=>itemChange(index,'unit_price',e.target.value)}/><span className="field-help">{supplierPrice(partSuppliers[item.spare_part_id],item.supplier_id)!=null?`Precio del proveedor: ${formatUnitPrice(supplierPrice(partSuppliers[item.spare_part_id],item.supplier_id))}. Cámbialo si el precio varió.`:'Este proveedor no tiene precio registrado para el repuesto; puedes registrarlo en Inventario → Proveedores del repuesto.'}</span></label>}
      </>}
      {requestType==='COMPRA_MENOR'?<><label className="full-field">Descripción del producto *<textarea rows={2} required maxLength={160} value={item.description} onChange={e=>itemChange(index,'description',e.target.value)} placeholder="Ej.: guantes de nitrilo, cinta aislante, detergente, pilas AA…"/></label><label>Proveedor *<select required value={item.supplier_id||''} onChange={e=>itemChange(index,'supplier_id',e.target.value)}><option value="">Selecciona un proveedor</option>{catalog.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.name}{s.supplier_code?' · '+s.supplier_code:''}</option>)}</select></label><label>Unidad *<input required maxLength={20} placeholder="UNIDAD, PAR, CAJA, ROLLO…" value={item.unit} onChange={e=>itemChange(index,'unit',e.target.value)}/></label><label>Precio unitario estimado (opcional)<input type="number" min="0" step="0.0001" value={item.unit_price??''} onChange={e=>itemChange(index,'unit_price',e.target.value)}/><span className="field-help">Se precarga al confirmar la llegada; el precio real se registra en la recepción.</span></label><label className="full-field">Especificaciones (opcional)<textarea rows={2} maxLength={500} value={item.specifications} onChange={e=>itemChange(index,'specifications',e.target.value)}/></label></>:requestType==='MATERIAL_LIBRE'?<><label className="full-field">Descripción del material *<textarea rows={3} required maxLength={160} value={item.description} onChange={e=>itemChange(index,'description',e.target.value)} placeholder="Ej.: pernos, arandelas, abrazaderas, teflón…"/></label><label>Proveedor *<select required value={item.supplier_id||''} onChange={e=>itemChange(index,'supplier_id',e.target.value)}><option value="">Selecciona un proveedor</option>{catalog.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.name}{s.supplier_code?' · '+s.supplier_code:''}</option>)}</select></label><label className="full-field">Especificaciones (opcional)<textarea rows={2} maxLength={500} value={item.specifications} onChange={e=>itemChange(index,'specifications',e.target.value)}/></label></>:requestType==='SERVICIO'?<label className="full-field">Descripción del servicio *<textarea rows={2} required maxLength={160} value={item.description} onChange={e=>itemChange(index,'description',e.target.value)}/></label>:requestType==='CONSUMIBLE'?<><label className="full-field">Consumible del catálogo *<select required value={item.consumable_id||''} onChange={e=>useConsumable(index,e.target.value)}><option value="">Selecciona un consumible registrado</option>{catalog.consumables.map(consumable=><option key={consumable.consumable_id} value={consumable.consumable_id}>{consumable.internal_code} · {consumable.name} ({consumable.unit_of_measure})</option>)}</select></label>{item.consumable_id&&<label>Proveedor del consumible *<select required value={item.supplier_id||''} onChange={e=>useConsumableSupplier(index,item.consumable_id,e.target.value)}><option value="">Selecciona un proveedor</option>{(consumableSuppliers[item.consumable_id]||[]).map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}{s.current_price!=null?` · ${formatUnitPrice(s.current_price)}`:''}{s.preferred_supplier?' · Preferido':''}</option>)}</select><span className="field-help">Solo se muestran proveedores asociados a este consumible.</span></label>}{item.consumable_id&&item.supplier_id&&<label>Precio unitario estimado<input type="number" min="0" step="0.0001" value={item.unit_price??''} placeholder="Sin precio por defecto" onChange={e=>itemChange(index,'unit_price',e.target.value)}/><span className="field-help">{defaultConsumablePrice(item)!=null?`Precio por defecto del catálogo: ${formatUnitPrice(defaultConsumablePrice(item))}. Cámbialo si el precio varió.`:'Este proveedor no tiene precio por defecto; puedes registrarlo en Energía y consumibles.'}</span></label>}<p className="full-field field-help"><strong>Consumible seleccionado:</strong> {item.description||'Selecciona un consumible del catálogo.'}</p></>:<p className="full-field field-help"><strong>Repuesto seleccionado:</strong> {item.description||'Selecciona un repuesto propio de la máquina o del inventario.'}</p>}
      <label>Cantidad *<input required type="number" min="0.01" max="99999999.99" step="0.01" value={item.quantity} onChange={e=>itemChange(index,'quantity',e.target.value)}/></label>
      {requestType==='SERVICIO'&&<label>Proveedor del servicio *<select required value={item.supplier_id||''} onChange={e=>itemChange(index,'supplier_id',e.target.value)}><option value="">Selecciona un proveedor</option>{catalog.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.name}{s.supplier_code?' · '+s.supplier_code:''}</option>)}</select><span className="field-help">Selecciona el proveedor que realizará este servicio.</span></label>}
      {requestType==='SERVICIO'&&<><label>Unidad *<input required maxLength={20} placeholder="SERVICIO" value={item.unit} onChange={e=>itemChange(index,'unit',e.target.value)}/></label><label className="full-field">Especificaciones (opcional)<textarea rows={3} maxLength={500} value={item.specifications} onChange={e=>itemChange(index,'specifications',e.target.value)}/></label></>}
    </div></section>)}
    <div className="request-toolbar"><button className="secondary-action" type="button" disabled={form.items.length>=11} onClick={()=>change('items',[...form.items,{...newItem(),item_type:requestType,unit:requestType==='SERVICIO'?'SERVICIO':'UNIDAD'}])}>Añadir ítem ({form.items.length}/11)</button></div>
    <div className="motor-form-grid"><label className="full-field">Observaciones (opcional)<textarea rows={3} maxLength={1000} value={form.observations} onChange={e=>change('observations',e.target.value)}/></label></div>
    <div className="modal-actions"><button className="primary-action">{busy?'Procesando…':editing?'Guardar cambios':'Guardar requisición'}</button><button type="submit" value="excel" className="secondary-action">Guardar y generar Excel</button><button type="submit" value="email" className="secondary-action">Guardar y enviar por correo</button></div></fieldset></form>
    {error&&!mailDraft&&<p className="admin-message" role="alert">{error}</p>}
    {message&&<div className="request-toolbar"><p className="admin-message" role="status">{message}</p><button type="button" className="secondary-action" onClick={()=>setView('list')}>Ver en el listado</button>{!editing&&<button type="button" className="secondary-action" disabled={busy} onClick={newRequisition}>Nueva requisición en blanco</button>}</div>}
    </div>
    <div hidden={view!=='list'}>
      <RequisitionHistory apiUrl={apiUrl} token={token} isAdmin={currentUser.rol==='ADMIN'} catalog={catalog} revision={revision} onEdit={editRequisition} editingBusy={busy}/>
    </div>
    {mailDraft&&createPortal(<div className="modal-backdrop" role="presentation" onKeyDown={e=>{if(e.key==='Escape'&&!busy)setMailDraft(null)}}><div className="motor-modal" role="dialog" aria-modal="true" aria-labelledby="requisition-mail-title"><div className="modal-header"><h2 id="requisition-mail-title">Enviar requisición por correo</h2><button type="button" className="secondary-action" disabled={busy} onClick={()=>setMailDraft(null)}>Cerrar</button></div><p>Adjunto: CO-01-01_Requisicion_{mailDraft.requested_on}.xlsx · {mailDraft.items.length} ítems · Solicitante: {mailDraft.requester}</p><p>La requisición ya está guardada. Si cierras esta ventana y modificas el formulario, pulsa nuevamente «Guardar y enviar por correo».</p><form onSubmit={sendMail}><fieldset disabled={busy} className="request-fields"><div className="motor-form-grid">
      <label>Para *<input required value={mail.to} placeholder="adquisiciones@empresa.ec" onChange={e=>setMail(m=>({...m,to:e.target.value}))}/><select aria-label="Añadir contacto a Para" value="" onChange={e=>addRecipient('to',e.target.value)}><option value="">Añadir contacto a Para…</option>{['Contacto empresarial','Proveedor','Usuario'].map(source=><optgroup key={source} label={source}>{recipients.filter(contact=>contact.source===source).map(contact=><option key={`${source}-${contact.email}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</optgroup>)}</select></label>
      <label>Copia (CC)<input value={mail.cc} placeholder="correo@empresa.ec" onChange={e=>setMail(m=>({...m,cc:e.target.value}))}/><select aria-label="Añadir contacto a Copia" value="" onChange={e=>addRecipient('cc',e.target.value)}><option value="">Añadir contacto a Copia…</option>{['Contacto empresarial','Proveedor','Usuario'].map(source=><optgroup key={source} label={source}>{recipients.filter(contact=>contact.source===source).map(contact=><option key={`${source}-${contact.email}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</optgroup>)}</select></label>
      {recipientsError&&<p className="full-field" role="status">{recipientsError} Puedes escribir las direcciones manualmente.</p>}
      <p className="full-field">Separa varias direcciones con coma o punto y coma.</p>
      <div className="full-field">
        <label>Adjuntar archivos o fotos (opcional)<input type="file" multiple onChange={addAttachments}/></label>
        <p>Hasta 10 archivos, 5 MB por archivo y 15 MB en total. El Excel de la requisición se incluye automáticamente.</p>
        {!!attachments.length&&<ul>{attachments.map((file,index)=><li key={`${file.name}-${index}`}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB <button type="button" className="secondary-action" aria-label={`Quitar ${file.name}`} onClick={()=>setAttachments(files=>files.filter((_,i)=>i!==index))}>Quitar</button></li>)}</ul>}
      </div>
      <label className="full-field">Asunto *<input required maxLength={200} value={mail.subject} onChange={e=>setMail(m=>({...m,subject:e.target.value}))}/></label>
      <label className="full-field">Descripción del correo *<textarea required rows={8} maxLength={10000} value={mail.body} onChange={e=>setMail(m=>({...m,body:e.target.value}))}/></label>
      <div className="full-field"><p>Firma que se incluirá al final del correo:</p><img src={signatureImage} alt="Firma de Cristian Changoluisa, Jefe de Mantenimiento de AVIPAZ" style={{width:800,maxWidth:'100%',height:'auto'}} /></div>
      </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={()=>setMailDraft(null)}>Cancelar</button><button className="primary-action">{busy?'Enviando…':'Enviar correo con Excel'}</button></div></fieldset></form>{error&&<p className="form-message" role="alert">{error}</p>}</div></div>,document.body)}
  </>
}
