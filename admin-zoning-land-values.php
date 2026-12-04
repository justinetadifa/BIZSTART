<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/land-value-source-admin.php';
require_once __DIR__ . '/app/Support/land-values-composition-card.php';

$context = sfc_web_context();
$user = $context['user'];
if ($user === null) {
    header('Location: ' . sfc_path('/admin-login.php'));
    exit;
}
if (!sfc_can_manage_land_value_sources($user)) {
    http_response_code(403);
    exit('An authorized CICTO or City Assessor account is required.');
}
header('Cache-Control: private, no-store, max-age=0');

$pageUrl = sfc_path('/admin-zoning-land-values.php');
$canPublish = sfc_can_administer_city($user);
$service = sfc_app_container()['landValues'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$id = (int) filter_var($_GET['id'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$message = $_SESSION['sfc_land_value_source_message'] ?? '';
$flashError = $_SESSION['sfc_land_value_source_error'] ?? '';
unset($_SESSION['sfc_land_value_source_message'], $_SESSION['sfc_land_value_source_error']);
$error = $flashError;
$dataset = null;
$datasets = [];
$birSync = [];
$overview = [];

if ($method === 'POST') {
    try {
        if ($_POST === [] && $_FILES === []) {
            throw new InvalidArgumentException('The request could not be received. Check the server upload and request size limits.');
        }
        if (!sfc_verify_csrf_request()) {
            http_response_code(419);
            throw new InvalidArgumentException('Your security token expired. Refresh the page and try again.');
        }
        $actorId = (int) $user['id'];
        $actorName = trim((string) ($user['name'] ?? '')) ?: null;
        $action = $_POST['action'] ?? '';

        if ($action === 'refresh_bir') {
            $result = $service->ensureDefaultBirSchedule(true, $actorId, $actorName);
            if ($result['ok']) {
                $sync = $result['sync'];
                $rowCount = number_format((int) ($sync['recordCount'] ?? 0));
                $barangayCount = (int) ($sync['barangayCount'] ?? 0);
                $_SESSION['sfc_land_value_source_message'] = $result['changed']
                    ? "Official BIR schedule refreshed and active ({$rowCount} rows across {$barangayCount} barangays)."
                    : "Official BIR workbook checked: stored schedule is already up to date ({$rowCount} rows across {$barangayCount} barangays).";
                if (!empty($result['error'])) {
                    $_SESSION['sfc_land_value_source_error'] = $result['error'];
                }
            } else {
                $_SESSION['sfc_land_value_source_error'] = 'Official BIR update failed: ' . ($result['error'] ?? 'Unknown error.')
                    . ' The last verified BIR schedule remains active and available.';
            }
            $redirectId = (int) ($result['dataset']['id'] ?? ($result['sync']['datasetId'] ?? 0));
            header('Location: ' . $pageUrl . ($redirectId > 0 ? '?id=' . $redirectId : ''), true, 303);
            exit;
        } elseif ($action === 'import') {
            $payload = sfc_land_value_source_upload_payload($_FILES);
            if (!$canPublish && !in_array($payload['kind'] ?? '', ['bir', 'smv'], true)) {
                http_response_code(403);
                throw new InvalidArgumentException('City Assessor authorization covers BIR and Schedule of Market Values packages.');
            }
            $saved = $service->import($payload, $actorId, $actorName);
            $success = $saved['status'] === 'draft'
                ? 'Source package staged for review below.'
                : 'This package matches an existing source version.';
        } elseif ($action === 'verify' || $action === 'publish') {
            $id = (int) filter_var($_POST['dataset_id'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if ($id === 0) {
                throw new InvalidArgumentException('Select a source version.');
            }
            $dataset = $service->dataset($id);
            if (!$canPublish && ($action === 'publish' || $dataset['kind'] === 'zoning')) {
                http_response_code(403);
                throw new InvalidArgumentException('CICTO authorization is required for this source action.');
            }
            if ($action === 'verify') {
                if (($_POST['review_confirmed'] ?? '') !== '1') {
                    throw new InvalidArgumentException('Confirm that you checked the official source and reviewed the validation findings.');
                }
                $saved = $service->verify($id, $actorId, $actorName);
                $success = 'Source version verified.';
            } else {
                $saved = $service->publish($id, $actorId, $actorName);
                $success = 'Source version published.';
            }
        } else {
            throw new InvalidArgumentException('Choose a source action.');
        }
        $_SESSION['sfc_land_value_source_message'] = $success;
        header('Location: ' . $pageUrl . '?id=' . (int) $saved['id'] . '#land-source-review-title', true, 303);
        exit;
    } catch (PDOException $exception) {
        error_log('[LOCUS-SF source administration] ' . $exception->getMessage());
        http_response_code(503);
        $error = 'Source records could not be saved. Check database connectivity and the Zoning & Land Value Sources migration.';
    } catch (OutOfBoundsException $exception) {
        http_response_code(404);
        $error = $exception->getMessage();
    } catch (InvalidArgumentException|DomainException|RuntimeException $exception) {
        if (http_response_code() === 200 || http_response_code() === false) {
            http_response_code(422);
        }
        $error = $exception->getMessage();
    }
} elseif (!in_array($method, ['GET', 'HEAD'], true)) {
    header('Allow: GET, HEAD, POST');
    http_response_code(405);
    exit('Method not allowed.');
}

try {
    // Ensure the default BIR DO 045-2019 schedule is initialized automatically with zero uploads.
    $service->ensureDefaultBirSchedule(false);
    $overview = $service->overview();
    $birSync = $overview['birSync'] ?? $service->syncStatus('bir');
    $datasets = $service->datasets();
    if ($id === 0 && !empty($birSync['datasetId'])) {
        $id = (int) $birSync['datasetId'];
    }
    if ($id > 0 && $dataset === null) {
        $dataset = $service->dataset($id);
    }
} catch (PDOException $exception) {
    error_log('[LOCUS-SF source administration] ' . $exception->getMessage());
    http_response_code(503);
    $error = 'Source records are unavailable. Check database connectivity and the Zoning & Land Value Sources migration.';
} catch (OutOfBoundsException $exception) {
    http_response_code(404);
    $error = $exception->getMessage();
} catch (Throwable $exception) {
    $error = $exception->getMessage();
}

$e = static fn (mixed $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$countLabel = static fn (int $count, string $label): string => number_format($count) . ' ' . $label . ($count === 1 ? '' : 's');
$kinds = ['zoning' => 'Official zoning', 'bir' => 'BIR zonal values', 'smv' => 'Schedule of Market Values'];
$localTimezone = new DateTimeZone('Asia/Manila');
$today = (new DateTimeImmutable('now', $localTimezone))->format('Y-m-d');
$eventTime = static function (?string $value) use ($localTimezone): string {
    if ($value === null || trim($value) === '') {
        return 'Not checked yet';
    }
    try {
        $dt = new DateTimeImmutable($value);
        return $dt->setTimezone($localTimezone)->format('M j, Y, g:i A') . ' PHT';
    } catch (Throwable) {
        return $value;
    }
};
$stateLabel = static function (array $row) use ($today): string {
    if ($row['status'] !== 'published' || !empty($row['current'])) {
        return !empty($row['current']) ? 'Active' : ucfirst($row['status']);
    }
    return $row['effectiveDate'] > $today ? 'Scheduled' : 'Historical';
};
$publishedSource = static function (mixed $url): bool {
    return is_string($url) && filter_var($url, FILTER_VALIDATE_URL) !== false
        && strtolower((string) parse_url($url, PHP_URL_SCHEME)) === 'https';
};
$previewFeatures = [];
foreach ($dataset['preview']['districts'] ?? [] as $district) {
    if (isset($district['geometry'])) {
        $previewFeatures[] = [
            'type' => 'Feature',
            'geometry' => $district['geometry'],
            'properties' => array_intersect_key($district, array_flip(['districtCode', 'districtName', 'isOverlay'])),
        ];
    }
}
$selectedKind = $dataset['kind'] ?? '';
$csrf = sfc_csrf_token();
sfc_render_head('Zoning & Land Value Sources | LOCUS-SF', $context, ['page' => 'city-zoning-source-admin', 'role' => 'admin']);
sfc_render_header($context);
?>
<link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/admin-workspace.css<?= sfc_asset_version('css/admin-workspace.css') ?>">
<link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/admin-zoning-land-values.css<?= sfc_asset_version('css/admin-zoning-land-values.css') ?>">
<?php if ($previewFeatures !== []): ?>
<link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/vendor/leaflet/leaflet.css">
<script defer src="<?= $e($context['assetBase']) ?>/vendor/leaflet/leaflet.js"></script>
<script defer src="<?= $e($context['assetBase']) ?>/js/admin-zoning-land-values.js<?= sfc_asset_version('js/admin-zoning-land-values.js') ?>"></script>
<?php endif; ?>
<main class="city-workspace land-source-workspace">
  <a class="land-source-back" href="<?= $e(sfc_path('/admin-dashboard.php')) ?>">← City dashboard</a>
  <div class="city-page-heading">
    <div>
      <h1>Zoning &amp; Land Value Sources</h1>
      <p>Official BIR pricing reference for San Fernando City, La Union is loaded automatically by default.</p>
    </div>
    <div class="rx-ref-actions">
      <a class="city-button city-button-secondary" href="<?= $e(sfc_path('/zoning-land-values.php')) ?>">Investor &amp; Broker View &nearr;</a>
      <a class="city-button" href="<?= $e(sfc_path('/property-explorer.php?zoning=1')) ?>">Open in Map Explorer &nearr;</a>
    </div>
  </div>

  <?php if ($message !== ''): ?><p class="land-source-notice" role="status"><?= $e($message) ?></p><?php endif; ?>
  <?php if ($error !== ''): ?><p class="land-source-notice is-error" role="alert"><?= $e($error) ?></p><?php endif; ?>
  <?php if ($error === '' && !empty($birSync['lastError'])): ?>
  <div class="land-source-notice is-error" role="alert">
    <strong>Last BIR update check reported an issue:</strong> <?= $e($birSync['lastError']) ?>
    <?php if (!empty($birSync['recordCount'])): ?>
    <span> The last verified BIR schedule (<?= $e(number_format((int) $birSync['recordCount'])) ?> rows) remains active and available.</span>
    <?php endif; ?>
  </div>
  <?php endif; ?>

  <!-- Active Default Official BIR Reference Status Summary -->
  <section class="city-panel land-source-status-card" aria-labelledby="land-source-active-bir-title">
    <div class="land-source-status-head">
      <div>
        <span class="land-source-version-type">Default Official Pricing Reference · Automatic Setup</span>
        <h2 id="land-source-active-bir-title"><?= $e($birSync['document'] ?: 'BIR Department Order No. 045-2019') ?></h2>
        <p class="city-help"><?= $e($birSync['version'] ?: 'San Fernando City, La Union, 3rd Revision') ?><?php if (!empty($birSync['issuer'])): ?> · <?= $e($birSync['issuer']) ?><?php endif; ?></p>
      </div>
      <div class="land-source-status-actions">
        <span class="city-pill <?= !empty($birSync['datasetId']) ? 'approved' : '' ?>"><?= !empty($birSync['datasetId']) ? 'Active' : 'Unavailable' ?></span>
        <form method="post" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="action" value="refresh_bir">
          <button type="submit" class="city-button">Check &amp; refresh from BIR</button>
        </form>
      </div>
    </div>

    <dl class="land-source-kpi-strip">
      <div>
        <dt>Loaded source</dt>
        <dd>
          <strong><?= $e($birSync['document'] ?: 'Unavailable') ?></strong>
          <?php if ($publishedSource($birSync['sourceUrl'] ?? null)): ?>
          <a href="<?= $e($birSync['sourceUrl']) ?>" target="_blank" rel="noopener noreferrer">View source ↗</a>
          <?php endif; ?>
        </dd>
      </div>
      <div>
        <dt>Effective date</dt>
        <dd><strong><?= $e($birSync['effectiveDate'] ?: 'Unavailable') ?></strong></dd>
      </div>
      <div>
        <dt>Imported row count</dt>
        <dd>
          <strong><?= $e(number_format((int) ($birSync['recordCount'] ?? 0))) ?> rows</strong>
          <span><?= $e((int) ($birSync['barangayCount'] ?? 0)) ?> San Fernando barangays</span>
        </dd>
      </div>
      <div>
        <dt>Last successful check</dt>
        <dd>
          <strong><?= $e($eventTime($birSync['lastSuccessAt'] ?? null)) ?></strong>
          <?php if (!empty($birSync['lastCheckedAt']) && ($birSync['lastCheckedAt'] !== ($birSync['lastSuccessAt'] ?? null))): ?>
          <span>Last attempt: <?= $e($eventTime($birSync['lastCheckedAt'])) ?></span>
          <?php endif; ?>
        </dd>
      </div>
    </dl>
    <p class="city-help land-source-status-foot">Lookups run directly from stored database records so Map Explorer and the Broker Listing Editor continue working even if the BIR website is unavailable. If a refresh fails, the last verified schedule stays live.</p>
  </section>

  <?php if (!empty($overview['atlas']['summary']['totalRows'])): ?>
  <!-- Image-3 Studio Visual: Official BIR Valuation Composition & Vertical Capsule Sparklines -->
  <?php sfc_render_bir_composition_funnel($overview, ['interactiveFilter' => false, 'mapUrl' => sfc_path('/property-explorer.php')]); ?>
  <?php endif; ?>

  <div class="land-source-grid">
    <div class="land-source-sidebar">
      <section class="city-panel" aria-labelledby="land-source-versions-title">
        <div class="city-panel-heading"><h2 id="land-source-versions-title">Loaded source versions</h2></div>
        <?php if ($datasets === []): ?>
        <p class="city-help">No source versions are loaded yet.</p>
        <?php else: ?>
        <ul class="land-source-versions">
          <?php foreach ($datasets as $source): ?>
          <?php $sourceId = (int) $source['id']; ?>
          <li>
            <a href="<?= $e($pageUrl . '?id=' . $sourceId . '#land-source-review-title') ?>" <?= $sourceId === $id ? 'aria-current="page"' : '' ?>>
              <span class="land-source-version-type"><?= $e($kinds[$source['kind']] ?? $source['kind']) ?></span>
              <strong><?= $e($source['document']) ?></strong>
              <span class="land-source-version-meta">
                <span><?= $e(number_format((int) $source['recordCount'])) ?> rows · <?= $e($source['effectiveDate']) ?></span>
                <span class="city-pill <?= $e($source['status'] === 'published' && !empty($source['current']) ? 'approved' : $source['status']) ?>"><?= $e($stateLabel($source)) ?></span>
              </span>
            </a>
          </li>
          <?php endforeach; ?>
        </ul>
        <?php endif; ?>
      </section>

      <details class="city-panel land-source-optional">
        <summary class="land-source-optional-summary">
          <strong>Optional: Add CPDO zoning map or SMV package</strong>
          <span>Not required for the default BIR DO 045-2019 schedule.</span>
        </summary>
        <form class="land-source-upload" method="post" enctype="multipart/form-data" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="action" value="import">
          <label>
            <span>Source package (.json)</span>
            <input type="file" name="source_package" accept=".json,application/json" required aria-describedby="land-source-package-help">
          </label>
          <p class="city-help" id="land-source-package-help">Use only when adding a city-confirmed <?= $canPublish ? 'CPDO zoning map or City Assessor SMV package.' : 'City Assessor SMV package.' ?></p>
          <?php if ($canPublish): ?>
          <label>
            <span>Zoning GeoJSON file <small>Optional</small></span>
            <input type="file" name="zoning_geojson" accept=".geojson,.json,application/geo+json,application/json">
          </label>
          <?php endif; ?>
          <button type="submit" class="city-button city-button-secondary">Stage optional package</button>
          <a href="<?= $e(sfc_path('/docs/zoning-land-values.md')) ?>" target="_blank" rel="noopener">Package specification</a>
        </form>
      </details>
    </div>

    <section class="city-panel land-source-review" aria-labelledby="land-source-review-title">
      <?php if ($dataset === null): ?>
      <div class="city-panel-heading"><h2 id="land-source-review-title">Source details</h2></div>
      <p class="city-help">Select a loaded source version to inspect its metadata, validation findings, and records.</p>
      <?php else: ?>
      <span class="land-source-version-type"><?= $e($kinds[$selectedKind] ?? $selectedKind) ?></span>
      <div class="city-panel-heading">
        <h2 id="land-source-review-title"><?= $e($dataset['document']) ?></h2>
        <span class="city-pill <?= $e($dataset['status'] === 'published' && !empty($dataset['current']) ? 'approved' : $dataset['status']) ?>"><?= $e($stateLabel($dataset)) ?></span>
      </div>
      <dl class="land-source-metadata">
        <div><dt>Issuing office</dt><dd><?= $e($dataset['issuer']) ?></dd></div>
        <div><dt>Version</dt><dd><?= $e($dataset['version']) ?></dd></div>
        <div><dt>Effective date</dt><dd><?= $e($dataset['effectiveDate']) ?></dd></div>
        <div><dt>Source document</dt><dd><?php if ($publishedSource($dataset['sourceUrl'])): ?><a href="<?= $e($dataset['sourceUrl']) ?>" target="_blank" rel="noopener noreferrer">View source ↗</a><?php else: ?>Unavailable<?php endif; ?></dd></div>
        <?php if ($selectedKind === 'zoning'): ?>
        <div><dt>Original coordinate system</dt><dd><?= $e($dataset['sourceCrs'] ?? 'Unavailable') ?></dd></div>
        <div><dt>Overlay coverage</dt><dd><?= !empty($dataset['overlayCoverageConfirmed']) ? 'Confirmed' : 'Needs verification' ?></dd></div>
        <?php endif; ?>
        <?php if (!empty($dataset['certificationReference'])): ?>
        <div><dt>Certification</dt><dd><?= $e($dataset['certificationReference']) ?><?php if ($publishedSource($dataset['certificationUrl'] ?? null)): ?> · <a href="<?= $e($dataset['certificationUrl']) ?>" target="_blank" rel="noopener noreferrer">View certification</a><?php endif; ?></dd></div>
        <?php endif; ?>
        <?php if (!empty($dataset['replacesReference']) || !empty($dataset['replacesDatasetId'])): ?>
        <div><dt>Supersession</dt><dd>
          <?= $e($dataset['replacesReference'] ?? '') ?>
          <?php if (!empty($dataset['replacesDatasetId'])): ?><a href="<?= $e($pageUrl . '?id=' . (int) $dataset['replacesDatasetId']) ?>">View replaced version</a><?php endif; ?>
        </dd></div>
        <?php endif; ?>
        <?php if (!empty($dataset['sourceChecksumSha256'])): ?><div><dt>Original workbook SHA-256</dt><dd><?= $e($dataset['sourceChecksumSha256']) ?></dd></div><?php endif; ?>
        <?php if (!empty($dataset['sourceNotes'])): ?><div class="land-source-full-width"><dt>Source notes</dt><dd><?= $e($dataset['sourceNotes']) ?></dd></div><?php endif; ?>
      </dl>

      <section class="land-source-section" aria-labelledby="land-source-validation">
        <div class="land-source-section-head">
          <div>
            <h3 id="land-source-validation">Validation summary</h3>
            <p class="city-help"><?= $e($countLabel((int) $dataset['recordCount'], 'imported record')) ?> · <?= $e($countLabel((int) $dataset['errorCount'], 'error')) ?> · <?= $e($countLabel((int) $dataset['warningCount'], 'review note')) ?></p>
          </div>
          <span class="rx-admin-badge <?= (int) $dataset['errorCount'] === 0 ? 'is-lime' : 'is-error' ?>">
            <?= (int) $dataset['errorCount'] === 0 ? '0 blocking errors' : $e($countLabel((int) $dataset['errorCount'], 'error')) ?>
          </span>
        </div>
        <?php if (!empty($dataset['issues'])): ?>
        <details class="rx-findings-disclosure" <?= (int) $dataset['errorCount'] > 0 ? 'open' : '' ?>>
          <summary>
            <span>Inspect <?= count($dataset['issues']) ?> validation <?= count($dataset['issues']) === 1 ? 'note' : 'notes' ?> (similar BIR street/class coverage rows)</span>
            <span class="rx-disclosure-cue">Toggle details</span>
          </summary>
          <ol class="land-source-findings" aria-label="Import findings" tabindex="0">
            <?php foreach ($dataset['issues'] as $issue): ?>
            <li><span class="city-pill <?= ($issue['severity'] ?? '') === 'error' ? 'rejected' : '' ?>"><?= $e(ucfirst($issue['severity'])) ?></span><span><strong><?= $e($issue['record']) ?></strong> — <?= $e($issue['message']) ?></span></li>
            <?php endforeach; ?>
          </ol>
        </details>
        <?php endif; ?>
      </section>

      <?php
      $classBadgeTone = static function (string $code): string {
          $norm = strtoupper(ltrim(trim($code), '*'));
          if (in_array($norm, ['CR', 'CC'], true)) {
              return 'is-commercial';
          }
          if ($norm === 'I') {
              return 'is-industrial';
          }
          if (in_array($norm, ['RR', 'RC'], true)) {
              return 'is-residential';
          }
          if (str_starts_with($norm, 'A') && $norm !== 'APD') {
              return 'is-agricultural';
          }
          return 'is-institutional';
      };
      $previewGroups = [
          'rows' => ['Sample stored valuation rows', ['worksheet' => 'Worksheet', 'row' => 'Row', 'barangay' => 'Barangay', 'effectiveStreet' => 'Street or subdivision', 'effectiveVicinity' => 'Vicinity or segment', 'classCode' => 'Class', 'rate' => '₱/m²', 'sourceUnit' => 'Unit']],
          'districts' => ['Zoning districts and overlays', ['districtCode' => 'Code', 'districtName' => 'District', 'category' => 'Category', 'ordinance' => 'Ordinance', 'provision' => 'Provision', 'isOverlay' => 'Overlay']],
          'rules' => ['Business use rules', ['districtCode' => 'District', 'activityLabel' => 'Activity', 'activityCode' => 'Activity code', 'status' => 'Rule', 'ordinance' => 'Ordinance', 'provision' => 'Provision', 'conditions' => 'Conditions']],
      ];
      foreach ($previewGroups as $previewKey => [$caption, $columns]):
          $rows = $dataset['preview'][$previewKey] ?? [];
          if ($rows === []) {
              continue;
          }
      ?>
      <section class="land-source-section" aria-labelledby="land-source-<?= $e($previewKey) ?>">
        <div class="land-source-section-head">
          <div>
            <h3 id="land-source-<?= $e($previewKey) ?>"><?= $e($caption) ?></h3>
            <p class="city-help">Showing the first <?= count($rows) ?> of <?= $e(number_format((int) $dataset['recordCount'])) ?> stored records.</p>
          </div>
          <span class="rx-admin-badge is-neutral"><?= $e(number_format((int) $dataset['recordCount'])) ?> total stored</span>
        </div>
        <?php if ($previewKey === 'districts' && $previewFeatures !== []): ?>
        <div class="land-source-map" data-land-source-map role="region" aria-label="Zoning source geometry preview"></div>
        <script type="application/json" id="land-source-map-data"><?= json_encode(
            ['type' => 'FeatureCollection', 'features' => $previewFeatures],
            JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_THROW_ON_ERROR
        ) ?></script>
        <?php endif; ?>
        <div class="land-source-table-wrap" role="region" aria-labelledby="land-source-<?= $e($previewKey) ?>" tabindex="0">
          <table class="land-source-table" aria-labelledby="land-source-<?= $e($previewKey) ?>">
            <thead><tr><?php foreach ($columns as $field => $label): ?><th scope="col" class="<?= $field === 'rate' ? 'is-num' : '' ?>"><?= $e($label) ?></th><?php endforeach; ?></tr></thead>
            <tbody>
              <?php foreach ($rows as $row): ?>
              <tr>
                <?php foreach ($columns as $field => $label): ?>
                <?php
                $value = $row[$field] ?? '';
                if (is_array($value)) {
                    $value = implode(' · ', $value);
                } elseif (is_bool($value)) {
                    $value = $value ? 'Yes' : 'No';
                } elseif ($field === 'rate' && is_numeric($value)) {
                    $value = '₱' . number_format((float) $value, 0);
                }
                ?>
                <?php if ($field === 'classCode' && $value !== ''): ?>
                <td class="is-nowrap"><span class="rx-bir-class-pill <?= $classBadgeTone((string) $value) ?>"><?= $e($value) ?></span></td>
                <?php elseif ($field === 'rate'): ?>
                <td class="is-num is-rate"><?= $value === '' ? '—' : $e($value) ?></td>
                <?php elseif (in_array($field, ['worksheet', 'row', 'sourceUnit'], true)): ?>
                <td class="is-nowrap is-muted"><?= $value === '' ? '—' : $e($value) ?></td>
                <?php elseif ($field === 'barangay'): ?>
                <td class="is-strong"><?= $value === '' ? '—' : $e($value) ?></td>
                <?php else: ?>
                <td><?= $value === '' ? '—' : $e($value) ?></td>
                <?php endif; ?>
                <?php endforeach; ?>
              </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      </section>
      <?php endforeach; ?>

      <?php if ($dataset['status'] === 'draft' && (int) $dataset['errorCount'] === 0 && ($canPublish || $selectedKind !== 'zoning')): ?>
      <form class="land-source-section land-source-action" method="post" action="<?= $e($pageUrl) ?>">
        <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
        <input type="hidden" name="dataset_id" value="<?= (int) $dataset['id'] ?>">
        <input type="hidden" name="action" value="verify">
        <label><input type="checkbox" value="1" name="review_confirmed" required> <span>I checked the official document, its effectivity and certification evidence, and reviewed the findings.</span></label>
        <button class="city-button" type="submit">Verify optional package</button>
      </form>
      <?php elseif ($dataset['status'] === 'verified'): ?>
      <section class="land-source-section">
        <?php if ($canPublish): ?>
        <form class="land-source-action" method="post" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="dataset_id" value="<?= (int) $dataset['id'] ?>">
          <input type="hidden" name="action" value="publish">
          <p class="city-help">Publish this verified optional package to make it live.</p>
          <button class="city-button" type="submit">Publish verified package</button>
        </form>
        <?php else: ?>
        <p class="city-help">Verified and awaiting publication by CICTO.</p>
        <?php endif; ?>
      </section>
      <?php endif; ?>

      <section class="land-source-section" aria-labelledby="land-source-history">
        <h3 id="land-source-history">Audit trail</h3>
        <?php if (empty($dataset['events'])): ?>
        <p class="city-help">No audit history is recorded for this version.</p>
        <?php else: ?>
        <ol class="land-source-history">
          <?php $eventLabels = ['imported' => 'Imported', 'verified' => 'Verified', 'published' => 'Activated']; ?>
          <?php foreach ($dataset['events'] as $event): ?>
          <li>
            <strong><?= $e($eventLabels[$event['action']] ?? ucfirst($event['action'])) ?></strong>
            <span><?= $e(trim($event['actorName'] ?? '') ?: 'System setup') ?> · <?= $e($eventTime($event['at'])) ?></span>
          </li>
          <?php endforeach; ?>
        </ol>
        <?php endif; ?>
      </section>
      <?php endif; ?>
    </section>
  </div>
</main>
<?php sfc_render_footer($context); ?>
