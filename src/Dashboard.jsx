import PreventiveMaintenance, { PREVENTIVE_TABS } from './PreventiveMaintenance'
import { formatUnitPrice, priceText } from './unitPrice'
import {EMPTY_SPARE_PART_FILTERS, STOCK_FILTERS, activeFilterCount, filterSpareParts} from './sparePartFilters'
import {EMPTY_SUPPLIER_FILTERS, filterSuppliers, nextSupplierCode} from './supplierFilters'
import Calibration from './Calibration'
import GeneralCalendar from './GeneralCalendar'
import ImageAttachment from './ImageAttachment'
import { imageToDataUrl } from './imageUpload'
import { useEffect, useRef, useState } from 'react'
import Machines from './Machines'
import PlantStructure from './PlantStructure'
import AlertsCenter from './AlertsCenter'
import OpeningBalance from './OpeningBalance'
import MaintenanceRequests from './MaintenanceRequests'
import PurchaseRequisition from './PurchaseRequisition'
import Consumables from './Consumables'
import PartsHistory from './PartsHistory'
import SparePartReports from './SparePartReports'
import MachineElementTypes from './MachineElementTypes'
import MachineElements from './MachineElements'
import BusinessContacts from './BusinessContacts'
import ContractorRegistry from './ContractorRegistry'
import UserProfile from './UserProfile'
import Home from './Home'
import Reports from './Reports'
import { Boxes, CalendarClock, ClipboardList, Copy, Factory, FileBarChart, LayoutDashboard, LogOut, Menu, Package, Pencil, Plus, Settings, Trash2, Truck, Users, Wrench, X } from 'lucide-react'
import { initialSection, locate, navigationFor } from './navigation'

const NAV_ICONS = { Boxes, CalendarClock, ClipboardList, Factory, FileBarChart, LayoutDashboard, Settings }

function requestError(data, fallback) {
  return Array.isArray(data.detail) ? 'Revisa los datos ingresados.' : data.detail || fallback
}

