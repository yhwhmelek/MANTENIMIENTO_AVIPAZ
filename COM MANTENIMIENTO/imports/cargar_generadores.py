"""Carga los 4 grupos electrógenos y sus planes preventivos.

Fuente: Resumen_general_4_generadores_AVIPAZ_mantenimiento.pdf (08/12/2026) y
requisición #2032 (primer mantenimiento de T5GEN2 y T5GEN3, 02/12/2026).

Uso (desde COM MANTENIMIENTO):
  python imports/cargar_generadores.py           -> solo valida y muestra lo que haría
  python imports/cargar_generadores.py --apply   -> crea los registros
  python imports/cargar_generadores.py --apply --solo-maquinas -> solo máquinas y componentes

Usa las mismas funciones de la API (validación y transacciones de la aplicación).
Es repetible: omite máquinas, elementos, actividades, planes y lecturas ya existentes.
"""
import json
import sys
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import main  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from preventive_hours import HourReading  # noqa: E402
from preventive_maintenance import ActivityWrite, PlanWrite  # noqa: E402

ADMIN_ID = 1  # Cristian Changoluisa (ADMIN)
APPLY = '--apply' in sys.argv
ONLY_MACHINES = '--solo-maquinas' in sys.argv  # crea máquinas y componentes; omite actividades, planes y horómetros
READING_AT = datetime(2026, 12, 8, 12, 0)
SERVICE_2032 = date(2026, 12, 2)
FUENTE = 'Resumen técnico grupos electrógenos 08/12/2026 (ARCONEL-006/2026).'


def ficha(d):
    return '\n'.join(f'{k}: {v}' for k, v in d.items())


