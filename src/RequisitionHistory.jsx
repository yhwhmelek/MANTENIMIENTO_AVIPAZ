import { DEFAULT_MAIL_CC, DEFAULT_MAIL_TO, requisitionCc } from './requisitionCc.js'
import { priceText } from './unitPrice'
import { emptyPrice, supplierPrice } from './supplierPrice'
import ImageAttachment from './ImageAttachment'
import { imageToDataUrl } from './imageUpload'
import {useEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import signatureImage from './firma_correo.jpg'
import { requestValidationError } from './requestValidationError'
import RequisitionFlow from './RequisitionFlow'
import RequisitionCosts from './RequisitionCosts'
import { formatMoney, isConsumableRequisition, receiptTotal, receivedInRange, spendingSummary } from './requisitionSpending'

const fileBase64 = file => new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({filename:file.name,content_base64:reader.result.split(',')[1]});reader.onerror=()=>reject(new Error(`No se pudo leer ${file.name}.`));reader.readAsDataURL(file)})

// Ventana emergente para redactar correos sin desplazar el detalle de la requisición.
function MailModal({title,busy,onClose,error,children}){
  return createPortal(<div className="modal-backdrop mail-modal" role="presentation" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onClose()}}><div className="motor-modal" role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><h2>{title}</h2><button type="button" className="secondary-action" disabled={busy} onClick={onClose}>Cerrar</button></div>{children}{error&&<p className="form-message" role="alert">{error}</p>}</div></div>,document.body)
}

