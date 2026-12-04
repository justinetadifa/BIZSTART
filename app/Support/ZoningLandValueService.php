<?php
declare(strict_types=1);

namespace App\Support;

use DateTimeImmutable;
use DateTimeZone;
use InvalidArgumentException;
use OutOfBoundsException;
use PDO;
use PDOException;
use Throwable;

final class ZoningLandValueService
{
    public const CPDO_URL = 'https://cc.sanfernandocity.gov.ph/2024/05/23/issuance-of-zoning-certifications-for-other-purposes/';
    public const ASSESSOR_URL = 'https://cc.sanfernandocity.gov.ph/oca/';
    private const REFERENCE_LIMIT = 50;
    private const SYSTEM_ACTOR_NAME = 'System setup (Official BIR sync)';
    private const CLASS_LABELS = [
        'CR' => 'Commercial Regular',
        'RR' => 'Residential Regular',
        'RC' => 'Residential Condominium',
        'CC' => 'Commercial Condominium',
        'I' => 'Industrial',
        'X' => 'Institutional',
        'GL' => 'Government Land',
        'GP' => 'General Purpose',
        'APD' => 'Area for Priority Development',
        'PS' => 'Parking Slot',
        'A' => 'Agricultural',
        'A1' => 'Riceland Irrigated',
        'A2' => 'Riceland Unirrigated',
        'A3' => 'Upland',
        'A4' => 'Coco Land',
        'A5' => 'Citrus Land',
        'A6' => 'Fishpond',
        'A7' => 'Swamp',
        'A8' => 'Nipa Land',
        'A9' => 'Cotton Land',
        'A10' => 'Cogon',
        'A11' => 'Abaca Land',
        'A12' => 'Orchard',
        'A13' => 'Pineapple Land',
        'A14' => 'Banana Land',
        'A15' => 'Pasture Land',
        'A16' => 'Corn Land',
        'A17' => 'Sugar Land',
        'A18' => 'Tobacco Land',
        'A19' => 'Cacao',
        'A20' => 'Lanzones',
        'A21' => 'Durian',
        'A22' => 'Rambutan',
        'A23' => 'Mango',
        'A24' => 'Mangrove',
        'A25' => 'Camote/Cassava',
        'A26' => 'Bamboo Land',
        'A27' => 'Peanut Land',
        'A28' => 'Soy Beans Land',
        'A29' => 'Grape Vineyard',
        'A30' => 'Pepper Land',
        'A31' => 'Mineral Land',
        'A32' => 'Non Metallic Mineral Land',
        'A33' => 'Coal Deposit',
        'A34' => 'African Oil Land',
        'A35' => 'Rubber Land',
        'A36' => 'Forest Land/Timber Land',
        'A37' => 'Horticultural Land',
        'A38' => 'Salt Beds',
        'A39' => 'Seashore',
        'A40' => 'Resort',
        'A41' => 'Sandy/Stony',
        'A42' => 'Prawn Pond',
        'A43' => 'Sorghum',
        'A44' => 'Ipil-Ipil',
        'A45' => 'Kangkong',
        'A46' => 'Zarate',
        'A47' => 'Vegetable Land',
        'A48' => 'Coffee',
        'A49' => 'Mountainous / Hilly Areas',
        'A50' => 'Other Agricultural Lands',
    ];

    public function __construct(private PDO $pdo)
    {
    }

    /**
     * Ensures the official BIR RDO No. 3 (DO 045-2019) pricing reference is loaded
     * and published by default. Safe to repeat idempotently without creating duplicates.
     * If a live refresh fails after a verified dataset is already active, the active
     * dataset remains intact and the error is recorded in zoning_land_value_sync_status.
     *
     * @param list<string>|null $candidateUrls
     * @return array{ok: bool, status: string, changed: bool, error: ?string, dataset: ?array, sync: array}
     */
    public function ensureDefaultBirSchedule(
        bool $tryLiveDownload = false,
        ?int $actorId = null,
        ?string $actorName = null,
        ?array $candidateUrls = null
    ): array {
        $existingActive = $this->currentByKind('bir');
        if ($existingActive !== null && !$tryLiveDownload) {
            $sync = $this->syncStatus('bir');
            if ($sync['datasetId'] === null || $sync['lastSuccessAt'] === null) {
                $this->recordSyncStatus('bir', $existingActive['source_url'], 'ok', null, (int) $existingActive['id'], true);
            }
            return [
                'ok' => true,
                'status' => 'already_loaded',
                'changed' => false,
                'error' => null,
                'dataset' => $this->dataset((int) $existingActive['id']),
                'sync' => $this->syncStatus('bir'),
            ];
        }

        $actorLabel = $actorName ?: ($actorId === null ? self::SYSTEM_ACTOR_NAME : null);
        $package = null;
        $liveError = null;
        $sourceUrl = BirRdo3ScheduleImporter::CANONICAL_URL;
        $usedFallback = false;

        if ($tryLiveDownload || !is_readable(BirRdo3ScheduleImporter::PACKAGED_JSON)) {
            try {
                $fetched = BirRdo3ScheduleImporter::fetchAndExtract($candidateUrls);
                $package = $fetched['package'];
                $sourceUrl = $fetched['downloadedUrl'];
                BirRdo3ScheduleImporter::savePackagedJson($package);
            } catch (Throwable $exception) {
                $liveError = $exception->getMessage();
                if ($existingActive !== null) {
                    $this->recordSyncStatus('bir', $existingActive['source_url'], 'failed', $liveError, (int) $existingActive['id'], false);
                    return [
                        'ok' => false,
                        'status' => 'failed',
                        'changed' => false,
                        'error' => $liveError,
                        'dataset' => $this->dataset((int) $existingActive['id']),
                        'sync' => $this->syncStatus('bir'),
                    ];
                }
                if (is_readable(BirRdo3ScheduleImporter::PACKAGED_JSON)) {
                    $package = BirRdo3ScheduleImporter::loadPackagedJson();
                    $sourceUrl = (string) ($package['sourceUrl'] ?? $sourceUrl);
                    $usedFallback = true;
                } else {
                    $this->recordSyncStatus('bir', $sourceUrl, 'failed', $liveError, null, false);
                    throw $exception;
                }
            }
        } else {
            $package = BirRdo3ScheduleImporter::loadPackagedJson();
            $sourceUrl = (string) ($package['sourceUrl'] ?? $sourceUrl);
        }

        // Check if this exact official schedule is already the active published BIR version.
        $checksum = hash('sha256', self::encode($package));
        if ($existingActive !== null && hash_equals((string) $existingActive['checksum_sha256'], $checksum)) {
            $this->recordSyncStatus('bir', $sourceUrl, 'ok', null, (int) $existingActive['id'], true);
            return [
                'ok' => true,
                'status' => 'up_to_date',
                'changed' => false,
                'error' => null,
                'dataset' => $this->dataset((int) $existingActive['id']),
                'sync' => $this->syncStatus('bir'),
            ];
        }

        // If replacing an earlier active BIR dataset, chain supersession cleanly.
        if ($existingActive !== null && empty($package['replacesDatasetId'])) {
            $package['replacesDatasetId'] = (int) $existingActive['id'];
            $package['replacesReference'] = $package['replacesReference']
                ?? trim($existingActive['document'] . ' (' . $existingActive['version'] . ')');
        }

        try {
            $imported = $this->import($package, $actorId, $actorLabel);
            if ((int) ($imported['errorCount'] ?? 0) > 0 || (int) ($imported['recordCount'] ?? 0) < 1) {
                throw new InvalidArgumentException('Official BIR schedule package failed validation checks.');
            }
            $verified = $this->verify((int) $imported['id'], $actorId, $actorLabel);
            $published = $this->publish((int) $verified['id'], $actorId, $actorLabel);
            $syncState = $usedFallback ? 'packaged_fallback' : 'ok';
            $syncNote = $usedFallback && $liveError !== null
                ? 'Live BIR download was unavailable; seeded from validated packaged schedule. (' . $liveError . ')'
                : null;
            $this->recordSyncStatus('bir', $sourceUrl, $syncState, $syncNote, (int) $published['id'], true);
            return [
                'ok' => true,
                'status' => $usedFallback ? 'packaged_fallback' : 'imported',
                'changed' => true,
                'error' => $syncNote,
                'dataset' => $published,
                'sync' => $this->syncStatus('bir'),
            ];
        } catch (Throwable $exception) {
            $err = $exception->getMessage();
            $this->recordSyncStatus(
                'bir',
                $existingActive['source_url'] ?? $sourceUrl,
                'failed',
                $err,
                $existingActive !== null ? (int) $existingActive['id'] : null,
                false
            );
            if ($existingActive !== null) {
                return [
                    'ok' => false,
                    'status' => 'failed',
                    'changed' => false,
                    'error' => $err,
                    'dataset' => $this->dataset((int) $existingActive['id']),
                    'sync' => $this->syncStatus('bir'),
                ];
            }
            throw $exception;
        }
    }