# ---------------------------------------------------------------- máquinas
MACHINES = [
    dict(tower='Torre 5', plant='Samanga', machine=dict(
        asset_code='T5GEN1', name='Grupo electrógeno 1 Longkai AD800S', manufacturer='Longkai', model='AD800S',
        serial_number='23122305', area='Energía', location='Samanga', installation_date='2024-10-01',
        criticality='ALTA', description='Grupo electrógeno 800 kW standby / 720 kW servicio, 440 V, 60 Hz, 1.800 rpm. Motor Doosan DP222CBK.',
        notes=ficha({'Fabricación': '2024', 'Motor': 'Doosan DP222CBK (familia DX22)', 'Potencia standby': '800 kW / 1.000 kVA',
                     'Potencia servicio': '720 kW / 900 kVA', 'Potencia operativa declarada': '500 kW', 'Tensión': '440 V',
                     'Frecuencia / velocidad': '60 Hz / 1.800 rpm', 'FP / fases': '0,8 / 3', 'Modo / servicio': 'Aislado / Prime',
                     'Operación': 'Arranque 5 min; mínima 4 h, máxima 10 h; descanso 14 h', 'Combustible': 'Diésel Premium',
                     'Consumo': '29,4423 gal/h', 'Rendimiento': '9,0773 kWh/gal', 'Tanque propio': '264,17 gal US',
                     'Tanque pulmón': '4.000 gal US', 'Horómetro 08/12/2026': '158 h',
                     'Breaker': 'Siemens 3VA2, 3P, 1.000 A, unidad ETU350 LSI', 'Transferencia': 'ABB OTM1250E3CM230C, 1.250 A térmica',
                     'Controlador': 'CAT variante 6320, firmware V2.7.3', 'Analizador': 'Circutor CVM-C11', 'Fuente': FUENTE})),
         elements=[
             ('Motor diésel', 'MOTOR', 'Doosan', 'DP222CBK', None, 'Familia DX22. Manual: Hyundai Doosan DX22 O&M 950106-106013EN.'),
             ('Generador (alternador)', 'GENERADOR', 'Longkai', 'AD800S', '23122305', '1.000 kVA standby / 900 kVA servicio, 440 V, corriente nominal 2.624 A, FP 0,8, 3 fases, 60 Hz.'),
         ]),
    dict(tower='Torre 5', plant='Samanga', machine=dict(
        asset_code='T5GEN2', name='Grupo electrógeno 2 Molienda Energyplam YNS1000C', manufacturer='Energyplam', model='YNS1000C',
        serial_number='PG2506004925', area='Molienda', location='Samanga - Molienda', installation_date='2026-03-09',
        criticality='ALTA', description='Grupo electrógeno 800 kW standby / 725 kW servicio, 440 V, 60 Hz, 1.800 rpm. Motor Cummins (referencia K38).',
        notes=ficha({'Fabricación': '2025', 'Motor': 'Cummins (referencia de familia K38); confirmar ESN/CPL en QuickServe',
                     'Potencia standby': '800 kW / 1.000 kVA', 'Potencia servicio': '725 kW / 906 kVA', 'Potencia operativa declarada': '500 kW',
                     'Tensión': '440 V', 'Frecuencia / velocidad': '60 Hz / 1.800 rpm', 'FP / fases': '0,8 / 3', 'Modo / servicio': 'Aislado / Prime',
                     'Operación': 'Arranque 5 min; mínima 4 h, máxima 10 h; descanso 14 h', 'Combustible': 'Diésel Premium',
                     'Consumo': '29,4423 gal/h (adoptado de prueba T5GEN1)', 'Rendimiento': '9,0773 kWh/gal', 'Tanque propio': '264,17 gal US',
                     'Tanque pulmón': '4.000 gal US', 'Horómetro 08/12/2026': '126 h',
                     'Primer mantenimiento': '02/12/2026, ENERGYPOWER, requisición #2032, factura 001001-000063453',
                     'Breaker': 'Siemens 3VA2, 3P, 1.000 A, unidad ETU350 LSI', 'Transferencia': 'ABB OTM1250E3CM230C, 1.250 A térmica',
                     'Controlador': 'DSE7320 MKII, firmware V7.3.14', 'Analizador': 'Algodue UPM309', 'Fuente': FUENTE})),
         elements=[
             ('Motor diésel', 'MOTOR', 'Cummins', 'K38 (referencia)', None, 'Confirmar ESN/CPL y especificación de aceite en QuickServe.'),
             ('Generador (alternador)', 'GENERADOR', 'Energyplam', 'YNS1000C', 'PG2506004925', '1.000 kVA standby / 906 kVA servicio, 440 V, corriente 2.378,4 A (Prime) / 2.624,4 A (Standby), FP 0,8, 60 Hz, clase G2.'),
         ]),
    dict(tower='Torre 5', plant='Samanga', machine=dict(
        asset_code='T5GEN3', name='Grupo electrógeno 3 Extrusión Energyplam YNS1000DS', manufacturer='Energyplam', model='YNS1000DS',
        serial_number='PG2412001804', area='Extrusión', location='Samanga - Extrusión', installation_date='2026-03-09',
        criticality='ALTA', description='Grupo electrógeno 800 kW standby / 720 kW servicio, 440 V, 60 Hz, 1.800 rpm. Motor Doosan (referencia, sin identificar por placa).',
        notes=ficha({'Fabricación': '2024', 'Motor': 'Doosan (referencia); motor no identificado por placa',
                     'Potencia standby': '800 kW / 1.000 kVA', 'Potencia servicio': '720 kW / 900 kVA', 'Potencia operativa declarada': '500 kW',
                     'Tensión': '440 V', 'Frecuencia / velocidad': '60 Hz / 1.800 rpm', 'FP / fases': '0,8 / 3', 'Modo / servicio': 'Aislado / Prime',
                     'Operación': 'Arranque 5 min; mínima 4 h, máxima 10 h; descanso 14 h', 'Combustible': 'Diésel Premium',
                     'Consumo': '29,4423 gal/h (adoptado de prueba T5GEN1)', 'Rendimiento': '9,0773 kWh/gal', 'Tanque propio': '264,17 gal US',
                     'Tanque pulmón': '4.000 gal US', 'Horómetro 08/12/2026': '117 h',
                     'Primer mantenimiento': '02/12/2026, ENERGYPOWER, requisición #2032',
                     'Plan preventivo': 'DX22 provisional; verificar compatibilidad del motor antes de sustituciones, ajustes y repuestos',
                     'Breaker': 'Siemens 3VA2, 3P, 1.000 A, unidad ETU350 LSI', 'Transferencia': 'ABB OTM1250E3CM230C, 1.250 A térmica',
                     'Controlador': 'DSE7320 MKII, firmware V7.7.1', 'Analizador': 'Algodue UPM309', 'Fuente': FUENTE})),
         elements=[
             ('Motor diésel', 'MOTOR', 'Doosan', 'Por identificar', None, 'Motor no identificado por placa. Plan DX22 provisional.'),
             ('Generador (alternador)', 'GENERADOR', 'Energyplam', 'YNS1000DS', 'PG2412001804', '1.000 kVA standby / 900 kVA servicio, 440 V, corriente 2.362 A (Prime) / 2.624,4 A (Standby), FP 0,8, 60 Hz, clase G2.'),
         ]),
    dict(tower='Torre 1', plant='Santa Fe', machine=dict(
        asset_code='T1GEN1', name='Grupo electrógeno Caterpillar DE500SE0', manufacturer='Caterpillar', model='DE500SE0',
        serial_number='CAT00C15CLXJ08122', area='Energía', location='Santa Fe 4 esquinas', installation_date=None,
        criticality='ALTA', description='Grupo electrógeno 500 kW / 625 kVA standby, 455 kW servicio, 480 V, 60 Hz, 1.800 rpm. Motor CAT C15.',
        notes=ficha({'Fabricación': '12/2023', 'Motor': 'CAT C15, prefijo de serie LXJ', 'Potencia standby': '500 kW / 625 kVA (catálogo)',
                     'Potencia servicio': '455 kW / 568,8 kVA', 'Potencia operativa declarada': '315 kW (estimación)', 'Tensión': '480 V (placa)',
                     'Frecuencia / velocidad': '60 Hz / 1.800 rpm', 'FP / fases': '0,8 / 3', 'Modo / servicio': 'Aislado / Prime',
                     'Operación': 'Arranque 5 min; mínima 4 h, máxima 10 h; descanso 14 h', 'Transferencia': 'Transición abierta',
                     'Combustible': 'Diésel Premium', 'Consumo': '21,58 gal/h (estimación de catálogo)', 'Rendimiento': '14,60 kWh/gal (estimación)',
                     'Tanque pulmón': '4.000 gal US', 'Horómetro 08/12/2026': '537,4 h (240 arranques)',
                     'Breaker': 'Interruptor automático', 'Controlador': 'Controlador CAT (protección y medición)',
                     'Pendiente': 'Código interno y fecha de instalación no constan en el resumen', 'Fuente': FUENTE})),
         elements=[
             ('Motor diésel', 'MOTOR', 'Caterpillar', 'C15', 'LXJ', 'Kit de mantenimiento 606-1783 (verificar arreglo del motor). OMM C9/C13/C15/C18 M0112246-02.'),
             ('Generador (alternador)', 'GENERADOR', 'Caterpillar', 'DE500SE0', 'CAT00C15CLXJ08122', '625 kVA standby / 568,8 kVA servicio, 480 V, FP 0,8, 3 fases, 60 Hz.'),
         ]),
]

