<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/land-values-composition-card.php';
require_once __DIR__ . '/app/Support/land-value-source-admin.php';

$context = sfc_web_context();
$user = $context['user'];
$role = $user['role'] ?? 'guest';
$canManageSources = $user !== null && sfc_can_manage_land_value_sources($user);

$service = sfc_app_container()['landValues'];
$overview = [];
$initialSchedule = ['source' => null, 'total' => 0, 'page' => 1, 'perPage' => 30, 'totalPages' => 1, 'rows' => [], 'barangays' => []];
$loadError = '';

try {
    $service->ensureDefaultBirSchedule(false);
    $overview = $service->overview();
    $initialSchedule = $service->browseSchedule([
        'zone' => $_GET['zone'] ?? 'all',
        'barangay' => $_GET['barangay'] ?? '',
        'q' => $_GET['q'] ?? '',
        'sort' => $_GET['sort'] ?? 'row_asc',
        'page' => $_GET['page'] ?? 1,
        'perPage' => 30,
    ]);
} catch (Throwable $exception) {
    $loadError = 'Official BIR schedule records are temporarily unavailable.';
}

$e = static fn (mixed $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$birSync = $overview['birSync'] ?? [];
$sourceUrl = (string) ($birSync['sourceUrl'] ?? ($initialSchedule['source']['sourceUrl'] ?? ''));
$hasValidSourceUrl = $sourceUrl !== '' && filter_var($sourceUrl, FILTER_VALIDATE_URL) !== false
    && strtolower((string) parse_url($sourceUrl, PHP_URL_SCHEME)) === 'https';

$activeZone = strtolower(trim((string) ($_GET['zone'] ?? 'all')));
if (!in_array($activeZone, ['all', 'commercial', 'industrial', 'residential', 'agricultural', 'institutional'], true)) {
    $activeZone = 'all';
}
$activeBarangay = trim((string) ($_GET['barangay'] ?? ''));
$activeQuery = trim((string) ($_GET['q'] ?? ''));
$activeSort = (string) ($_GET['sort'] ?? 'row_asc');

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

$backHref = match ($role) {
    'admin' => sfc_path('/admin-dashboard.php'),
    'seller' => sfc_path('/seller-dashboard.php'),
    'investor' => sfc_path('/investor-dashboard.php'),
    default => sfc_path('/index.php'),
};
$backLabel = match ($role) {
    'admin' => 'City dashboard',
    'seller' => 'Broker workspace',
    'investor' => 'Investor workspace',
    default => 'Home',
};

sfc_render_head('Official BIR Land Values & Zoning Reference | LOCUS-SF', $context, ['page' => 'city-zoning-source-admin', 'role' => $role]);
sfc_render_header($context, 'land-values');
?>
<link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/admin-zoning-land-values.css<?= sfc_asset_version('css/admin-zoning-land-values.css') ?>">

<main class="city-workspace land-source-workspace rx-public-zlv" id="landValuesReferenceMain">
  <a class="land-source-back" href="<?= $e($backHref) ?>">&larr; <?= $e($backLabel) ?></a>

  <div class="city-page-heading">
    <div>
      <span class="rx-ref-kicker">OFFICIAL PRICING REFERENCE · SAN FERNANDO CITY, LA UNION</span>
      <h1>BIR Zonal Values &amp; Land Classification</h1>
      <p>Browse all <?= $e(number_format((int) ($birSync['recordCount'] ?? 1542))) ?> verified BIR DO 045-2019 schedule records across <?= $e((int) ($birSync['barangayCount'] ?? 59)) ?> San Fernando barangays — available directly to investors, brokers, and city reviewers.</p>
    </div>
    <div class="rx-ref-actions">
      <?php if ($hasValidSourceUrl): ?>
      <a class="city-button city-button-secondary" href="<?= $e($sourceUrl) ?>" target="_blank" rel="noopener noreferrer">Official BIR Workbook &nearr;</a>
      <?php endif; ?>
      <?php if ($canManageSources): ?>
      <a class="city-button city-button-secondary" href="<?= $e(sfc_path('/admin-zoning-land-values.php')) ?>">Manage &amp; sync sources</a>
      <?php endif; ?>
      <a class="city-button" href="<?= $e(sfc_path('/property-explorer.php?zoning=1')) ?>">Open Interactive Map &nearr;</a>
    </div>
  </div>

  <?php if ($loadError !== ''): ?>
  <p class="land-source-notice is-error" role="alert"><?= $e($loadError) ?></p>
  <?php endif; ?>

  <!-- Image-3 Studio Visual: Official BIR Schedule Composition Funnel + Vertical Capsule Cards -->
  <?php sfc_render_bir_composition_funnel($overview, ['interactiveFilter' => true, 'mapUrl' => sfc_path('/property-explorer.php')]); ?>

  <!-- Searchable & Filterable Official BIR DO 045-2019 Schedule Browser -->
  <section class="city-panel rx-schedule-explorer" id="rxScheduleBrowser" aria-labelledby="rxScheduleBrowserTitle">
    <div class="land-source-section-head">
      <div>
        <h2 id="rxScheduleBrowserTitle" class="rx-section-h2">Official BIR DO 045-2019 Schedule Explorer</h2>
        <p class="city-help" id="rxScheduleSummary">
          Showing <?= count($initialSchedule['rows']) ?> of <?= $e(number_format((int) $initialSchedule['total'])) ?> matching official rows · Effective <?= $e($birSync['effectiveDate'] ?: '2019-08-02') ?>
        </p>
      </div>
      <div class="rx-schedule-badges">
        <span class="rx-admin-badge is-lime">Zero upload required</span>
        <span class="rx-admin-badge is-neutral" id="rxScheduleTotalPill"><?= $e(number_format((int) $initialSchedule['total'])) ?> rows matched</span>
      </div>
    </div>

    <div class="rx-schedule-toolbar" role="search" aria-label="Filter official BIR zonal values">
      <div class="rx-schedule-zone-pills" role="group" aria-label="Filter by zone classification" id="rxScheduleZonePills">
        <?php foreach (['all' => 'All Zones', 'commercial' => 'Commercial', 'industrial' => 'Industrial', 'residential' => 'Residential', 'agricultural' => 'Agricultural', 'institutional' => 'Institutional'] as $zKey => $zLabel): ?>
        <button type="button" class="rx-sz-pill is-<?= $e($zKey) ?> <?= $activeZone === $zKey ? 'is-active' : '' ?>" data-rx-schedule-zone="<?= $e($zKey) ?>" aria-pressed="<?= $activeZone === $zKey ? 'true' : 'false' ?>">
          <?php if ($zKey !== 'all'): ?><i aria-hidden="true"></i><?php endif; ?>
          <?= $e($zLabel) ?>
        </button>
        <?php endforeach; ?>
      </div>

      <div class="rx-schedule-controls">
        <label class="rx-search-wrap">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m21 21-4.3-4.3"/></svg>
          <input type="search" id="rxScheduleSearch" value="<?= $e($activeQuery) ?>" placeholder="Search street, barangay, vicinity, or BIR row (e.g. Quezon Avenue)…" autocomplete="off">
        </label>
        <select id="rxScheduleBarangay" aria-label="Filter by San Fernando barangay">
          <option value="">All 59 barangays</option>
          <?php foreach ($initialSchedule['barangays'] as $brgy): ?>
          <option value="<?= $e($brgy) ?>" <?= strcasecmp($activeBarangay, $brgy) === 0 ? 'selected' : '' ?>><?= $e($brgy) ?></option>
          <?php endforeach; ?>
        </select>
        <select id="rxScheduleSort" aria-label="Sort schedule rows">
          <option value="row_asc" <?= $activeSort === 'row_asc' ? 'selected' : '' ?>>BIR Workbook Order</option>
          <option value="rate_desc" <?= $activeSort === 'rate_desc' ? 'selected' : '' ?>>Highest ₱/m² First</option>
          <option value="rate_asc" <?= $activeSort === 'rate_asc' ? 'selected' : '' ?>>Lowest ₱/m² First</option>
        </select>
        <button type="button" id="rxScheduleReset" class="rx-reset-btn">Reset</button>
      </div>
    </div>

    <div class="land-source-table-wrap" role="region" aria-labelledby="rxScheduleBrowserTitle" tabindex="0">
      <table class="land-source-table" aria-labelledby="rxScheduleBrowserTitle">
        <thead>
          <tr>
            <th scope="col">Worksheet</th>
            <th scope="col">Row</th>
            <th scope="col">Barangay</th>
            <th scope="col">Street or subdivision</th>
            <th scope="col">Vicinity or segment</th>
            <th scope="col">Class</th>
            <th scope="col" class="is-num">₱/m²</th>
            <th scope="col">Map</th>
          </tr>
        </thead>
        <tbody id="rxScheduleTbody">
          <?php if ($initialSchedule['rows'] === []): ?>
          <tr><td colspan="8" class="rx-empty-cell">No official BIR DO 045-2019 records matched your filters.</td></tr>
          <?php else: ?>
          <?php foreach ($initialSchedule['rows'] as $row): ?>
          <tr>
            <td class="is-nowrap is-muted"><?= $e($row['worksheet']) ?></td>
            <td class="is-nowrap is-muted"><?= $e($row['row']) ?></td>
            <td class="is-strong"><?= $e($row['barangay']) ?></td>
            <td><?= $row['street'] === '' ? '—' : $e($row['street']) ?></td>
            <td><?= $row['vicinity'] === '' ? '—' : $e($row['vicinity']) ?></td>
            <td class="is-nowrap"><span class="rx-bir-class-pill <?= $classBadgeTone($row['classCode']) ?>" title="<?= $e($row['classLabel'] ?: $row['classCode']) ?>"><?= $e($row['classCode']) ?></span></td>
            <td class="is-num is-rate">₱<?= $e(number_format((float) $row['rate'], 0)) ?></td>
            <td class="is-nowrap"><a class="rx-row-map-link" href="<?= $e(sfc_path('/property-explorer.php?zoning=1&barangay=' . rawurlencode($row['barangay']) . '&zone=' . rawurlencode($row['zone']))) ?>">Map &nearr;</a></td>
          </tr>
          <?php endforeach; ?>
          <?php endif; ?>
        </tbody>
      </table>
    </div>

    <div class="rx-schedule-pagination" id="rxSchedulePagination" data-page="<?= (int) $initialSchedule['page'] ?>" data-total-pages="<?= (int) $initialSchedule['totalPages'] ?>">
      <span id="rxSchedulePageInfo">Page <?= (int) $initialSchedule['page'] ?> of <?= (int) $initialSchedule['totalPages'] ?></span>
      <div class="rx-page-btns">
        <button type="button" id="rxSchedulePrev" class="rx-page-btn" <?= (int) $initialSchedule['page'] <= 1 ? 'disabled' : '' ?>>&larr; Previous</button>
        <button type="button" id="rxScheduleNext" class="rx-page-btn" <?= (int) $initialSchedule['page'] >= (int) $initialSchedule['totalPages'] ? 'disabled' : '' ?>>Next &rarr;</button>
      </div>
    </div>
  </section>

  <!-- Honest Governance & Pricing Separation Guidance for Investors & Brokers -->
  <section class="rx-governance-strip" aria-label="Valuation usage guidance">
    <article class="rx-gov-tile">
      <strong>Official BIR Reference Only</strong>
      <p>Rates above come directly from BIR RDO No. 3 Department Order No. 045-2019 (3rd Revision, effective August 2, 2019) stored locally in LOCUS-SF so lookups keep working even if the BIR site is offline.</p>
    </article>
    <article class="rx-gov-tile">
      <strong>Asking Prices Kept Separate</strong>
      <p>Broker and seller asking prices on active listings reflect market negotiations and are never blended with or substituted for BIR zonal values.</p>
    </article>
    <article class="rx-gov-tile">
      <strong>Parcel &amp; Zoning Confirmation</strong>
      <p>Confirm exact street frontage, barangay boundary, and official CPDO CLUP parcel zoning certification against the property title and tax declaration before transacting.</p>
    </article>
  </section>
</main>

<script type="module" src="<?= $e($context['assetBase']) ?>/js/land-values-explorer.js<?= sfc_asset_version('js/land-values-explorer.js') ?>"></script>
<?php sfc_render_footer($context); ?>
