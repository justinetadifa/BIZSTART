<?php
declare(strict_types=1);

namespace App\Support;

use DateInterval;
use DateTimeImmutable;
use RuntimeException;
use ZipArchive;

/**
 * Downloads, validates, and extracts the official BIR RDO No. 3
 * City of San Fernando, La Union DO 045-2019 (3rd Revision) zonal valuation schedule.
 */
final class BirRdo3ScheduleImporter
{
    public const REQUESTED_URL = 'https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy.zip';
    public const CANONICAL_URL = 'https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy_copy.zip';
    public const PACKAGED_JSON = __DIR__ . '/../../data/official-sources/bir-rdo3-do-045-2019-san-fernando-la-union.json';

    private const EXPECTED_ORDER = '045-19';
    private const EXPECTED_EFFECTIVE_DATE = '2019-08-02';
    private const EXPECTED_EFFECTIVE_SERIAL = 43679;
    private const CITY_NAME = 'City of San Fernando, La Union';
    private const EXPLICITLY_DELETED_ROW = 17252;

    /**
     * Downloads the official BIR ZIP archive, extracts the .xls workbook,
     * validates the revision and city section, and returns a validated package array.
     *
     * @param list<string>|null $candidateUrls
     * @return array{package: array<string, mixed>, downloadedUrl: string, zipSha256: string, workbookSha256: string, barangayCount: int, rowCount: int}
     */
    public static function fetchAndExtract(?array $candidateUrls = null, int $timeoutSeconds = 45): array
    {
        $urls = $candidateUrls ?? [self::REQUESTED_URL, self::CANONICAL_URL];
        $urls = array_values(array_unique(array_filter(array_map('trim', $urls))));
        if ($urls === []) {
            throw new RuntimeException('No official BIR source URL is configured.');
        }

        $errors = [];
        $zipBinary = null;
        $downloadedUrl = '';
        foreach ($urls as $url) {
            if (filter_var($url, FILTER_VALIDATE_URL) === false || strtolower((string) parse_url($url, PHP_URL_SCHEME)) !== 'https') {
                $errors[] = "{$url}: must be a valid HTTPS URL";
                continue;
            }
            try {
                $zipBinary = self::downloadBytes($url, $timeoutSeconds);
                $downloadedUrl = $url;
                break;
            } catch (RuntimeException $exception) {
                $errors[] = "{$url}: {$exception->getMessage()}";
            }
        }

        if ($zipBinary === null) {
            throw new RuntimeException('Could not download the official BIR workbook ZIP. ' . implode(' | ', $errors));
        }

        $result = self::extractFromZipBinary($zipBinary, $downloadedUrl);
        $result['downloadedUrl'] = $downloadedUrl;
        return $result;
    }

    /**
     * Extracts and validates the San Fernando City DO 045-2019 records from a ZIP binary buffer.
     *
     * @return array{package: array<string, mixed>, downloadedUrl: string, zipSha256: string, workbookSha256: string, barangayCount: int, rowCount: int}
     */
    public static function extractFromZipBinary(string $zipBinary, string $sourceUrl = self::CANONICAL_URL): array
    {
        if (!class_exists(ZipArchive::class)) {
            throw new RuntimeException('PHP ZipArchive extension is required to extract the official BIR workbook.');
        }
        $zipSha256 = hash('sha256', $zipBinary);
        $tempZip = tempnam(sys_get_temp_dir(), 'locus_bir_');
        if ($tempZip === false) {
            throw new RuntimeException('Could not allocate temporary storage for the BIR ZIP archive.');
        }

        try {
            if (file_put_contents($tempZip, $zipBinary) === false) {
                throw new RuntimeException('Could not write the downloaded BIR ZIP archive to temporary storage.');
            }
            $zip = new ZipArchive();
            if ($zip->open($tempZip) !== true) {
                throw new RuntimeException('The downloaded BIR file is not a valid ZIP archive.');
            }
            try {
                $xlsBinary = null;
                $xlsFilename = '';
                for ($i = 0; $i < $zip->numFiles; $i++) {
                    $name = (string) $zip->getNameIndex($i);
                    if (preg_match('/\.xls$/i', $name) === 1 && !str_starts_with(basename($name), '._')) {
                        $contents = $zip->getFromIndex($i);
                        if (is_string($contents) && strlen($contents) > 512) {
                            $xlsBinary = $contents;
                            $xlsFilename = $name;
                            break;
                        }
                    }
                }
            } finally {
                $zip->close();
            }
            if ($xlsBinary === null) {
                throw new RuntimeException('No .xls workbook was found inside the official BIR ZIP archive.');
            }

            return self::extractFromXlsBinary($xlsBinary, $sourceUrl, $zipSha256, $xlsFilename);
        } finally {
            @unlink($tempZip);
        }
    }