# ----------------------------------------------------------------- filtros
# Descripción, referencia y marca quedan POR ACTUALIZAR para editarlas luego en Repuestos.
PENDING = 'POR ACTUALIZAR'
FILTER_TYPES = {
    'ACEITE': ('FILTRO DE ACEITE', 'Motor - lubricación'),
    'COMB1': ('FILTRO DE COMBUSTIBLE PRIMARIO / SEPARADOR DE AGUA', 'Motor - combustible primario'),
    'COMB2': ('FILTRO DE COMBUSTIBLE SECUNDARIO', 'Motor - combustible secundario'),
    'AIRE': ('FILTRO DE AIRE', 'Motor - admisión'),
    'REFRIG': ('FILTRO DE REFRIGERANTE / AGUA', 'Motor - refrigeración'),
}
FILTERS = {
    'T5GEN1': [('FIL-004', 'ACEITE'), ('FIL-005', 'COMB1'), ('FIL-006', 'COMB2'), ('FIL-007', 'AIRE')],
    'T5GEN2': [('FIL-008', 'ACEITE'), ('FIL-009', 'COMB1'), ('FIL-010', 'COMB2'), ('FIL-011', 'AIRE'), ('FIL-012', 'REFRIG')],
    'T5GEN3': [('FIL-013', 'ACEITE'), ('FIL-014', 'COMB1'), ('FIL-015', 'COMB2'), ('FIL-016', 'AIRE')],
    'T1GEN1': [('FIL-017', 'ACEITE'), ('FIL-018', 'COMB1'), ('FIL-019', 'COMB2'), ('FIL-020', 'AIRE')],
}
FILTER_NOTES = {'T1GEN1': 'Referencia según kit CAT 606-1783 (verificar arreglo del motor C15).',
                'T5GEN3': 'Motor no identificado por placa: verificar compatibilidad antes de comprar.'}