    public function syncStatus(string $kind = 'bir'): array
    {
        $row = null;
        try {
            $row = $this->query('SELECT * FROM zoning_land_value_sync_status WHERE kind = ?', [$kind])->fetch();
        } catch (PDOException) {
            $row = null;
        }
        $active = $this->currentByKind($kind);
        $barangayCount = 0;
        if ($active !== null) {
            $barangayCount = (int) $this->query(
                'SELECT COUNT(DISTINCT barangay_key) FROM zoning_land_value_rows WHERE dataset_id = ?',
                [(int) $active['id']]
            )->fetchColumn();
        }

        return [
            'kind' => $kind,
            'sourceUrl' => $row['source_url'] ?? ($active['source_url'] ?? BirRdo3ScheduleImporter::CANONICAL_URL),
            'lastCheckedAt' => $row['last_checked_at'] ?? null,
            'lastSuccessAt' => $row['last_success_at'] ?? ($active['published_at'] ?? null),
            'lastError' => $row['last_error'] ?? null,
            'lastStatus' => $row['last_status'] ?? ($active !== null ? 'ok' : 'idle'),
            'datasetId' => $active !== null ? (int) $active['id'] : (isset($row['dataset_id']) ? (int) $row['dataset_id'] : null),
            'recordCount' => $active !== null ? (int) $active['record_count'] : 0,
            'barangayCount' => $barangayCount,
            'effectiveDate' => $active['effective_date'] ?? null,
            'document' => $active['document'] ?? null,
            'version' => $active['version'] ?? null,
            'issuer' => $active['issuer'] ?? null,
        ];
    }

    public function overview(): array
    {
        $current = $this->currentDatasets();
        $valuations = [];
        foreach ($current as $dataset) {
            if ($dataset['kind'] === 'zoning') {
                continue;
            }
            $barangayCount = (int) $this->query(
                'SELECT COUNT(DISTINCT barangay_key) FROM zoning_land_value_rows WHERE dataset_id = ?',
                [(int) $dataset['id']]
            )->fetchColumn();
            $valuations[] = $this->publicSource($dataset) + [
                'recordCount' => (int) $dataset['record_count'],
                'barangayCount' => $barangayCount,
            ];
        }
        return [
            'hasZoningMap' => $this->currentZoningDataset($current) !== null,
            'valuationSources' => $valuations,
            'birSync' => $this->syncStatus('bir'),
            'atlas' => $this->barangayAtlas($current),
        ];
    }

    /**
     * Aggregates stored official BIR DO 045-2019 valuation rows across all 59
     * San Fernando City barangays (joined with data/barangays.json coordinates)
     * so Map Explorer can display accurate Commercial, Industrial, Residential,
     * Agricultural, and Institutional land-classification indicators.
     * Never computes citywide averages or substitutes mock numbers.
     */
    private function barangayAtlas(array $currentDatasets): array
    {
        $activeBir = null;
        foreach ($currentDatasets as $dataset) {
            if ($dataset['kind'] === 'bir') {
                $activeBir = $dataset;
                break;
            }
        }
        $metaJson = json_decode((string) @file_get_contents(__DIR__ . '/../../data/barangays.json'), true);
        $barangayMeta = is_array($metaJson['barangays'] ?? null) ? $metaJson['barangays'] : [];
        $byKey = [];
        foreach ($barangayMeta as $name => $info) {
            $k = ZoningLandValuePackage::comparisonKey($name);
            $entry = [
                'name' => $name,
                'key' => $k,
                'psgc' => (string) ($info['psgc'] ?? ''),
                'district' => (string) ($info['district'] ?? 'San Fernando City'),
                'lat' => isset($info['lat']) ? (float) $info['lat'] : null,
                'lng' => isset($info['lng']) ? (float) $info['lng'] : null,
            ];
            $byKey[$k] = $entry;
            foreach ($info['aliases'] ?? [] as $alias) {
                $byKey[ZoningLandValuePackage::comparisonKey($alias)] = $entry;
            }
        }

        $emptySummary = [
            'totalRows' => 0,
            'barangayCount' => 0,
            'peakRate' => 0,
            'peakBarangay' => null,
            'effectiveDate' => $activeBir['effective_date'] ?? null,
            'document' => $activeBir['document'] ?? null,
            'sourceUrl' => $activeBir['source_url'] ?? null,
            'classTotals' => [
                'commercial' => ['label' => 'Commercial', 'count' => 0, 'barangays' => 0, 'maxRate' => 0],
                'industrial' => ['label' => 'Industrial', 'count' => 0, 'barangays' => 0, 'maxRate' => 0],
                'residential' => ['label' => 'Residential', 'count' => 0, 'barangays' => 0, 'maxRate' => 0],
                'agricultural' => ['label' => 'Agricultural', 'count' => 0, 'barangays' => 0, 'maxRate' => 0],
                'institutional' => ['label' => 'Institutional & Civic', 'count' => 0, 'barangays' => 0, 'maxRate' => 0],
            ],
        ];
        if ($activeBir === null) {
            return ['summary' => $emptySummary, 'barangays' => []];
        }

        $stmt = $this->query(
            'SELECT barangay_key, class_key, row_json FROM zoning_land_value_rows WHERE dataset_id = ? ORDER BY id',
            [(int) $activeBir['id']]
        );

        $barangays = [];
        $classTotals = $emptySummary['classTotals'];
        $classBarangaySets = ['commercial' => [], 'industrial' => [], 'residential' => [], 'agricultural' => [], 'institutional' => []];
        $totalRows = 0;
        $peakRate = 0.0;
        $peakBarangay = null;

        while ($rec = $stmt->fetch()) {
            $row = self::decode($rec['row_json']);
            $rate = (float) ($row['rate'] ?? 0);
            if ($rate <= 0) {
                continue;
            }
            $totalRows++;
            $rawClass = strtoupper(ltrim(trim((string) ($row['matchClass'] ?? $row['classCode'] ?? '')), '*'));
            $group = match (true) {
                in_array($rawClass, ['CR', 'CC'], true) => 'commercial',
                $rawClass === 'I' => 'industrial',
                in_array($rawClass, ['RR', 'RC'], true) => 'residential',
                str_starts_with($rawClass, 'A') && $rawClass !== 'APD' => 'agricultural',
                default => 'institutional',
            };

            $bKey = (string) ($rec['barangay_key'] ?: ZoningLandValuePackage::barangayKey($row['barangay'] ?? ''));
            $meta = $byKey[$bKey] ?? [
                'name' => (string) ($row['barangay'] ?? $bKey),
                'key' => $bKey,
                'psgc' => '',
                'district' => 'San Fernando City',
                'lat' => null,
                'lng' => null,
            ];
            $canonKey = $meta['key'];
            if (!isset($barangays[$canonKey])) {
                $barangays[$canonKey] = [
                    'name' => $meta['name'],
                    'key' => $canonKey,
                    'psgc' => $meta['psgc'],
                    'district' => $meta['district'],
                    'lat' => $meta['lat'],
                    'lng' => $meta['lng'],
                    'rowCount' => 0,
                    'minRate' => $rate,
                    'maxRate' => $rate,
                    'peakStreet' => (string) ($row['effectiveStreet'] ?? $row['street'] ?? ''),
                    'peakClass' => (string) ($row['classCode'] ?? ''),
                    'peakRow' => (int) ($row['row'] ?? 0),
                    'classes' => [],
                ];
            }
            $b = &$barangays[$canonKey];
            $b['rowCount']++;
            if ($rate < $b['minRate']) {
                $b['minRate'] = $rate;
            }
            if ($rate >= $b['maxRate']) {
                $b['maxRate'] = $rate;
                $b['peakStreet'] = (string) ($row['effectiveStreet'] ?? $row['street'] ?? '');
                $b['peakClass'] = (string) ($row['classCode'] ?? '');
                $b['peakRow'] = (int) ($row['row'] ?? 0);
            }
            if (!isset($b['classes'][$group])) {
                $b['classes'][$group] = ['count' => 0, 'minRate' => $rate, 'maxRate' => $rate];
            }
            $b['classes'][$group]['count']++;
            if ($rate < $b['classes'][$group]['minRate']) {
                $b['classes'][$group]['minRate'] = $rate;
            }
            if ($rate > $b['classes'][$group]['maxRate']) {
                $b['classes'][$group]['maxRate'] = $rate;
            }
            unset($b);

            $classTotals[$group]['count']++;
            $classBarangaySets[$group][$canonKey] = true;
            if ($rate > $classTotals[$group]['maxRate']) {
                $classTotals[$group]['maxRate'] = $rate;
            }
            if ($rate > $peakRate) {
                $peakRate = $rate;
                $peakBarangay = $meta['name'];
            }
        }

        foreach ($classTotals as $g => &$ct) {
            $ct['barangays'] = count($classBarangaySets[$g]);
        }
        unset($ct);

        // Assign primary visual indicator class per barangay honestly from official BIR row composition:
        // 1. Industrial hub where Industrial (I) rows cluster (e.g., Poro Point SEZ)
        // 2. Primary commercial corridor where peak Commercial (CR/CC) rate >= ₱9,500/m² or CR rows lead non-agricultural mix
        // 3. Agricultural upland where Agricultural (A*) rows represent >= 60% of the barangay's official BIR schedule
        // 4. Residential coastal/suburban belt where Residential (RR/RC) rows lead urban land uses
        $list = [];
        foreach ($barangays as $b) {
            $classes = $b['classes'];
            $total = max(1, (int) $b['rowCount']);
            $commCount = (int) ($classes['commercial']['count'] ?? 0);
            $commMax = (float) ($classes['commercial']['maxRate'] ?? 0);
            $indCount = (int) ($classes['industrial']['count'] ?? 0);
            $resCount = (int) ($classes['residential']['count'] ?? 0);
            $agCount = (int) ($classes['agricultural']['count'] ?? 0);
            $instCount = (int) ($classes['institutional']['count'] ?? 0);
            $agShare = $agCount / $total;

            if ($indCount >= 3) {
                $dominant = 'industrial';
            } elseif ($commCount > 0 && ($commMax >= 9500 || ($agShare < 0.55 && $commCount >= $resCount))) {
                $dominant = 'commercial';
            } elseif ($agCount > 0 && $agShare >= 0.60 && $commMax < 8000) {
                $dominant = 'agricultural';
            } elseif ($resCount > 0) {
                $dominant = 'residential';
            } elseif ($indCount > 0) {
                $dominant = 'industrial';
            } elseif ($instCount > 0) {
                $dominant = 'institutional';
            } else {
                $dominant = 'agricultural';
            }
            $b['dominantClass'] = $dominant;
            $list[] = $b;
        }
        usort($list, static fn (array $a, array $b): int => $b['maxRate'] <=> $a['maxRate'] ?: strcmp($a['name'], $b['name']));

        $emptySummary['totalRows'] = $totalRows;
        $emptySummary['barangayCount'] = count($list);
        $emptySummary['peakRate'] = $peakRate;
        $emptySummary['peakBarangay'] = $peakBarangay;
        $emptySummary['classTotals'] = $classTotals;

        return [
            'summary' => $emptySummary,
            'barangays' => $list,
        ];
    }

