<?php
declare(strict_types=1);

namespace App\Support;

use DateTimeImmutable;
use InvalidArgumentException;

final class ZoningLandValuePackage
{
    public const KINDS = ['zoning', 'bir', 'smv'];
    public const CITY = 'City of San Fernando, La Union';

    public static function read(array $input): array
    {
        $kind = self::text($input, 'kind', 12, true);
        if (!in_array($kind, self::KINDS, true)) {
            throw new InvalidArgumentException('Choose a zoning map, BIR schedule, or City Assessor schedule.');
        }
        $effectiveDate = self::text($input, 'effectiveDate', 10, true);
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $effectiveDate);
        if ($date === false || $date->format('Y-m-d') !== $effectiveDate) {
            throw new InvalidArgumentException('Effective date must be a valid YYYY-MM-DD date.');
        }
        $certification = self::text($input, 'certificationReference', 500);
        $replacesReference = self::text($input, 'replacesReference', 500);
        $sourceCrs = self::text($input, 'sourceCrs', 100);
        $sourceChecksum = self::text($input, 'sourceChecksumSha256', 64);
        if ($sourceChecksum !== '' && !preg_match('/^[a-f0-9]{64}$/iD', $sourceChecksum)) {
            throw new InvalidArgumentException('The original file checksum must be SHA-256 hexadecimal.');
        }
        $replacement = $input['replacesDatasetId'] ?? null;
        if ($replacement !== null && filter_var($replacement, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) {
            throw new InvalidArgumentException('Replaces dataset ID must identify a saved dataset.');
        }
        $birReplacement = $input['replacesBirDatasetId'] ?? null;
        if ($birReplacement !== null && ($kind !== 'smv' || filter_var($birReplacement, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false)) {
            throw new InvalidArgumentException('Only a certified SMV can identify a BIR schedule it replaces.');
        }
        $metadata = [
            'kind' => $kind,
            'issuer' => self::text($input, 'issuer', 190, true),
            'document' => self::text($input, 'document', 255, true),
            'version' => self::text($input, 'version', 100, true),
            'effective_date' => $effectiveDate,
            'source_url' => self::url($input, 'sourceUrl', true),
            'certification_reference' => $certification ?: null,
            'certification_url' => self::url($input, 'certificationUrl'),
            'replaces_dataset_id' => $replacement === null ? null : (int) $replacement,
            'replaces_bir_dataset_id' => $birReplacement === null ? null : (int) $birReplacement,
            'replaces_reference' => $replacesReference ?: null,
            'source_crs' => $sourceCrs ?: null,
            'overlay_coverage_confirmed' => ($input['overlayCoverageConfirmed'] ?? false) === true ? 1 : 0,
            'source_checksum_sha256' => $sourceChecksum === '' ? null : strtolower($sourceChecksum),
            'source_notes' => self::text($input, 'sourceNotes', 16000) ?: null,
        ];

        $issues = [];
        $districts = $rules = $rows = [];
        if (in_array($kind, ['zoning', 'smv'], true) && $certification === '') {
            self::issue($issues, 'error', 'Source package', 'Enter the issuing office’s certification or confirmation reference.');
        }
        if ($kind === 'smv' && $replacesReference === '') {
            self::issue($issues, 'error', 'Source package', 'Record which confirmed schedule this replaces or cite the confirmation that there was no previous schedule.');
        }
        if ($kind === 'zoning') {
            if ($sourceCrs === '') {
                self::issue($issues, 'error', 'Source package', 'Record the original document’s coordinate reference system.');
            }
            if (!$metadata['overlay_coverage_confirmed']) {
                self::issue($issues, 'warning', 'Source package', 'Overlay coverage is unconfirmed. Business-use results will require city verification.');
            }
            $districts = self::districts($input['geojson'] ?? null, $issues);
            $rules = self::rules($input['rules'] ?? [], $districts, $issues);
        } else {
            $rows = self::rows($input['rows'] ?? null, $issues);
        }
        return compact('metadata', 'issues', 'districts', 'rules', 'rows');
    }

    public static function comparisonKey(mixed $value): string
    {
        if (!is_string($value) && !is_int($value)) {
            return '';
        }
        $value = mb_strtolower(trim((string) $value));
        return trim(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? '');
    }

    public static function barangayKey(mixed $value): string
    {
        $key = self::comparisonKey($value);
        return self::barangayKeys()[$key] ?? $key;
    }

    private static function isList(array $value): bool
    {
        return array_keys($value) === ($value === [] ? [] : range(0, count($value) - 1));
    }

    private static function barangayKeys(): array
    {
        static $keys = null;
        if ($keys === null) {
            $keys = [];
            $source = json_decode((string) file_get_contents(__DIR__ . '/../../data/barangays.json'), true);
            foreach ($source['barangays'] ?? [] as $name => $data) {
                $key = self::comparisonKey($name);
                $keys[$key] = $key;
                foreach ($data['aliases'] ?? [] as $alias) {
                    $keys[self::comparisonKey($alias)] = $key;
                }
            }
        }
        return $keys;
    }

    private static function rows(mixed $input, array &$issues): array
    {
        if (!is_array($input) || !self::isList($input) || $input === [] || count($input) > 30000) {
            self::issue($issues, 'error', 'Valuation table', 'Upload between 1 and 30,000 source rows.');
            return [];
        }

        $rows = $sourceRows = $coverage = [];
        foreach ($input as $index => $entry) {
            $record = 'Row ' . ($index + 1);
            try {
                if (!is_array($entry)) {
                    throw new InvalidArgumentException('Expected a valuation row.');
                }
                $worksheet = self::text($entry, 'worksheet', 150, true, true);
                $rowNumber = filter_var($entry['row'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if ($rowNumber === false) {
                    throw new InvalidArgumentException('The original worksheet row number is required.');
                }
                $record = $worksheet . ' row ' . $rowNumber;
                $city = self::text($entry, 'city', 150, true, true);
                if (!in_array(self::comparisonKey($city), ['city of san fernando la union', 'san fernando city la union', 'san fernando la union'], true)) {
                    throw new InvalidArgumentException('The source row must belong to the City of San Fernando, La Union.');
                }

                $barangay = self::text($entry, 'barangay', 190, true, true);
                $street = self::text($entry, 'street', 255, false, true);
                $vicinity = self::text($entry, 'vicinity', 1000, false, true);
                $classCode = self::text($entry, 'classCode', 80, true, true);
                $effectiveStreet = self::text($entry, 'effectiveStreet', 255, false, true) ?: $street;
                $effectiveVicinity = self::text($entry, 'effectiveVicinity', 1000, false, true) ?: $vicinity;
                $matchBarangay = self::barangayKey(self::text($entry, 'matchBarangay', 190) ?: $barangay);
                $matchStreet = self::comparisonKey(self::text($entry, 'matchStreet', 255) ?: $effectiveStreet);
                $matchClass = strtoupper(trim(self::text($entry, 'matchClassCode', 80) ?: $classCode));
                $frontage = self::text($entry, 'matchFrontage', 255);
                $matchFrontage = self::comparisonKey($frontage);
                if (!isset(self::barangayKeys()[$matchBarangay])) {
                    throw new InvalidArgumentException('Link the source barangay to a City of San Fernando barangay.');
                }

                $coverageType = self::text($entry, 'coverageType', 30) ?: 'possible_only';
                $matchVicinity = self::comparisonKey(self::text($entry, 'matchVicinity', 1000)
                    ?: ($coverageType === 'segment' ? $effectiveVicinity : ''));
                if (!in_array($coverageType, ['barangay', 'street', 'segment', 'frontage', 'possible_only'], true)) {
                    throw new InvalidArgumentException('The coverage type is unrecognized.');
                }
                if (($coverageType === 'street' && ($matchStreet === '' || $effectiveVicinity !== ''))
                    || ($coverageType === 'barangay' && ($matchStreet !== '' || $effectiveVicinity !== ''))
                    || ($coverageType === 'segment' && ($matchStreet === '' || $matchVicinity === ''))
                    || ($coverageType === 'frontage' && $matchFrontage === '')) {
                    throw new InvalidArgumentException('The coverage type and source address require matching street, segment or frontage fields. Use possible_only for unresolved coverage.');
                }
                $rate = $entry['rate'] ?? null;
                if ((!is_int($rate) && !is_float($rate) && !is_string($rate))
                    || !preg_match('/^\d{1,13}(?:\.\d{1,8})?$/D', (string) $rate)
                    || (float) $rate <= 0) {
                    throw new InvalidArgumentException('A positive numeric source rate is required. Missing values may not be filled.');
                }
                $sourceUnit = self::text($entry, 'unit', 80, true, true);
                $unit = self::unit($sourceUnit, self::text($entry, 'unitCode', 20));
                $reviewNote = self::text($entry, 'reviewNote', 1000);
                if ($reviewNote !== '') {
                    self::issue($issues, 'warning', $record, $reviewNote);
                }

                $sourceKey = $worksheet . "\0" . $rowNumber;
                if (isset($sourceRows[$sourceKey])) {
                    throw new InvalidArgumentException('The worksheet and row are already in this package.');
                }
                $sourceRows[$sourceKey] = true;
                $key = implode("\0", [$matchBarangay, $matchStreet, $matchClass, $matchVicinity, $matchFrontage]);
                if ($coverageType !== 'possible_only' && isset($coverage[$key])) {
                    self::issue($issues, 'warning', $record, 'Competes with ' . $coverage[$key] . '. Check both source rows.');
                }
                if ($coverageType !== 'possible_only') {
                    $coverage[$key] = $record;
                }
                $rows[] = compact('city', 'barangay', 'street', 'vicinity', 'classCode', 'effectiveStreet', 'effectiveVicinity',
                    'matchBarangay', 'matchStreet', 'matchClass', 'matchVicinity', 'matchFrontage', 'frontage', 'coverageType', 'rate', 'unit',
                    'sourceUnit', 'worksheet', 'reviewNote') + ['row' => $rowNumber];
            } catch (InvalidArgumentException $exception) {
                self::issue($issues, 'error', $record, $exception->getMessage());
            }
        }
        return $rows;
    }

    private static function unit(string $source, string $declared): string
    {
        $known = match (self::comparisonKey(str_replace('²', '2', $source))) {
            'm2', 'm 2', 'sqm', 'sq m', 'per sqm', 'per sq m', 'square meter', 'square meters', 'square metre',
            'per square meter', 'per square metre', 'php m2', 'php m 2', 'php sqm', 'php sq m',
            'php per square meter', 'peso per square meter', 'pesos per square meter' => 'm2',
            'ha', 'hectare', 'hectares', 'per hectare', 'php ha', 'php per hectare' => 'ha',
            'm', 'lm', 'lin m', 'l m', 'meter', 'meters', 'metre', 'metres', 'per meter', 'per metre',
            'php m', 'php lm', 'php lin m', 'php per meter', 'php per metre' => 'linear_m',
            default => null,
        };
        if ($known === null && preg_match('/\blinear\b/i', $source)) {
            $known = 'linear_m';
        }
        if ($known === null && $declared === '') {
            throw new InvalidArgumentException('The source rate unit must be identified.');
        }
        if ($declared !== '' && (!in_array($declared, ['m2', 'ha', 'linear_m', 'other'], true) || ($known !== null && $declared !== $known))) {
            throw new InvalidArgumentException('The conversion unit conflicts with the source unit.');
        }
        return $known ?? $declared;
    }

    private static function districts(mixed $input, array &$issues): array
    {
        $features = is_array($input) ? ($input['features'] ?? null) : null;
        if (!is_array($features) || !self::isList($features) || $features === [] || count($features) > 10000
            || ($input['type'] ?? null) !== 'FeatureCollection' || isset($input['crs'])) {
            self::issue($issues, 'error', 'GeoJSON', 'Upload a WGS84 FeatureCollection with 1 to 10,000 features. Record its original CRS separately.');
            return [];
        }

        $districts = $districtNames = [];
        foreach ($features as $index => $feature) {
            try {
                if (!is_array($feature) || ($feature['type'] ?? null) !== 'Feature' || !is_array($feature['properties'] ?? null)) {
                    throw new InvalidArgumentException('Expected a GeoJSON Feature with official district properties.');
                }
                $properties = $feature['properties'];
                $geometry = $feature['geometry'] ?? null;
                $bbox = self::bounds($geometry, true);
                $districtCode = self::text($properties, 'districtCode', 80, true);
                $districtName = self::text($properties, 'districtName', 190, true);
                $category = self::text($properties, 'category', 100, true);
                if (in_array(self::comparisonKey($category), ['', 'unverified'], true)) {
                    throw new InvalidArgumentException('Enter an official district category for verified geometry.');
                }
                $ordinance = self::text($properties, 'ordinance', 255, true);
                $provision = self::text($properties, 'provision', 255, true);
                $isOverlay = $properties['isOverlay'] ?? false;
                if (!is_bool($isOverlay)) {
                    throw new InvalidArgumentException('isOverlay must be true or false.');
                }
                $districtKey = mb_strtolower($districtCode);
                $identity = [$districtCode, $districtName, $category, $isOverlay];
                if (isset($districtNames[$districtKey]) && $districtNames[$districtKey] !== $identity) {
                    throw new InvalidArgumentException('The district code has conflicting names, categories, or overlay designations.');
                }
                $districtNames[$districtKey] = $identity;
                $districts[] = compact('districtCode', 'districtName', 'category', 'ordinance', 'provision', 'isOverlay', 'geometry', 'bbox');
            } catch (InvalidArgumentException $exception) {
                self::issue($issues, 'error', 'Feature ' . ($index + 1), $exception->getMessage());
            }
        }
        if (array_filter($districts, static fn (array $district): bool => !$district['isOverlay']) === []) {
            self::issue($issues, 'error', 'GeoJSON', 'At least one verified base district is required.');
        }
        return $districts;
    }

    private static function rules(mixed $input, array $districts, array &$issues): array
    {
        if (!is_array($input) || !self::isList($input) || count($input) > 20000) {
            self::issue($issues, 'error', 'Ordinance rules', 'Provide rules as a list of up to 20,000 records.');
            return [];
        }
        if ($input === []) {
            self::issue($issues, 'warning', 'Ordinance rules', 'No ordinance rules are included. Business-use results will require city verification.');
        }
        $codes = array_fill_keys(array_column($districts, 'districtCode'), true);
        $activities = ZoningRulesEngine::getSpecificActivities();
        $rules = $seen = $labels = [];
        foreach ($input as $index => $rule) {
            try {
                if (!is_array($rule)) {
                    throw new InvalidArgumentException('Expected an ordinance rule.');
                }
                $districtCode = self::text($rule, 'districtCode', 80, true);
                $activityCode = self::text($rule, 'activityCode', 80, true);
                if (!isset($codes[$districtCode]) || !preg_match('/^[a-z0-9_-]+$/D', $activityCode)) {
                    throw new InvalidArgumentException('Use the exact district code and an activity code with lowercase letters, numbers, hyphens or underscores.');
                }
                $activityLabel = self::text($rule, 'activityLabel', 160) ?: ($activities[$activityCode]['label'] ?? '');
                if ($activityLabel === '' || (isset($labels[$activityCode]) && $labels[$activityCode] !== $activityLabel)) {
                    throw new InvalidArgumentException('Use one consistent activity label for each code.');
                }
                $labels[$activityCode] = $activityLabel;
                $status = match (self::text($rule, 'status', 30, true)) {
                    'permitted', 'allowed' => ZoningRulesEngine::STATUS_PERMITTED,
                    'conditional' => ZoningRulesEngine::STATUS_CONDITIONAL,
                    'prohibited', 'restricted' => ZoningRulesEngine::STATUS_PROHIBITED,
                    default => throw new InvalidArgumentException('Rule status must be permitted, conditional, or prohibited.'),
                };
                $ordinance = self::text($rule, 'ordinance', 255, true);
                $provision = self::text($rule, 'provision', 255, true);
                $conditions = $rule['conditions'] ?? [];
                if (!is_array($conditions) || !self::isList($conditions) || count($conditions) > 100) {
                    throw new InvalidArgumentException('Conditions must be a list of up to 100 provisions.');
                }
                foreach ($conditions as $condition) {
                    self::text(['condition' => $condition], 'condition', 2000, true);
                }
                if ($status === ZoningRulesEngine::STATUS_CONDITIONAL && $conditions === []) {
                    throw new InvalidArgumentException('Record the applicable conditions from the ordinance.');
                }
                $key = $districtCode . "\0" . $activityCode;
                if (isset($seen[$key])) {
                    throw new InvalidArgumentException('Only one rule is allowed for each district and activity.');
                }
                $seen[$key] = true;
                $rules[] = compact('districtCode', 'activityCode', 'activityLabel', 'status', 'ordinance', 'provision', 'conditions');
            } catch (InvalidArgumentException $exception) {
                self::issue($issues, 'error', 'Rule ' . ($index + 1), $exception->getMessage());
            }
        }
        return $rules;
    }

    public static function bounds(mixed $geometry, bool $local = false): array
    {
        if (!is_array($geometry)) {
            throw new InvalidArgumentException('Expected a valid Polygon or MultiPolygon.');
        }
        $coordinates = $geometry['coordinates'] ?? null;
        $polygons = match ($geometry['type'] ?? null) {
            'Polygon' => [$coordinates],
            'MultiPolygon' => $coordinates,
            default => null,
        };
        if (!is_array($polygons) || !self::isList($polygons) || $polygons === []) {
            throw new InvalidArgumentException('Expected a valid Polygon or MultiPolygon.');
        }
        $bounds = [INF, INF, -INF, -INF];
        foreach ($polygons as $rings) {
            if (!is_array($rings) || !self::isList($rings) || $rings === []) {
                throw new InvalidArgumentException('Each polygon must contain one or more rings.');
            }
            foreach ($rings as $ring) {
                if (!is_array($ring) || !self::isList($ring) || count($ring) < 4) {
                    throw new InvalidArgumentException('A polygon ring needs at least four positions.');
                }
                foreach ($ring as $position) {
                    if (!is_array($position) || !self::isList($position) || count($position) !== 2
                        || !self::coordinate($position[0], -180, 180) || !self::coordinate($position[1], -90, 90)
                        || ($local && ($position[0] < 120 || $position[0] > 121 || $position[1] < 16 || $position[1] > 17))) {
                        throw new InvalidArgumentException('Coordinates must be WGS84 longitude and latitude in that order.');
                    }
                    $bounds = [min($bounds[0], $position[0]), min($bounds[1], $position[1]), max($bounds[2], $position[0]), max($bounds[3], $position[1])];
                }
                if ($ring[0] != $ring[count($ring) - 1]) {
                    throw new InvalidArgumentException('Every polygon ring must be closed.');
                }
            }
        }
        return $bounds;
    }

    public static function coordinate(mixed $value, float $min, float $max): bool
    {
        return (is_int($value) || is_float($value)) && is_finite((float) $value) && $value >= $min && $value <= $max;
    }

    public static function issue(array &$issues, string $severity, string $record, string $message): void
    {
        $issues[] = compact('severity', 'record', 'message');
    }

    private static function url(array $input, string $key, bool $required = false): ?string
    {
        $url = self::text($input, $key, 1000, $required);
        if ($url !== '' && (filter_var($url, FILTER_VALIDATE_URL) === false || parse_url($url, PHP_URL_SCHEME) !== 'https')) {
            throw new InvalidArgumentException($key . ' must be a valid HTTPS URL.');
        }
        return $url ?: null;
    }

    private static function text(array $input, string $key, int $limit, bool $required = false, bool $verbatim = false): string
    {
        $value = $input[$key] ?? '';
        if (!is_string($value) || mb_strlen($value) > $limit || ($required && trim($value) === '')) {
            throw new InvalidArgumentException("Provide valid {$key} text, up to {$limit} characters.");
        }
        return $verbatim ? $value : trim($value);
    }
}