def filter_part(asset, code, kind):
    description, _position = FILTER_TYPES[kind]
    model = next(m['machine']['model'] for m in MACHINES if m['machine']['asset_code'] == asset)
    notes = ('Registro inicial: descripción, referencia y marca por actualizar; verificar cantidad por servicio. '
             + FILTER_NOTES.get(asset, '')).strip()
    return dict(internal_code=code, category_id=FILTER_CATEGORY, description=f'{description} GENERADOR {asset} ({model}) - {PENDING}',
                brand=PENDING, part_number=PENDING, unit_of_measure='UNIDAD', minimum_stock=Decimal('0'), notes=notes)


FILTER_CATEGORY = 11  # FILTROS

# ------------------------------------------------------------- actividades
DX22_REF = 'Hyundai Doosan DX22 O&M 950106-106013EN, p. 30. Horas o calendario, lo que ocurra primero.'
K38_REF = 'Cummins K38/K50 O&M (1993) secc. 2. Referencia de familia: confirmar ESN/CPL en QuickServe.'
CAT_REF = 'CAT Planned Maintenance Kit Coverage C15/LXJ; OMM C9/C13/C15/C18 M0112246-02 pp. 95-96.'
AVIPAZ_REF = 'Plan común AVIPAZ (propuesta interna, no calendario del fabricante).'
SAFE = '\nSeguridad: bloquear red y generación, impedir arranque automático, verificar ausencia de tensión y consignar antes de intervenir.'


def act(name, procedure, freq, group, minutes, crew, nic, reference, kind='GENERAL', shutdown=False):
    unit, every, *rest = freq
    frequency = dict(every=every, unit=unit)
    if unit == 'HORAS':
        frequency.update(first_hours=rest[0] if rest and rest[0] else None, advance_hours=rest[1] if len(rest) > 1 else 0)
    return dict(name=name, procedure=procedure, kind=kind, scope='SPECIFIC', frequency=frequency, group=group,
                duration_minutes=minutes, crew_size=crew, factors=dict(zip('nic', nic)), reference=reference,
                requires_shutdown=shutdown)


