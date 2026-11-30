const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const sourceUrl = 'https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy_copy.zip';
const sourceChecksumSha256 = 'bb6a3d75aba6c3f05bb132fd16c988b688fdb0721600f15af6334add67403fc4';
const worksheet = 'Sheet 8 (DO 045-19) ';
const effectiveDate = '2019-08-02';
const effectiveDateSerial = 43679;
const city = 'City of San Fernando, La Union';
const firstCityRow = 17149;
const lastCityRow = 19237;
const explicitlyDeletedRow = 17252;

const [workbookPath, outputPath, readerPath] = process.argv.slice(2);
if (!workbookPath || !outputPath || !readerPath) {
  throw new Error('Usage: node scripts/extract-bir-rdo3-do-045-2019.cjs <workbook.xls> <output.json> <xlsx.full.min.js>');
}

const contents = readFileSync(workbookPath);
if (createHash('sha256').update(contents).digest('hex') !== sourceChecksumSha256) {
  throw new Error('This extractor is for the inspected BIR workbook. Compare the changed file to the official source before extracting it.');
}

const xlsx = require(resolve(readerPath));
const workbook = xlsx.read(contents);
if (workbook.Sheets.NOTICE?.C10?.v !== effectiveDateSerial || workbook.Sheets.NOTICE.E10.v !== 'San Fernando City') {
  throw new Error('The official schedule effectivity or city entry differs from the inspected NOTICE sheet.');
}

const source = workbook.Sheets[worksheet];
const cell = (column, row) => source[`${column}${row}`]?.v ?? '';
const rateRows = [];
const candidateGroups = new Map();
const barangayRows = [];
const blankFinalRates = [];
let barangay = '';
let effectiveStreet = '';
let effectiveVicinity = '';

for (let row = firstCityRow; row <= lastCityRow; row++) {
  const street = cell('A', row);
  const vicinity = cell('B', row);
  const classCode = cell('C', row);
  const rate = cell('H', row);

  if (street === 'Province') {
    if (vicinity !== ': LA UNION' || cell('A', row + 1) !== 'City/Municipality'
        || cell('B', row + 1) !== ': SAN FERNANDO CITY' || cell('H', row + 2) !== '045-19') {
      throw new Error(`Unexpected municipality or order at source row ${row}.`);
    }
    barangay = '';
    effectiveStreet = '';
    effectiveVicinity = '';
    continue;
  }

  if (/^BARANGAY\s*:/i.test(street)) {
    if (rate !== effectiveDateSerial || cell('H', row + 1) !== '3RD REV\nZV/SQ.M.') {
      throw new Error(`Unexpected row effectivity or unit at source row ${row}.`);
    }
    barangay = street.replace(/^BARANGAY\s*:\s*/i, '');
    barangayRows.push(row);
    continue;
  }

  if (classCode === 'CLASSIFICATION' || !/^\**(?:[A-Z][A-Z0-9]*)$/.test(String(classCode))) continue;
  if (!barangay) throw new Error(`Missing barangay heading for source row ${row}.`);

  // Column A and B groups continue down through blank cells. A new street starts a new vicinity group.
  // A literal backtick in A19095 is retained in the source fields without assuming it means ditto.
  if (street) {
    effectiveStreet = street === '`' ? '' : street;
    effectiveVicinity = '';
  }
  if (vicinity) effectiveVicinity = vicinity;

  if (rate === '') {
    blankFinalRates.push(row);
    continue;
  }
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Unexpected final-rate cell H${row}.`);
  }
  // The Barangay IV legend explicitly identifies the single asterisk as deleted (A17260).
  if (row === explicitlyDeletedRow) continue;

  const record = {
    city, barangay, street, vicinity, classCode, rate, unit: 'SQ.M.', unitCode: 'm2',
    worksheet, row, coverageType: 'possible_only', effectiveStreet, effectiveVicinity,
  };
  if (barangay === 'BARANGAY III  POBLACION') record.matchBarangay = 'Barangay III';
  if (classCode.startsWith('**')) record.matchClassCode = classCode.slice(2);
  if (row === 18005) {
    record.reviewNote = 'Column H has a final rate. The single asterisk in this class code has no corresponding footnote in its barangay section. Confirm with BIR.';
  }
  if (row === 19095) {
    record.reviewNote = 'The street cell contains a backtick. Confirm the street and segment with BIR.';
  }
  const context = [barangay, effectiveStreet, effectiveVicinity, record.matchClassCode ?? classCode];
  const key = context.map(value => value.trim().replace(/^\*\*/, '').replace(/\s+/g, ' ').toUpperCase()).join('\u001f');
  const group = candidateGroups.get(key) ?? [];
  group.push(record);
  candidateGroups.set(key, group);
  rateRows.push(record);
}

for (const group of candidateGroups.values()) {
  if (group.length < 2) continue;
  for (const record of group) {
    const rows = group.filter(other => other !== record).map(other => other.row).join(', ');
    record.reviewNote = `Similar schedule coverage and class at worksheet row${rows.includes(',') ? 's' : ''} ${rows}. Confirm the applicable row with BIR.`;
  }
}

if (barangayRows.length !== 59 || rateRows.length !== 1542 || blankFinalRates.length !== 9) {
  throw new Error('The extracted barangay and rate counts differ from the inspected workbook.');
}

const sourcePackage = {
  kind: 'bir',
  issuer: 'Department of Finance / Bureau of Internal Revenue, RDO No. 3',
  document: 'Department Order No. 045-2019',
  version: 'San Fernando City, La Union, 3rd Revision',
  effectiveDate,
  sourceUrl,
  sourceChecksumSha256,
  sourceNotes: 'NOTICE!C10 gives 2 August 2019. Sheet 8 rows 17149–19237 cover San Fernando City, La Union. Final rates are in column H. Workbook implementation guidelines start at row 19239. City verification is required for exact parcel coverage.',
  rows: rateRows,
};

writeFileSync(outputPath, `${JSON.stringify(sourcePackage, null, 2)}\n`);
console.log(`Extracted ${rateRows.length} candidate rows across ${barangayRows.length} barangays.`);