    /**
     * Read-only searchable & filterable schedule browser over the active published BIR rows
     * so Investors, Brokers, Guests, and Admins can inspect all stored DO 045-2019 records
     * directly from the database (works offline even if the BIR website is unavailable).
     */
    public function browseSchedule(array $filters = []): array
    {
        $activeBir = $this->currentByKind('bir');
        if ($activeBir === null) {
            return [
                'source' => null,
                'total' => 0,
                'page' => 1,
                'perPage' => 30,
                'totalPages' => 1,
                'rows' => [],
                'barangays' => [],
            ];
        }

        $zone = strtolower(trim((string) ($filters['zone'] ?? 'all')));
        if (!in_array($zone, ['all', 'commercial', 'industrial', 'residential', 'agricultural', 'institutional'], true)) {
            $zone = 'all';
        }
        $barangayFilter = ZoningLandValuePackage::barangayKey((string) ($filters['barangay'] ?? ''));
        $queryRaw = trim((string) ($filters['q'] ?? ''));
        $queryNorm = mb_strtolower($queryRaw);
        $sort = (string) ($filters['sort'] ?? 'row_asc');
        $perPage = max(10, min(100, (int) ($filters['perPage'] ?? 30)));
        $page = max(1, (int) ($filters['page'] ?? 1));

        $stmt = $this->query(
            'SELECT id, barangay_key, row_json FROM zoning_land_value_rows WHERE dataset_id = ? ORDER BY id',
            [(int) $activeBir['id']]
        );
        $matched = [];
        $barangaySet = [];
        while ($rec = $stmt->fetch()) {
            $row = self::decode($rec['row_json']);
            $bName = trim((string) ($row['barangay'] ?? ''));
            $bKey = (string) ($rec['barangay_key'] ?: ZoningLandValuePackage::barangayKey($bName));
            if ($bName !== '') {
                $barangaySet[$bKey] = $bName;
            }

            $rawClass = strtoupper(ltrim(trim((string) ($row['matchClass'] ?? $row['classCode'] ?? '')), '*'));
            $group = match (true) {
                in_array($rawClass, ['CR', 'CC'], true) => 'commercial',
                $rawClass === 'I' => 'industrial',
                in_array($rawClass, ['RR', 'RC'], true) => 'residential',
                str_starts_with($rawClass, 'A') && $rawClass !== 'APD' => 'agricultural',
                default => 'institutional',
            };

            if ($zone !== 'all' && $group !== $zone) {
                continue;
            }
            if ($barangayFilter !== '' && $bKey !== $barangayFilter) {
                continue;
            }
            if ($queryNorm !== '') {
                $haystack = mb_strtolower(implode(' ', [
                    $bName,
                    (string) ($row['effectiveStreet'] ?? $row['street'] ?? ''),
                    (string) ($row['effectiveVicinity'] ?? $row['vicinity'] ?? ''),
                    (string) ($row['classCode'] ?? ''),
                    self::CLASS_LABELS[$rawClass] ?? '',
                    (string) ($row['row'] ?? ''),
                ]));
                if (!str_contains($haystack, $queryNorm)) {
                    continue;
                }
            }

            $matched[] = [
                'id' => (int) $rec['id'],
                'worksheet' => (string) ($row['worksheet'] ?? ''),
                'row' => (int) ($row['row'] ?? 0),
                'barangay' => $bName,
                'barangayKey' => $bKey,
                'street' => (string) ($row['effectiveStreet'] ?? $row['street'] ?? ''),
                'vicinity' => (string) ($row['effectiveVicinity'] ?? $row['vicinity'] ?? ''),
                'classCode' => (string) ($row['classCode'] ?? ''),
                'classLabel' => self::CLASS_LABELS[$rawClass] ?? null,
                'zone' => $group,
                'rate' => (float) ($row['rate'] ?? 0),
                'unit' => (string) ($row['sourceUnit'] ?? $row['unit'] ?? 'SQ.M.'),
            ];
        }

        if ($sort === 'rate_desc') {
            usort($matched, static fn (array $a, array $b): int => $b['rate'] <=> $a['rate'] ?: $a['row'] <=> $b['row']);
        } elseif ($sort === 'rate_asc') {
            usort($matched, static fn (array $a, array $b): int => $a['rate'] <=> $b['rate'] ?: $a['row'] <=> $b['row']);
        } else {
            usort($matched, static fn (array $a, array $b): int => $a['row'] <=> $b['row'] ?: $a['id'] <=> $b['id']);
        }

        asort($barangaySet, SORT_NATURAL | SORT_FLAG_CASE);
        $total = count($matched);
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $totalPages);
        $slice = array_slice($matched, ($page - 1) * $perPage, $perPage);

