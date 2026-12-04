<?php
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require_once __DIR__ . '/_listing-policy.php';
require_once dirname(__DIR__) . '/app/Support/PropertyNearby.php';
require_once dirname(__DIR__) . '/app/Support/PropertyEvidenceFiles.php';
require_once dirname(__DIR__) . '/app/Support/PropertyMediaSelection.php';
require_once dirname(__DIR__) . '/app/Support/NearbyBusinesses.php';
require_once dirname(__DIR__) . '/app/Support/BusinessOpportunities.php';
require_once dirname(__DIR__) . '/app/Support/TransportationAccessibilityService.php';
require_once dirname(__DIR__) . '/app/Support/LocalMarketIntelligenceService.php';
require_once dirname(__DIR__) . '/app/Support/ClimateRiskService.php';

api_handle(function (array $container): array {
    $method = request_method();
    $user = sfc_current_user();
    $propertyId = int_or_null($_GET['id'] ?? null);
    if ($propertyId === null || $propertyId < 1) {
        throw new InvalidArgumentException('A valid property id is required.');
    }
    if ($method === 'GET') {
        $property = $container['properties']->find($propertyId, $user);
        \App\Support\SiteMetrics::recordVisit($container['pdo']);
        $property = $container['decisionEngine']->decorateProperty($property, [
            'voteSummary' => $container['votes']->summaryMap([$propertyId])[$propertyId] ?? [],
            'messageSummary' => $container['messages']->propertySummaryMap([$propertyId])[$propertyId] ?? [],
        ]);
        $decorated = $container['clup']->decorateProperty($property, string_or_null($_GET['investmentType'] ?? null));
        $decorated['nearbyBusinesses'] = \App\Support\NearbyBusinesses::find($decorated, null, 60, 2500.0);
        $oppRadius = isset($_GET['opportunitiesRadius']) ? (float) $_GET['opportunitiesRadius'] : \App\Support\BusinessOpportunities::DEFAULT_RADIUS_METERS;
        $decorated['businessOpportunities'] = \App\Support\BusinessOpportunities::evaluate($decorated, $oppRadius);
        $decorated['transportationAccessibility'] = \App\Support\TransportationAccessibilityService::evaluate($decorated);
        $decorated['localMarketIntelligence'] = \App\Support\LocalMarketIntelligenceService::get($decorated);
        $decorated['climateRisk'] = \App\Support\ClimateRiskService::evaluate($decorated);
        $decorated['propertyCostScoring'] = \App\Support\PropertyAssessmentService::propertyCostScoringMetadata();
        // Attach live stored BIR DO 045-2019 schedule context for this property's barangay + real citywide system statistics (kept strictly separate from asking price).
        try {
            $landValues = $container['landValues'];
            $landValues->ensureDefaultBirSchedule(false);
            $overview = $landValues->overview();
            $atlasSummary = $overview['atlas']['summary'] ?? [];
            $barangayName = trim((string) ($decorated['barangay'] ?? ''));
            $barangaySchedule = null;
            if ($barangayName !== '') {
                $sched = $landValues->browseSchedule([
                    'barangay' => $barangayName,
                    'sort' => 'rate_desc',
                    'perPage' => 6,
                    'page' => 1,
                ]);
                $matchedAtlas = null;
                foreach ($overview['atlas']['barangays'] ?? [] as $bEntry) {
                    if (strcasecmp((string) ($bEntry['name'] ?? ''), $barangayName) === 0) {
                        $matchedAtlas = $bEntry;
                        break;
                    }
                }
                if (($sched['total'] ?? 0) > 0 || $matchedAtlas !== null) {
                    $barangaySchedule = [
                        'barangay' => $matchedAtlas['name'] ?? $barangayName,
                        'district' => $matchedAtlas['district'] ?? 'San Fernando City',
                        'rowCount' => (int) ($matchedAtlas['rowCount'] ?? $sched['total'] ?? 0),
                        'minRate' => isset($matchedAtlas['minRate']) ? (float) $matchedAtlas['minRate'] : null,
                        'maxRate' => isset($matchedAtlas['maxRate']) ? (float) $matchedAtlas['maxRate'] : null,
                        'dominantClass' => $matchedAtlas['dominantClass'] ?? null,
                        'classes' => $matchedAtlas['classes'] ?? [],
                        'topRows' => array_slice($sched['rows'] ?? [], 0, 4),
                        'source' => $sched['source'] ?? [
                            'document' => $atlasSummary['document'] ?? 'Department Order No. 045-2019',
                            'version' => 'San Fernando City, La Union, 3rd Revision',
                            'issuer' => 'Department of Finance / Bureau of Internal Revenue, RDO No. 3',
                            'effectiveDate' => $atlasSummary['effectiveDate'] ?? '2019-08-02',
                            'sourceUrl' => $atlasSummary['sourceUrl'] ?? null,
                        ],
                    ];
                }
            }
            $decorated['birBarangaySchedule'] = $barangaySchedule;
            $decorated['systemMarketStats'] = [
                'activeListings' => $container['properties']->publicListingCount(),
                'birTotalRows' => (int) ($atlasSummary['totalRows'] ?? 0),
                'birBarangayCount' => (int) ($atlasSummary['barangayCount'] ?? 0),
                'birPeakRate' => (float) ($atlasSummary['peakRate'] ?? 0),
                'birPeakBarangay' => $atlasSummary['peakBarangay'] ?? null,
                'birEffectiveDate' => $atlasSummary['effectiveDate'] ?? null,
            ];
        } catch (\Throwable) {
            // Keep property endpoint resilient if valuation schedules are unavailable.
        }
        return ['property' => $decorated];
    }
    if (!in_array($method, ['PUT', 'PATCH', 'DELETE'], true)) {
        return [405, ['error' => 'Method not allowed.']];
    }
    if ($user === null || (!sfc_can_manage_properties($user) && ($user['role'] ?? '') !== 'seller')) {
        return [403, ['error' => 'A department or approved broker account is required.']];
    }
    if (($user['role'] ?? '') === 'seller') {
        if (!sfc_broker_can_submit($user)) {
            return [403, ['error' => 'Verify your email and obtain approval of your complete broker application from an authorized CAO or LEBDO reviewer before managing listings.']];
        }
        if (!$container['properties']->isOwnedBySeller($propertyId, (int) $user['id'])) {
            return [403, ['error' => 'You may only manage your own listings.']];
        }
    }
    if (!sfc_can_manage_properties($user) && !sfc_broker_can_submit($user) && \App\Support\PropertyEvidenceFiles::uploadEntries($_FILES['evidence_files'] ?? null) !== []) {
        return [403, ['error' => 'A city department or approved broker account is required to attach assessment evidence.']];
    }
    $before = $container['properties']->find($propertyId, $user);
    if ($method === 'DELETE') {
        if (sfc_can_manage_properties($user)) {
            $container['properties']->delete($propertyId, $user);
            $property = $container['properties']->find($propertyId, $user);
        } else {
            $property = $container['properties']->archive($propertyId, $user);
        }
        return ['propertyId' => $propertyId, 'property' => $property];
    }
    $input = read_request_input();
    if (array_key_exists('action', $input)) {
        if ($input['action'] === 'archive') {
            return ['property' => $container['properties']->archive($propertyId, $user)];
        }
        if ($input['action'] === 'unarchive') {
            return ['property' => $container['properties']->unarchive($propertyId, $user)];
        }
        if (!sfc_can_manage_properties($user)) { return [403, ['error' => 'A city department account is required to manage property availability and deleted listings.']]; }
        if ($input['action'] === 'restore') {
            return ['property' => $container['properties']->restore($propertyId, $user)];
        }
        if ($input['action'] === 'availability' && is_string($input['status'] ?? null)) {
            return ['property' => $container['properties']->setAvailability($propertyId, $input['status'], $user)];
        }
        throw new InvalidArgumentException('Choose a valid property action.');
    }
    if (!empty($before['isDeleted'])) {
        throw new InvalidArgumentException('Restore this property from Deleted Listings before editing it.');
    }
    $payload = sfc_listing_payload($input, $user, false, $before);
    $payload = \App\Support\PropertyNearby::withUploads($payload, $_FILES);
    if (sfc_can_manage_properties($user)) {
        if (isset($input['authority_to_sell_status']) && is_string($input['authority_to_sell_status'])) {
            $targetStatus = strtolower(trim($input['authority_to_sell_status']));
            if (!in_array($targetStatus, ['pending_review', 'validated', 'rejected', 'requires_resubmission'], true)) {
                throw new InvalidArgumentException('Choose a valid Authority to Sell status.');
            }
            $note = trim((string) ($input['authority_to_sell_note'] ?? ''));
            if ($targetStatus === 'rejected' && $note === '') {
                throw new InvalidArgumentException('A reason is required when rejecting the Authority to Sell.');
            }
            $currentAuth = $before['authorityToSell'] ?? [];
            $fileId = $currentAuth['id'] ?? $currentAuth['fileId'] ?? null;
            if (!is_array($currentAuth) || empty($fileId)) {
                throw new InvalidArgumentException('No Authority to Sell document has been uploaded for this property.');
            }
            $currentAuth['id'] = $fileId;
            $currentAuth['fileId'] = $fileId;
            $currentAuth['status'] = $targetStatus;
            $currentAuth['reviewerId'] = (int) $user['id'];
            $currentAuth['reviewedByUserId'] = (int) $user['id'];
            $currentAuth['reviewerName'] = (string) ($user['name'] ?? 'City Reviewer');
            $currentAuth['reviewedByUserName'] = (string) ($user['name'] ?? 'City Reviewer');
            $currentAuth['reviewedAt'] = gmdate('Y-m-d H:i:s');
            $currentAuth['reviewNote'] = $note;
            $payload['authority_to_sell'] = $currentAuth;
        }
        if (array_key_exists('clup_verified', $input)) {
            $payload['clup_verified'] = filter_var($input['clup_verified'], FILTER_VALIDATE_BOOLEAN);
        }
    }
    if (isset($_FILES['authority_to_sell_file']) && is_array($_FILES['authority_to_sell_file']) && !empty($_FILES['authority_to_sell_file']['name'])) {
        $authRecord = \App\Support\PropertyAuthorityToSellFiles::stage($_FILES['authority_to_sell_file'], (int) $user['id']);
        if ($authRecord !== null) {
            $payload['authority_to_sell'] = $authRecord;
        }
    } elseif (($user['role'] ?? '') === 'seller' && empty($payload['authority_to_sell'])) {
        $existingAuth = $before['authorityToSell'] ?? [];
        $hasAuth = !empty($existingAuth) && !empty($existingAuth['id'] ?? $existingAuth['fileId'] ?? null);
        if (!$hasAuth && ($payload['approval_state'] ?? '') !== 'draft' && !empty($payload['approval_state'])) {
            return [422, ['error' => 'Upload proof of Authority to Sell / Lease before submitting this property for review.']];
        }
    }
    $uploadedImages = [];
    if (!empty($_FILES['image_files'])) {
        $uploadedImages = store_uploaded_property_images($_FILES['image_files']);
    } elseif (!empty($_FILES['image_file'])) {
        $single = store_uploaded_property_image($_FILES['image_file']);
        if ($single !== null) {
            $uploadedImages[] = $single;
        }
    }
    if ($uploadedImages !== []) {
        $payload['image_path'] = $uploadedImages[0];
        $payload['gallery_images'] = $uploadedImages;
    }
    $payload = \App\Support\PropertyMediaSelection::withUploads($payload, $input, $uploadedImages);
    $evidence = ['created' => []];
    if (sfc_can_manage_properties($user) || sfc_broker_can_submit($user)) {
        $evidence = \App\Support\PropertyEvidenceFiles::stage($_FILES['evidence_files'] ?? null, $before['parcel']['attachments'] ?? []);
        $payload['evidence_attachments'] = $evidence['attachments'];
    }
    try {
        $property = $container['properties']->update($propertyId, $payload, $user);
    } catch (Throwable $error) {
        \App\Support\PropertyEvidenceFiles::discard($evidence['created']);
        throw $error;
    }
    if (($before['approvalState'] ?? '') !== ($property['approvalState'] ?? '') && !empty($property['sellerUserId']) && ($user['role'] ?? '') === 'admin') {
        $container['notifications']->createForUsers([(int) $property['sellerUserId']], [
            'category' => 'operational', 'kind' => 'listing_review', 'priority' => 'normal', 'tone' => $property['approvalState'] === 'approved' ? 'success' : 'info',
            'icon' => 'propertyinfo', 'title' => 'Listing ' . str_replace('_', ' ', $property['approvalState']),
            'body' => $property['reviewNote'] ?: $property['name'], 'actionLabel' => 'View listings', 'actionUrl' => 'seller-dashboard.php',
            'actorUserId' => (int) $user['id'], 'propertyId' => $propertyId,
        ]);
    }
    $oldAuthStatus = $before['authorityToSell']['status'] ?? '';
    $newAuthStatus = $property['authorityToSell']['status'] ?? '';
    if ($oldAuthStatus !== $newAuthStatus && !empty($property['sellerUserId']) && sfc_can_manage_properties($user)) {
        $container['notifications']->createForUsers([(int) $property['sellerUserId']], [
            'category' => 'operational',
            'kind' => 'authority_to_sell_review',
            'priority' => $newAuthStatus === 'rejected' ? 'high' : 'normal',
            'tone' => $newAuthStatus === 'validated' ? 'success' : ($newAuthStatus === 'rejected' ? 'danger' : 'info'),
            'icon' => 'propertyinfo',
            'title' => 'Authority to Sell ' . str_replace('_', ' ', $newAuthStatus),
            'body' => $property['authorityToSell']['reviewNote'] ?: $property['name'],
            'actionLabel' => 'View listing',
            'actionUrl' => 'seller-dashboard.php',
            'actorUserId' => (int) $user['id'],
            'propertyId' => $propertyId,
        ]);
    }
    $container['line']->onListingUpdated($before, $property, $user);
    $decorated = $container['clup']->decorateProperty($container['decisionEngine']->decorateProperty($property));
    $decorated['nearbyBusinesses'] = \App\Support\NearbyBusinesses::find($decorated, null, 12, 2500.0);
    $decorated['businessOpportunities'] = \App\Support\BusinessOpportunities::evaluate($decorated, \App\Support\BusinessOpportunities::DEFAULT_RADIUS_METERS);
    return ['property' => $decorated];
});