    /**
     * Validates and extracts San Fernando City DO 045-2019 records from an .xls binary buffer.
     *
     * @return array{package: array<string, mixed>, downloadedUrl: string, zipSha256: string, workbookSha256: string, barangayCount: int, rowCount: int}
     */
    public static function extractFromXlsBinary(
        string $xlsBinary,
        string $sourceUrl = self::CANONICAL_URL,
        string $zipSha256 = '',
        string $xlsFilename = 'RDO No. 3 - San Fernando City, La Union.xls'
    ): array {
        $workbookSha256 = hash('sha256', $xlsBinary);
        $reader = BirXlsReader::fromBinary($xlsBinary);
        $sheetNames = $reader->sheetNames();

        // 1. Verify NOTICE sheet matches San Fernando City + DO 045-2019 effectivity.
        $noticeName = null;
        foreach ($sheetNames as $name) {
            if (strtoupper(trim($name)) === 'NOTICE') {
                $noticeName = $name;
                break;
            }
        }
        if ($noticeName === null) {
            throw new RuntimeException('The BIR workbook is missing the NOTICE sheet required to verify effectivity.');
        }
        $notice = $reader->readSheet($noticeName);
        $noticeOrder = strtoupper(trim((string) ($notice[10]['A'] ?? '')));
        $noticeRevision = strtolower(trim((string) ($notice[10]['B'] ?? '')));
        $noticeSerial = $notice[10]['C'] ?? null;
        $noticeCity = trim((string) ($notice[10]['E'] ?? ''));
        $noticeSheetRef = trim((string) ($notice[10]['F'] ?? ''));
        if ($noticeOrder !== self::EXPECTED_ORDER
            || $noticeRevision !== '3rd'
            || !is_numeric($noticeSerial) || (int) $noticeSerial !== self::EXPECTED_EFFECTIVE_SERIAL
            || strcasecmp($noticeCity, 'San Fernando City') !== 0
            || !str_contains(strtoupper($noticeSheetRef), '045-19')) {
            throw new RuntimeException(sprintf(
                'Workbook NOTICE revision mismatch: expected DO %s (3rd rev) for San Fernando City effective %s (serial %d), got DO "%s" rev "%s" city "%s" serial "%s".',
                self::EXPECTED_ORDER,
                self::EXPECTED_EFFECTIVE_DATE,
                self::EXPECTED_EFFECTIVE_SERIAL,
                $noticeOrder,
                $noticeRevision,
                $noticeCity,
                (string) $noticeSerial
            ));
        }
        $effectiveDate = self::excelSerialToIsoDate((int) $noticeSerial);
        if ($effectiveDate !== self::EXPECTED_EFFECTIVE_DATE) {
            throw new RuntimeException("Unexpected computed effective date '{$effectiveDate}'.");
        }

        // 2. Locate the DO 045-19 revision sheet dynamically (excludes historical revisions).
        $worksheetName = null;
        foreach ($sheetNames as $name) {
            if (preg_match('/DO\s*0?45-19/i', $name) === 1) {
                $worksheetName = $name;
                break;
            }
        }
        if ($worksheetName === null) {
            throw new RuntimeException('Workbook does not contain the DO 045-19 worksheet.');
        }

        $sheet = $reader->readSheet($worksheetName);
        if ($sheet === []) {
            throw new RuntimeException("Worksheet '{$worksheetName}' contains no readable rows.");
        }
        $maxRow = max(array_keys($sheet));

        $cell = static function (int $row, string $col) use ($sheet): string|int|float {
            return $sheet[$row][$col] ?? '';
        };

        $rateRows = [];
        $candidateGroups = [];
        $barangaysSeen = [];
        $blankFinalRates = [];
        $inSanFernandoSection = false;
        $foundSanFernandoSection = false;
        $firstCityRow = null;
        $lastCityRow = null;
        $barangay = '';
        $effectiveStreet = '';
        $effectiveVicinity = '';

        for ($row = 1; $row <= $maxRow; $row++) {
            $streetVal = $cell($row, 'A');
            $vicinityVal = $cell($row, 'B');
            $classVal = $cell($row, 'C');
            $rateVal = $cell($row, 'H');

            $street = is_string($streetVal) ? $streetVal : (string) $streetVal;
            $vicinity = is_string($vicinityVal) ? $vicinityVal : (string) $vicinityVal;
            $classCode = is_string($classVal) ? $classVal : (string) $classVal;

            // Detect Province / City/Municipality / DO header block.
            if (trim($street) === 'Province') {
                $province = strtoupper(trim(ltrim($vicinity, ': ')));
                $nextLabel = trim((string) $cell($row + 1, 'A'));
                $cityHeader = strtoupper(trim(ltrim((string) $cell($row + 1, 'B'), ': ')));
                $orderHeader = strtoupper(trim((string) $cell($row + 2, 'H')));

                if ($nextLabel === 'City/Municipality' && $province === 'LA UNION' && $cityHeader === 'SAN FERNANDO CITY') {
                    if ($orderHeader !== self::EXPECTED_ORDER) {
                        throw new RuntimeException("Unexpected Department Order '{$orderHeader}' in San Fernando City block at row {$row}.");
                    }
                    $inSanFernandoSection = true;
                    $foundSanFernandoSection = true;
                    $firstCityRow ??= $row;
                    $barangay = '';
                    $effectiveStreet = '';
                    $effectiveVicinity = '';
                } else {
                    // Explicitly exclude neighboring municipalities.
                    $inSanFernandoSection = false;
                    $barangay = '';
                    $effectiveStreet = '';
                    $effectiveVicinity = '';
                }
                continue;
            }

            if (!$inSanFernandoSection) {
                continue;
            }

            // Implementation guidelines begin after the last barangay section.
            if (preg_match('/^(?:CERTAIN\s+GUIDELINES|GENERAL\s+PROVISIONS|GUIDELINES\s+IN\s+THE\s+IMPLEMENTATION)/i', trim($street)) === 1) {
                $inSanFernandoSection = false;
                break;
            }

            if (preg_match('/^BARANGAY\s*:\s*(.+)$/i', $street, $match) === 1) {
                $unitHeader = strtoupper(preg_replace('/\s+/', ' ', trim((string) $cell($row + 1, 'H'))) ?? '');
                if (!is_numeric($rateVal) || (int) $rateVal !== self::EXPECTED_EFFECTIVE_SERIAL
                    || !str_contains($unitHeader, '3RD REV') || !str_contains($unitHeader, 'ZV/SQ.M')) {
                    throw new RuntimeException("Unexpected effectivity or 3rd Revision unit header at source row {$row}.");
                }
                $barangay = $match[1];
                $barangaysSeen[$barangay] = true;
                $effectiveStreet = '';
                $effectiveVicinity = '';
                continue;
            }

            $trimmedClass = trim($classCode);
            if ($trimmedClass === '' || $trimmedClass === 'CLASSIFICATION'
                || preg_match('/^\*{0,2}[A-Z][A-Z0-9]*$/', $trimmedClass) !== 1) {
                continue;
            }
            if ($barangay === '') {
                throw new RuntimeException("Missing barangay heading before source row {$row}.");
            }

            if ($street !== '') {
                $effectiveStreet = $street === '`' ? '' : $street;
                $effectiveVicinity = '';
            }
            if ($vicinity !== '') {
                $effectiveVicinity = $vicinity;
            }

            if ($rateVal === '' || $rateVal === null) {
                $blankFinalRates[] = $row;
                continue;
            }
            if ((!is_int($rateVal) && !is_float($rateVal)) || !is_finite((float) $rateVal) || (float) $rateVal <= 0) {
                throw new RuntimeException("Unexpected final-rate value at cell H{$row}.");
            }

            // Exclude Barangay IV row 17252 explicitly marked deleted by footnote at row 17260.
            if ($row === self::EXPLICITLY_DELETED_ROW) {
                continue;
            }

            $lastCityRow = $row;
            $record = [
                'city' => self::CITY_NAME,
                'barangay' => $barangay,
                'street' => $street,
                'vicinity' => $vicinity,
                'classCode' => $classCode,
                'rate' => $rateVal,
                'unit' => 'SQ.M.',
                'unitCode' => 'm2',
                'worksheet' => $worksheetName,
                'row' => $row,
                'coverageType' => 'possible_only',
                'effectiveStreet' => $effectiveStreet,
                'effectiveVicinity' => $effectiveVicinity,
            ];
            if ($barangay === 'BARANGAY III  POBLACION') {
                $record['matchBarangay'] = 'Barangay III';
            }
            if (str_starts_with($classCode, '**')) {
                $record['matchClassCode'] = substr($classCode, 2);
            }
            if ($row === 18005) {
                $record['reviewNote'] = 'Column H has a final rate. The single asterisk in this class code has no corresponding footnote in its barangay section. Confirm with BIR.';
            }
            if ($row === 19095) {
                $record['reviewNote'] = 'The street cell contains a backtick. Confirm the street and segment with BIR.';
            }

            $groupKeyParts = [$barangay, $effectiveStreet, $effectiveVicinity, $record['matchClassCode'] ?? $classCode];
            $groupKey = implode("\x1F", array_map(
                static fn (string $v): string => strtoupper(preg_replace('/\s+/', ' ', ltrim(trim($v), '*')) ?? ''),
                $groupKeyParts
            ));
            $idx = count($rateRows);
            $rateRows[] = $record;
            $candidateGroups[$groupKey][] = $idx;
        }

        if (!$foundSanFernandoSection || $rateRows === [] || count($barangaysSeen) < 59) {
            throw new RuntimeException(sprintf(
                'San Fernando City DO 045-2019 section validation failed (barangays: %d, rows: %d).',
                count($barangaysSeen),
                count($rateRows)
            ));
        }

        foreach ($candidateGroups as $indices) {
            if (count($indices) < 2) {
                continue;
            }
            foreach ($indices as $idx) {
                $otherRows = [];
                foreach ($indices as $otherIdx) {
                    if ($otherIdx !== $idx) {
                        $otherRows[] = (string) $rateRows[$otherIdx]['row'];
                    }
                }
                $joined = implode(', ', $otherRows);
                $plural = count($otherRows) > 1 ? 's' : '';
                $rateRows[$idx]['reviewNote'] = "Similar schedule coverage and class at worksheet row{$plural} {$joined}. Confirm the applicable row with BIR.";
            }
        }

        $package = [
            'kind' => 'bir',
            'issuer' => 'Department of Finance / Bureau of Internal Revenue, RDO No. 3',
            'document' => 'Department Order No. 045-2019',
            'version' => 'San Fernando City, La Union, 3rd Revision',
            'effectiveDate' => $effectiveDate,
            'sourceUrl' => $sourceUrl,
            'sourceChecksumSha256' => $workbookSha256,
            'sourceNotes' => sprintf(
                'NOTICE!C10 gives 2 August 2019. %s rows %d–%d cover San Fernando City, La Union (%d barangays, %d final-rate rows; %d blank/deleted rows excluded). Final rates are in column H. Workbook: %s. City verification is required for exact parcel coverage.',
                trim($worksheetName),
                (int) $firstCityRow,
                (int) $lastCityRow,
                count($barangaysSeen),
                count($rateRows),
                count($blankFinalRates) + 1,
                basename($xlsFilename)
            ),
            'rows' => $rateRows,
        ];

        // Validate through ZoningLandValuePackage before accepting.
        $validated = ZoningLandValuePackage::read($package);
        $blocking = array_filter($validated['issues'], static fn (array $issue): bool => ($issue['severity'] ?? '') === 'error');
        if ($blocking !== []) {
            $first = reset($blocking);
            throw new RuntimeException('Extracted BIR package failed validation: ' . ($first['record'] ?? '') . ' ' . ($first['message'] ?? ''));
        }

        return [
            'package' => $package,
            'downloadedUrl' => $sourceUrl,
            'zipSha256' => $zipSha256,
            'workbookSha256' => $workbookSha256,
            'barangayCount' => count($barangaysSeen),
            'rowCount' => count($rateRows),
        ];
    }

