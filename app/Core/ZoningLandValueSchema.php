<?php
declare(strict_types=1);

namespace App\Core;

use PDO;
use RuntimeException;

final class ZoningLandValueSchema
{
    public const SOURCE = __DIR__ . '/../../database/zoning-land-values.sql';

    public static function ensure(PDO $pdo): void
    {
        $sql = file_get_contents(self::SOURCE);
        if ($sql === false) {
            throw new RuntimeException('The zoning and land value migration source is unavailable.');
        }
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
            $pdo->exec($statement);
        }
        // Ensure system-seeded BIR imports work even before any user accounts exist.
        $datasetsDef = $pdo->query('SHOW CREATE TABLE zoning_land_value_datasets')->fetch(PDO::FETCH_NUM)[1] ?? '';
        if (str_contains($datasetsDef, '`created_by` int(11) NOT NULL') || str_contains($datasetsDef, '`created_by` int NOT NULL')) {
            $pdo->exec('ALTER TABLE zoning_land_value_datasets MODIFY COLUMN created_by INT NULL');
        }
        $eventsDef = $pdo->query('SHOW CREATE TABLE zoning_land_value_events')->fetch(PDO::FETCH_NUM)[1] ?? '';
        if (str_contains($eventsDef, '`actor_id` int(11) NOT NULL') || str_contains($eventsDef, '`actor_id` int NOT NULL')) {
            $pdo->exec('ALTER TABLE zoning_land_value_events MODIFY COLUMN actor_id INT NULL');
        }
        if (!SchemaManager::columnExists($pdo, 'properties', 'land_value_reference_id')) {
            $pdo->exec('ALTER TABLE properties ADD COLUMN land_value_reference_id BIGINT UNSIGNED NULL');
        }
        $definition = $pdo->query('SHOW CREATE TABLE properties')->fetch(PDO::FETCH_NUM)[1] ?? '';
        if (!str_contains($definition, 'CONSTRAINT `fk_properties_land_value_reference`')) {
            $pdo->exec('ALTER TABLE properties ADD CONSTRAINT fk_properties_land_value_reference
                FOREIGN KEY (land_value_reference_id) REFERENCES zoning_land_value_rows(id)');
        }
    }

    public static function migrate(PDO $pdo): bool
    {
        return SchemaMigrationRunner::run($pdo, 'zoning-land-values', [__FILE__, self::SOURCE],
            static fn () => self::ensure($pdo));
    }
}
