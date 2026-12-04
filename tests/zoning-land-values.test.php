<?php
declare(strict_types=1);

use App\Core\ZoningLandValueSchema;
use App\Core\SchemaManager;
use App\Repositories\AuditLogRepository;
use App\Repositories\PropertyRepository;
use App\Support\PropertyAssessmentService;
use App\Support\ZoningLandValueService;

require_once __DIR__ . '/../app/Support/helpers.php';
spl_autoload_register(static function (string $class): void {
    if (str_starts_with($class, 'App\\')) {
        $file = __DIR__ . '/../app/' . str_replace('\\', '/', substr($class, 4)) . '.php';
        if (is_file($file)) {
            require_once $file;
        }
    }
});

$config = (require __DIR__ . '/../app/config.php')['db'];
$pdo = new PDO(sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $config['host'], $config['port']), $config['user'], $config['pass'], [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
]);
$schema = 'locus_zlv_test_' . bin2hex(random_bytes(6));
$checks = 0;
function check(bool $condition, string $description): void
{
    global $checks;
    if (!$condition) {
        throw new RuntimeException($description);
    }
    $checks++;
}

function rectangle(float $west, float $south, float $east, float $north): array
{
    return ['type' => 'Polygon', 'coordinates' => [[[$west, $south], [$east, $south], [$east, $north], [$west, $north], [$west, $south]]]];
}

function district(string $code, string $category, array $geometry, bool $overlay = false): array
{
    return ['type' => 'Feature', 'geometry' => $geometry, 'properties' => [
        'districtCode' => $code, 'districtName' => "$category test district", 'category' => $category,
        'ordinance' => 'Test ordinance', 'provision' => 'Section 3', 'isOverlay' => $overlay,
    ]];
}