    /**
     * Saves the validated package to the packaged JSON file for offline fallback.
     *
     * @param array<string, mixed> $package
     */
    public static function savePackagedJson(array $package, ?string $path = null): void
    {
        $target = $path ?? self::PACKAGED_JSON;
        $dir = dirname($target);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        $encoded = json_encode($package, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR) . "\n";
        $tmp = $target . '.tmp.' . bin2hex(random_bytes(4));
        if (@file_put_contents($tmp, $encoded) === false) {
            return;
        }
        if (!@rename($tmp, $target)) {
            @unlink($tmp);
        }
    }

    /**
     * Loads the packaged validated BIR schedule JSON if present.
     *
     * @return array<string, mixed>
     */
    public static function loadPackagedJson(?string $path = null): array
    {
        $target = $path ?? self::PACKAGED_JSON;
        if (!is_readable($target)) {
            throw new RuntimeException('Packaged official BIR schedule JSON is missing.');
        }
        $raw = file_get_contents($target);
        if ($raw === false) {
            throw new RuntimeException('Packaged official BIR schedule JSON could not be read.');
        }
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($decoded) || ($decoded['kind'] ?? '') !== 'bir' || empty($decoded['rows'])) {
            throw new RuntimeException('Packaged official BIR schedule JSON is invalid.');
        }
        return $decoded;
    }

    private static function downloadBytes(string $url, int $timeoutSeconds): string
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            if ($ch === false) {
                throw new RuntimeException('Could not initialize cURL.');
            }
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 5,
                CURLOPT_CONNECTTIMEOUT => min(15, $timeoutSeconds),
                CURLOPT_TIMEOUT => $timeoutSeconds,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_USERAGENT => 'LOCUS-SF/1.0 (Official BIR RDO 3 Zonal Values Sync)',
            ]);
            $body = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $curlError = curl_error($ch);
            curl_close($ch);

            if (!is_string($body) || $body === '') {
                throw new RuntimeException($curlError !== '' ? $curlError : "Empty response (HTTP {$status})");
            }
            if ($status < 200 || $status >= 300) {
                throw new RuntimeException("HTTP {$status}");
            }
            return $body;
        }

        $context = stream_context_create([
            'http' => [
                'timeout' => $timeoutSeconds,
                'header' => "User-Agent: LOCUS-SF/1.0\r\n",
                'ignore_errors' => true,
            ],
        ]);
        $body = @file_get_contents($url, false, $context);
        $statusLine = $http_response_header[0] ?? '';
        if (!is_string($body) || !preg_match('#HTTP/\S+\s+2\d\d#', $statusLine)) {
            throw new RuntimeException($statusLine !== '' ? $statusLine : 'Download failed');
        }
        return $body;
    }

    private static function excelSerialToIsoDate(int $serial): string
    {
        $base = new DateTimeImmutable('1899-12-30');
        return $base->add(new DateInterval("P{$serial}D"))->format('Y-m-d');
    }
}
