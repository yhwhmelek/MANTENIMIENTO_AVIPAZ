import unittest
from unittest.mock import MagicMock

from supplier_codes import is_auto_code, next_supplier_code, reserve_supplier_code


class SupplierCodeTests(unittest.TestCase):
    def test_first_code(self):
        self.assertEqual(next_supplier_code([]), 'PROV-001')

    def test_next_in_sequence(self):
        self.assertEqual(next_supplier_code(['PROV-001', 'PROV-002', 'PROV-003']), 'PROV-004')

    def test_fills_first_gap_ignoring_other_formats(self):
        self.assertEqual(next_supplier_code(['PROV-001', 'prov-003', 'ABC-002', None, ' PROV-004 ', 'PROV-2A']), 'PROV-002')

    def test_more_than_three_digits(self):
        self.assertEqual(next_supplier_code([f'PROV-{n:03d}' for n in range(1, 1000)]), 'PROV-1000')

    def test_is_auto_code(self):
        self.assertTrue(is_auto_code(' prov-007 '))
        self.assertFalse(is_auto_code('ABC-1'))
        self.assertFalse(is_auto_code(None))

    def test_reserve_reads_with_lock(self):
        cursor = MagicMock()
        cursor.execute.return_value.fetchall.return_value = [('PROV-001',), ('PROV-003',)]
        self.assertEqual(reserve_supplier_code(cursor), 'PROV-002')
        self.assertIn('UPDLOCK', cursor.execute.call_args[0][0])


if __name__ == '__main__':
    unittest.main()
