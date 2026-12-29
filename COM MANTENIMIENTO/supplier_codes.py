"""Codigo automatico de proveedores con formato PROV-005."""
import re

PREFIX = 'PROV-'
_PATTERN = re.compile(r'^PROV-(\d+)$', re.IGNORECASE)


def is_auto_code(code) -> bool:
    return bool(code and _PATTERN.match(code.strip()))


def next_supplier_code(existing_codes) -> str:
    """Devuelve el primer numero PROV libre (rellena huecos) o el siguiente.

    Los codigos con otro formato se ignoran.
    """
    used = {int(match.group(1)) for code in existing_codes if code and (match := _PATTERN.match(code.strip()))}
    number = 1
    while number in used:
        number += 1
    return f'{PREFIX}{number:03d}'


def reserve_supplier_code(cursor) -> str:
    """Calcula el codigo libre bloqueando la lectura hasta el commit."""
    rows = cursor.execute(
        "SELECT SupplierCode FROM dbo.Suppliers WITH (UPDLOCK, HOLDLOCK) WHERE SupplierCode LIKE 'PROV-%'"
    ).fetchall()
    return next_supplier_code(row[0] for row in rows)
