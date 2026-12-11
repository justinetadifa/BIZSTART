<?php
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

api_handle(function (array $container): array {
    if (!in_array(request_method(), ['GET', 'HEAD'], true)) {
        header('Allow: GET, HEAD, OPTIONS');
        return [405, ['error' => 'Method not allowed.']];
    }

    header('Cache-Control: no-store');
    $scriptName = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/api/city-map-listings.php'));
    $base = rtrim(dirname($scriptName, 2), '/.');
    $feed = $container['properties']->publicMapListings();
    foreach ($feed['listings'] as &$listing) {
        $listing['listing_url'] = $base . '/property-details.php?id=' . $listing['id'];
        $image = ltrim($listing['image_url'], '/');
        $listing['image_url'] = preg_match('~^assets/(?:uploads/properties|images)/[a-z0-9_.() -]+\.(?:jpe?g|png|webp|gif|avif)$~iD', $image)
            ? $base . '/' . $image
            : null;
    }
    unset($listing);

    try {
        if (isset($container['landValues'])) {
            $overview = $container['landValues']->overview();
            if (!empty($overview['atlas']['barangays'])) {
                $feed['bir_atlas'] = [
                    'summary' => $overview['atlas']['summary'] ?? null,
                    'barangays' => $overview['atlas']['barangays'],
                    'hub_url' => $base . '/zoning-land-values.php',
                ];
            }
        }
    } catch (\Throwable) {
        // Keep listings endpoint resilient when BIR schedule tables are unavailable.
    }

    $feed['hazards_url'] = $base . '/api/hazards.php';
    $feed['compare_url'] = $base . '/compare-decision.php';

    return $feed;
});