ACTIVITIES = {
    # Comunes AVIPAZ (los 4 equipos)
    'SEMANAL': act('Generador · Inspección semanal',
        'Revisar bitácora diaria del operador (horas, kW, A, V, Hz, FP, presión de aceite, temperatura, consumo).\n'
        'Niveles de aceite y refrigerante; fugas; correas; mangueras; radiador y ventilación; escape.\n'
        'Admisión: abrazaderas e indicador de restricción del filtro de aire.\n'
        'Drenaje de agua del separador/prefiltro de combustible.\nCargador y baterías; conexiones.\n'
        'Arranque/parada automática, tensión, frecuencia y factor de potencia.',
        ('SEMANAS', 1), 'MECANICO', 45, 1, (2, 2, 1), AVIPAZ_REF + ' Integra las inspecciones diarias/semanales de fabricante.'),
    'MENSUAL': act('Generador · Prueba mensual bajo carga y transferencia',
        'Prueba bajo carga coordinada con producción.\nVerificar transferencia (transición abierta), señalización, alarmas y paro de emergencia mediante procedimiento seguro.\n'
        'Registrar kW, A por fase, V, Hz, FP, presión de aceite y temperatura.' + SAFE,
        ('SEMANAS', 4), 'ELECTRICO', 90, 2, (2, 3, 1), AVIPAZ_REF),
    'ELECTRICA_ANUAL': act('Generador · Revisión eléctrica anual y termografía',
        'Termografía bajo carga por personal autorizado.\nRevisión eléctrica desenergizada: ajuste de conexiones, breaker, transferencia, controlador y cableado.\n'
        'No modificar ajustes de protección sin estudio de coordinación.' + SAFE,
        ('SEMANAS', 52), 'ELECTRICO', 240, 2, (2, 3, 2), AVIPAZ_REF, shutdown=True),
    'COMBUSTIBLE': act('Generador · Revisión de combustible y disponibilidad',
        'Revisar calidad y presencia de agua en combustible del tanque pulmón.\nConservación, baterías y prueba de disponibilidad.',
        ('SEMANAS', 26), 'MANTENIMIENTO', 120, 2, (2, 2, 1), AVIPAZ_REF + ' Inicio y fin de temporada.'),
    # Doosan DX22 (T5GEN1 y T5GEN3 provisional)
    'DX22_250': act('Generador DX22 · Inspección de filtro de aire 250 h',
        'Inspeccionar elemento e indicador del filtro de aire; limpiar o programar sustitución.\nInspección ampliada del equipo.',
        ('HORAS', 250, None, 25), 'MECANICO', 60, 1, (2, 2, 1), DX22_REF),
    'DX22_500': act('Generador DX22 · Servicio 500 h',
        'Cambio de aceite y filtro de aceite.\nCambio de filtros de combustible.\nSustituir filtro de aire.\nLimpiar aletas del intercooler.' + SAFE,
        ('HORAS', 500, None, 50), 'MECANICO', 240, 2, (2, 3, 2), DX22_REF + ' Biodiésel puede reducir filtros a 250 h / 6 meses.', kind='ACEITE', shutdown=True),
    'DX22_1000': act('Generador DX22 · Servicio 1.000 h',
        'Cambiar refrigerante; limpiar radiador y tanque.\nAjustar holgura de válvulas.\nRepetir tareas de 500 h.' + SAFE,
        ('HORAS', 1000, None, 50), 'MECANICO', 360, 2, (2, 3, 2), DX22_REF + ' Limpieza de punta de inyectores a 1.500 h solo si corresponde EPA T2.', shutdown=True),
    'DX22_2000': act('Generador DX22 · Limpieza de turbo 2.000 h',
        'Limpiar turbocompresor.\nRevisar inyectores (4.500 h si corresponde EPA T2).' + SAFE,
        ('HORAS', 2000, None, 100), 'MECANICO', 240, 2, (2, 3, 2), DX22_REF, shutdown=True),
    'DX22_ANUAL': act('Generador DX22 · Servicio anual por calendario',
        'Si no se alcanzaron las horas en el año: aceite y filtro, filtros de combustible y refrigerante.\n'
        'Verificar homologación del refrigerante (algunos admiten 2 años / 4.000 h).' + SAFE,
        ('SEMANAS', 52), 'MECANICO', 240, 2, (2, 3, 2), DX22_REF, kind='ACEITE', shutdown=True),
    # Cummins K38 (T5GEN2)
    'K38_250': act('Generador K38 · Servicio 250 h',
        'Cambio de aceite, filtros de aceite y combustible; filtro de agua si existe.\nRevisar respiradero, correas, ventilador y aditivos del refrigerante.' + SAFE,
        ('HORAS', 250, None, 25), 'MECANICO', 240, 2, (2, 3, 2), K38_REF, kind='ACEITE', shutdown=True),
    'K38_SEMESTRAL': act('Generador K38 · Servicio semestral por calendario',
        'Si no se alcanzaron 250 h en 6 meses: aceite, filtros de aceite, combustible y agua; respiradero, correas, ventilador y aditivos.' + SAFE,
        ('SEMANAS', 26), 'MECANICO', 240, 2, (2, 3, 2), K38_REF, kind='ACEITE', shutdown=True),
    'K38_1500': act('Generador K38 · Ajuste de válvulas e inyectores 1.500 h',
        'Ajuste de válvulas e inyectores.\nRevisar protecciones, soportes, baterías, mangueras y respiradero.' + SAFE,
        ('HORAS', 1500, None, 100), 'MECANICO', 360, 2, (2, 3, 2), K38_REF, shutdown=True),
    'K38_ANUAL': act('Generador K38 · Revisión anual por calendario',
        'Revisar protecciones, soportes, baterías, mangueras y respiradero; ajuste de válvulas e inyectores si corresponde.' + SAFE,
        ('SEMANAS', 52), 'MECANICO', 240, 2, (2, 3, 2), K38_REF, shutdown=True),
    'K38_6000': act('Generador K38 · Servicio mayor 6.000 h',
        'Calibrar inyectores y bomba.\nRevisar turbo, amortiguador y bomba de agua.\nLimpiar sistema de refrigeración.' + SAFE,
        ('HORAS', 6000, None, 200), 'MECANICO', 480, 2, (3, 3, 3), K38_REF, shutdown=True),
    'K38_2ANOS': act('Generador K38 · Servicio mayor por calendario (2 años)',
        'Si no se alcanzaron 6.000 h: calibrar inyectores y bomba; revisar turbo, amortiguador y bomba de agua; limpiar refrigeración.' + SAFE,
        ('SEMANAS', 104), 'MECANICO', 480, 2, (3, 3, 3), K38_REF, shutdown=True),
    # Caterpillar C15 (T1GEN1)
    'C15_500': act('Generador C15 · Servicio Prime 500 h',
        'Cambio de aceite y filtros según kit 606-1783 y OMM del arreglo exacto del motor.' + SAFE,
        ('HORAS', 500, None, 50), 'MECANICO', 240, 2, (2, 3, 2), CAT_REF + ' Alcance de consumibles por validar.', kind='ACEITE', shutdown=True),
    'C15_SEMESTRAL': act('Generador C15 · Revisión semestral',
        'Muestra de refrigerante nivel 1.\nRevisión de cables del generador.',
        ('SEMANAS', 26), 'MECANICO_ELECTRICO', 90, 1, (2, 2, 1), CAT_REF),
    'C15_ANUAL': act('Generador C15 · Inspección anual',
        'Inspección de alternador, correas, soportes, protecciones, vibración, mangueras, rectificador, estator y arranque.\n'
        'Limpiar radiador y respiradero.\nMuestra de aceite y refrigerante nivel 2.\nCambiar filtro primario de combustible.' + SAFE,
        ('SEMANAS', 52), 'MECANICO_ELECTRICO', 360, 2, (2, 3, 2), CAT_REF + ' Criterio AVIPAZ: revisión anual aunque no se alcancen 500 h.', shutdown=True),
    'C15_3ANOS': act('Generador C15 · Servicio de 3 años',
        'Cambiar refrigerante DEAC/ELC.\nRegulador de temperatura (termostato).\nInspección de turbo.\nCotejar refrigerante con OMM específico.' + SAFE,
        ('SEMANAS', 156), 'MECANICO', 360, 2, (2, 3, 2), CAT_REF, shutdown=True),
}