        return [
            'source' => $this->publicSource($activeBir),
            'total' => $total,
            'page' => $page,
            'perPage' => $perPage,
            'totalPages' => $totalPages,
            'rows' => $slice,
            'barangays' => array_values($barangaySet),
        ];
    }

    private function currentByKind(string $kind): ?array
    {
        foreach ($this->currentDatasets() as $dataset) {
            if ($dataset['kind'] === $kind) {
                return $dataset;
            }
        }
        return null;
    }

    private function recordSyncStatus(
        string $kind,
        ?string $sourceUrl,
        string $status,
        ?string $error,
        ?int $datasetId,
        bool $succeeded
    ): void {
        try {
            if ($succeeded) {
                $this->query(
                    'INSERT INTO zoning_land_value_sync_status (kind, source_url, last_checked_at, last_success_at, last_error, last_status, dataset_id)
                     VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       source_url = VALUES(source_url),
                       last_checked_at = CURRENT_TIMESTAMP,
                       last_success_at = CURRENT_TIMESTAMP,
                       last_error = VALUES(last_error),
                       last_status = VALUES(last_status),
                       dataset_id = VALUES(dataset_id)',
                    [$kind, $sourceUrl, $error, $status, $datasetId]
                );
            } else {
                $this->query(
                    'INSERT INTO zoning_land_value_sync_status (kind, source_url, last_checked_at, last_error, last_status, dataset_id)
                     VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       source_url = COALESCE(VALUES(source_url), source_url),
                       last_checked_at = CURRENT_TIMESTAMP,
                       last_error = VALUES(last_error),
                       last_status = VALUES(last_status),
                       dataset_id = COALESCE(VALUES(dataset_id), dataset_id)',
                    [$kind, $sourceUrl, $error, $status, $datasetId]
                );
            }
        } catch (PDOException) {
            // Sync status logging never blocks valuation lookups or setup.
        }
    }

    public function map(): array
    {
        $dataset = $this->currentZoningDataset($this->currentDatasets());
        $features = [];
        $categories = [];
        if ($dataset !== null) {
            $rows = $this->query('SELECT id, geometry_json, district_json FROM zoning_land_value_districts WHERE dataset_id = ? ORDER BY id',
                [$dataset['id']])->fetchAll();
            foreach ($rows as $row) {
                $district = self::decode($row['district_json']);
                $key = ZoningLandValuePackage::comparisonKey($district['category']);
                $categories[$key] = $district['category'];
                $features[] = [
                    'type' => 'Feature', 'id' => (int) $row['id'], 'geometry' => self::decode($row['geometry_json']),
                    'properties' => $this->district($district) + ['categoryKey' => $key],
                ];
            }
        }
        ksort($categories);
        $colors = ['commercial' => '#e77923', 'industrial' => '#3276bd', 'agricultural' => '#4b8c49'];
        $otherColors = ['#8956a7', '#c45170', '#aa8540', '#237e79', '#354b87', '#955941', '#817b32', '#556785'];
        $legend = [];
        $next = 0;
        foreach ($categories as $key => $label) {
            if (!isset($colors[$key])) {
                $colors[$key] = $otherColors[$next] ?? sprintf('hsl(%d 55%% 42%%)', ($next * 137) % 360);
                $next++;
            }
            $legend[] = ['key' => $key, 'label' => $label, 'color' => $colors[$key]];
        }
        $legend[] = ['key' => 'unverified', 'label' => 'Unavailable or unverified zoning coverage', 'color' => '#89929d'];
        foreach ($features as &$feature) {
            $feature['properties']['color'] = $colors[$feature['properties']['categoryKey']];
        }
        unset($feature);
        return [
            'geojson' => ['type' => 'FeatureCollection', 'features' => $features], 'legend' => $legend,
            'dataset' => $dataset === null ? null : $this->publicSource($dataset),
        ];
    }

    public function activities(): array
    {
        $activities = [];
        foreach (ZoningRulesEngine::getHierarchicalUseCatalog() as $category) {
            foreach ($category['activities'] as $code => $activity) {
                $activities[$code] = ['code' => $code, 'label' => $activity['label'], 'category' => $category['label']];
            }
        }
        $dataset = $this->currentZoningDataset($this->currentDatasets());
        if ($dataset !== null) {
            $rows = $this->query('SELECT rule_json FROM zoning_land_value_rules WHERE dataset_id = ? ORDER BY id', [$dataset['id']])->fetchAll(PDO::FETCH_COLUMN);
            foreach ($rows as $row) {
                $rule = self::decode($row);
                $code = $rule['activityCode'];
                $activities[$code] = ['code' => $code, 'label' => $rule['activityLabel'], 'category' => $activities[$code]['category'] ?? 'Ordinance activities'];
            }
        }
        return array_values($activities);
    }

    public function lookup(array $location, ?string $activity = null, string $unit = 'm2'): array
    {
        if (!in_array($unit, ['m2', 'ha'], true)) {
            throw new InvalidArgumentException('Choose either square meters or hectares.');
        }
        $current = $this->currentDatasets();
        return [
            'zoning' => $this->zoning($this->currentZoningDataset($current), $location, $activity),
            'valuation' => $this->valuations($current, $location, $unit),
        ];
    }

    public function attachableReference(int $id, bool $lock = false): ?array
    {
        if ($lock && $this->pdo->inTransaction()) {
            $this->lockPublications();
        }
        $reference = $this->attachedReference($id, $lock && $this->pdo->inTransaction());
        return ($reference['source']['current'] ?? false) ? $reference : null;
    }

    public function attachedReference(int $id, bool $lock = false): ?array
    {
        return $this->attachedReferences([$id], $lock)[$id] ?? null;
    }

    public function attachedReferences(array $ids, bool $lock = false): array
    {
        if ($ids === []) {
            return [];
        }
        $placeholders = implode(', ', array_fill(0, count($ids), '?'));
        $date = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
        $rows = $this->query("SELECT d.*, r.id AS reference_id, r.row_json FROM zoning_land_value_rows r
            JOIN zoning_land_value_datasets d ON d.id = r.dataset_id
            WHERE r.id IN ($placeholders) AND d.status = 'published' AND d.effective_date <= ?" . ($lock ? ' FOR UPDATE' : ''),
            [...$ids, $date])->fetchAll();
        if ($rows === []) {
            return [];
        }
        $current = $this->currentDatasets($date, $lock);
        $references = [];
        foreach ($rows as $row) {
            $id = (int) $row['reference_id'];
            $references[$id] = $this->reference($id, self::decode($row['row_json']),
                $this->publicSource($row, isset($current[$row['id']])), 'm2', 'possible');
        }
        return $references;
    }

    private function currentZoningDataset(array $datasets): ?array
    {
        foreach ($datasets as $dataset) {
            if ($dataset['kind'] === 'zoning') {
                return $dataset;
            }
        }
        return null;
    }

    private function zoning(?array $dataset, array $location, ?string $activity): array
    {
        $result = [
            'status' => 'needs_verification', 'districts' => [], 'overlays' => [], 'issues' => [],
            'businessUse' => ['status' => 'needs_verification', 'label' => 'Needs verification', 'ordinance' => null,
                'provision' => null, 'conditions' => [], 'source' => null],
            'verificationUrl' => self::CPDO_URL,
        ];
        if ($dataset === null) {
            $result['issues'][] = 'City-confirmed zoning map coverage is unavailable.';
            return $result;
        }

        $locationGeometry = $location['geometry'] ?? null;
        $isParcel = $locationGeometry !== null;
        if ($isParcel) {
            try {
                $bounds = ZoningLandValuePackage::bounds($locationGeometry);
                if (!$this->validGeometry($locationGeometry)) {
                    throw new InvalidArgumentException('Invalid parcel geometry.');
                }
            } catch (InvalidArgumentException) {
                $result['issues'][] = 'The recorded parcel shape needs verification before checking coverage.';
                return $result;
            }
        } else {
            $lat = $location['lat'] ?? null;
            $lng = $location['lng'] ?? null;
            if (!is_numeric($lat) || !is_numeric($lng) || !ZoningLandValuePackage::coordinate((float) $lng, -180, 180)
                || !ZoningLandValuePackage::coordinate((float) $lat, -90, 90)) {
                $result['issues'][] = 'Select a location on the map or open a mapped property.';
                return $result;
            }
            $bounds = [(float) $lng, (float) $lat, (float) $lng, (float) $lat];
            $locationGeometry = ['type' => 'Point', 'coordinates' => array_slice($bounds, 0, 2)];
        }

        $source = $this->publicSource($dataset);
        $rows = $this->matchingDistricts($dataset['id'], $locationGeometry, $bounds);
        $districts = $overlays = $touching = $provisions = [];
        $contains = false;
        foreach ($rows as $row) {
            $district = $this->district(self::decode($row['district_json'])) + ['source' => $source];
            if ($district['isOverlay']) {
                $overlays[$district['code']] = $district;
            } elseif ($row['touches']) {
                $touching[$district['code']] = $district;
            } else {
                $districts[$district['code']] = $district;
                $provisions[$district['code']][$district['ordinance'] . ' / ' . $district['provision']] = true;
                $contains = $contains || (bool) $row['contains_location'];
            }
        }
        if (!$isParcel || $districts === []) {
            $districts += $touching;
        }
        $result['districts'] = array_values($districts);
        $result['overlays'] = array_values($overlays);
        if (count($districts) > 1) {
            $result['issues'][] = $isParcel ? 'The recorded parcel crosses zoning districts or falls in overlapping districts.'
                : 'The selected point is on a district boundary or in overlapping districts.';
        } elseif (!$contains || $districts === []) {
            $result['issues'][] = $districts === [] ? 'The selected location has no verified zoning map coverage.'
                : 'The location is on a boundary or only partly covered by the verified district.';
        } elseif (count(reset($provisions)) > 1) {
            $result['issues'][] = 'The district polygons cite different ordinance provisions. Ask the CPDO to confirm which applies.';
        } else {
            $result['status'] = 'verified';
        }
        if ($overlays !== []) {
            $result['issues'][] = 'An official overlay intersects the selected location. Ask the CPDO to verify its effect.';
        } elseif (!$dataset['overlay_coverage_confirmed']) {
            $result['issues'][] = 'Applicable overlay coverage still needs CPDO verification.';
        }
        if ($activity !== null && $activity !== '' && ($districts !== [] || $overlays !== [])) {
            $provisions = $this->businessProvisions((int) $dataset['id'], $districts + $overlays, $activity, $source);
            if ($result['issues'] === [] && count($provisions) === 1) {
                $result['businessUse'] = reset($provisions);
            } elseif ($provisions !== []) {
                $result['businessUse']['relatedProvisions'] = array_values($provisions);
            } elseif ($result['issues'] === []) {
                $result['issues'][] = 'An applicable provision for this exact activity still needs CPDO verification.';
            }
        }
        return $result;
    }

    private function district(array $row): array
    {
        return ['code' => $row['districtCode'], 'name' => $row['districtName'], 'category' => $row['category'],
            'ordinance' => $row['ordinance'], 'provision' => $row['provision'], 'isOverlay' => $row['isOverlay']];
    }

    private function businessProvisions(int $datasetId, array $districts, string $activity, array $source): array
    {
        $placeholders = implode(', ', array_fill(0, count($districts), '?'));
        $rows = $this->query("SELECT rule_json FROM zoning_land_value_rules WHERE dataset_id = ? AND activity_code = ?
            AND district_code IN ($placeholders)", [$datasetId, $activity, ...array_keys($districts)])->fetchAll(PDO::FETCH_COLUMN);
        $provisions = [];
        foreach ($rows as $row) {
            $rule = self::decode($row);
            $code = $rule['districtCode'];
            if ($rule['activityCode'] === $activity && isset($districts[$code])) {
                $provisions[$code] = $this->businessRule($rule, $source) + ['districtCode' => $code];
            }
        }
        return $provisions;
    }

    private function businessRule(array $rule, array $source): array
    {
        return [
            'status' => $rule['status'],
            'label' => match ($rule['status']) {
                ZoningRulesEngine::STATUS_PERMITTED => 'Permitted by rule',
                ZoningRulesEngine::STATUS_CONDITIONAL => 'Conditional',
                ZoningRulesEngine::STATUS_PROHIBITED => 'Prohibited',
                default => 'Needs verification',
            },
            'ordinance' => $rule['ordinance'], 'provision' => $rule['provision'], 'conditions' => $rule['conditions'],
            'source' => $source,
        ];
    }

    private function matchingDistricts(int $datasetId, array $geometry, array $bounds): array
    {
        return $this->query('SELECT d.district_json,
                ST_Touches(ST_GeomFromGeoJSON(d.geometry_json, 1, 0), location.geometry) AS touches,
                ST_Contains(ST_GeomFromGeoJSON(d.geometry_json, 1, 0), location.geometry) AS contains_location
            FROM zoning_land_value_districts d
            CROSS JOIN (SELECT ST_GeomFromGeoJSON(?, 1, 0) AS geometry) location
            WHERE d.dataset_id = ? AND d.max_lng >= ? AND d.max_lat >= ? AND d.min_lng <= ? AND d.min_lat <= ?
            AND ST_Intersects(ST_GeomFromGeoJSON(d.geometry_json, 1, 0), location.geometry) = 1',
            [self::encode($geometry), $datasetId, ...$bounds])->fetchAll();
    }

    private function validGeometry(array $geometry): bool
    {
        $valid = $this->query('SELECT ST_IsSimple(shape.geometry) AND ST_Area(shape.geometry) > 0
            FROM (SELECT ST_GeomFromGeoJSON(?, 1, 0) AS geometry) shape', [self::encode($geometry)])->fetchColumn();
        if (!$valid) {
            return false;
        }
        $polygons = $geometry['type'] === 'Polygon' ? [$geometry['coordinates']] : $geometry['coordinates'];
        foreach ($polygons as $rings) {
            $exterior = self::encode(['type' => 'Polygon', 'coordinates' => [$rings[0]]]);
            foreach (array_slice($rings, 1) as $ring) {
                $hole = self::encode(['type' => 'Polygon', 'coordinates' => [$ring]]);
                if (!$this->query('SELECT ST_Contains(ST_GeomFromGeoJSON(?, 1, 0), ST_GeomFromGeoJSON(?, 1, 0))', [$exterior, $hole])->fetchColumn()) {
                    return false;
                }
            }
        }
        return true;
    }

    private function valuations(array $datasets, array $location, string $unit): array
    {
        $datasets = array_filter($datasets, static fn (array $dataset): bool => $dataset['kind'] !== 'zoning');
        $sources = array_map(fn (array $dataset): array => $this->publicSource($dataset), $datasets);
        $result = [
            'status' => 'unavailable',
            'references' => [],
            'totalMatches' => 0,
            'truncated' => false,
            'confirmations' => [],
            'sources' => array_values($sources),
        ];
        if ($sources === []) {
            return $result;
        }
        $criteria = [
            'barangay' => ZoningLandValuePackage::barangayKey($location['barangay'] ?? null),
            'street' => ZoningLandValuePackage::comparisonKey($location['street'] ?? null),
            'vicinity' => ZoningLandValuePackage::comparisonKey($location['vicinity'] ?? null),
            'frontage' => ZoningLandValuePackage::comparisonKey($location['frontage'] ?? null),
            'class' => is_string($location['classCode'] ?? null) ? strtoupper(trim($location['classCode'])) : '',
            'q' => ZoningLandValuePackage::comparisonKey($location['q'] ?? null),
        ];
        $hasAddress = $criteria['barangay'] !== '' && $criteria['class'] !== '';
        if ($criteria['barangay'] === '' && $criteria['street'] === '' && mb_strlen($criteria['q']) < 2) {
            return $result;
        }

        $parameters = array_keys($datasets);
        $sql = 'SELECT id, dataset_id, row_json FROM zoning_land_value_rows WHERE dataset_id IN ('
            . implode(', ', array_fill(0, count($parameters), '?')) . ')';
        if ($criteria['barangay'] !== '') {
            $sql .= ' AND barangay_key = ?';
            $parameters[] = $criteria['barangay'];
        }
        $statement = $this->query($sql . ' ORDER BY id', $parameters);
        $candidates = $counts = [];
        while ($record = $statement->fetch()) {
            $row = self::decode($record['row_json']);
            if (!$this->possibleMatch($row, $criteria, $hasAddress)) {
                continue;
            }
            $datasetId = (int) $record['dataset_id'];
            $counts[$datasetId] = ($counts[$datasetId] ?? 0) + 1;
            if ($counts[$datasetId] <= self::REFERENCE_LIMIT) {
                $candidates[$datasetId][] = [$record['id'], $row];
            }
        }

        $exact = $possible = [];
        foreach ($candidates as $datasetId => $matches) {
            foreach ($matches as [$id, $row]) {
                if ($counts[$datasetId] === 1 && $this->exactMatch($row, $criteria)) {
                    $exact[] = $this->reference((int) $id, $row, $sources[$datasetId], $unit, 'exact');
                } else {
                    $possible[] = $this->reference((int) $id, $row, $sources[$datasetId], $unit, 'possible');
                }
            }
        }
        $totalMatches = array_sum($counts);
        $result['totalMatches'] = $totalMatches;
        $result['truncated'] = $totalMatches > self::REFERENCE_LIMIT;
        $result['references'] = array_slice(array_merge($exact, $possible), 0, self::REFERENCE_LIMIT);
        $result['status'] = $possible !== [] ? 'needs_verification' : ($exact !== [] ? 'exact' : 'unavailable');
        if ($result['status'] === 'needs_verification' && $result['references'] !== []) {
            $result['confirmations'] = $this->describeConfirmations($result['references']);
        }
        return $result;
    }

    /**
     * Explains specifically what differs across multiple candidate rows so users know
     * which property attributes to confirm against the BIR schedule or title/tax declaration.
     *
     * @param list<array<string, mixed>> $references
     * @return list<string>
     */
    private function describeConfirmations(array $references): array
    {
        $barangays = [];
        $streets = [];
        $vicinities = [];
        $classes = [];
        $frontages = [];
        foreach ($references as $ref) {
            $b = trim((string) ($ref['barangay'] ?? ''));
            if ($b !== '') {
                $barangays[$b] = true;
            }
            $s = trim((string) ($ref['effectiveStreet'] ?? $ref['street'] ?? ''));
            if ($s !== '') {
                $streets[$s] = true;
            }
            $v = trim((string) ($ref['effectiveVicinity'] ?? $ref['vicinity'] ?? ''));
            if ($v !== '') {
                $vicinities[$v] = true;
            }
            $c = trim((string) ($ref['classCode'] ?? ''));
            if ($c !== '') {
                $base = ltrim($c, '*');
                $label = self::CLASS_LABELS[strtoupper($base)] ?? null;
                $classes[$c] = $label ? "{$c} ({$label})" : $c;
            }
            $f = trim((string) ($ref['frontage'] ?? ''));
            if ($f !== '') {
                $frontages[$f] = true;
            }
        }

        $items = [];
        if (count($barangays) > 1) {
            $list = array_slice(array_keys($barangays), 0, 4);
            $items[] = 'Exact barangay (' . implode(', ', $list) . (count($barangays) > 4 ? ', …' : '') . ')';
        }
        if (count($streets) > 1) {
            $items[] = 'Exact street, road, or subdivision where the parcel fronts';
        }
        if (count($vicinities) > 1 || ($vicinities !== [] && count($references) > 1)) {
            $items[] = 'Street segment or vicinity boundaries (corner, interior, or named landmark stretch)';
        }
        if (count($classes) > 1) {
            $list = array_slice(array_values($classes), 0, 5);
            $items[] = 'BIR property classification (' . implode(', ', $list) . (count($classes) > 5 ? ', …' : '') . ')';
        } elseif ($classes !== []) {
            $items[] = 'Actual property classification and predominant use under BIR DO 045-2019 guidelines';
        }
        if (count($frontages) > 1) {
            $items[] = 'Frontage rule or road access width';
        }
        if ($items === []) {
            $items[] = 'Exact parcel boundary, street frontage, and BIR classification on the title or tax declaration';
        }
        return $items;
    }

    private function possibleMatch(array $row, array $criteria, bool $hasAddress): bool
    {
        if ($criteria['class'] !== '' && !in_array($criteria['class'], [$row['matchClass'], strtoupper(trim($row['classCode']))], true)) {
            return false;
        }
        if ($criteria['street'] !== '' && $row['matchStreet'] !== '' && !self::streetMatches($row['matchStreet'], $criteria['street'])) {
            return false;
        }
        foreach (['vicinity' => 'matchVicinity', 'frontage' => 'matchFrontage'] as $input => $match) {
            if ($criteria[$input] !== '' && $row[$match] !== '' && $criteria[$input] !== $row[$match]) {
                return false;
            }
        }
        if ($hasAddress || $criteria['q'] === '') {
            return true;
        }
        $haystack = self::expandAbbreviationTokens(ZoningLandValuePackage::comparisonKey(implode(' ', [
            $row['barangay'], $row['matchBarangay'], $row['effectiveStreet'], $row['matchStreet'],
            $row['effectiveVicinity'], $row['classCode'], $row['frontage'],
        ])));
        foreach (explode(' ', $criteria['q']) as $word) {
            if ($word === '') {
                continue;
            }
            if (!self::tokenMatchesHaystack($haystack, $word)) {
                return false;
            }
        }
        return true;
    }

    private static function streetMatches(string $rowStreet, string $queryStreet): bool
    {
        if (str_contains($rowStreet, $queryStreet) || str_contains($queryStreet, $rowStreet)) {
            return true;
        }
        $expandedRow = self::expandAbbreviationTokens($rowStreet);
        $expandedQuery = self::expandAbbreviationTokens($queryStreet);
        if (str_contains($expandedRow, $expandedQuery) || str_contains($expandedQuery, $expandedRow)) {
            return true;
        }
        foreach (explode(' ', $queryStreet) as $word) {
            if ($word !== '' && !self::tokenMatchesHaystack($expandedRow, $word)) {
                return false;
            }
        }
        return true;
    }

    private static function expandAbbreviationTokens(string $text): string
    {
        $padded = ' ' . $text . ' ';
        $aliases = [
            ' ave ' => ' ave avenue ',
            ' avenue ' => ' avenue ave ',
            ' st ' => ' st street ',
            ' street ' => ' street st ',
            ' rd ' => ' rd road ',
            ' road ' => ' road rd ',
            ' hwy ' => ' hwy highway hi way ',
            ' hi way ' => ' hi way highway hwy ',
            ' highway ' => ' highway hwy hi way ',
            ' brgy ' => ' brgy barangay ',
            ' barangay ' => ' barangay brgy ',
            ' subd ' => ' subd subdivision ',
            ' subdivision ' => ' subdivision subd ',
            ' natl ' => ' natl national ',
            ' national ' => ' national natl ',
            ' gov ' => ' gov governor ',
            ' blvd ' => ' blvd boulevard ',
            ' dr ' => ' dr drive ',
        ];
        return str_replace(array_keys($aliases), array_values($aliases), $padded);
    }

    private static function tokenMatchesHaystack(string $expandedHaystack, string $word): bool
    {
        if (str_contains($expandedHaystack, $word)) {
            return true;
        }
        $equivalents = [
            'avenue' => ['ave'],
            'ave' => ['avenue'],
            'street' => ['st'],
            'st' => ['street'],
            'road' => ['rd'],
            'rd' => ['road'],
            'highway' => ['hi way', 'hwy'],
            'hwy' => ['hi way', 'highway'],
            'barangay' => ['brgy'],
            'brgy' => ['barangay'],
            'subdivision' => ['subd'],
            'subd' => ['subdivision'],
            'national' => ['natl'],
            'natl' => ['national'],
            'governor' => ['gov'],
            'gov' => ['governor'],
        ];
        foreach ($equivalents[$word] ?? [] as $alt) {
            if (str_contains($expandedHaystack, $alt)) {
                return true;
            }
        }
        return false;
    }

    private function exactMatch(array $row, array $criteria): bool
    {
        if ($criteria['barangay'] === '' || $criteria['class'] === ''
            || !in_array($criteria['class'], [$row['matchClass'], strtoupper(trim($row['classCode']))], true)) {
            return false;
        }
        $street = $row['matchStreet'] !== '' && $criteria['street'] === $row['matchStreet'];
        return match ($row['coverageType']) {
            'barangay' => true,
            'street' => $street,
            'segment' => $street && $criteria['vicinity'] === $row['matchVicinity'],
            'frontage' => ($street || $row['matchStreet'] === '') && $criteria['frontage'] === $row['matchFrontage']
                && ($row['matchVicinity'] === '' || $criteria['vicinity'] === $row['matchVicinity']),
            default => false,
        };
    }

    private function reference(int $id, array $row, array $source, string $unit, string $match): array
    {
        $sourceRate = $row['rate'];
        $normalized = (float) $sourceRate;
        $ratePerSqm = match ($row['unit']) {
            'm2' => $normalized,
            'ha' => $normalized / 10000,
            default => null,
        };
        $ratePerHectare = match ($row['unit']) {
            'm2' => $normalized * 10000,
            'ha' => $normalized,
            default => null,
        };
        $areaRate = $unit === 'ha' ? $ratePerHectare : $ratePerSqm;
        $baseClass = strtoupper(ltrim(trim((string) ($row['classCode'] ?? '')), '*'));
        return [
            'id' => $id, 'kind' => $source['kind'], 'source' => $source, 'match' => $match,
            'sourceRate' => $sourceRate, 'rate' => $areaRate ?? $normalized,
            'unit' => $areaRate === null ? $row['unit'] : $unit,
            'ratePerSqm' => $ratePerSqm, 'ratePerHectare' => $ratePerHectare,
            'classLabel' => self::CLASS_LABELS[$baseClass] ?? null,
        ] + $row;
    }

    public function datasets(): array
    {
        $current = $this->currentDatasets();
        $rows = $this->pdo->query('SELECT * FROM zoning_land_value_datasets ORDER BY id DESC')->fetchAll();
        return array_map(fn (array $row): array => $this->datasetMetadata($row, isset($current[$row['id']])), $rows);
    }

    public function dataset(int $id): array
    {
        $row = $this->findDataset($id);
        $events = $this->query('SELECT action, actor_id, actor_name, happened_at FROM zoning_land_value_events
            WHERE dataset_id = ? ORDER BY id', [$id])->fetchAll();
        return $this->datasetMetadata($row, isset($this->currentDatasets()[$id])) + [
            'issues' => self::decode($row['issues_json']),
            'preview' => [
                'rows' => $this->preview($id, 'rows', 'row_json'),
                'districts' => $this->districtPreview($id),
                'rules' => $this->preview($id, 'rules', 'rule_json'),
            ],
            'events' => array_map(static fn (array $event): array => [
                'action' => $event['action'],
                'actorId' => $event['actor_id'] === null ? null : (int) $event['actor_id'],
                'actorName' => $event['actor_name'],
                'at' => $event['happened_at'],
            ], $events),
        ];
    }

    public function import(array $input, ?int $actorId = null, ?string $actorName = null): array
    {
        $package = ZoningLandValuePackage::read($input);
        $metadata = $package['metadata'];
        $checksum = hash('sha256', self::encode($input));
        $existing = $this->query('SELECT id FROM zoning_land_value_datasets WHERE kind = ? AND checksum_sha256 = ?',
            [$metadata['kind'], $checksum])->fetchColumn();
        if ($existing !== false) {
            return $this->dataset((int) $existing);
        }

        foreach (['replaces_dataset_id' => $metadata['kind'], 'replaces_bir_dataset_id' => 'bir'] as $field => $kind) {
            if ($metadata[$field] !== null) {
                $predecessor = $this->findDataset($metadata[$field]);
                if ($predecessor['kind'] !== $kind || $predecessor['status'] !== 'published') {
                    throw new InvalidArgumentException('A predecessor must identify a published schedule of the applicable type.');
                }
            }
        }

        $issues = $package['issues'];
        $districts = [];
        foreach ($package['districts'] as $index => $district) {
            if (!$this->validGeometry($district['geometry'])) {
                ZoningLandValuePackage::issue($issues, 'error', 'District ' . $district['districtCode'] . ' / record ' . ($index + 1),
                    'Invalid polygon topology. Check for crossed edges, empty areas, or holes outside their exterior ring.');
                continue;
            }
            $districts[] = $district;
        }
        $counts = array_count_values(array_column($issues, 'severity'));
        $metadata += [
            'checksum_sha256' => $checksum,
            'issues_json' => self::encode($issues),
            'record_count' => count($package['rows']) + count($districts) + count($package['rules']),
            'error_count' => $counts['error'] ?? 0,
            'warning_count' => $counts['warning'] ?? 0,
            'created_by' => $actorId,
        ];
        try {
            $id = $this->transaction(function () use ($metadata, $actorId, $actorName, $districts, $package): int {
                $columns = array_keys($metadata);
                $placeholders = array_fill(0, count($columns), '?');
                $this->query('INSERT INTO zoning_land_value_datasets (' . implode(', ', $columns)
                    . ') VALUES (' . implode(', ', $placeholders) . ')', array_values($metadata));
                $id = (int) $this->pdo->lastInsertId();
                $this->storeRecords($id, $package['rows'], $districts, $package['rules']);
                $this->log($id, 'imported', $actorId, $actorName);
                return $id;
            });
        } catch (PDOException $exception) {
            // A simultaneous upload of the same immutable package can share the staged version.
            $existing = $this->query('SELECT id FROM zoning_land_value_datasets WHERE kind = ? AND checksum_sha256 = ?',
                [$metadata['kind'], $checksum])->fetchColumn();
            if ($existing === false) {
                throw $exception;
            }
            $id = (int) $existing;
        }
        return $this->dataset($id);
    }

    public function verify(int $id, ?int $actorId = null, ?string $actorName = null): array
    {
        $this->transaction(function () use ($id, $actorId, $actorName): void {
            $row = $this->findDataset($id, true);
            if ($row['status'] === 'verified' || $row['status'] === 'published') {
                return;
            }
            if ((int) $row['error_count'] > 0 || (int) $row['record_count'] < 1) {
                throw new InvalidArgumentException('Correct the blocking errors and import the corrected source package before verification.');
            }
            $this->query("UPDATE zoning_land_value_datasets SET status = 'verified', verified_by = ?, verified_at = CURRENT_TIMESTAMP WHERE id = ?",
                [$actorId, $id]);
            $this->log($id, 'verified', $actorId, $actorName);
        });
        return $this->dataset($id);
    }

    public function publish(int $id, ?int $actorId = null, ?string $actorName = null): array
    {
        $this->transaction(function () use ($id, $actorId, $actorName): void {
            $this->lockPublications();
            $row = $this->findDataset($id, true);
            if ($row['status'] === 'published') {
                return;
            }
            if ($row['status'] !== 'verified' || $row['verified_at'] === null) {
                throw new InvalidArgumentException('Verify the source package before publishing.');
            }
            $latestId = $this->query('SELECT latest_dataset_id FROM zoning_land_value_publications WHERE kind = ?', [$row['kind']])->fetchColumn();
            if ((int) $latestId !== (int) $row['replaces_dataset_id']) {
                throw new InvalidArgumentException('Identify the latest published dataset of this type as the version being replaced.');
            }
            if ($latestId && $this->findDataset((int) $latestId)['effective_date'] > $row['effective_date']) {
                throw new InvalidArgumentException('The replacement cannot take effect before the previous published version.');
            }
            if ($row['replaces_bir_dataset_id'] !== null) {
                $birSchedule = $this->currentDatasets($row['effective_date'])[(int) $row['replaces_bir_dataset_id']] ?? null;
                if ($birSchedule === null || $birSchedule['kind'] !== 'bir' || $row['replaces_reference'] === null) {
                    throw new InvalidArgumentException('An SMV must cite the authority that replaces the BIR schedule applicable on its effective date.');
                }
            }
            $this->query("UPDATE zoning_land_value_datasets SET status = 'published', published_by = ?, published_at = CURRENT_TIMESTAMP WHERE id = ?",
                [$actorId, $id]);
            $this->query('UPDATE zoning_land_value_publications SET latest_dataset_id = ? WHERE kind = ?', [$id, $row['kind']]);
            $this->log($id, 'published', $actorId, $actorName);
        });
        return $this->dataset($id);
    }

    private function lockPublications(): void
    {
        $this->pdo->query("SELECT kind FROM zoning_land_value_publications WHERE kind = 'bir' FOR UPDATE")->fetchColumn();
    }

    private function storeRecords(int $id, array $rows, array $districts, array $rules): void
    {
        $insert = $this->pdo->prepare('INSERT INTO zoning_land_value_rows (dataset_id, barangay_key, street_key, class_key, row_json)
            VALUES (?, ?, ?, ?, ?)');
        foreach ($rows as $row) {
            $insert->execute([$id, $row['matchBarangay'], $row['matchStreet'], $row['matchClass'], self::encode($row)]);
        }
        $insert = $this->pdo->prepare('INSERT INTO zoning_land_value_districts (dataset_id, min_lng, min_lat, max_lng, max_lat, geometry_json, district_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)');
        foreach ($districts as $district) {
            $geometry = $district['geometry'];
            $bounds = $district['bbox'];
            unset($district['geometry'], $district['bbox']);
            $insert->execute([$id, ...$bounds, self::encode($geometry), self::encode($district)]);
        }
        $insert = $this->pdo->prepare('INSERT INTO zoning_land_value_rules (dataset_id, district_code, activity_code, rule_json) VALUES (?, ?, ?, ?)');
        foreach ($rules as $rule) {
            $insert->execute([$id, $rule['districtCode'], $rule['activityCode'], self::encode($rule)]);
        }
    }

    private function log(int $id, string $action, ?int $actorId = null, ?string $actorName = null): void
    {
        if ($actorId !== null) {
            $this->query('INSERT INTO zoning_land_value_events (dataset_id, action, actor_id, actor_name)
                SELECT ?, ?, id, name FROM users WHERE id = ?', [$id, $action, $actorId]);
            return;
        }
        $this->query('INSERT INTO zoning_land_value_events (dataset_id, action, actor_id, actor_name)
            VALUES (?, ?, NULL, ?)', [$id, $action, $actorName ?: self::SYSTEM_ACTOR_NAME]);
    }

    private function findDataset(int $id, bool $lock = false): array
    {
        $row = $this->query('SELECT * FROM zoning_land_value_datasets WHERE id = ?' . ($lock ? ' FOR UPDATE' : ''), [$id])->fetch();
        if (!is_array($row)) {
            throw new OutOfBoundsException('Source dataset was not found.');
        }
        return $row;
    }

    private function preview(int $id, string $table, string $column): array
    {
        $records = $this->query("SELECT $column FROM zoning_land_value_$table WHERE dataset_id = ? ORDER BY id LIMIT 25", [$id])->fetchAll(PDO::FETCH_COLUMN);
        return array_map(static fn (string $record): array => self::decode($record), $records);
    }

    private function districtPreview(int $id): array
    {
        $records = $this->query('SELECT geometry_json, district_json FROM zoning_land_value_districts
            WHERE dataset_id = ? ORDER BY id LIMIT 25', [$id])->fetchAll();
        $preview = [];
        $bytes = 0;
        foreach ($records as $record) {
            $district = self::decode($record['district_json']);
            $size = strlen($record['geometry_json']);
            if ($bytes + $size <= 1500000) {
                $district['geometry'] = self::decode($record['geometry_json']);
                $bytes += $size;
            }
            $preview[] = $district;
        }
        return $preview;
    }

    private function datasetMetadata(array $row, bool $current): array
    {
        return $this->publicSource($row, $current) + [
            'recordCount' => (int) $row['record_count'],
            'errorCount' => (int) $row['error_count'],
            'warningCount' => (int) $row['warning_count'],
            'createdBy' => $row['created_by'] === null ? null : (int) $row['created_by'],
            'createdAt' => $row['created_at'],
            'verifiedBy' => $row['verified_by'] === null ? null : (int) $row['verified_by'],
            'publishedBy' => $row['published_by'] === null ? null : (int) $row['published_by'],
        ];
    }

    private function publicSource(array $row, bool $current = true): array
    {
        return [
            'id' => (int) $row['id'], 'kind' => $row['kind'], 'status' => $row['status'], 'current' => $current,
            'issuer' => $row['issuer'], 'document' => $row['document'], 'version' => $row['version'],
            'effectiveDate' => $row['effective_date'], 'sourceUrl' => $row['source_url'],
            'certificationReference' => $row['certification_reference'], 'certificationUrl' => $row['certification_url'],
            'replacesDatasetId' => $row['replaces_dataset_id'] === null ? null : (int) $row['replaces_dataset_id'],
            'replacesBirDatasetId' => $row['replaces_bir_dataset_id'] === null ? null : (int) $row['replaces_bir_dataset_id'],
            'replacesReference' => $row['replaces_reference'], 'sourceCrs' => $row['source_crs'],
            'overlayCoverageConfirmed' => (bool) $row['overlay_coverage_confirmed'],
            'checksumSha256' => $row['checksum_sha256'], 'sourceChecksumSha256' => $row['source_checksum_sha256'],
            'sourceNotes' => $row['source_notes'], 'verifiedAt' => $row['verified_at'], 'publishedAt' => $row['published_at'],
        ];
    }

    private function currentDatasets(?string $date = null, bool $lock = false): array
    {
        $date ??= (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
        $rows = $this->query("SELECT d.*, p.latest_dataset_id FROM zoning_land_value_datasets d
            JOIN zoning_land_value_publications p ON p.kind = d.kind WHERE d.status = 'published'" . ($lock ? ' FOR UPDATE' : ''))->fetchAll();
        $byKind = [];
        $heads = [];
        $retiredBir = [];
        foreach ($rows as $row) {
            $heads[$row['kind']] = $row['latest_dataset_id'];
            if ($row['replaces_bir_dataset_id'] !== null && $row['effective_date'] <= $date) {
                $retiredBir[(int) $row['replaces_bir_dataset_id']] = true;
            }
        }
        $byId = array_column($rows, null, 'id');
        foreach ($heads as $kind => $id) {
            while (isset($byId[$id]) && $byId[$id]['effective_date'] > $date) {
                $id = $byId[$id]['replaces_dataset_id'];
            }
            if (isset($byId[$id])) {
                $byKind[$kind] = $byId[$id];
            }
        }
        if (isset($byKind['bir']) && isset($retiredBir[(int) $byKind['bir']['id']])) {
            unset($byKind['bir']);
        }
        return array_column($byKind, null, 'id');
    }

    private function query(string $sql, array $values = []): \PDOStatement
    {
        $statement = $this->pdo->prepare($sql);
        $statement->execute($values);
        return $statement;
    }

    private function transaction(callable $work): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $result = $work();
            $this->pdo->commit();
            return $result;
        } catch (Throwable $exception) {
            $this->pdo->rollBack();
            throw $exception;
        }
    }

    private static function encode(array $value): string
    {
        return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    private static function decode(string $value): array
    {
        return json_decode($value, true, 512, JSON_THROW_ON_ERROR);
    }
}
