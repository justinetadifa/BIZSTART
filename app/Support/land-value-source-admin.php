<?php
declare(strict_types=1);

function sfc_can_manage_land_value_sources(?array $user): bool
{
    return $user !== null && sfc_account_can_authenticate($user) && (
        sfc_can_administer_city($user) || sfc_admin_department($user) === 'ASSESSOR'
    );
}

function sfc_read_land_value_source_upload(?array $file): array
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new InvalidArgumentException('Choose the dataset file and check that it fits the server upload limit.');
    }
    $path = $file['tmp_name'] ?? '';
    if (!is_string($path) || !is_uploaded_file($path)) {
        throw new InvalidArgumentException('The dataset file could not be read.');
    }
    $extension = strtolower(pathinfo((string) ($file['name'] ?? ''), PATHINFO_EXTENSION));
    if (!in_array($extension, ['json', 'geojson'], true)) {
        throw new InvalidArgumentException('Use a JSON source package or an approved GeoJSON file with its JSON source package.');
    }
    return sfc_read_land_value_source_json($path);
}

function sfc_read_land_value_source_json(string $path): array
{
    $contents = file_get_contents($path);
    if ($contents === false) {
        throw new InvalidArgumentException('The dataset file could not be read.');
    }
    if (str_starts_with($contents, "\xEF\xBB\xBF")) {
        $contents = substr($contents, 3);
    }
    try {
        $payload = json_decode($contents, true, 128, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
    } catch (JsonException $exception) {
        throw new InvalidArgumentException('The dataset file contains invalid JSON. ' . $exception->getMessage(), 0, $exception);
    }
    if (!str_starts_with(ltrim($contents), '{') || !is_array($payload)) {
        throw new InvalidArgumentException('The dataset file must contain a JSON object.');
    }
    return $payload;
}

function sfc_land_value_source_upload_payload(array $files): array
{
    $payload = sfc_read_land_value_source_upload($files['source_package'] ?? null);
    $geojson = $files['zoning_geojson'] ?? null;
    if (($geojson['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return $payload;
    }
    if (($payload['kind'] ?? '') !== 'zoning' || array_key_exists('geojson', $payload)) {
        throw new InvalidArgumentException('Use the separate GeoJSON field with a zoning source package that does not already contain geometry.');
    }
    $payload['geojson'] = sfc_read_land_value_source_upload($geojson);
    return $payload;
}