# ------------------------------------------------------------------ planes
# (actividad, fecha base) para calendario; (actividad, modo, base horas) para horas.
NUEVA = ('NUEVA', Decimal('0'))
S2032 = 'Primer mantenimiento ENERGYPOWER, requisición #2032'
PLANS = {
    'T5GEN1': [('SEMANAL', '2026-12-14'), ('MENSUAL', '2026-12-16'), ('COMBUSTIBLE', '2027-01-05'),
               ('ELECTRICA_ANUAL', '2027-02-02'), ('DX22_ANUAL', '2027-01-12'),
               ('DX22_250', NUEVA), ('DX22_500', NUEVA), ('DX22_1000', NUEVA), ('DX22_2000', NUEVA)],
    'T5GEN2': [('SEMANAL', '2026-12-14'), ('MENSUAL', '2026-12-17'), ('COMBUSTIBLE', '2027-01-06'),
               ('ELECTRICA_ANUAL', '2027-03-09'), ('K38_SEMESTRAL', '2027-06-02'), ('K38_ANUAL', '2027-03-09'),
               ('K38_2ANOS', '2028-03-09'),
               ('K38_250', ('EXISTENTE', Decimal('126'))), ('K38_1500', NUEVA), ('K38_6000', NUEVA)],
    'T5GEN3': [('SEMANAL', '2026-12-14'), ('MENSUAL', '2026-12-18'), ('COMBUSTIBLE', '2027-01-07'),
               ('ELECTRICA_ANUAL', '2027-03-10'), ('DX22_ANUAL', '2027-03-10'),
               ('DX22_250', ('EXISTENTE', Decimal('117'))), ('DX22_500', ('EXISTENTE', Decimal('117'))),
               ('DX22_1000', NUEVA), ('DX22_2000', NUEVA)],
    'T1GEN1': [('SEMANAL', '2026-12-14'), ('MENSUAL', '2026-12-21'), ('COMBUSTIBLE', '2027-01-08'),
               ('ELECTRICA_ANUAL', '2027-02-09'), ('C15_SEMESTRAL', '2027-01-13'), ('C15_ANUAL', '2027-01-20'),
               ('C15_3ANOS', '2027-02-17'), ('C15_500', NUEVA)],
}
READINGS = {'T5GEN1': Decimal('158'), 'T5GEN2': Decimal('126'), 'T5GEN3': Decimal('117'), 'T1GEN1': Decimal('537.4')}
PROVISIONAL = 'T5GEN3'