export default function RequisitionHistory({apiUrl,token,isAdmin,catalog,revision,onEdit,editingBusy}){
  const [rows,setRows]=useState([]),[selected,setSelected]=useState(null),[receipt,setReceipt]=useState(null)
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0)
  const [invoices,setInvoices]=useState([]),[pendingOnly,setPendingOnly]=useState(isAdmin),[hideConsumables,setHideConsumables]=useState(false)
  const [uploadStage,setUploadStage]=useState('')
  const [documents,setDocuments]=useState(null),[documentsError,setDocumentsError]=useState(''),[documentsVersion,setDocumentsVersion]=useState(0)
  useEffect(()=>{
    setDocuments(null);setDocumentsError('')
    if(!selected)return
    const controller=new AbortController()
    fetch(`${apiUrl}/requisiciones-compra/${selected.id}/documentos`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
      .then(async r=>{if(!r.ok)throw new Error('No se pudo consultar la lista de documentos.');setDocuments(await r.json())})
      .catch(e=>{if(e.name!=='AbortError')setDocumentsError(e.message)})
    return()=>controller.abort()
  },[selected?.id,selected?.status,documentsVersion,apiUrl,token])
  const submitting=useRef(false)
  const priceRelations=useRef({})
  // Proveedores (con precio por defecto) de un repuesto o consumible; se guardan en memoria.
  function loadRelations(kind,id){
    const key=`${kind}:${id}`
    if(!priceRelations.current[key])priceRelations.current[key]=fetch(`${apiUrl}/${kind}/${id}/proveedores`,{headers:{Authorization:`Bearer ${token}`}})
      .then(r=>r.ok?r.json():[]).catch(()=>{delete priceRelations.current[key];return []})
    return priceRelations.current[key]
  }
  // Completa el precio unitario con el del proveedor si el campo está vacío o fue completado automáticamente.
  async function fillPrice(index,{partId,consumableId,supplierId}){
    const kind=partId?'repuestos':consumableId?'consumibles':null
    if(!kind)return
    const id=partId||consumableId
    const price=supplierPrice(await loadRelations(kind,id),supplierId)
    if(price==null)return
    setReceipt(r=>{
      const item=r?.items[index]
      if(!item||(String(item.spare_part_id||'')!==String(partId||'')&&kind==='repuestos')||!(emptyPrice(item.unit_cost)||item.price_auto))return r
      return {...r,items:r.items.map((row,n)=>n===index?{...row,unit_cost:priceText(price),price_auto:true}:row)}
    })
  }
  const [showMail,setShowMail]=useState(false),[message,setMessage]=useState('')
  const [mail,setMail]=useState({to:'',cc:'',subject:'',body:''})
  const [showRequisitionMail,setShowRequisitionMail]=useState(false),[showReceiptMail,setShowReceiptMail]=useState(false)
  const [requisitionMail,setRequisitionMail]=useState({to:DEFAULT_MAIL_TO,cc:DEFAULT_MAIL_CC,subject:'',body:''})
  const [requisitionAttachments,setRequisitionAttachments]=useState([]),[confirmationAttachments,setConfirmationAttachments]=useState([])
  const [contacts,setContacts]=useState([]),[contactsError,setContactsError]=useState('')
  const [supplierFilter,setSupplierFilter]=useState(''),[partFilter,setPartFilter]=useState('')
  const [costFrom,setCostFrom]=useState(''),[costTo,setCostTo]=useState('')
  useEffect(()=>{
    if(!showMail&&!showRequisitionMail&&!showReceiptMail)return
    const controller=new AbortController()
    fetch(`${apiUrl}/contactos-correo`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal})
      .then(async r=>{const data=await r.json();if(!r.ok)throw new Error('No se pudieron cargar los contactos. Puedes escribir los correos.');setContacts(data);setContactsError('')})
      .catch(e=>{if(e.name!=='AbortError')setContactsError(e.message)})
    return()=>controller.abort()
  },[showMail,showRequisitionMail,showReceiptMail,apiUrl,token])
  function addRecipient(field,email){
    if(!email)return
    setMail(current=>{const values=current[field].split(/[,;\s]+/).filter(Boolean);if(!values.some(v=>v.toLowerCase()===email.toLowerCase()))values.push(email);return {...current,[field]:values.join(', ')}})
  }
  function addRecipientToSaved(field,email){
    if(!email)return
    setRequisitionMail(current=>{const values=current[field].split(/[,;\s]+/).filter(Boolean);if(!values.some(value=>value.toLowerCase()===email.toLowerCase()))values.push(email);return {...current,[field]:values.join(', ')}})
  }
  function addRequisitionAttachments(event){
    const files=[...requisitionAttachments,...Array.from(event.target.files||[])]
    event.target.value=''
    if(files.length>10){setError('Puedes adjuntar hasta 10 archivos de confirmación.');return}
    if(files.some(file=>!file.size||file.size>5*1024*1024)){setError('Cada documento debe contener datos y pesar como máximo 5 MB.');return}
    if(files.reduce((total,file)=>total+file.size,0)>15*1024*1024){setError('Los documentos adjuntos no pueden superar 15 MB en total.');return}
    setRequisitionAttachments(files);setError('')
  }
  function addConfirmationAttachments(event){
    const files=[...confirmationAttachments,...Array.from(event.target.files||[])]
    event.target.value=''
    if(files.length>10){setError('Puedes adjuntar hasta 10 documentos de confirmacion.');return}
    if(files.some(file=>!file.size||file.size>5*1024*1024)){setError('Cada documento debe contener datos y pesar como maximo 5 MB.');return}
    if(files.reduce((total,file)=>total+file.size,0)>15*1024*1024){setError('Los documentos de confirmacion no pueden superar 15 MB en total.');return}
    setConfirmationAttachments(files);setError('')
  }
  const normalizeSearch=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const matchesText=row=>{
    const items=row.requisition.items||[]
    const supplierNames=[row.requisition.supplier,...items.map(item=>item.supplier||item.supplier_name)]
      .concat(items.map(item=>catalog.suppliers.find(s=>String(s.supplier_id)===String(item.supplier_id))?.name))
      .filter(Boolean).join(' ')
    const partNames=items.map(item=>[item.description,item.internal_code,item.spare_part].filter(Boolean).join(' ')).join(' ')
    return normalizeSearch(supplierNames).includes(normalizeSearch(supplierFilter))&&normalizeSearch(partNames).includes(normalizeSearch(partFilter))
  }
  const visibleRows=rows.filter(row=>(!pendingOnly||row.status==='PENDIENTE')&&(!hideConsumables||!isConsumableRequisition(row))&&matchesText(row)&&(!(costFrom||costTo)||receivedInRange([row],costFrom,costTo).length))
  const spending=spendingSummary(receivedInRange(rows.filter(row=>matchesText(row)&&(!hideConsumables||!isConsumableRequisition(row))),costFrom,costTo))
  const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'}
  useEffect(()=>{
    const controller=new AbortController()
    fetch(`${apiUrl}/requisiciones-compra`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal}).then(async r=>{
      const data=await r.json();if(!r.ok)throw new Error(data.detail||'No se pudo cargar el historial')
      setRows(data);setError('')
    }).catch(e=>{if(e.name!=='AbortError')setError(e.message)})
    return()=>controller.abort()
  },[apiUrl,token,revision,refresh])
  function open(row){
    setShowMail(false);setShowRequisitionMail(false);setShowReceiptMail(false);setMessage('');setRequisitionAttachments([]);setConfirmationAttachments([])
    setMail({to:DEFAULT_MAIL_TO,cc:DEFAULT_MAIL_CC,subject:`Confirmación de recepción · Requisición #${row.id}`,body:'Estimados,\n\nConfirmamos la recepción del material de la requisición indicada. Se incluyen los datos de la compra y la factura, si fue adjuntada.\n\nSaludos cordiales,'})
    setSelected(row);setError('');setInvoices([])
    const d=new Date(),today=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
    const receiptSupplier=catalog.suppliers.find(s=>s.name===row.requisition.supplier)?.supplier_id||''
    setReceipt({supplier_id:receiptSupplier,purchased_on:today,document_number:'',currency:'USD',items:row.requisition.items.map(i=>({item_type:i.item_type||'MATERIAL',spare_part_id:i.spare_part_id||'',quantity:i.quantity,unit_cost:priceText(i.unit_price)}))})
    if(row.status==='PENDIENTE')row.requisition.items.forEach((i,index)=>{
      if(emptyPrice(i.unit_price))fillPrice(index,{partId:i.spare_part_id,consumableId:i.consumable_id,supplierId:i.supplier_id||receiptSupplier})
    })
  }
  function openRequisitionMail(){
    setRequisitionMail({to:DEFAULT_MAIL_TO,cc:requisitionCc(DEFAULT_MAIL_TO, DEFAULT_MAIL_CC, selected.requisition, catalog.suppliers),subject:`Requisición de compra #${selected.id}`,body:'Estimados,\n\nAdjunto la requisición de compra para su revisión y gestión.\n\nSaludos cordiales,'})
    setRequisitionAttachments([]);setShowRequisitionMail(true);setError('')
  }
  async function sendSavedRequisitionMail(event){
    event.preventDefault();if(busy||!selected||submitting.current)return
    const addresses=value=>value.split(/[,;\s]+/).map(item=>item.trim()).filter(Boolean)
    if(!addresses(requisitionMail.to).length||!requisitionMail.subject.trim()||!requisitionMail.body.trim()){setError('Completa el destinatario, asunto y mensaje del correo.');return}
    submitting.current=true;setBusy(true);setError('');setMessage('')
    try{
      const files=await Promise.all(requisitionAttachments.map(fileBase64))
      const response=await fetch(`${apiUrl}/requisiciones-compra/enviar`,{method:'POST',headers,body:JSON.stringify({requisition:selected.requisition,requisition_id:selected.id,...requisitionMail,to:addresses(requisitionMail.to),cc:addresses(requisitionMail.cc),attachments:files})})
      const data=await response.json();if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'No se pudo enviar la requisición.')
      setMessage(data.message);setShowRequisitionMail(false);setRequisitionAttachments([]);setDocumentsVersion(v=>v+1)
    }catch(e){setError(e.message)}finally{submitting.current=false;setBusy(false)}
  }
  // Envía o reenvía la confirmación de llegada de una requisición ya recibida, con los documentos guardados.
  async function sendReceiptMail(event){
    event.preventDefault();if(busy||!selected||submitting.current)return
    const addresses=value=>value.split(/[,;\s]+/).map(item=>item.trim()).filter(Boolean)
    if(!addresses(mail.to).length||!mail.subject.trim()||!mail.body.trim()){setError('Completa el destinatario, asunto y mensaje del correo.');return}
    submitting.current=true;setBusy(true);setError('');setMessage('')
    try{
      const files=await Promise.all(confirmationAttachments.map(fileBase64))
      const response=await fetch(`${apiUrl}/requisiciones-compra/${selected.id}/confirmacion`,{method:'POST',headers,body:JSON.stringify({...mail,to:addresses(mail.to),cc:addresses(mail.cc),attachments:files})})
      const data=await response.json();if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'No se pudo enviar la confirmación de recepción.')
      setMessage(data.message);setShowReceiptMail(false);setConfirmationAttachments([])
    }catch(e){setError(e.message)}finally{submitting.current=false;setBusy(false)}
  }
  async function excel(row){
    setBusy(true);setError('')
    try{
      const r=await fetch(`${apiUrl}/requisiciones-compra/${row.id}/archivo`,{headers})
      if(!r.ok)throw new Error('No se pudo generar el Excel guardado')
      const url=URL.createObjectURL(await r.blob()),a=document.createElement('a')
      a.href=url;a.download=`Requisicion_${row.id}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  async function deleteRequisition(row){
    if(!window.confirm(`¿Eliminar definitivamente la requisición #${row.id}, su flujo, factura y compras generadas? Esta acción no se puede deshacer.`))return
    setBusy(true);setError('');setMessage('')
    try{const response=await fetch(`${apiUrl}/requisiciones-compra/${row.id}`,{method:'DELETE',headers});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.detail||'No se pudo eliminar la requisición.');setRows(items=>items.filter(item=>item.id!==row.id));if(selected?.id===row.id){setSelected(null);setReceipt(null)}setMessage(`Requisición #${row.id} eliminada junto con su flujo.`);window.dispatchEvent(new Event('requisitions-updated'));window.dispatchEvent(new Event('stock-updated'))}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  async function receive(e){
    e.preventDefault();if(submitting.current)return
    const sendEmail=e.nativeEvent.submitter?.value==='email'
    const addresses=value=>value.split(/[,;\s]+/).filter(Boolean)
    if(sendEmail&&(!addresses(mail.to).length||!mail.subject.trim()||!mail.body.trim())){setError('Completa el destinatario, asunto y mensaje del correo.');return}
    submitting.current=true;setMessage('')
    setBusy(true);setError('')
    try{
      const attachments=[]
      if(invoices.some(file=>file.size>10*1024*1024||!file.size))throw new Error('Cada factura o documento debe tener contenido y pesar como máximo 10 MB.')
      if(invoices.reduce((total,file)=>total+file.size,0)>15*1024*1024)throw new Error('Los documentos de recepción no pueden superar 15 MB en total.')
      for(const invoice of invoices){
        if(invoice.size>10*1024*1024||!invoice.size)throw new Error('La factura debe tener contenido y pesar como máximo 10 MB.')
        setUploadStage(invoice.type==='application/pdf'?'Leyendo PDF…':'Comprimiendo foto de la factura…')
        const dataUrl=await imageToDataUrl(invoice)
        const filename=dataUrl.startsWith('data:image/webp,')||dataUrl.startsWith('data:image/webp;') ? invoice.name.replace(/\.[^.]+$/, '')+'.webp' : invoice.name
        attachments.push({filename,content_base64:dataUrl.split(',')[1]})
      }
      setUploadStage(sendEmail?'Guardando recepción y enviando confirmación…':'Guardando recepción…')
      const confirmationFiles=await Promise.all(confirmationAttachments.map(fileBase64))
      const r=await fetch(`${apiUrl}/requisiciones-compra/${selected.id}/recibir`,{method:'POST',headers,body:JSON.stringify({...receipt,items:receipt.items.map(({price_auto,...item})=>({...item,spare_part_id:item.item_type==='MATERIAL'?item.spare_part_id:null})),invoices:attachments,confirmation:sendEmail?{...mail,to:addresses(mail.to),cc:addresses(mail.cc),attachments:confirmationFiles}:null})})
      const data=await r.json();if(!r.ok)throw new Error(requestValidationError(data))
      setSelected(null);setRefresh(v=>v+1)
      setShowMail(false)
      setMessage(`Recepción #${selected.id} guardada. Los materiales ingresan al inventario; los servicios quedan registrados sin movimiento de stock.${data.confirmation?.error?' El correo no pudo confirmarse: '+data.confirmation.error:data.confirmation?' '+data.confirmation.message:''}`)
      window.dispatchEvent(new Event('requisitions-updated'));window.dispatchEvent(new Event('stock-updated'))
    }catch(e){setError(e.message)}finally{submitting.current=false;setBusy(false);setUploadStage('')}
  }
  async function downloadInvoice(){
    setBusy(true);setError('');setUploadStage('Descargando factura…')
    try{
      const r=await fetch(`${apiUrl}/requisiciones-compra/${selected.id}/factura`,{headers})
      if(!r.ok)throw new Error('No se pudo descargar la factura.')
      const url=URL.createObjectURL(await r.blob()),a=document.createElement('a')
      a.href=url;a.download=selected.receipt.invoice.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
    }catch(e){setError(e.message)}finally{setBusy(false);setUploadStage('')}
  }
  async function downloadDocument(attachment){
    setBusy(true);setError('');setUploadStage('Descargando documento…')
    try{
      const r=await fetch(`${apiUrl}/requisiciones-compra/documentos/${attachment.id}`,{headers})
      if(!r.ok)throw new Error('No se pudo descargar el documento.')
      const url=URL.createObjectURL(await r.blob()),a=document.createElement('a')
      a.href=url;a.download=attachment.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
    }catch(e){setError(e.message)}finally{setBusy(false);setUploadStage('')}
  }
  function change(key,value){setReceipt(r=>({...r,[key]:value}))}
  function itemChange(index,key,value){
    setReceipt(r=>({...r,items:r.items.map((i,n)=>n===index?{...i,[key]:value,...(key==='unit_cost'?{price_auto:false}:{})}:i)}))
    if(key==='spare_part_id'&&value){
      const original=selected?.requisition.items[index]
      fillPrice(index,{partId:value,supplierId:original?.supplier_id||receipt?.supplier_id})
    }
  }
  return <section className="request-detail"><h2>Requisiciones guardadas</h2><button type="button" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Actualizar historial</button>
    <div className="requisition-filters">
      <label>Buscar por proveedor<input type="search" value={supplierFilter} onChange={e=>setSupplierFilter(e.target.value)} placeholder="Escribe el proveedor..." /></label>
      <label>Buscar por repuesto<input type="search" value={partFilter} onChange={e=>setPartFilter(e.target.value)} placeholder="Escribe código o descripción..." /></label>
      <label>Recibidas desde<input type="date" value={costFrom} max={costTo||undefined} onChange={e=>setCostFrom(e.target.value)}/></label>
      <label>Recibidas hasta<input type="date" value={costTo} min={costFrom||undefined} onChange={e=>setCostTo(e.target.value)}/></label>
      <label className="checkbox-field"><input type="checkbox" checked={pendingOnly} onChange={e=>setPendingOnly(e.target.checked)}/> Mostrar solo pendientes ({rows.filter(row=>row.status==='PENDIENTE').length})</label>
      <label className="checkbox-field"><input type="checkbox" checked={hideConsumables} onChange={e=>setHideConsumables(e.target.checked)}/> Ocultar energía y consumibles ({rows.filter(isConsumableRequisition).length})</label>
    </div>
    <section className="requisition-spending" aria-label="Gasto de requisiciones recibidas"><h3>Gasto de requisiciones recibidas{costFrom||costTo?` · ${costFrom||'inicio'} a ${costTo||'hoy'}`:' · todo el historial'}</h3>
      {spending.totals.length?<><p>{spending.totals.map(t=><strong key={t.currency}>{formatMoney(t.total,t.currency)} </strong>)} en {spending.months.reduce((n,m)=>n+m.count,0)} requisición(es). Fecha del gasto: recepción. Las pendientes no suman.</p>
      <div className="table-scroll"><table><thead><tr><th>Mes</th><th>Requisiciones</th><th>Gasto</th></tr></thead><tbody>{spending.months.map(m=><tr key={`${m.month}-${m.currency}`}><td>{m.month}</td><td>{m.count}</td><td>{formatMoney(m.total,m.currency)}</td></tr>)}</tbody></table></div></>:<p>No hay requisiciones recibidas en este rango.</p>}
    </section>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{uploadStage&&<p role="status">{uploadStage}</p>}
    <div className="table-scroll"><table className="requisitions-history-table"><thead><tr><th>Número</th><th>Fecha</th><th>Solicitante</th><th>Repuesto</th><th>Estado</th><th>Total</th><th>Acciones</th></tr></thead><tbody>{visibleRows.map(row=><tr key={row.id}><td>#{row.id}</td><td>{row.requisition.requested_on}</td><td>{row.requisition.requester}</td><td>{row.requisition.items.map(item=>item.description).filter(Boolean).join(' · ')||'Sin repuesto'}</td><td>{row.status==='RECIBIDA'?'Recibida':'Pendiente de recepción'}</td><td>{receiptTotal(row)==null?'—':formatMoney(receiptTotal(row),row.receipt.currency||'USD')}</td><td>{isAdmin&&<button disabled={busy||editingBusy} onClick={()=>{setSelected(null);onEdit(row)}}>Editar</button>} <button disabled={busy} onClick={()=>open(row)}>Ver detalle</button> <button disabled={busy} onClick={()=>excel(row)}>Excel</button>{isAdmin&&<button className="danger" disabled={busy||editingBusy} onClick={()=>deleteRequisition(row)}>Eliminar</button>}</td></tr>)}</tbody></table></div>
    {!visibleRows.length&&!error&&<p>{pendingOnly?'No hay requisiciones pendientes de llegada.':'No hay requisiciones guardadas.'}</p>}
    {selected&&<section className="request-detail requisition-detail-popup"><h3>Requisición #{selected.id}</h3><p>{selected.requisition.department} · {selected.requisition.requester} · Entrega: {selected.requisition.urgent?'Urgente':selected.requisition.delivery_on}</p><p>Máquinas: {selected.requisition.machine_codes||'No aplica'}</p>
      <RequisitionFlow key={selected.id} row={selected} isAdmin={isAdmin} apiUrl={apiUrl} headers={headers} disabled={busy||editingBusy} onSaved={updated=>{setSelected(updated);setRows(items=>items.map(item=>item.id===updated.id?updated:item));setMessage(`Fechas del flujo de la requisición #${updated.id} corregidas.`);window.dispatchEvent(new Event('requisitions-updated'));window.dispatchEvent(new Event('stock-updated'))}}/><p>{selected.requisition.observations}</p>
      {selected.requisition.items.map((item,i)=><p key={i}><strong>{i+1}. {item.description}</strong> · {item.quantity} {item.unit}<br/>{item.specifications}</p>)}
      <h4>Archivos de la requisición</h4>
      <div className="request-toolbar">
        <button type="button" disabled={busy} onClick={()=>excel(selected)}>Descargar Excel: Requisicion_{selected.id}.xlsx</button>
        {documents===null&&!documentsError&&<span role="status">Cargando documentos…</span>}
        {documents?.map(document=><button key={document.id} type="button" disabled={busy} onClick={()=>downloadDocument(document)}>{document.kind==='REQUISICION'?'Descargar archivo enviado con la requisición':'Descargar factura / documento de recepción'}: {document.filename}</button>)}
        {documents&&!documents.length&&<span>Esta requisición no tiene documentos guardados.</span>}
        {documentsError&&selected.receipt?.invoice&&!selected.receipt?.invoices&&<button type="button" disabled={busy} onClick={downloadInvoice}>Descargar documento: {selected.receipt.invoice.filename}</button>}
        {documentsError&&selected.receipt?.invoices?.filter(document=>document.id).map(document=><button key={document.id} type="button" disabled={busy} onClick={()=>downloadDocument(document)}>Descargar documento: {document.filename}</button>)}
      </div>
      <button type="button" className="secondary-action" disabled={busy} onClick={openRequisitionMail}>Enviar requisición por correo</button>
      {message&&!showRequisitionMail&&<p role="status">{message}</p>}
      {showRequisitionMail&&<MailModal title={`Enviar requisición #${selected.id} por correo`} busy={busy} error={error} onClose={()=>setShowRequisitionMail(false)}><form onSubmit={sendSavedRequisitionMail}><fieldset disabled={busy} className="request-fields"><p>Se adjuntará automáticamente el Excel de esta requisición. Puedes agregar archivos adicionales si lo necesitas.</p><div className="motor-form-grid">
        <label>Para *<input required value={requisitionMail.to} onChange={e=>setRequisitionMail(m=>({...m,to:e.target.value}))}/><select aria-label="Añadir contacto a Para" value="" onChange={e=>addRecipientToSaved('to',e.target.value)}><option value="">Añadir contacto a Para…</option>{contacts.map((contact,i)=><option key={`${contact.email}-${i}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</select></label>
        <label>Copia (CC)<input value={requisitionMail.cc} onChange={e=>setRequisitionMail(m=>({...m,cc:e.target.value}))}/><select aria-label="Añadir contacto a Copia" value="" onChange={e=>addRecipientToSaved('cc',e.target.value)}><option value="">Añadir contacto a Copia…</option>{contacts.map((contact,i)=><option key={`${contact.email}-${i}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</select></label>
        <label className="full-field">Asunto *<input required maxLength={200} value={requisitionMail.subject} onChange={e=>setRequisitionMail(m=>({...m,subject:e.target.value}))}/></label>
        <label className="full-field">Mensaje *<textarea required rows={6} maxLength={10000} value={requisitionMail.body} onChange={e=>setRequisitionMail(m=>({...m,body:e.target.value}))}/></label>
        <label className="full-field">Documentos de confirmación (opcional)<input type="file" multiple onChange={addRequisitionAttachments}/></label>
        {!!requisitionAttachments.length&&<ul>{requisitionAttachments.map((file,index)=><li key={`${file.name}-${index}`}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB <button type="button" className="secondary-action" onClick={()=>setRequisitionAttachments(files=>files.filter((_,i)=>i!==index))}>Quitar</button></li>)}</ul>}
      </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={()=>setShowRequisitionMail(false)}>Cancelar</button><button className="primary-action" disabled={busy}>{busy?'Enviando…':'Enviar correo con Excel'}</button></div></fieldset></form></MailModal>}
      {selected.receipt&&<><h3>Compra registrada</h3><p>Documento: {selected.receipt.document_number} · Fecha: {selected.receipt.purchased_on} · Administrador: {selected.received_by}</p><RequisitionCosts key={`costs-${selected.id}`} row={selected} isAdmin={isAdmin} apiUrl={apiUrl} headers={headers} disabled={busy||editingBusy} onSaved={updated=>{setSelected(updated);setRows(items=>items.map(item=>item.id===updated.id?updated:item));setMessage(`Costos de la requisición #${updated.id} corregidos.`);window.dispatchEvent(new Event('stock-updated'))}}/>
        {isAdmin&&<button type="button" className="secondary-action" disabled={busy} onClick={()=>{setConfirmationAttachments([]);setError('');setShowReceiptMail(true)}}>Enviar confirmación de recepción por correo</button>}</>}
      {showReceiptMail&&<MailModal title={`Confirmación de recepción · Requisición #${selected.id}`} busy={busy} error={error} onClose={()=>setShowReceiptMail(false)}><form onSubmit={sendReceiptMail}><fieldset disabled={busy} className="request-fields"><p>Se enviará el Excel de la requisición, el resumen de lo recibido con los costos actuales, los archivos guardados de la requisición y de la recepción{documents?.length?` (${documents.map(document=>document.filename).join(', ')})`:''} y las fotos de la solicitud de mejora vinculada. No se modifica la compra registrada.</p>
        {contactsError&&<p role="alert">{contactsError}</p>}
        <div className="motor-form-grid">{[['to','Para *'],['cc','Copia (CC)']].map(([field,label])=><label key={field}>{label}<input value={mail[field]} placeholder="correo@empresa.ec" onChange={e=>setMail(m=>({...m,[field]:e.target.value}))}/><select aria-label={`Añadir contacto a ${label}`} value="" onChange={e=>addRecipient(field,e.target.value)}><option value="">Añadir contacto…</option>{contacts.map((contact,i)=><option key={`${contact.email}-${i}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</select></label>)}
        <label className="full-field">Asunto *<input required maxLength={200} value={mail.subject} onChange={e=>setMail(m=>({...m,subject:e.target.value}))}/></label>
        <label className="full-field">Mensaje *<textarea required rows={6} maxLength={10000} value={mail.body} onChange={e=>setMail(m=>({...m,body:e.target.value}))}/></label>
        <label className="full-field">Documentos adicionales (opcional)<input type="file" multiple onChange={addConfirmationAttachments}/></label>
        {!!confirmationAttachments.length&&<ul>{confirmationAttachments.map((file,index)=><li key={index}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB <button type="button" className="secondary-action" onClick={()=>setConfirmationAttachments(files=>files.filter((_,i)=>i!==index))}>Quitar</button></li>)}</ul>}
        </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={()=>setShowReceiptMail(false)}>Cancelar</button><button className="primary-action" disabled={busy}>{busy?'Enviando…':'Enviar confirmación'}</button></div></fieldset></form></MailModal>}
      {isAdmin&&selected.status==='PENDIENTE'&&<form id={`requisition-receipt-${selected.id}`} onSubmit={receive}><fieldset disabled={busy} className="request-fields"><h3>Confirmar llegada y registrar compra</h3><p>Indica las cantidades efectivamente recibidas y el precio unitario. Esta confirmación cierra la requisición. Para productos nuevos, crea primero el repuesto en Inventario. Los servicios no se ingresan como existencias.</p><div className="motor-form-grid">
        <label>Proveedor *<select required value={receipt.supplier_id} onChange={e=>change('supplier_id',e.target.value)}><option value="">Selecciona</option>{catalog.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.name}</option>)}</select></label>
        <label>Fecha de recepción *<input required type="date" min={selected.requisition.requested_on} value={receipt.purchased_on} onChange={e=>change('purchased_on',e.target.value)}/></label>
        <label>Factura / documento *<input required maxLength={100} value={receipt.document_number} onChange={e=>change('document_number',e.target.value)}/></label>
        <label className="full-field">Facturas o documentos (opcional, hasta 10 archivos)<input key={selected.id} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>{const files=[...invoices,...Array.from(e.target.files||[])];e.target.value='';if(files.length>10){setError('Puedes adjuntar hasta 10 documentos.');return}if(files.some(file=>!file.size||file.size>10*1024*1024)){setError('Cada documento debe pesar como máximo 10 MB.');return}if(files.reduce((total,file)=>total+file.size,0)>15*1024*1024){setError('Los documentos no pueden superar 15 MB en total.');return}setInvoices(files);setError('')}}/><span className="field-help">PDF, JPG, JPEG, PNG o WEBP. Se guardan junto con la recepción.</span></label>
        {!!invoices.length&&<ul>{invoices.map((file,index)=><li key={`${file.name}-${index}`}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB <button type="button" className="secondary-action" onClick={()=>setInvoices(files=>files.filter((_,i)=>i!==index))}>Quitar</button></li>)}</ul>}
        <label>Moneda *<input required pattern="[A-Z]{3}" maxLength={3} value={receipt.currency} onChange={e=>change('currency',e.target.value.toUpperCase())}/></label>
      </div>{receipt.items.map((item,i)=><div className="request-detail" key={i}><strong>{selected.requisition.items[i].description} · Unidad: {selected.requisition.items[i].unit}</strong><div className="motor-form-grid">
        <label>Tipo de recepción<select value={item.item_type||'MATERIAL'} disabled={selected.requisition.items[i].item_type!=='MATERIAL'} onChange={e=>setReceipt(r=>({...r,items:r.items.map((row,n)=>n===i?{...row,item_type:e.target.value,spare_part_id:''}:row)}))}><option value="MATERIAL">Material / repuesto</option><option value="SERVICIO">Servicio / actividad (sin inventario)</option><option value="CONSUMIBLE">Energía / consumible (sin inventario)</option>{selected.requisition.items[i].item_type==='MATERIAL_LIBRE'&&<option value="MATERIAL_LIBRE">Material sin inventario</option>}{selected.requisition.items[i].item_type==='COMPRA_MENOR'&&<option value="COMPRA_MENOR">Compra menor (sin inventario)</option>}</select></label>
        {item.item_type==='MATERIAL'&&<label>Repuesto de inventario *<select required value={item.spare_part_id} onChange={e=>itemChange(i,'spare_part_id',e.target.value)}><option value="">Selecciona</option>{catalog.parts.map(p=><option key={p.spare_part_id} value={p.spare_part_id}>{p.internal_code} · {p.description} ({p.unit_of_measure})</option>)}</select></label>}
        <label>Cantidad recibida *<input required type="number" min="0.01" max="99999999.99" step="0.01" value={item.quantity} onChange={e=>itemChange(i,'quantity',e.target.value)}/></label>
        <label>Precio unitario *<input required type="number" min="0" step="0.0001" value={item.unit_cost} onChange={e=>itemChange(i,'unit_cost',e.target.value)}/>{item.price_auto&&<span className="field-help">Precio por defecto del proveedor. Cámbialo si el precio facturado es distinto.</span>}</label>
      </div></div>)}
      {showMail&&<MailModal title={`Correo de confirmación de llegada · Requisición #${selected.id}`} busy={busy} error={error} onClose={()=>setShowMail(false)}><fieldset disabled={busy} className="request-fields"><p>Se guardará la recepción y se enviará el Excel de la requisición, el resumen de lo recibido, los archivos enviados con la requisición{documents?.some(document=>document.kind==='REQUISICION')?` (${documents.filter(document=>document.kind==='REQUISICION').map(document=>document.filename).join(', ')})`:''}, las fotos de la solicitud de mejora vinculada y los documentos seleccionados{invoices.length?`: ${invoices.map(file=>file.name).join(', ')}`:' (sin documentos adjuntos)'}. Los documentos también quedarán disponibles en el historial.</p>
        {contactsError&&<p role="alert">{contactsError}</p>}
        <div className="motor-form-grid">{[['to','Para *'],['cc','Copia (CC)']].map(([field,label])=><label key={field}>{label}<input value={mail[field]} placeholder="correo@empresa.ec" onChange={e=>setMail(m=>({...m,[field]:e.target.value}))}/><select aria-label={`Añadir contacto a ${label}`} value="" onChange={e=>addRecipient(field,e.target.value)}><option value="">Añadir contacto…</option>{contacts.map((contact,i)=><option key={`${contact.email}-${i}`} value={contact.email}>{contact.name} · {contact.email}</option>)}</select></label>)}
        <label className="full-field">Asunto *<input maxLength={200} value={mail.subject} onChange={e=>setMail(m=>({...m,subject:e.target.value}))}/></label>
        <label className="full-field">Mensaje *<textarea rows={6} maxLength={10000} value={mail.body} onChange={e=>setMail(m=>({...m,body:e.target.value}))}/></label>
        <label className="full-field">Documentos de confirmación (opcional)<input type="file" multiple onChange={addConfirmationAttachments}/></label>
        {!!confirmationAttachments.length&&<ul>{confirmationAttachments.map((file,index)=><li key={index}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB <button type="button" className="secondary-action" onClick={()=>setConfirmationAttachments(files=>files.filter((_,i)=>i!==index))}>Quitar</button></li>)}</ul>}
        </div>
        <p>Firma del correo:</p><img src={signatureImage} alt="Firma de Mantenimiento AVIPAZ" style={{width:800,maxWidth:'100%',height:'auto'}}/>
        {uploadStage&&<p role="status">{uploadStage}</p>}
        <div className="modal-actions"><button type="button" className="secondary-action" onClick={()=>setShowMail(false)}>Cancelar</button><button className="primary-action" type="submit" value="email" form={`requisition-receipt-${selected.id}`}>{busy?'Procesando…':'Aceptar y enviar correo de confirmación'}</button></div>
      </fieldset></MailModal>}
      <div className="modal-actions"><button className="primary-action" type="submit" value="save">{busy?'Procesando…':'Aceptar'}</button><button type="button" className="secondary-action" onClick={e=>{if(e.currentTarget.form?.reportValidity()){setError('');setShowMail(true)}}}>Aceptar y enviar correo…</button></div>
      <p>Ambas opciones guardan la recepción y la factura adjunta. Solo los materiales actualizan el inventario; los servicios y consumibles registran su cantidad y costo sin exigir repuesto.</p></fieldset></form>}
      {isAdmin&&<button type="button" className="danger" disabled={busy||editingBusy} onClick={()=>deleteRequisition(selected)}>Eliminar requisición y flujo</button>} <button type="button" disabled={busy} onClick={()=>setSelected(null)}>Cerrar detalle</button>
    </section>}
  </section>
}