export default function Dashboard({ apiUrl, token, currentUser, onUserChange, onLogout }) {
  const isAdmin = currentUser.rol === 'ADMIN'
  const isOperator = currentUser.rol === 'OPERADOR'
  const [requestsAlertSlot, setRequestsAlertSlot] = useState(null)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [selectedSection, setSection] = useState(() => initialSection(currentUser, window.location.hash))
  const section = isOperator ? 'requests' : selectedSection
  const [historyMachineId, setHistoryMachineId] = useState('')
  const [machineElementsMachineId, setMachineElementsMachineId] = useState('')
  const navGroups = navigationFor(currentUser)
  const current = locate(navGroups, section)
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => { if (window.location.hash !== `#${section}`) window.history.replaceState(null, '', `#${section}`) }, [section])
  // Al cambiar de sección o de vista (ficha, intervenciones, componentes) la página empieza desde arriba.
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }) }, [section, historyMachineId, machineElementsMachineId])
  const [requisitionView, setRequisitionView] = useState(null)
  const [sparePartFilters, setSparePartFilters] = useState(EMPTY_SPARE_PART_FILTERS)
  function go(target, options = {}) {
    setMessage(''); setHistoryMachineId(''); setMachineElementsMachineId(''); setRequisitionView(options.requisitionView || null)
    if (options.sparePartFilters) setSparePartFilters({...EMPTY_SPARE_PART_FILTERS, ...options.sparePartFilters})
    if (target === 'preventive') setPreventiveElement(null)
    setSection(target); setMenuOpen(false)
    if (options.requestFilter) setTimeout(() => window.dispatchEvent(new CustomEvent('maintenance-open-filter', {detail: options.requestFilter})), 0)
  }
  const [spareParts, setSpareParts] = useState([])
  const [warehouseStock, setWarehouseStock] = useState(null)
  const [stockError, setStockError] = useState('')
  const [openingBalancePart, setOpeningBalancePart] = useState(null)
  const [duplicatingSparePart, setDuplicatingSparePart] = useState(null)
  const [sparePartCategories, setSparePartCategories] = useState([])
  const [users, setUsers] = useState([])
  const [userPlants, setUserPlants] = useState([])
  const [userPlantError, setUserPlantError] = useState('')
  const [savingUserPlant, setSavingUserPlant] = useState(null)
  const [editingUser, setEditingUser] = useState(null)
  const [editingSparePart, setEditingSparePart] = useState(null)
  const [showSparePartForm, setShowSparePartForm] = useState(false)
  const [sparePartImagePreview, setSparePartImagePreview] = useState(null)
  const [editingCategory, setEditingCategory] = useState(null)
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [suppliers, setSuppliers] = useState([])
  const [editingSupplier, setEditingSupplier] = useState(null)
  const [showSupplierForm, setShowSupplierForm] = useState(false)
  const [supplierFilters, setSupplierFilters] = useState(EMPTY_SUPPLIER_FILTERS)
  const [supplierPart, setSupplierPart] = useState(null)
  const [partSuppliers, setPartSuppliers] = useState([])
  const [editingPartSupplier, setEditingPartSupplier] = useState(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const authHeaders = { Authorization: `Bearer ${token}` }

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiUrl}/plantas`, {headers:{Authorization:`Bearer ${token}`}, signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error('No se pudieron cargar las plantas.')
        const data = await response.json()
        if (!controller.signal.aborted) {setUserPlants(data);setUserPlantError('')}
      }).catch(error => {if (error.name !== 'AbortError') setUserPlantError(error.message)})
    return () => controller.abort()
  }, [apiUrl,token,section])

  useEffect(() => { if (section === 'users' && isAdmin) loadUsers() }, [section])
  useEffect(() => { if (section === 'spare-parts') loadSpareParts() }, [section])
  // Precio de referencia del repuesto = precio del proveedor (preferido o, si no hay, el menor).
  const [supplierPrices, setSupplierPrices] = useState(null)
  useEffect(() => {
    if (section !== 'spare-parts') return
    const controller = new AbortController()
    fetch(`${apiUrl}/repuestos/precios-proveedor`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error()))
      .then(rows => setSupplierPrices(Object.fromEntries(rows.map(row => [row.spare_part_id, row]))))
      .catch(error => { if (error.name !== 'AbortError') setSupplierPrices({}) })
    return () => controller.abort()
  }, [section, partSuppliers, apiUrl, token])
  useEffect(() => { if (section === 'categories' && isAdmin) loadSparePartCategories() }, [section])
  useEffect(() => { if (section === 'suppliers' || section === 'consumables') loadSuppliers() }, [section])

  useEffect(() => {
    if (section !== 'spare-parts') return
    const controller = new AbortController()
    let pending = false
    setWarehouseStock(null); setStockError('')
    async function refreshStock() {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const response = await fetch(`${apiUrl}/stock-repuestos`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(requestError(data, 'No se pudo consultar el stock de bodega.'))
        setWarehouseStock(Object.fromEntries(data.map(item => [item.spare_part_id, item.current_stock])))
        setStockError('')
      } catch (err) {
        if (err.name !== 'AbortError') { setStockError(err.message); setWarehouseStock(null) }
      } finally { pending = false }
    }
    refreshStock()
    const timer = setInterval(refreshStock, 30000)
    window.addEventListener('stock-updated', refreshStock)
    window.addEventListener('focus', refreshStock)
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('stock-updated', refreshStock); window.removeEventListener('focus', refreshStock) }
  }, [apiUrl, token, section, spareParts])

  async function loadUsers() {
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/usuarios`, { headers: authHeaders })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudieron cargar los usuarios.'))
      setUsers(data)
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function loadSpareParts() {
    setLoading(true)
    try {
      const [partsResponse, categoriesResponse] = await Promise.all([
        fetch(`${apiUrl}/repuestos`, { headers: authHeaders }),
        fetch(`${apiUrl}/categorias-repuestos`, { headers: authHeaders }),
      ])
      const partsData = await partsResponse.json().catch(() => ({}))
      const categoriesData = await categoriesResponse.json().catch(() => ({}))
      if (!partsResponse.ok) throw new Error(requestError(partsData, 'No se pudieron cargar los repuestos.'))
      if (!categoriesResponse.ok) throw new Error(requestError(categoriesData, 'No se pudieron cargar las categorias.'))
      setSpareParts(partsData)
      setSparePartCategories(categoriesData)
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function loadSparePartCategories() {
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/categorias-repuestos`, { headers: authHeaders })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudieron cargar las categorias.'))
      setSparePartCategories(data)
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function loadSuppliers() {
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/proveedores`, { headers: authHeaders })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudieron cargar los proveedores.'))
      setSuppliers(data)
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  function openSparePartForm(sparePart = null) {
    if (!isAdmin) return
    setEditingSparePart(sparePart)
    setSparePartImagePreview(null)
    setShowSparePartForm(true)
    setMessage('')
  }

  async function saveSparePart(event) {
    event.preventDefault()
    if (!isAdmin) return
    const form = new FormData(event.currentTarget)
    const minimumStock = Number(form.get('minimum_stock'))
    const maximumStock = form.get('maximum_stock') === '' ? null : Number(form.get('maximum_stock'))
    if (maximumStock !== null && maximumStock < minimumStock) {
      return setMessage('El stock maximo no puede ser menor que el stock minimo.')
    }
    const payload = {
      internal_code: form.get('internal_code')?.trim(),
      category_id: Number(form.get('category_id')),
      description: form.get('description')?.trim(),
      brand: form.get('brand')?.trim() || null,
      model: form.get('model')?.trim() || null,
      part_number: form.get('part_number')?.trim() || null,
      unit_of_measure: form.get('unit_of_measure')?.trim(),
      minimum_stock: minimumStock,
      maximum_stock: maximumStock,
      // El precio se maneja solo en los proveedores del repuesto; se conserva el valor anterior sin mostrarlo.
      unit_cost: editingSparePart?.unit_cost ?? null,
      storage_location: form.get('storage_location')?.trim() || null,
      active: form.get('active') === 'on',
      notes: form.get('notes')?.trim() || null,
    }
    const imageFile = form.get('image')
    if (imageFile?.size) {
      if (imageFile.size > 10 * 1024 * 1024) return setMessage('La imagen no puede superar 10 MB.')
      payload.image_data = await imageToDataUrl(imageFile)
    }
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/repuestos${editingSparePart ? `/${editingSparePart.spare_part_id}` : ''}`, {
        method: editingSparePart ? 'PUT' : 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo guardar el repuesto.'))
      setShowSparePartForm(false)
      setEditingSparePart(null)
      setMessage(`Repuesto ${data.internal_code} guardado correctamente.`)
      await loadSpareParts()
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function duplicateSparePart(sparePart) {
    if (!isAdmin || duplicatingSparePart !== null) return
    setDuplicatingSparePart(sparePart.spare_part_id)
    try {
      const response = await fetch(`${apiUrl}/repuestos/${sparePart.spare_part_id}/duplicar`, { method: 'POST', headers: authHeaders })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo duplicar el repuesto.'))
      setSpareParts((items) => [data, ...items])
      setMessage(`Copia ${data.internal_code} creada. Puedes editar su código interno para asignar el definitivo.`)
    } catch (error) { setMessage(error.message) } finally { setDuplicatingSparePart(null) }
  }

  async function deleteSparePart(sparePart) {
    if (!window.confirm(`¿Eliminar definitivamente el repuesto ${sparePart.internal_code}?`)) return
    try {
      const response = await fetch(`${apiUrl}/repuestos/${sparePart.spare_part_id}`, { method: 'DELETE', headers: authHeaders })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(requestError(data, 'No se pudo eliminar el repuesto.'))
      }
      setSpareParts((items) => items.filter((item) => item.spare_part_id !== sparePart.spare_part_id))
      setMessage('Repuesto eliminado correctamente.')
    } catch (error) { setMessage(error.message) }
  }

  function openCategoryForm(category = null) {
    setEditingCategory(category)
    setShowCategoryForm(true)
    setMessage('')
  }

  async function saveCategory(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      name: form.get('name')?.trim(),
      description: form.get('description')?.trim() || null,
    }
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/categorias-repuestos${editingCategory ? `/${editingCategory.category_id}` : ''}`, {
        method: editingCategory ? 'PUT' : 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo guardar la categoria.'))
      setShowCategoryForm(false)
      setEditingCategory(null)
      setMessage(`Categoria ${data.name} guardada correctamente.`)
      await loadSparePartCategories()
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function deleteCategory(category) {
    if (!window.confirm(`¿Eliminar la categoria ${category.name}?`)) return
    try {
      const response = await fetch(`${apiUrl}/categorias-repuestos/${category.category_id}`, { method: 'DELETE', headers: authHeaders })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(requestError(data, 'No se pudo eliminar la categoria.'))
      }
      setSparePartCategories((items) => items.filter((item) => item.category_id !== category.category_id))
      setMessage('Categoria eliminada correctamente.')
    } catch (error) { setMessage(error.message) }
  }

  function openSupplierForm(supplier = null) {
    setEditingSupplier(supplier)
    setShowSupplierForm(true)
    setMessage('')
  }

  async function saveSupplier(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const nullableFields = ['supplier_code', 'ruc', 'contact_name', 'phone', 'email', 'address', 'notes']
    const payload = { name: form.get('name')?.trim(), active: form.get('active') === 'on' }
    nullableFields.forEach((field) => { payload[field] = form.get(field)?.trim() || null })
    payload.payment_method = form.get('payment_method')?.trim() || null
    payload.credit_days = form.get('credit_days') === '' ? null : Number(form.get('credit_days'))
    const paymentImage = form.get('payment_method_image')
    if (paymentImage?.size) payload.payment_method_image_data = await imageToDataUrl(paymentImage)
    payload.remove_payment_method_image = form.get('remove_payment_method_image') === 'on'
    setLoading(true)
    try {
      const response = await fetch(`${apiUrl}/proveedores${editingSupplier ? `/${editingSupplier.supplier_id}` : ''}`, {
        method: editingSupplier ? 'PUT' : 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo guardar el proveedor.'))
      setShowSupplierForm(false)
      setEditingSupplier(null)
      setMessage(`Proveedor ${data.name}${data.supplier_code ? ` (${data.supplier_code})` : ''} guardado correctamente.`)
      await loadSuppliers()
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function deleteSupplier(supplier) {
    if (!window.confirm(`¿Eliminar definitivamente el proveedor ${supplier.name}?`)) return
    try {
      const response = await fetch(`${apiUrl}/proveedores/${supplier.supplier_id}`, { method: 'DELETE', headers: authHeaders })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(requestError(data, 'No se pudo eliminar el proveedor.'))
      }
      setSuppliers((items) => items.filter((item) => item.supplier_id !== supplier.supplier_id))
      setMessage('Proveedor eliminado correctamente.')
    } catch (error) { setMessage(error.message) }
  }

  async function openPartSuppliers(part) {
    setSupplierPart(part)
    setEditingPartSupplier(null)
    setMessage('')
    setLoading(true)
    try {
      const [relationsResponse, suppliersResponse] = await Promise.all([
        fetch(`${apiUrl}/repuestos/${part.spare_part_id}/proveedores`, { headers: authHeaders }),
        fetch(`${apiUrl}/proveedores`, { headers: authHeaders }),
      ])
      const relationsData = await relationsResponse.json().catch(() => ({}))
      const suppliersData = await suppliersResponse.json().catch(() => ({}))
      if (!relationsResponse.ok) throw new Error(requestError(relationsData, 'No se pudieron cargar los proveedores del repuesto.'))
      if (!suppliersResponse.ok) throw new Error(requestError(suppliersData, 'No se pudieron cargar los proveedores.'))
      setPartSuppliers(relationsData)
      setSuppliers(suppliersData)
    } catch (error) { setSupplierPart(null); setMessage(error.message) } finally { setLoading(false) }
  }

  async function savePartSupplier(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      supplier_id: Number(form.get('supplier_id')),
      supplier_part_number: form.get('supplier_part_number')?.trim() || null,
      current_price: form.get('current_price') === '' ? null : Number(form.get('current_price')),
      lead_time_days: form.get('lead_time_days') === '' ? null : Number(form.get('lead_time_days')),
      preferred_supplier: form.get('preferred_supplier') === 'on',
      notes: form.get('notes')?.trim() || null,
    }
    setLoading(true)
    try {
      const suffix = editingPartSupplier ? `/${editingPartSupplier.spare_part_supplier_id}` : ''
      const response = await fetch(`${apiUrl}/repuestos/${supplierPart.spare_part_id}/proveedores${suffix}`, {
        method: editingPartSupplier ? 'PUT' : 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo guardar la relacion.'))
      setEditingPartSupplier(null)
      const refreshed = await fetch(`${apiUrl}/repuestos/${supplierPart.spare_part_id}/proveedores`, { headers: authHeaders })
      setPartSuppliers(await refreshed.json())
      setMessage('Proveedor asociado correctamente.')
    } catch (error) { setMessage(error.message) } finally { setLoading(false) }
  }

  async function removePartSupplier(relation) {
    if (!window.confirm(`¿Quitar a ${relation.supplier_name} de este repuesto?`)) return
    try {
      const response = await fetch(`${apiUrl}/repuestos/${supplierPart.spare_part_id}/proveedores/${relation.spare_part_supplier_id}`, { method: 'DELETE', headers: authHeaders })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(requestError(data, 'No se pudo quitar el proveedor.'))
      }
      setPartSuppliers((items) => items.filter((item) => item.spare_part_supplier_id !== relation.spare_part_supplier_id))
      setEditingPartSupplier(null)
      setMessage('Proveedor retirado del repuesto.')
    } catch (error) { setMessage(error.message) }
  }

  async function updateRole(userId, rol) {
    try {
      const response = await fetch(`${apiUrl}/usuarios/${userId}/rol`, {
        method: 'PATCH', headers: { ...authHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ rol }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo actualizar el rol.'))
      setUsers((items) => items.map((item) => item.id === userId ? { ...item, rol: data.rol } : item))
      if (currentUser.id === userId) onUserChange({ ...currentUser, rol: data.rol })
      setMessage(`Rol de ${data.nombre_completo} actualizado.`)
    } catch (error) { setMessage(error.message) }
  }

  async function updateUserPlant(userId, value) {
    setSavingUserPlant(userId);setMessage('')
    try {
      const response = await fetch(`${apiUrl}/usuarios/${userId}/planta`, {
        method:'PATCH', headers:{...authHeaders,'Content-Type':'application/json'},
        body:JSON.stringify({planta_id:value ? Number(value) : null}),
      })
      const data = await response.json().catch(()=>({}))
      if (!response.ok) throw new Error(requestError(data,'No se pudo actualizar la planta.'))
      setUsers(items=>items.map(item=>item.id===userId?{...item,...data}:item))
      if (currentUser.id===userId) onUserChange({...currentUser,...data})
      setMessage(`Planta de ${data.nombre_completo} actualizada.`)
    } catch(error) {setMessage(error.message)} finally {setSavingUserPlant(null)}
  }

  async function deleteUser(user) {
    const name=user.nombre_completo||user.nombre
    if(user.id===currentUser.id)return setMessage('No puedes eliminar tu propia cuenta mientras tienes la sesión iniciada.')
    if(!window.confirm(`¿Eliminar definitivamente al usuario ${name}? Esta acción solo será posible si no tiene historial asociado.`))return
    setLoading(true);setMessage('')
    try{
      const response=await fetch(`${apiUrl}/usuarios/${user.id}`,{method:'DELETE',headers:authHeaders})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(requestError(data,'No se pudo eliminar el usuario.'))
      setUsers(items=>items.filter(item=>item.id!==user.id))
      setEditingUser(current=>current?.id===user.id?null:current)
      setMessage(`Usuario ${name} eliminado correctamente.`)
    }catch(error){setMessage(error.message)}finally{setLoading(false)}
  }

  async function updateUserName(event) {
    event.preventDefault()
    const nombres = editingUser.nombres.trim(), apellidos = editingUser.apellidos.trim()
    if (!nombres || !apellidos) return setMessage('Ingresa nombre y apellido.')
    try {
      const response = await fetch(`${apiUrl}/usuarios/${editingUser.id}/nombre`, {
        method: 'PATCH', headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombres, apellidos }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data, 'No se pudo actualizar el nombre.'))
      setUsers(items => items.map(item => item.id === data.id ? { ...item, ...data } : item))
      if (currentUser.id === data.id) onUserChange({ ...currentUser, ...data })
      setEditingUser(null)
      setMessage(`Nombre de ${data.nombre_completo} actualizado.`)
    } catch (error) { setMessage(error.message) }
  }

  const [preventiveElement,setPreventiveElement]=useState(null)
  const [calibrationAction,setCalibrationAction]=useState(null)
  useEffect(()=>{
    const openCalibration=e=>{setCalibrationAction(e.detail||null);setSection('calibration')}
    window.addEventListener('calibration-open',openCalibration)
    return()=>window.removeEventListener('calibration-open',openCalibration)
  },[])
  useEffect(()=>{
    const open=e=>{setPreventiveElement(e.detail||null);setSection('preventive')}
    const request=()=>setSection('requests')
    window.addEventListener('preventive-open-element',open)
    window.addEventListener('maintenance-open-request',request)
    return()=>{window.removeEventListener('preventive-open-element',open);window.removeEventListener('maintenance-open-request',request)}
  },[])

  // Abre la pantalla de un informe; si indica un evento, lo emite para seleccionar la pestaña correspondiente.
  function openReport({section: target, event, detail}) {
    go(target)
    if (event === 'requisitions-open-list') setRequisitionView('list')
    else if (event) setTimeout(() => window.dispatchEvent(new CustomEvent(event, {detail})), 0)
  }

  const visibleSpareParts = filterSpareParts(spareParts, sparePartFilters, warehouseStock)
  const visibleSuppliers = filterSuppliers(suppliers, supplierFilters)
  return <main className="admin-shell">
    {showProfile && <UserProfile apiUrl={apiUrl} token={token} user={{...currentUser,planta_nombre:userPlants.find(p=>p.plant_id===currentUser.planta_id)?.name}} onClose={() => setShowProfile(false)} onSaved={user => { onUserChange(user); setUsers(items => items.map(item => item.id === user.id ? { ...item, ...user } : item)) }} />}
    {isAdmin && openingBalancePart && <OpeningBalance key={openingBalancePart.spare_part_id} apiUrl={apiUrl} token={token} part={openingBalancePart} onClose={() => setOpeningBalancePart(null)} />}
    <header className="admin-header">
      <div className="brand"><span className="brand-mark"><Wrench size={22} /></span><span>Manteni</span></div>
      {navGroups.length > 1 && <button type="button" className="menu-toggle" aria-expanded={menuOpen} aria-controls="app-sidebar" onClick={() => setMenuOpen(open => !open)}><Menu size={18} /> Menú</button>}
      <div className="admin-user"><span>{currentUser.nombre_completo || currentUser.nombre} · {currentUser.rol}</span><button className="logout-button" onClick={() => setShowProfile(true)}>Mi perfil</button><button className="logout-button" onClick={onLogout}><LogOut size={17} /> Salir</button></div>
    </header>
    <div className="alerts-access-bar">
    <AlertsCenter canPreventives={['ADMIN','MECANICO','ELECTRICO','TECNICO'].includes(currentUser.rol)} apiUrl={apiUrl} token={token} section={section} isOperator={isOperator} isAdmin={isAdmin} onRequestsSlot={setRequestsAlertSlot} onNavigate={go} onOpenChange={setAlertsOpen} />
    </div>

    <div className={`app-layout${navGroups.length > 1 ? '' : ' no-sidebar'}`}>
    {navGroups.length > 1 && <>
      {menuOpen && <div className="sidebar-backdrop" role="presentation" onClick={() => setMenuOpen(false)} />}
      <aside id="app-sidebar" className={`app-sidebar${menuOpen ? ' open' : ''}`} aria-label="Menú principal" onKeyDown={e => { if (e.key === 'Escape') setMenuOpen(false) }}>
        {navGroups.map(group => { const Icon = NAV_ICONS[group.icon]; return <nav key={group.key} className="sidebar-group" aria-labelledby={`nav-${group.key}`}>
          <h2 id={`nav-${group.key}`}>{Icon && <Icon size={16} aria-hidden="true" />}{group.label}</h2>
          {group.items.map(item => <button key={item.section} type="button" aria-current={section === item.section ? 'page' : undefined} onClick={() => go(item.section)}>{item.label}</button>)}
        </nav> })}
      </aside>
    </>}
    <section className="admin-content">
      {current && navGroups.length > 1 && section !== 'home' && <p className="breadcrumb">{current.group.label} <span aria-hidden="true">›</span> <strong>{current.item.label}</strong></p>}
      <MaintenanceRequests alertContainer={requestsAlertSlot} alertsOpen={alertsOpen} apiUrl={apiUrl} token={token} currentUser={currentUser} open={section === 'requests'} onOpen={() => { setMessage(''); setSection('requests') }} />
       {section === 'home' ? <Home apiUrl={apiUrl} token={token} currentUser={currentUser} onNavigate={go} /> : section === 'reports' ? <Reports currentUser={currentUser} onOpen={openReport} /> : section === 'calendar' && ['ADMIN','MECANICO','ELECTRICO','TECNICO'].includes(currentUser.rol) ? <GeneralCalendar apiUrl={apiUrl} token={token} currentUser={currentUser} /> : section === 'calibration' && ['ADMIN','MECANICO','ELECTRICO','TECNICO'].includes(currentUser.rol) ? <Calibration apiUrl={apiUrl} token={token} currentUser={currentUser} initialAction={calibrationAction} /> : section === 'preventive' ? <PreventiveMaintenance apiUrl={apiUrl} token={token} currentUser={currentUser} initialElement={preventiveElement} tabs={PREVENTIVE_TABS}/> : section === 'requests' ? null : section === 'plant-structure' ? <PlantStructure apiUrl={apiUrl} token={token} isAdmin={isAdmin} /> : section === 'consumables' ? <Consumables apiUrl={apiUrl} token={token} isAdmin={isAdmin} suppliers={suppliers} /> : section === 'requisitions' ? <PurchaseRequisition key={requisitionView || 'form'} apiUrl={apiUrl} token={token} currentUser={currentUser} initialView={requisitionView || 'form'} /> : ['purchases', 'consumption', 'events'].includes(section) ? <PartsHistory key={`${section}-${historyMachineId}`} initialMachineId={historyMachineId} kind={section} apiUrl={apiUrl} token={token} isAdmin={isAdmin} /> : section === 'spare-reports' ? <SparePartReports apiUrl={apiUrl} token={token} /> : section === 'machine-elements' ? <MachineElements key={machineElementsMachineId} apiUrl={apiUrl} token={token} isAdmin={isAdmin} initialMachineId={machineElementsMachineId} canPreventives={['ADMIN','MECANICO','ELECTRICO','TECNICO'].includes(currentUser.rol)} /> : section === 'element-types' ? <MachineElementTypes apiUrl={apiUrl} token={token} isAdmin={isAdmin} /> : section === 'machines' ? <Machines apiUrl={apiUrl} token={token} isAdmin={isAdmin} currentUser={currentUser} onHistory={(machine) => { setHistoryMachineId(String(machine.machine_id)); setMessage(''); setSection('events') }} onElements={(machine) => { setMachineElementsMachineId(String(machine.machine_id)); setMessage(''); setSection('machine-elements') }} /> : section === 'spare-parts' ? <>
        <div className="page-heading"><div><p className="eyebrow">INVENTARIO</p><h1>Repuestos</h1><p>Catalogo, existencias y costos de repuestos.</p></div>{isAdmin && <button className="primary-action" onClick={() => openSparePartForm()}><Plus size={18} /> Nuevo repuesto</button>}</div>
        <p>Stock de bodega: saldo inicial más compras menos consumos posteriores al corte, excluyendo anulados. Se actualiza cada 30 segundos.</p>{stockError && <p role="alert">{stockError}</p>}
        {userPlantError&&<p role="alert">{userPlantError}</p>}<div className="spare-part-filters" role="search" aria-label="Filtrar repuestos">
          <label className="spare-part-search">Buscar<input type="search" value={sparePartFilters.search} onChange={(e) => setSparePartFilters(f => ({...f, search: e.target.value}))} placeholder="Código, descripción, marca, modelo, n.° parte o ubicación" /></label>
          <label>Categoría<select value={sparePartFilters.category} onChange={(e) => setSparePartFilters(f => ({...f, category: e.target.value}))}><option value="">Todas</option>{sparePartCategories.map(category => <option key={category.category_id} value={category.category_id}>{category.name}</option>)}</select></label>
          <label>Estado<select value={sparePartFilters.status} onChange={(e) => setSparePartFilters(f => ({...f, status: e.target.value}))}><option value="">Todos</option><option value="ACTIVE">Activos</option><option value="INACTIVE">Inactivos</option></select></label>
          <label>Stock<select value={sparePartFilters.stock} onChange={(e) => setSparePartFilters(f => ({...f, stock: e.target.value}))}><option value="">Todos</option>{Object.entries(STOCK_FILTERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <p role="status">Mostrando {visibleSpareParts.length} de {spareParts.length}{sparePartFilters.stock && !warehouseStock ? ' · esperando el stock de bodega' : ''}</p>
          {activeFilterCount(sparePartFilters) > 0 && <button type="button" className="secondary-action" onClick={() => setSparePartFilters(EMPTY_SPARE_PART_FILTERS)}>Limpiar filtros</button>}
        </div><div className="users-card table-scroll"><table><thead><tr>{isAdmin && <th>Acciones</th>}<th>Codigo</th><th>Categoria</th><th>Descripcion</th><th>Marca / Modelo</th><th>N.° parte</th><th>Unidad</th><th>Stock de bodega</th><th>Stock min. / max.</th><th>Precio proveedor</th><th>Ubicacion</th><th>Estado</th><th>Imagen</th></tr></thead>
          <tbody>{visibleSpareParts.map((part) => <tr key={part.spare_part_id}>{isAdmin && <td className="row-actions"><button title="Proveedores" onClick={() => openPartSuppliers(part)}><Truck size={16} /></button><button title="Saldo inicial de bodega" aria-label={`Saldo inicial de ${part.internal_code}`} onClick={() => setOpeningBalancePart(part)}><Package size={16} /></button><button title="Duplicar repuesto" aria-label={`Duplicar ${part.internal_code}`} disabled={duplicatingSparePart !== null} onClick={() => duplicateSparePart(part)}><Copy size={16} /></button><button title="Editar" onClick={() => openSparePartForm(part)}><Pencil size={16} /></button><button className="danger" title="Eliminar" onClick={() => deleteSparePart(part)}><Trash2 size={16} /></button></td>}<td><strong>{part.internal_code}</strong>{/--copy(?:-\d+)?$/i.test(part.internal_code) && <span className="status-badge inactive" title="Pendiente de asignar un código interno definitivo">Copia</span>}</td><td>{sparePartCategories.find((category) => category.category_id === part.category_id)?.name || part.category_id}</td><td>{part.description}</td><td>{[part.brand, part.model].filter(Boolean).join(' / ') || '—'}</td><td>{part.part_number || '—'}</td><td>{part.unit_of_measure}</td><td><strong>{stockError ? 'No disponible' : warehouseStock?.[part.spare_part_id] == null ? 'Consultando?' : Number(warehouseStock[part.spare_part_id]).toLocaleString('es-EC', { maximumFractionDigits: 2 })}</strong></td><td>{part.minimum_stock} / {part.maximum_stock ?? '—'}</td><td>{supplierPrices?.[part.spare_part_id] ? <>{formatUnitPrice(supplierPrices[part.spare_part_id].price)}<br /><small>{supplierPrices[part.spare_part_id].supplier_name}{supplierPrices[part.spare_part_id].preferred ? ' · preferido' : ''}</small></> : supplierPrices ? <span className="no-image">Sin precio</span> : '…'}</td><td>{part.storage_location || '—'}</td><td><span className={`status-badge ${part.active ? 'active' : 'inactive'}`}>{part.active ? 'Activo' : 'Inactivo'}</span></td><td>{part.image_path ? <SparePartImage apiUrl={apiUrl} token={token} sparePartId={part.spare_part_id} fileName={part.internal_code} /> : <span className="no-image">Sin foto</span>}</td></tr>)}</tbody></table>{!loading && !spareParts.length && <p className="empty-state">No hay repuestos registrados.</p>}{!loading && !!spareParts.length && !visibleSpareParts.length && <p className="empty-state">Ningún repuesto coincide con los filtros.</p>}</div>
      </> : section === 'suppliers' ? <>
        <div className="page-heading"><div><p className="eyebrow">DIRECTORIO</p><h1>Proveedores</h1><p>Datos comerciales y de contacto de proveedores.</p></div><button className="primary-action" onClick={() => openSupplierForm()}><Plus size={18} /> Nuevo proveedor</button></div>
        {userPlantError&&<p role="alert">{userPlantError}</p>}<div className="spare-part-filters" role="search" aria-label="Filtrar proveedores">
          <label className="spare-part-search">Buscar<input type="search" value={supplierFilters.search} onChange={(e) => setSupplierFilters(f => ({...f, search: e.target.value}))} placeholder="Nombre o código (ej. PROV-005)" /></label>
          <label>Estado<select value={supplierFilters.status} onChange={(e) => setSupplierFilters(f => ({...f, status: e.target.value}))}><option value="">Todos</option><option value="ACTIVE">Activos</option><option value="INACTIVE">Inactivos</option></select></label>
          <p role="status">Mostrando {visibleSuppliers.length} de {suppliers.length}</p>
          {activeFilterCount(supplierFilters) > 0 && <button type="button" className="secondary-action" onClick={() => setSupplierFilters(EMPTY_SUPPLIER_FILTERS)}>Limpiar filtros</button>}
        </div>
        <div className="users-card table-scroll"><table><thead><tr>{isAdmin && <th>Acciones</th>}<th>Codigo</th><th>Nombre</th><th>RUC</th><th>Contacto</th><th>Telefono</th><th>Correo</th><th>Direccion</th><th>Estado</th></tr></thead><tbody>{visibleSuppliers.map((supplier) => <tr key={supplier.supplier_id}>{isAdmin && <td className="row-actions"><button title="Editar" onClick={() => openSupplierForm(supplier)}><Pencil size={16} /></button><button className="danger" title="Eliminar" onClick={() => deleteSupplier(supplier)}><Trash2 size={16} /></button></td>}<td>{supplier.supplier_code || '—'}</td><td><strong>{supplier.name}</strong></td><td>{supplier.ruc || '—'}</td><td>{supplier.contact_name || '—'}</td><td>{supplier.phone || '—'}</td><td>{supplier.email || '—'}</td><td>{supplier.address || '—'}</td><td><span className={`status-badge ${supplier.active ? 'active' : 'inactive'}`}>{supplier.active ? 'Activo' : 'Inactivo'}</span></td></tr>)}</tbody></table>{!loading && !suppliers.length && <p className="empty-state">No hay proveedores registrados.</p>}{!loading && !!suppliers.length && !visibleSuppliers.length && <p className="empty-state">Ningún proveedor coincide con los filtros.</p>}</div>
      </> : section === 'categories' ? <>
        <div className="page-heading"><div><p className="eyebrow">CONFIGURACION</p><h1>Categorias de repuestos</h1><p>Clasificacion disponible para el inventario de repuestos.</p></div><button className="primary-action" onClick={() => openCategoryForm()}><Plus size={18} /> Nueva categoria</button></div>
        {userPlantError&&<p role="alert">{userPlantError}</p>}<div className="users-card table-scroll"><table><thead><tr><th>Acciones</th><th>Nombre</th><th>Descripcion</th></tr></thead><tbody>{sparePartCategories.map((category) => <tr key={category.category_id}><td className="row-actions"><button title="Editar" onClick={() => openCategoryForm(category)}><Pencil size={16} /></button><button className="danger" title="Eliminar" onClick={() => deleteCategory(category)}><Trash2 size={16} /></button></td><td><strong>{category.name}</strong></td><td>{category.description || '—'}</td></tr>)}</tbody></table>{!loading && !sparePartCategories.length && <p className="empty-state">No hay categorias registradas.</p>}</div>
      </> : <>
        <div className="page-heading"><div><p className="eyebrow">CONFIGURACION</p><h1>Administrar usuarios</h1><p>Asigna la planta del personal para que reciba los avisos de actividades que le corresponden. Los administradores reciben los de todas las plantas.</p></div><Users size={28} /></div>
        {userPlantError&&<p role="alert">{userPlantError}</p>}<div className="users-card table-scroll"><table><thead><tr><th>Acciones</th><th>Nombre y apellido</th><th>Correo</th><th>Rol</th><th>Planta</th><th>Estado</th><th>Creado</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td className="row-actions"><button type="button" className="danger" title="Eliminar usuario" aria-label={`Eliminar a ${user.nombre_completo||user.nombre}`} disabled={loading||user.id===currentUser.id} onClick={()=>deleteUser(user)}><Trash2 size={16}/></button></td><td>{editingUser?.id === user.id ? <form onSubmit={updateUserName}><input aria-label="Nombre" required maxLength={100} value={editingUser.nombres} onChange={e => setEditingUser({...editingUser, nombres:e.target.value})}/><input aria-label="Apellido" required maxLength={100} value={editingUser.apellidos} onChange={e => setEditingUser({...editingUser, apellidos:e.target.value})}/><button type="submit">Guardar</button><button type="button" onClick={() => setEditingUser(null)}>Cancelar</button></form> : <><strong>{user.nombre_completo || user.nombre}</strong> <button type="button" aria-label={`Editar nombre de ${user.nombre_completo || user.nombre}`} onClick={() => setEditingUser({id:user.id,nombres:user.nombres || "",apellidos:user.apellidos || ""})}><Pencil size={15}/></button></>}</td><td>{user.correo}</td><td><select value={user.rol} onChange={(e) => updateRole(user.id, e.target.value)}><option value="USUARIO">Usuario</option><option value="MECANICO">Mecánico</option><option value="ELECTRICO">Eléctrico</option><option value="TECNICO">Técnico</option><option value="OPERADOR">Operador</option><option value="ADMIN">Administrador</option></select></td><td>{user.rol==='ADMIN'?<span>Todas las plantas</span>:<select aria-label={`Planta de ${user.nombre_completo||user.nombre}`} disabled={savingUserPlant!==null||loading||!!userPlantError||!userPlants.length} value={user.planta_id??''} onChange={e=>updateUserPlant(user.id,e.target.value)}><option value="">Sin planta asignada</option>{userPlants.map(plant=><option key={plant.plant_id} value={plant.plant_id}>{plant.name}</option>)}</select>}</td><td>{user.activo ? 'Activo' : 'Inactivo'}</td><td>{new Date(user.creado_en).toLocaleDateString()}</td></tr>)}</tbody></table></div>
        <ContractorRegistry apiUrl={apiUrl} token={token} />
        <BusinessContacts apiUrl={apiUrl} token={token} />
      </>}
      <p className="admin-message" role="status">{loading ? 'Cargando...' : message}</p>
    </section>
    </div>

    {isAdmin && showSparePartForm && <div className="modal-backdrop" role="presentation"><div className="motor-modal" role="dialog" aria-modal="true"><div className="modal-header"><div><p className="eyebrow">REPUESTO</p><h2>{editingSparePart ? 'Editar repuesto' : 'Nuevo repuesto'}</h2></div><button onClick={() => setShowSparePartForm(false)} aria-label="Cerrar"><X /></button></div>
      <form onSubmit={saveSparePart}><div className="motor-form-grid">
        <Field name="internal_code" label="Codigo interno *" value={editingSparePart?.internal_code} maxLength="50" required />
        <label>Categoria *<select name="category_id" defaultValue={editingSparePart?.category_id ?? ''} required><option value="" disabled>Selecciona una categoria</option>{sparePartCategories.map((category) => <option key={category.category_id} value={category.category_id}>{category.name}</option>)}</select></label>
        <Field name="description" label="Descripcion *" value={editingSparePart?.description} maxLength="255" required />
        <Field name="brand" label="Marca" value={editingSparePart?.brand} maxLength="100" />
        <Field name="model" label="Modelo" value={editingSparePart?.model} maxLength="100" />
        <Field name="part_number" label="Numero de parte" value={editingSparePart?.part_number} maxLength="100" />
        <Field name="unit_of_measure" label="Unidad de medida *" value={editingSparePart?.unit_of_measure} maxLength="20" placeholder="Unidad, kg, m..." required />
        <Field name="minimum_stock" label="Stock minimo *" type="number" min="0" step="0.01" value={editingSparePart?.minimum_stock ?? 0} required />
        <Field name="maximum_stock" label="Stock maximo" type="number" min="0" step="0.01" value={editingSparePart?.maximum_stock} />
        <p className="field-help">El precio se registra en los proveedores del repuesto (botón «Proveedores» de la lista) y es el que se usa en las requisiciones.</p>
        <Field name="storage_location" label="Ubicacion de almacenamiento" value={editingSparePart?.storage_location} maxLength="150" />
        <label className="checkbox-field">Estado activo<input name="active" type="checkbox" defaultChecked={editingSparePart?.active ?? true} /></label>
        <ImageAttachment label="Imagen del repuesto" name="image" onChange={(event) => setSparePartImagePreview(event.target.files[0] ? URL.createObjectURL(event.target.files[0]) : null)} help="JPG, PNG o WEBP. Maximo 10 MB." />
        {(sparePartImagePreview || editingSparePart?.image_path) && <div className="full-field nameplate-preview">{sparePartImagePreview ? <img src={sparePartImagePreview} alt="Vista previa del repuesto" /> : <SparePartImage apiUrl={apiUrl} token={token} sparePartId={editingSparePart.spare_part_id} fileName={editingSparePart.internal_code} large />}</div>}
        <label className="full-field">Notas<textarea name="notes" defaultValue={editingSparePart?.notes || ''} rows="3" /></label>
      </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setShowSparePartForm(false)}>Cancelar</button><button className="primary-action" disabled={loading}><Package size={18} /> Guardar repuesto</button></div></form>
    </div></div>}

    {showCategoryForm && <div className="modal-backdrop" role="presentation"><div className="motor-modal category-modal" role="dialog" aria-modal="true"><div className="modal-header"><div><p className="eyebrow">CATEGORIA</p><h2>{editingCategory ? 'Editar categoria' : 'Nueva categoria'}</h2></div><button onClick={() => setShowCategoryForm(false)} aria-label="Cerrar"><X /></button></div>
      <form onSubmit={saveCategory}><div className="motor-form-grid category-form-grid">
        <Field name="name" label="Nombre *" value={editingCategory?.name} maxLength="100" required />
        <label className="full-field">Descripcion<textarea name="description" defaultValue={editingCategory?.description || ''} maxLength="255" rows="3" /></label>
      </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setShowCategoryForm(false)}>Cancelar</button><button className="primary-action" disabled={loading}>Guardar categoria</button></div></form>
    </div></div>}

    {showSupplierForm && <div className="modal-backdrop" role="presentation"><div className="motor-modal" role="dialog" aria-modal="true"><div className="modal-header"><div><p className="eyebrow">PROVEEDOR</p><h2>{editingSupplier ? 'Editar proveedor' : 'Nuevo proveedor'}</h2></div><button onClick={() => setShowSupplierForm(false)} aria-label="Cerrar"><X /></button></div>
      <form onSubmit={saveSupplier}><div className="motor-form-grid">
        {editingSupplier
          ? <Field name="supplier_code" label="Codigo del proveedor" value={editingSupplier.supplier_code} maxLength="50" />
          : <label>Codigo del proveedor<input name="supplier_code" value={nextSupplierCode(suppliers)} readOnly title="Código asignado automáticamente con el primer número disponible" /></label>}
        <Field name="name" label="Nombre *" value={editingSupplier?.name} maxLength="200" required />
        <Field name="ruc" label="RUC" value={editingSupplier?.ruc} maxLength="20" />
        <Field name="contact_name" label="Nombre de contacto" value={editingSupplier?.contact_name} maxLength="150" />
        <Field name="phone" label="Telefono" type="tel" value={editingSupplier?.phone} maxLength="50" />
        <Field name="email" label="Correo electronico" type="email" value={editingSupplier?.email} maxLength="150" />
        <Field name="address" label="Direccion" value={editingSupplier?.address} maxLength="300" />
        <Field name="payment_method" label="Medio de pago (texto)" value={editingSupplier?.payment_method} maxLength="500" placeholder="Transferencia, cheque, efectivo..." />
        <Field name="credit_days" label="Dias de credito" type="number" min="0" max="3650" step="1" value={editingSupplier?.credit_days ?? ''} />
        <ImageAttachment label="Medio de pago (imagen opcional)" name="payment_method_image" help="JPG, PNG o WEBP. Maximo 10 MB. Se adjuntara al correo de requisicion." />
        {editingSupplier?.has_payment_method_image && <label className="checkbox-field">Quitar imagen guardada<input name="remove_payment_method_image" type="checkbox" /></label>}
        <label className="checkbox-field">Estado activo<input name="active" type="checkbox" defaultChecked={editingSupplier?.active ?? true} /></label>
        <label className="full-field">Notas<textarea name="notes" defaultValue={editingSupplier?.notes || ''} maxLength="500" rows="3" /></label>
      </div><div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setShowSupplierForm(false)}>Cancelar</button><button className="primary-action" disabled={loading}><Truck size={18} /> Guardar proveedor</button></div></form>
    </div></div>}

    {supplierPart && <div className="modal-backdrop" role="presentation"><div className="motor-modal" role="dialog" aria-modal="true"><div className="modal-header"><div><p className="eyebrow">PROVEEDORES DEL REPUESTO</p><h2>{supplierPart.internal_code} · {supplierPart.description}</h2></div><button onClick={() => setSupplierPart(null)} aria-label="Cerrar"><X /></button></div>
      {userPlantError&&<p role="alert">{userPlantError}</p>}<div className="users-card table-scroll"><table><thead><tr><th>Acciones</th><th>Proveedor</th><th>N.° parte proveedor</th><th>Precio actual</th><th>Entrega</th><th>Preferido</th></tr></thead><tbody>{partSuppliers.map((relation) => <tr key={relation.spare_part_supplier_id}><td className="row-actions"><button title="Editar relacion" onClick={() => setEditingPartSupplier(relation)}><Pencil size={16} /></button><button className="danger" title="Quitar proveedor" onClick={() => removePartSupplier(relation)}><Trash2 size={16} /></button></td><td><strong>{relation.supplier_name}</strong></td><td>{relation.supplier_part_number || '—'}</td><td>{formatUnitPrice(relation.current_price)}</td><td>{relation.lead_time_days != null ? `${relation.lead_time_days} dias` : '—'}</td><td>{relation.preferred_supplier ? <span className="status-badge active">Si</span> : 'No'}</td></tr>)}</tbody></table>{!partSuppliers.length && <p className="empty-state">Este repuesto aun no tiene proveedores asociados.</p>}</div>
      <form key={editingPartSupplier?.spare_part_supplier_id || 'new'} className="relation-form" onSubmit={savePartSupplier}><h3>{editingPartSupplier ? 'Editar relacion' : 'Añadir proveedor'}</h3><div className="motor-form-grid">
        <label>Proveedor *<select name="supplier_id" defaultValue={editingPartSupplier?.supplier_id ?? ''} required><option value="" disabled>Selecciona un proveedor</option>{suppliers.filter((supplier) => supplier.active || supplier.supplier_id === editingPartSupplier?.supplier_id).map((supplier) => <option key={supplier.supplier_id} value={supplier.supplier_id}>{supplier.name}{supplier.supplier_code ? ` · ${supplier.supplier_code}` : ''}</option>)}</select></label>
        <Field name="supplier_part_number" label="Numero de parte del proveedor" value={editingPartSupplier?.supplier_part_number} maxLength="100" />
        <Field name="current_price" label="Precio actual" type="number" min="0" step="0.0001" value={priceText(editingPartSupplier?.current_price)} />
        <Field name="lead_time_days" label="Tiempo de entrega (dias)" type="number" min="0" step="1" value={editingPartSupplier?.lead_time_days} />
        <label className="checkbox-field">Proveedor preferido<input name="preferred_supplier" type="checkbox" defaultChecked={editingPartSupplier?.preferred_supplier ?? false} /></label>
        <label className="full-field">Notas<textarea name="notes" defaultValue={editingPartSupplier?.notes || ''} maxLength="500" rows="2" /></label>
      </div><div className="modal-actions">{editingPartSupplier && <button type="button" className="secondary-action" onClick={() => setEditingPartSupplier(null)}>Cancelar edicion</button>}<button className="primary-action" disabled={loading}>{editingPartSupplier ? 'Actualizar relacion' : 'Añadir proveedor'}</button></div></form>
    </div></div>}
  </main>
}

function Field({ label, name, value, type = 'text', ...props }) {
  return <label>{label}<input name={name} type={type} defaultValue={value ?? ''} {...props} /></label>
}

function SparePartImage({ apiUrl, token, sparePartId, fileName, large = false }) {
  const [src, setSrc] = useState(null)
  const [mimeType, setMimeType] = useState('image/jpeg')
  const [failed, setFailed] = useState(false)
  const [visible, setVisible] = useState(large)
  const placeholder = useRef(null)
  useEffect(() => {
    if (visible) return
    if (!('IntersectionObserver' in window)) { setVisible(true); return }
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '200px' })
    if (placeholder.current) observer.observe(placeholder.current)
    return () => observer.disconnect()
  }, [visible])
  useEffect(() => {
    if (!visible) return
    let objectUrl
    setSrc(null)
    setFailed(false)
    fetch(`${apiUrl}/repuestos/${sparePartId}/imagen`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => { if (!response.ok) throw new Error(); return response.blob() })
      .then((blob) => { objectUrl = URL.createObjectURL(blob); setMimeType(blob.type); setSrc(objectUrl) })
      .catch(() => setFailed(true))
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [apiUrl, token, sparePartId, visible])

  function downloadImage() {
    if (!window.confirm(`¿Quieres descargar la imagen del repuesto ${fileName}?`)) return
    const extension = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' }[mimeType] || 'jpg'
    const link = document.createElement('a')
    link.href = src
    link.download = `${fileName}.${extension}`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return src ? <button className="nameplate-download" type="button" onClick={downloadImage} title="Haz clic para descargar la imagen"><img loading="lazy" className={large ? 'nameplate-large' : 'nameplate-thumb'} src={src} alt={`Repuesto ${fileName}`} /></button> : <span ref={placeholder} className="no-image" role="status">{failed ? 'Imagen no disponible' : visible ? 'Cargando foto…' : 'Foto pendiente'}</span>
}