def endpoint(path, method='POST'):
    return next(r.endpoint for r in main.app.routes if getattr(r, 'path', '') == path and method in r.methods)


def plan_payload(activity_id, machine_id, asset, spec):
    activity = ACTIVITIES[spec[0]]
    data = dict(activity_id=activity_id or 1, scope='SPECIFIC', machine_id=machine_id or 1)
    if activity['frequency']['unit'] == 'HORAS':
        mode, base = spec[1]
        data.update(first_due=date.today().isoformat(), hour_mode=mode, hour_base=str(base))
        if mode == 'EXISTENTE':
            data['hour_history'] = [dict(machine_id=machine_id or 1, service_hours=str(base),
                                         service_date=SERVICE_2032.isoformat(), notes=S2032)]
    else:
        data['first_due'] = spec[1]
    if asset == PROVISIONAL and spec[0].startswith('DX22'):
        data['route'] = 'Plan DX22 provisional'
    return data


def main_run():
    con = main.obtener_conexion()
    cur = con.cursor()
    towers = {(r[0], r[1]): r[2] for r in cur.execute(
        'SELECT p.Name,t.Name,t.TowerId FROM dbo.Towers t JOIN dbo.Plants p ON p.PlantId=t.PlantId').fetchall()}
    types = {r[0]: r[1] for r in cur.execute('SELECT Name,ElementTypeId FROM dbo.MachineElementTypes').fetchall()}
    existing_machines = {r[0]: r[1] for r in cur.execute('SELECT AssetCode,MachineId FROM dbo.Machines').fetchall()}
    existing_acts = {json.loads(r[1])['name']: r[0] for r in cur.execute('SELECT ActivityId,Data FROM dbo.PreventiveActivities').fetchall()}
    con.close()

    # 1) Validación completa con los modelos de la aplicación (sin escribir).
    for spec in MACHINES:
        assert (spec['plant'], spec['tower']) in towers, f"No existe {spec['plant']} / {spec['tower']}"
        main.MachineWrite(**spec['machine'], tower_id=towers[(spec['plant'], spec['tower'])])
        for name, code, maker, model, serial, notes in spec['elements']:
            main.MachineElementWrite(machine_id=1, element_type_id=types['ELEMENTO_ESPECIFICO'], name=name,
                                     element_code=f"{spec['machine']['asset_code']}-{code}", manufacturer=maker, model=model,
                                     serial_number=serial, notes=notes, criticality='ALTA')
    for asset, items in FILTERS.items():
        for code, kind in items:
            main.SparePartWrite(**filter_part(asset, code, kind))
            main.MachineSparePartWrite(element_id=1, spare_part_id=1, position=FILTER_TYPES[kind][1], is_critical=True)
    con = main.obtener_conexion()
    codes = [code for items in FILTERS.values() for code, _ in items]
    taken = {r[0]: r[1] for r in con.cursor().execute(
        f"SELECT InternalCode,Description FROM dbo.SpareParts WHERE InternalCode IN ({','.join('?' * len(codes))})", *codes).fetchall()}
    category = con.cursor().execute('SELECT Name FROM dbo.SparePartCategories WHERE CategoryId=?', FILTER_CATEGORY).fetchone()
    con.close()
    assert category and category[0] == 'FILTROS', 'La categoría FILTROS no tiene el id esperado'
    foreign = {c: d for c, d in taken.items() if 'GENERADOR' not in d.upper()}
    assert not foreign, f'Códigos de filtro ya usados por otros repuestos: {foreign}'
    print(f'Filtros: {len(codes)} ({codes[0]} a {codes[-1]}); ya existentes: {sorted(taken) or "ninguno"}')
    for data in ACTIVITIES.values():
        ActivityWrite(**data)
    for asset, specs in PLANS.items():
        for spec in specs:
            PlanWrite(**plan_payload(None, None, asset, spec))
    for asset, hours in READINGS.items():
        HourReading(machine_id=1, hours=hours, observed_at=READING_AT)
    n_plans = sum(len(v) for v in PLANS.values())
    print(f'Validación OK: {len(MACHINES)} máquinas, {sum(len(m["elements"]) for m in MACHINES)} elementos, '
          f'{len(ACTIVITIES)} actividades, {n_plans} planes, {len(READINGS)} lecturas de horómetro.')
    print('Ya existen máquinas:', [a for a in PLANS if a in existing_machines] or 'ninguna')
    print('Ya existen actividades:', [d['name'] for d in ACTIVITIES.values() if d['name'] in existing_acts] or 'ninguna')
    if not APPLY:
        print('Modo revisión: no se escribió nada. Ejecuta con --apply para cargar.')
        return

    # 2) Carga mediante las funciones de la API.
    machine_ids = {}
    for spec in MACHINES:
        code = spec['machine']['asset_code']
        if code not in existing_machines:
            endpoint('/maquinas')(main.MachineWrite(**spec['machine'], tower_id=towers[(spec['plant'], spec['tower'])]), usuario_id=ADMIN_ID)
            print('Máquina creada', code)
        con = main.obtener_conexion()
        machine_ids[code] = con.cursor().execute('SELECT MachineId FROM dbo.Machines WHERE AssetCode=?', code).fetchone()[0]
        current = {r[0] for r in con.cursor().execute('SELECT ElementCode FROM dbo.MachineElements WHERE MachineId=?', machine_ids[code]).fetchall()}
        con.close()
        for name, ecode, maker, model, serial, notes in spec['elements']:
            element_code = f'{code}-{ecode}'
            if element_code in current:
                continue
            endpoint('/elementos-maquinas')(main.MachineElementWrite(
                machine_id=machine_ids[code], element_type_id=types['ELEMENTO_ESPECIFICO'], name=name, element_code=element_code,
                manufacturer=maker, model=model, serial_number=serial, notes=notes, criticality='ALTA'), usuario_id=ADMIN_ID)
        print('  elementos OK', code)

    for asset, items in FILTERS.items():
        con = main.obtener_conexion()
        cur = con.cursor()
        motor = cur.execute('SELECT ElementId FROM dbo.MachineElements WHERE MachineId=? AND ElementCode=?',
                            machine_ids[asset], f'{asset}-MOTOR').fetchone()[0]
        existing_parts = {r[0]: r[1] for r in cur.execute('SELECT InternalCode,SparePartId FROM dbo.SpareParts').fetchall()}
        assigned = {r[0] for r in cur.execute('SELECT SparePartId FROM dbo.MachineSpareParts WHERE MachineId=? AND Active=1',
                                              machine_ids[asset]).fetchall()}
        con.close()
        for code, kind in items:
            part_id = existing_parts.get(code)
            if part_id is None:
                part_id = endpoint('/repuestos')(main.SparePartWrite(**filter_part(asset, code, kind)), usuario_id=ADMIN_ID).spare_part_id
            if part_id not in assigned:
                endpoint('/maquinas/{machine_id}/repuestos')(machine_ids[asset], main.MachineSparePartWrite(
                    element_id=motor, spare_part_id=part_id, position=FILTER_TYPES[kind][1], quantity_required=Decimal('1'),
                    is_critical=True, notes='Cantidad por servicio por actualizar.'), usuario_id=ADMIN_ID)
        print('  filtros OK', asset)
    if ONLY_MACHINES:
        print('Máquinas y componentes cargados. Planes, actividades y horómetros quedan pendientes del historial.')
        return

    activity_ids = {}
    for key, data in ACTIVITIES.items():
        if data['name'] in existing_acts:
            activity_ids[key] = existing_acts[data['name']]
            continue
        activity_ids[key] = endpoint('/preventivos/actividades')(ActivityWrite(**data), usuario_id=ADMIN_ID)['id']
        print('Actividad creada', activity_ids[key], data['name'])

    for asset, hours in READINGS.items():
        endpoint('/preventivos/horometros')(HourReading(machine_id=machine_ids[asset], hours=hours, observed_at=READING_AT), usuario_id=ADMIN_ID)
    print('Lecturas de horómetro OK')

    for asset, specs in PLANS.items():
        for spec in specs:
            payload = plan_payload(activity_ids[spec[0]], machine_ids[asset], asset, spec)
            try:
                result = endpoint('/preventivos/planes')(PlanWrite(**payload), usuario_id=ADMIN_ID)
                print(f'Plan {result["id"]} · {asset} · {ACTIVITIES[spec[0]]["name"]}')
            except HTTPException as error:
                if error.status_code != 409:
                    raise
                print(f'Plan ya existente · {asset} · {ACTIVITIES[spec[0]]["name"]}')
    print('Carga terminada.')


if __name__ == '__main__':
    main_run()
