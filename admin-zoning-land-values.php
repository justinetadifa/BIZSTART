<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/land-value-source-admin.php';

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
$bundledBir = __DIR__ . '/data/official-sources/bir-rdo3-do-045-2019-san-fernando-la-union.json';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$id = (int) filter_var($_GET['id'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$message = $_SESSION['sfc_land_value_source_message'] ?? '';
unset($_SESSION['sfc_land_value_source_message']);
$error = '';
$dataset = null;
$datasets = [];

if ($method === 'POST') {
    try {
        if ($_POST === [] && $_FILES === []) {
            throw new InvalidArgumentException('The upload could not be received. Check the server upload and request size limits.');
        }
        if (!sfc_verify_csrf_request()) {
            http_response_code(419);
            throw new InvalidArgumentException('Your security token expired. Refresh the page and try again.');
        }
        $actorId = (int) $user['id'];
        $action = $_POST['action'] ?? '';
        if ($action === 'import' || $action === 'import_bundled_bir') {
            if ($action === 'import_bundled_bir') {
                if (!is_readable($bundledBir)) {
                    throw new OutOfBoundsException('The bundled BIR source package is unavailable.');
                }
                $payload = sfc_read_land_value_source_json($bundledBir);
                if (($payload['kind'] ?? '') !== 'bir') {
                    throw new InvalidArgumentException('The bundled file must contain the BIR source package.');
                }
            } else {
                $payload = sfc_land_value_source_upload_payload($_FILES);
            }
            if (!$canPublish && !in_array($payload['kind'] ?? '', ['bir', 'smv'], true)) {
                http_response_code(403);
                throw new InvalidArgumentException('City Assessor authorization covers BIR and Schedule of Market Values packages.');
            }
            $saved = $service->import($payload, $actorId);
            $success = $saved['status'] === 'draft'
                ? 'Draft ready. Review the source, validation findings, and preview below.'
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
                $saved = $service->verify($id, $actorId);
                $success = 'Source version verified.';
            } else {
                $saved = $service->publish($id, $actorId);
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
    $datasets = $service->datasets();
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
}

$e = static fn (mixed $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$countLabel = static fn (int $count, string $label): string => $count . ' ' . $label . ($count === 1 ? '' : 's');
$kinds = ['zoning' => 'Official zoning', 'bir' => 'BIR zonal values', 'smv' => 'Schedule of Market Values'];
$localTimezone = new DateTimeZone('Asia/Manila');
$today = (new DateTimeImmutable('now', $localTimezone))->format('Y-m-d');
$eventTime = static function (string $value) use ($localTimezone): string {
    $utc = new DateTimeImmutable($value, new DateTimeZone('UTC'));
    return $utc->setTimezone($localTimezone)->format('M j, Y, g:i A') . ' PHT';
};
$stateLabel = static function (array $row) use ($today): string {
    if ($row['status'] !== 'published' || !empty($row['current'])) {
        return ucfirst($row['status']);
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
      <p>Review and publish official source versions for San Fernando, La Union.</p>
    </div>
    <a class="city-button city-button-secondary" href="<?= $e(sfc_path('/property-explorer.php?zoning=1')) ?>">Open zoning map</a>
  </div>

  <?php if ($message !== ''): ?><p class="land-source-notice" role="status"><?= $e($message) ?></p><?php endif; ?>
  <?php if ($error !== ''): ?><p class="land-source-notice is-error" role="alert"><?= $e($error) ?></p><?php endif; ?>

  <div class="land-source-grid">
    <div class="land-source-sidebar">
      <section class="city-panel" aria-labelledby="land-source-upload-title">
        <div class="city-panel-heading"><h2 id="land-source-upload-title">Upload a dataset</h2></div>
        <form class="land-source-upload" method="post" enctype="multipart/form-data" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="action" value="import">
          <label>
            <span>Source package</span>
            <input type="file" name="source_package" accept=".json,application/json" required aria-describedby="land-source-package-help">
          </label>
          <p class="city-help" id="land-source-package-help">Upload a JSON package with source metadata and <?= $canPublish ? 'official valuation rows or confirmed zoning rules and boundaries.' : 'official valuation rows.' ?></p>
          <?php if ($canPublish): ?>
          <label>
            <span>Zoning GeoJSON file <small>Optional</small></span>
            <input type="file" name="zoning_geojson" accept=".geojson,.json,application/geo+json,application/json" aria-describedby="land-source-geojson-help">
          </label>
          <p class="city-help" id="land-source-geojson-help">Add a city-confirmed GeoJSON file here when the zoning package contains metadata and rules and the geometry is in a separate file.</p>
          <?php endif; ?>
          <button type="submit" class="city-button">Upload and preview</button>
          <a href="<?= $e(sfc_path('/docs/zoning-land-values.md')) ?>" target="_blank" rel="noopener">Import instructions</a>
        </form>
        <?php if (is_readable($bundledBir)): ?>
        <form class="land-source-section land-source-action" method="post" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="action" value="import_bundled_bir">
          <p class="city-help">Stage the city rows extracted from BIR DO 045-2019, RDO No. 3.</p>
          <button type="submit" class="city-button city-button-secondary">Create BIR draft and preview</button>
        </form>
        <?php endif; ?>
      </section>

      <section class="city-panel" aria-labelledby="land-source-versions-title">
        <div class="city-panel-heading"><h2 id="land-source-versions-title">Source versions</h2></div>
        <?php if ($datasets === []): ?>
        <p class="city-help">No source versions have been uploaded.</p>
        <?php else: ?>
        <ul class="land-source-versions">
          <?php foreach ($datasets as $source): ?>
          <?php $sourceId = (int) $source['id']; ?>
          <li>
            <a href="<?= $e($pageUrl . '?id=' . $sourceId . '#land-source-review-title') ?>" <?= $sourceId === $id ? 'aria-current="page"' : '' ?>>
              <span class="land-source-version-type"><?= $e($kinds[$source['kind']] ?? $source['kind']) ?></span>
              <strong><?= $e($source['document']) ?></strong>
              <span class="land-source-version-meta">
                <span><?= $e($source['version']) ?></span>
                <span class="city-pill <?= $e($source['status'] === 'published' && !empty($source['current']) ? 'approved' : $source['status']) ?>"><?= $e($stateLabel($source)) ?></span>
              </span>
            </a>
          </li>
          <?php endforeach; ?>
        </ul>
        <?php endif; ?>
      </section>
    </div>

    <section class="city-panel land-source-review" aria-labelledby="land-source-review-title">
      <?php if ($dataset === null): ?>
      <div class="city-panel-heading"><h2 id="land-source-review-title">Source review</h2></div>
      <p class="city-help"><?= $datasets === [] ? 'Upload an official source package to preview its records and review validation findings.' : 'Select a source version to see its records, validation findings, and publication history.' ?></p>
      <ul class="land-source-office-links" aria-label="Official source offices">
        <li><a href="https://www.bir.gov.ph/zonal-values?label=Zonal+Values&amp;to=zonal-values&amp;type=PAGE" target="_blank" rel="noopener noreferrer">Bureau of Internal Revenue zonal values</a></li>
        <li><a href="https://cc.sanfernandocity.gov.ph/cpdo/" target="_blank" rel="noopener noreferrer">City Planning and Development Office</a></li>
        <li><a href="https://cc.sanfernandocity.gov.ph/oca/" target="_blank" rel="noopener noreferrer">City Assessor’s Office</a></li>
      </ul>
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
        <div><dt>Source document</dt><dd><?php if ($publishedSource($dataset['sourceUrl'])): ?><a href="<?= $e($dataset['sourceUrl']) ?>" target="_blank" rel="noopener noreferrer">View source</a><?php else: ?>Unavailable<?php endif; ?></dd></div>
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
        <?php if (!empty($dataset['replacesBirDatasetId'])): ?>
        <div><dt>Replaced BIR schedule</dt><dd><a href="<?= $e($pageUrl . '?id=' . (int) $dataset['replacesBirDatasetId']) ?>">View replaced BIR source</a></dd></div>
        <?php endif; ?>
        <?php if (!empty($dataset['sourceChecksumSha256'])): ?><div><dt>Source file SHA-256</dt><dd><?= $e($dataset['sourceChecksumSha256']) ?></dd></div><?php endif; ?>
        <?php if (!empty($dataset['sourceNotes'])): ?><div class="land-source-full-width"><dt>Source notes</dt><dd><?= $e($dataset['sourceNotes']) ?></dd></div><?php endif; ?>
      </dl>

      <section class="land-source-section" aria-labelledby="land-source-validation">
        <h3 id="land-source-validation">Validation findings</h3>
        <p class="city-help"><?= $e($countLabel((int) $dataset['recordCount'], 'staged record')) ?> · <?= $e($countLabel((int) $dataset['errorCount'], 'error')) ?> · <?= $e($countLabel((int) $dataset['warningCount'], 'warning')) ?></p>
        <?php if (!empty($dataset['issues'])): ?>
        <ol class="land-source-findings" aria-label="Import findings" tabindex="0">
          <?php foreach ($dataset['issues'] as $issue): ?>
          <li><span class="city-pill <?= ($issue['severity'] ?? '') === 'error' ? 'rejected' : '' ?>"><?= $e(ucfirst($issue['severity'])) ?></span><span><strong><?= $e($issue['record']) ?></strong> <?= $e($issue['message']) ?></span></li>
          <?php endforeach; ?>
        </ol>
        <?php endif; ?>
        <?php if ($dataset['status'] === 'draft' && (int) $dataset['errorCount'] > 0): ?>
        <p class="city-help">Correct the package and upload a new draft before verification.</p>
        <?php endif; ?>
      </section>

      <?php
      $previewGroups = [
          'rows' => ['Valuation rows', ['worksheet' => 'Worksheet', 'row' => 'Row', 'barangay' => 'Barangay', 'street' => 'Source street or subdivision', 'vicinity' => 'Source vicinity', 'effectiveStreet' => 'Applicable street or subdivision', 'effectiveVicinity' => 'Applicable vicinity or segment', 'classCode' => 'Class', 'rate' => 'Rate', 'sourceUnit' => 'Source unit', 'coverageType' => 'Coverage', 'matchVicinity' => 'Vicinity match', 'matchFrontage' => 'Frontage match']],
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
        <h3 id="land-source-<?= $e($previewKey) ?>"><?= $e($caption) ?></h3>
        <p class="city-help">Preview of the first <?= count($rows) ?> records in this group.</p>
        <?php if ($previewKey === 'districts' && $previewFeatures !== []): ?>
        <div class="land-source-map" data-land-source-map role="region" aria-label="Zoning source geometry preview"></div>
        <script type="application/json" id="land-source-map-data"><?= json_encode(
            ['type' => 'FeatureCollection', 'features' => $previewFeatures],
            JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_THROW_ON_ERROR
        ) ?></script>
        <?php endif; ?>
        <div class="land-source-table-wrap" role="region" aria-labelledby="land-source-<?= $e($previewKey) ?>" tabindex="0">
          <table class="land-source-table" aria-labelledby="land-source-<?= $e($previewKey) ?>">
            <thead><tr><?php foreach ($columns as $label): ?><th scope="col"><?= $e($label) ?></th><?php endforeach; ?></tr></thead>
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
                }
                ?>
                <td><?= $value === '' ? '—' : $e($value) ?></td>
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
        <label><input type="checkbox" value="1" name="review_confirmed" required> <span>I checked the official document, its effectivity and applicable certification and supersession evidence, and reviewed the findings.</span></label>
        <button class="city-button" type="submit">Verify source version</button>
      </form>
      <?php elseif ($dataset['status'] === 'verified'): ?>
      <section class="land-source-section">
        <?php if ($canPublish): ?>
        <form class="land-source-action" method="post" action="<?= $e($pageUrl) ?>">
          <input type="hidden" name="_csrf" value="<?= $e($csrf) ?>">
          <input type="hidden" name="dataset_id" value="<?= (int) $dataset['id'] ?>">
          <input type="hidden" name="action" value="publish">
          <p class="city-help">Publication makes this version available to investors and brokers when it takes effect.</p>
          <button class="city-button" type="submit">Publish verified version</button>
        </form>
        <?php else: ?>
        <p class="city-help">Verified and awaiting publication by CICTO.</p>
        <?php endif; ?>
      </section>
      <?php endif; ?>

      <section class="land-source-section" aria-labelledby="land-source-history">
        <h3 id="land-source-history">Version history</h3>
        <?php if (empty($dataset['events'])): ?>
        <p class="city-help">No history is available for this version.</p>
        <?php else: ?>
        <ol class="land-source-history">
          <?php $eventLabels = ['imported' => 'Uploaded', 'verified' => 'Verified', 'published' => 'Published']; ?>
          <?php foreach ($dataset['events'] as $event): ?>
          <li>
            <strong><?= $e($eventLabels[$event['action']] ?? ucfirst($event['action'])) ?></strong>
            <span><?= $e(trim($event['actorName'] ?? '') ?: 'City user #' . (int) $event['actorId']) ?> · <?= $e($eventTime($event['at'])) ?></span>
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
