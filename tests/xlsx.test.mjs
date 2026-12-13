// Builds a workbook with the same writer the site uses and checks it with a real reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fflate = require('fflate');
const { buildXlsx } = require('../src/xlsx.js');

test('xlsx opens in openpyxl with Thai text, numbers, three sheets', () => {
  const bytes = buildXlsx([
    { name: 'รายการรับ–จ่าย', rows: [['วันที่', 'รหัสตะกร้า', 'จำนวน', 'หมายเหตุ'], ['2026-12-13', 'B-01', 5, 'ใช้หน้างาน <เช้า> & "ด่วน"'], ['2026-12-13', 'B-02', -3, null]] },
    { name: 'ใบจอง', rows: [['เลขใบจอง', 'สถานะ'], ['BK-20261213-001', 'อนุมัติ']] },
    { name: 'สต็อค/คงเหลือ', rows: [['รหัส'], ['B-01']] },
  ], fflate);
  writeFileSync('/tmp/t.xlsx', bytes);
  const out = execFileSync('python3', ['-c', `
import openpyxl, json
wb = openpyxl.load_workbook('/tmp/t.xlsx')
print(json.dumps({'names': wb.sheetnames, 'rows': [[c for c in r] for r in wb.worksheets[0].iter_rows(values_only=True)],
  'filter': wb.worksheets[0].auto_filter.ref, 'freeze': wb.worksheets[0].freeze_panes, 'bold': wb.worksheets[0]['A1'].font.b}, ensure_ascii=False))
`]).toString();
  const r = JSON.parse(out);
  assert.deepEqual(r.names, ['รายการรับ–จ่าย', 'ใบจอง', 'สต็อค คงเหลือ']);
  assert.deepEqual(r.rows[1], ['2026-12-13', 'B-01', 5, 'ใช้หน้างาน <เช้า> & "ด่วน"']);
  assert.deepEqual(r.rows[2], ['2026-12-13', 'B-02', -3, null]);
  assert.equal(r.filter, 'A1:D3');
  assert.equal(r.freeze, 'A2');
  assert.equal(r.bold, true);
});
