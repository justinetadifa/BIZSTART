<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

use App\Core\Database;
use App\Core\SchemaManager;
use App\Core\ZoningLandValueSchema;
use App\Support\ZoningLandValueService;

$root = dirname(__DIR__);
spl_autoload_register(static function (string $class) use ($root): void {
    if (str_starts_with($class, 'App\\')) {
        $file = $root . '/app/' . str_replace('\\', '/', substr($class, 4)) . '.php';
        if (is_file($file)) {
            require_once $file;
        }
    }
});

$args = array_slice($argv, 1);
$mode = '--dry-run';
$offline = false;
$forceRefresh = false;

foreach ($args as $arg) {
    if ($arg === '--help') {
        echo "Usage: php database/migrate-zoning-land-values.php [--dry-run|--apply] [--offline] [--refresh]\n";
        echo "  --apply    Create/update tables and automatically import + publish the official BIR DO 045-2019 schedule.\n";
        echo "  --offline  Skip live BIR download and seed from the validated packaged schedule.\n";
        echo "  --refresh  Force a live check against the official BIR workbook even if already seeded.\n";
        exit;
    }
    if (in_array($arg, ['--dry-run', '--apply'], true)) {
        $mode = $arg;
    } elseif ($arg === '--offline') {
        $offline = true;
    } elseif ($arg === '--refresh') {
        $forceRefresh = true;
    } else {
        fwrite(STDERR, "Unknown option: {$arg}. Use --help for usage.\n");
        exit(2);
    }
}

$config = require $root . '/app/config.php';
$config['db']['auto_create'] = false;

try {
    $pdo = (new Database($config['db']))->pdo();
    if (!SchemaManager::tableExists($pdo, 'users') || !SchemaManager::tableExists($pdo, 'properties')) {
        throw new RuntimeException('Set up the application schema before running this migration.');
    }
    if ($mode === '--apply') {
        ZoningLandValueSchema::migrate($pdo);
        $service = new ZoningLandValueService($pdo);
        $tryLive = !$offline && ($forceRefresh || $service->syncStatus('bir')['datasetId'] === null);
        $result = $service->ensureDefaultBirSchedule($tryLive);
        $sync = $result['sync'];
        echo sprintf(
            "Zoning & Land Values ready: %s (%s) — %d rows across %d barangays (effective %s, status: %s).\n",
            $sync['document'] ?? 'BIR DO 045-2019',
            $sync['version'] ?? 'San Fernando City, La Union',
            (int) ($sync['recordCount'] ?? 0),
            (int) ($sync['barangayCount'] ?? 0),
            $sync['effectiveDate'] ?? 'n/a',
            $result['status']
        );
        if (!empty($result['error'])) {
            fwrite(STDERR, "Note: {$result['error']}\n");
        }
        exit;
    }

    foreach (['datasets', 'rows', 'districts', 'rules', 'events', 'publications', 'sync_status'] as $suffix) {
        $table = 'zoning_land_value_' . $suffix;
        echo (SchemaManager::tableExists($pdo, $table) ? 'Present: ' : 'Pending: ') . $table . "\n";
    }
    echo (SchemaManager::columnExists($pdo, 'properties', 'land_value_reference_id') ? 'Present: ' : 'Pending: ')
        . "properties.land_value_reference_id\n";
    if (SchemaManager::tableExists($pdo, 'zoning_land_value_datasets')) {
        $sync = (new ZoningLandValueService($pdo))->syncStatus('bir');
        echo $sync['datasetId'] !== null
            ? sprintf("Active BIR schedule: %s (%d rows across %d barangays, effective %s)\n", $sync['document'], $sync['recordCount'], $sync['barangayCount'], $sync['effectiveDate'])
            : "Pending: Default BIR DO 045-2019 schedule (will auto-download & seed on --apply)\n";
    }
} catch (Throwable $exception) {
    fwrite(STDERR, $exception->getMessage() . "\n");
    exit(1);
}
