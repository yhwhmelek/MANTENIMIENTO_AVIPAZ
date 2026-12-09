"""Ajusta los planes de generadores con las fechas de primer mantenimiento (09/12/2026).

- T5GEN2 y T5GEN3: el servicio del 02/12/2026 fue el inicial de 50 h; los intervalos
  por horas se cuentan desde la hora 0 del horómetro (modo NUEVA, sin historial).
- T5GEN1: primer mantenimiento 15/10/2026 -> servicio anual DX22 el 15/10/2027.
- T1GEN1 (Caterpillar): primer mantenimiento 04/11/2024 (primer lunes de noviembre,
  fecha aproximada). Semestral y anual quedan vencidos; 3 años el 01/11/2027.
- Registra los cuatro primeros mantenimientos como intervenciones PREVENTIVO.

Uso: python imports/ajustar_generadores_historial.py [--apply]
"""
import json
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main  # noqa: E402
from parts_history import InterventionWrite  # noqa: E402
from preventive_maintenance import PlanWrite  # noqa: E402

ADMIN_ID = 1
APPLY = '--apply' in sys.argv

# Plan -> (máquina esperada, actividad esperada)
HOUR_RESET = {30: ('T5GEN2', 'Generador K38 · Servicio 250 h'),
              38: ('T5GEN3', 'Generador DX22 · Inspección de filtro de aire 250 h'),
              39: ('T5GEN3', 'Generador DX22 · Servicio 500 h')}
CALENDAR_REBASE = {18: ('T5GEN1', 'Generador DX22 · Servicio anual por calendario', '2027-10-15'),
                   46: ('T1GEN1', 'Generador C15 · Revisión semestral', '2025-05-05'),
                   47: ('T1GEN1', 'Generador C15 · Inspección anual', '2025-11-03'),
                   48: ('T1GEN1', 'Generador C15 · Servicio de 3 años', '2027-11-01')}
INTERVENTIONS = [
    ('T5GEN1', '2026-10-15', 'Primer mantenimiento preventivo del grupo electrógeno (servicio inicial).'),
    ('T5GEN2', '2026-12-02', 'Primer mantenimiento: servicio inicial de 50 h a 126 h de horómetro. ENERGYPOWER, requisición #2032, factura 001001-000063453.'),
    ('T5GEN3', '2026-12-02', 'Primer mantenimiento: servicio inicial de 50 h a 117 h de horómetro. ENERGYPOWER, requisición #2032.'),
    ('T1GEN1', '2024-11-04', 'Primer mantenimiento preventivo (fecha aproximada: noviembre de 2024, registrada como primer lunes del mes).'),
]


def endpoint(path, method):
    return next(r.endpoint for r in main.app.routes if getattr(r, 'path', '') == path and method in r.methods)


def run():
    con = main.obtener_conexion()
    cur = con.cursor()
    plans = {}
    for plan_id in list(HOUR_RESET) + list(CALENDAR_REBASE):
        row = cur.execute('''SELECT m.AssetCode,a.Data,p.Data,p.Revision,m.MachineId,
            (SELECT COUNT(*) FROM dbo.PreventiveOccurrences o WHERE o.PlanId=p.PlanId),
            (SELECT COUNT(*) FROM dbo.PreventiveHourOccurrences o WHERE o.PlanId=p.PlanId)
            FROM dbo.PreventivePlans p JOIN dbo.Machines m ON m.MachineId=p.MachineId
            JOIN dbo.PreventiveActivities a ON a.ActivityId=p.ActivityId WHERE p.PlanId=?''', plan_id).fetchone()
        expected = (HOUR_RESET.get(plan_id) or CALENDAR_REBASE[plan_id])[:2]
        assert row and (row[0], json.loads(row[1])['name']) == expected, f'El plan {plan_id} no corresponde a {expected}'
        assert row[5] + row[6] == 0, f'El plan {plan_id} ya tiene órdenes publicadas'
        plans[plan_id] = dict(data=json.loads(row[2]), revision=row[3])
    machines = {r[0]: r[1] for r in cur.execute(
        "SELECT AssetCode,MachineId FROM dbo.Machines WHERE AssetCode IN ('T5GEN1','T5GEN2','T5GEN3','T1GEN1')").fetchall()}
    motors = {r[0]: r[1] for r in cur.execute(
        "SELECT ElementCode,ElementId FROM dbo.MachineElements WHERE ElementCode LIKE 'T%GEN%-MOTOR'").fetchall()}
    done = {(r[0], r[1].isoformat()) for r in cur.execute(
        "SELECT MachineId,PerformedOn FROM dbo.MaintenanceEvents WHERE MaintenanceType='PREVENTIVO'").fetchall()}
    con.close()

    updates = {pid: PlanWrite(**{**p['data'], 'hour_mode': 'NUEVA', 'hour_base': '0', 'hour_history': [], 'revision': p['revision']})
               for pid, p in plans.items() if pid in HOUR_RESET}
    rebased = {pid: PlanWrite(**{**plans[pid]['data'], 'first_due': due}) for pid, (_, _, due) in CALENDAR_REBASE.items()}
    events = [InterventionWrite(machine_id=machines[a], element_id=motors[f'{a}-MOTOR'], performed_on=d,
                                maintenance_type='PREVENTIVO', description=text) for a, d, text in INTERVENTIONS]
    print(f'Validación OK: {len(updates)} planes por horas a modo NUEVA, {len(rebased)} planes de calendario con nueva fecha, '
          f'{len(events)} intervenciones.')
    if not APPLY:
        print('Modo revisión: no se escribió nada.')
        return

    for pid, data in updates.items():
        endpoint('/preventivos/planes/{plan_id}', 'PUT')(pid, data, usuario_id=ADMIN_ID)
        print(f'Plan {pid} {HOUR_RESET[pid][0]}: horas desde 0 (servicio inicial 50 h ya realizado)')
    for pid, data in rebased.items():
        endpoint('/preventivos/planes/{plan_id}', 'DELETE')(pid, usuario_id=ADMIN_ID)
        new_id = endpoint('/preventivos/planes', 'POST')(data, usuario_id=ADMIN_ID)['id']
        print(f'Plan {pid} -> {new_id} {CALENDAR_REBASE[pid][0]} · {CALENDAR_REBASE[pid][1]}: base {data.first_due}')
    for event in events:
        if (event.machine_id, event.performed_on.isoformat()) in done:
            continue
        endpoint('/intervenciones', 'POST')(event, usuario_id=ADMIN_ID)
        print(f'Intervención registrada: máquina {event.machine_id} · {event.performed_on}')
    print('Ajuste terminado.')


if __name__ == '__main__':
    run()