$pdo->exec("CREATE DATABASE `$schema` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
try {
    $pdo->exec("USE `$schema`");
    $sql = file_get_contents(__DIR__ . '/../database/schema.sql');
    $sql = substr($sql, strpos($sql, 'CREATE TABLE IF NOT EXISTS site_metrics'));
    $pdo->exec($sql);
    SchemaManager::ensure($pdo);
    ZoningLandValueSchema::migrate($pdo);
    check(!ZoningLandValueSchema::migrate($pdo), 'Migration is idempotent.');
    $pdo->exec("INSERT INTO users (id, role, name, email, password_hash, department) VALUES
        (1, 'admin', 'Source Test Reviewer', 'source-test@example.test', 'unused', 'CICTO'),
        (2, 'seller', 'Source Test Broker', 'broker-test@example.test', 'unused', NULL)");
    $service = new ZoningLandValueService($pdo);

    $official = json_decode(file_get_contents(__DIR__ . '/../data/official-sources/bir-rdo3-do-045-2019-san-fernando-la-union.json'), true, 512, JSON_THROW_ON_ERROR);
    $bir = $service->import($official, 1);
    check($bir['recordCount'] === 1542 && $bir['errorCount'] === 0 && $bir['warningCount'] === 19, 'Official BIR import provenance and counts.');
    check($service->import($official, 1)['id'] === $bir['id'], 'Repeated uploads reuse the same immutable version.');
    $address = ['barangay' => 'Barangay I', 'street' => 'National Road / Quezon Avenue', 'vicinity' => 'Selwyn-Ma-Cho Temple'];
    $draftRow = (int) $pdo->query('SELECT MIN(id) FROM zoning_land_value_rows')->fetchColumn();
    check($service->lookup($address)['valuation']['references'] === [], 'Public lookup hides imported draft values.');
    check($service->attachableReference($draftRow) === null && $service->attachedReference($draftRow) === null, 'Broker and historical lookups hide draft IDs.');
    $service->verify($bir['id'], 1);
    check($service->lookup($address)['valuation']['references'] === [], 'Verified drafts remain private until publication.');
    $published = $service->publish($bir['id'], 1);
    check(array_column($published['events'], 'action') === ['imported', 'verified', 'published'], 'Publication records the audit trail.');
    check(array_column($published['events'], 'actorId') === [1, 1, 1], 'Source audit records the actor of each stage.');
    $values = $service->lookup($address)['valuation'];
    $rows = array_column($values['references'], null, 'row');
    check($values['status'] === 'needs_verification' && $rows[17160]['match'] === 'possible' && $rows[17161]['match'] === 'possible', 'An ambiguous descriptive address produces possible rows.');
    check($rows[17160]['rate'] === 30112.0 && $rows[17161]['rate'] === 26207.0 && $rows[17160]['classCode'] === '**CR' && $rows[17161]['classCode'] === '**RR', 'Two rates on one street differ by official class.');
    check($rows[17161]['street'] === '' && $rows[17161]['effectiveStreet'] === 'NATIONAL ROAD / QUEZON AVENUE' && $rows[17161]['worksheet'] === 'Sheet 8 (DO 045-19) ', 'Original worksheet fields and continuation context are retained.');
    $landValueId = $rows[17160]['id'];
    $converted = array_column($service->lookup($address, null, 'ha')['valuation']['references'], null, 'row')[17160];
    check($converted['rate'] === 301120000.0 && $converted['sourceRate'] === 30112 && $converted['unit'] === 'ha', 'Square-meter rate converts to hectares and preserves source.');

    PropertyAssessmentService::configureDatabase($pdo);
    $properties = new PropertyRepository($pdo, new AuditLogRepository($pdo));
    $broker = ['role' => 'seller', 'id' => 2, 'name' => 'Source Test Broker'];
    $listing = $properties->create([
        'property_name' => 'Reference review listing', 'category' => 'Land', 'property_type' => 'commercial',
        'barangay' => 'Barangay I', 'approval_state' => 'draft', 'seller_user_id' => 2, 'price' => '876543', 'land_area' => '0.05',
        'land_value_reference_id' => (string) $landValueId,
    ], $broker);
    check($listing['landValueReference']['id'] === $landValueId && (float) $listing['salePrice'] === 876543.0, 'Broker attaches a published source separately from the asking price.');

    $replacement = array_diff_key($official, array_flip(['sourceChecksumSha256', 'sourceNotes', 'rows']));
    $replacement['version'] = 'Test replacement';
    $replacement['effectiveDate'] = '2025-01-01';
    $replacement['replacesDatasetId'] = $bir['id'];
    $record = ['city' => 'City of San Fernando, La Union', 'barangay' => 'Barangay I', 'street' => 'Test Street',
        'vicinity' => 'Test segment', 'matchVicinity' => 'Test segment', 'classCode' => 'RR', 'rate' => 1250, 'unit' => 'SQ.M.', 'worksheet' => 'Test worksheet',
        'row' => 1, 'coverageType' => 'segment'];
    $linear = array_replace($record, ['classCode' => 'LM', 'unit' => 'linear meter', 'row' => 2]);
    $replacement['rows'] = [$record, $linear];
    $next = $service->import($replacement, 1);
    check($next['recordCount'] === 2 && $next['errorCount'] === 0, 'Replacement package contains two valid staged rows.');
    $draftReference = (int) $pdo->query('SELECT MAX(id) FROM zoning_land_value_rows')->fetchColumn();
    try {
        $properties->update($listing['id'], ['land_value_reference_id' => $draftReference, 'price' => '2'], $broker);
        check(false, 'Draft reference accepted on a listing.');
    } catch (InvalidArgumentException $expected) {
        check((float) $properties->find($listing['id'], $broker)['salePrice'] === 876543.0, 'Invalid attachment rolls back the whole edit.');
    }
    $service->verify($next['id'], 1);
    $service->publish($next['id'], 1);
    $updated = $properties->update($listing['id'], ['land_value_reference_id' => $landValueId], $broker);
    check($updated['landValueReference']['source']['current'] === false && $updated['landValueReference']['source']['id'] === $bir['id'], 'Replacement preserves the original source on an existing listing.');
    check($service->attachableReference($landValueId) === null, 'Superseded rows cannot be newly attached.');
    $testAddress = ['barangay' => 'Barangay I', 'street' => 'Test Street', 'vicinity' => 'Test segment'];
    check($service->lookup($testAddress)['valuation']['status'] === 'needs_verification', 'Omitting class keeps matching coverage ambiguous.');
    check($service->lookup($testAddress + ['classCode' => 'RR'])['valuation']['status'] === 'exact', 'Complete field match can return an exact rate.');
    $linearResult = $service->lookup($testAddress + ['classCode' => 'LM'], null, 'ha')['valuation']['references'][0];
    check($linearResult['unit'] === 'linear_m' && $linearResult['rate'] === 1250.0 && $linearResult['ratePerHectare'] === null, 'Linear meters never convert to an area rate.');

    $zoning = [
        'kind' => 'zoning', 'issuer' => 'Test office', 'document' => 'Test ordinance', 'version' => 'Test revision',
        'effectiveDate' => '2020-01-01', 'sourceUrl' => 'https://www.sanfernandocity.gov.ph/',
        'certificationReference' => 'Test certification', 'overlayCoverageConfirmed' => true, 'sourceCrs' => 'EPSG:4326',
        'geojson' => ['type' => 'FeatureCollection', 'features' => [
            district('C-Test', 'Commercial', rectangle(120.31, 16.61, 120.32, 16.62)),
            district('I-Test', 'Industrial', rectangle(120.32, 16.61, 120.33, 16.62)),
            district('O-Test', 'Overlay', rectangle(120.312, 16.612, 120.313, 16.613), true),
        ]],
        'rules' => [[
            'districtCode' => 'C-Test', 'activityCode' => 'retail_convenience', 'status' => 'conditional',
            'conditions' => ['Observe the test setback.'], 'ordinance' => 'Test ordinance', 'provision' => 'Section 7',
        ]],
    ];
    $mapImport = $service->import($zoning, 1);
    check($mapImport['errorCount'] === 0, 'Valid GeoJSON and zoning rules import successfully.');
    check($service->map()['geojson']['features'] === [], 'Draft zoning is invisible to map users.');
    $service->verify($mapImport['id'], 1);
    $service->publish($mapImport['id'], 1);
    check(count($service->map()['geojson']['features']) === 3, 'Published zoning map has verified districts and overlay.');
    $single = $service->lookup(['lat' => 16.615, 'lng' => 120.315], 'retail_convenience')['zoning'];
    check($single['districts'][0]['code'] === 'C-Test' && $single['businessUse']['status'] === 'conditional' && $single['businessUse']['provision'] === 'Section 7', 'Single district business check returns the rule and provision.');
    $split = $service->lookup(['geometry' => rectangle(120.319, 16.615, 120.321, 16.617)], 'retail_convenience')['zoning'];
    check(count($split['districts']) === 2 && $split['status'] === 'needs_verification' && $split['businessUse']['status'] === 'needs_verification', 'Split zoning is flagged and business rules need verification.');
    $overlay = $service->lookup(['lat' => 16.6125, 'lng' => 120.3125], 'retail_convenience')['zoning'];
    check(count($overlay['overlays']) === 1 && $overlay['businessUse']['status'] === 'needs_verification', 'Overlay routes the business use for verification.');

    // Verify zero-upload automatic setup from a completely empty database (even with zero users).
    $emptySchema = 'locus_zlv_empty_' . bin2hex(random_bytes(6));
    $pdo->exec("CREATE DATABASE `$emptySchema` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    try {
        $pdo->exec("USE `$emptySchema`");
        $pdo->exec($sql);
        SchemaManager::ensure($pdo);
        ZoningLandValueSchema::migrate($pdo);
        $emptyService = new ZoningLandValueService($pdo);
        $first = $emptyService->ensureDefaultBirSchedule(false);
        check($first['ok'] === true && $first['changed'] === true && (int) $first['sync']['recordCount'] === 1542 && (int) $first['sync']['barangayCount'] === 59, 'Empty DB setup loads 1,542 official BIR rows across 59 barangays without uploads.');
        $second = $emptyService->ensureDefaultBirSchedule(false);
        check($second['ok'] === true && $second['changed'] === false && (int) $pdo->query('SELECT COUNT(*) FROM zoning_land_value_rows')->fetchColumn() === 1542 && (int) $pdo->query('SELECT COUNT(*) FROM zoning_land_value_datasets')->fetchColumn() === 1, 'Repeated setup is idempotent and creates zero duplicates.');
        $failed = $emptyService->ensureDefaultBirSchedule(true, null, null, ['https://127.0.0.1:1/nonexistent-bir.zip']);
        check($failed['ok'] === false && $failed['sync']['lastStatus'] === 'failed' && !empty($failed['sync']['lastError']) && (int) $failed['sync']['recordCount'] === 1542, 'Failed update keeps last verified schedule active and records the error.');
        $streetLookup = $emptyService->lookup(['q' => 'Rizal Avenue'])['valuation'];
        check($streetLookup['status'] === 'needs_verification' && count($streetLookup['references']) >= 5 && !empty($streetLookup['confirmations']), 'Valuation search works without a zoning map and explains what to confirm.');
        $quezonLookup = $emptyService->lookup(['q' => 'Quezon Avenue'])['valuation'];
        $quezonRows = array_column($quezonLookup['references'], null, 'row');
        check(isset($quezonRows[17159]) && $quezonRows[17159]['rate'] === 31567.0 && $quezonRows[17159]['source']['effectiveDate'] === '2019-08-02', 'Quezon Avenue lookup returns exact official BIR rate and effective date.');
    } finally {
        $pdo->exec("DROP DATABASE `$emptySchema`");
        $pdo->exec("USE `$schema`");
    }
    echo "Zoning & Land Values: $checks checks passed in a disposable MariaDB/MySQL schema.\n";
} finally {
    $pdo->exec("DROP DATABASE `$schema`");
}
