<?php
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use App\Support\PropertyParcel;

api_handle(function (array $container): array {
    $method = request_method();
    if (!in_array($method, ['GET', 'HEAD', 'POST'], true)) {
        header('Allow: GET, HEAD, POST, OPTIONS');
        return [405, ['error' => 'Method not allowed.']];
    }
    header('Cache-Control: no-store');
    $service = $container['landValues'];
    if ($method !== 'POST' && ($_GET['view'] ?? null) === 'map') {
        return ['map' => $service->map(), 'activities' => $service->activities(), 'overview' => $service->overview()];
    }
    if ($method !== 'POST' && ($_GET['view'] ?? null) === 'activities') {
        return ['activities' => $service->activities(), 'overview' => $service->overview()];
    }
    if ($method !== 'POST' && ($_GET['view'] ?? null) === 'schedule') {
        return ['schedule' => $service->browseSchedule($_GET), 'overview' => $service->overview()];
    }

    $input = $method === 'POST' ? read_json_input() : $_GET;
    $location = [];
    $listing = null;
    if (isset($input['propertyId'])) {
        $propertyId = int_or_null($input['propertyId']);
        if ($propertyId === null || $propertyId < 1) {
            throw new InvalidArgumentException('A valid property ID is required.');
        }
        $listing = $container['properties']->landValueLocation($propertyId, sfc_current_user());
        $location = array_intersect_key($listing, array_flip(['lat', 'lng', 'geometry', 'barangay']));
    } else {
        $lat = float_or_null($input['lat'] ?? null);
        $lng = float_or_null($input['lng'] ?? null);
        if (isset($input['lat']) || isset($input['lng'])) {
            if (!PropertyParcel::isInSanFernandoExtent($lat, $lng)) {
                throw new InvalidArgumentException('Choose a location in San Fernando City, La Union.');
            }
            $location = ['lat' => $lat, 'lng' => $lng];
        }
        if ($method === 'POST' && isset($input['geometry'])) {
            $boundary = PropertyParcel::boundary(['type' => 'Feature', 'geometry' => $input['geometry']]);
            foreach ($boundary['geometry']['coordinates'][0] ?? [] as [$vertexLng, $vertexLat]) {
                if (!PropertyParcel::isInSanFernandoExtent($vertexLat, $vertexLng)) {
                    throw new InvalidArgumentException('Use a parcel boundary in San Fernando City, La Union.');
                }
            }
            $location['geometry'] = $boundary['geometry'] ?? null;
        }
    }

    foreach (['q', 'barangay', 'street', 'vicinity', 'frontage', 'classCode', 'activity', 'unit'] as $key) {
        $value = $input[$key] ?? '';
        if (!is_string($value) || mb_strlen($value) > 180) {
            throw new InvalidArgumentException('Enter search fields of 180 characters or fewer.');
        }
        $input[$key] = trim($value);
        if ($input[$key] !== '' && !in_array($key, ['activity', 'unit'], true)) {
            // A listed property's barangay remains authoritative for this lookup.
            if ($key !== 'barangay' || empty($listing['barangay'])) {
                $location[$key] = $input[$key];
            }
        }
    }
    $unit = $input['unit'] ?: 'm2';
    if (!in_array($unit, ['m2', 'ha'], true)) {
        throw new InvalidArgumentException('Choose square meters or hectares.');
    }

    return $service->lookup($location, $input['activity'] ?: null, $unit) + ['listing' => $listing];
});
