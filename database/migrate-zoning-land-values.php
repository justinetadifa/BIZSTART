<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

use App\Core\Database;
use App\Core\SchemaManager;
use App\Core\ZoningLandValueSchema;

$root = dirname(__DIR__);
foreach (['Database', 'SchemaManager', 'SchemaMigrationRunner', 'ZoningLandValueSchema'] as $class) {
    require_once $root . '/app/Core/' . $class . '.php';
}
$mode = $argv[1] ?? '--dry-run';
if ($mode === '--help') {
    echo "Usage: php database/migrate-zoning-land-values.php [--dry-run|--apply]\n";
    exit;
}
if (count($argv) > 2 || !in_array($mode, ['--dry-run', '--apply'], true)) {
    fwrite(STDERR, "Choose --dry-run or --apply.\n");
    exit(2);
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
        echo "Zoning and land value schema is ready. No source records were seeded.\n";
        exit;
    }

    foreach (['datasets', 'rows', 'districts', 'rules', 'events', 'publications'] as $suffix) {
        $table = 'zoning_land_value_' . $suffix;
        echo (SchemaManager::tableExists($pdo, $table) ? 'Present: ' : 'Pending: ') . $table . "\n";
    }
    echo (SchemaManager::columnExists($pdo, 'properties', 'land_value_reference_id') ? 'Present: ' : 'Pending: ')
        . "properties.land_value_reference_id\n";
} catch (Throwable $exception) {
    fwrite(STDERR, $exception->getMessage() . "\n");
    exit(1);
}
