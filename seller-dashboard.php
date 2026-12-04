<?php
declare(strict_types=1);

require_once __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/PropertyCatalog.php';
require_once __DIR__ . '/app/Support/PropertyAssessment.php';

sfc_require_role('seller', sfc_path('/seller-login.php'));
$context = sfc_web_context();
$categories = \App\Support\PropertyCatalog::categories();
sfc_render_head('Broker dashboard | LOCUS-SF', $context, ['page' => 'broker-workspace', 'role' => 'seller']);
?>
<link rel="stylesheet" href="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/css/broker-workspace.css<?= htmlspecialchars(sfc_asset_version('css/broker-workspace.css'), ENT_QUOTES, 'UTF-8') ?>">
<link rel="stylesheet" href="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/css/workspace-polish.css<?= sfc_asset_version('css/workspace-polish.css') ?>">
<?php foreach (['property-wizard', 'property-wizard-editor', 'property-wizard-assessment'] as $wizardStyle): ?>
<link rel="stylesheet" href="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/css/<?= $wizardStyle ?>.css<?= sfc_asset_version('css/' . $wizardStyle . '.css') ?>">
<?php endforeach; ?>
<link rel="stylesheet" href="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/vendor/geoman/leaflet-geoman.css">
<?php sfc_render_header($context, 'seller'); ?>
<?php
$user = $context['user'] ?? [];
$userName = trim((string) ($user['name'] ?? 'Broker'));
$nameParts = preg_split('/\s+/', $userName);
$brokerFirstName = trim((string) ($user['firstName'] ?? '')) ?: (!empty($nameParts[0]) ? $nameParts[0] : 'Broker');
$brokerGreeting = ($_SESSION['sfc_account_greeting'] ?? '') === 'new' ? 'Welcome' : 'Welcome back';
$brokerInitials = strtoupper(substr($brokerFirstName, 0, 1) . (count($nameParts) > 1 ? substr((string) end($nameParts), 0, 1) : ''));
$rawAvatar = trim((string) ($user['profileImageUrl'] ?? $user['avatarUrl'] ?? $user['avatar_url'] ?? ''));
$brokerAvatar = $rawAvatar !== '' ? (preg_match('#^(https?:)?/#', $rawAvatar) ? $rawAvatar : sfc_path('/' . ltrim($rawAvatar, '/'))) : '';
?>
<main class="broker-workspace broker-insight-shell site-shell" data-broker-avatar="<?= htmlspecialchars($brokerAvatar, ENT_QUOTES, 'UTF-8') ?>">
  <!-- Frameless Editorial Display Header + Notched Tab Bar (Image 2 Top Architecture) -->
  <header class="bk-top-header">
    <div class="bk-title-row">
      <div class="bk-title-block">
        <span class="bk-kicker">BROKER WORKSPACE · SAN FERNANDO, LA UNION</span>
        <h1 class="bk-display-title"><?= $brokerGreeting ?>, <span id="brokerHeroName"><?= htmlspecialchars($brokerFirstName, ENT_QUOTES, 'UTF-8') ?></span></h1>
      </div>
      <div class="bk-top-actions">
        <a class="bk-btn-subtle" href="<?= htmlspecialchars(sfc_path('/zoning-land-values.php'), ENT_QUOTES, 'UTF-8') ?>">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          <span>BIR Land Values</span>
        </a>
        <a class="bk-btn-subtle" href="<?= htmlspecialchars(sfc_path('/profile.php'), ENT_QUOTES, 'UTF-8') ?>">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          <span>Edit profile</span>
        </a>
        <button class="broker-btn-submit bk-btn-primary" id="brokerAddListing" type="button" disabled>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>Submit listing</span>
        </button>
      </div>
    </div>

    <div class="bk-subnav-line">
      <nav class="bk-tabs" aria-label="Broker workspace views">
        <button type="button" class="bk-tab is-active" data-broker-tab="listings" aria-pressed="true">
          My Listings <span id="brokerListingCount" class="bk-tab-count">0</span>
        </button>
        <button type="button" class="bk-tab" data-broker-tab="messages" aria-pressed="false">
          Messages &amp; Visits <span id="brokerTabMsgCount" class="bk-tab-count">0</span>
        </button>
        <button type="button" class="bk-tab" data-broker-tab="documents" aria-pressed="false">
          Document Requests <span id="brokerTabDocCount" class="bk-tab-count">0</span>
        </button>
      </nav>

      <div class="bk-header-meta" aria-label="Broker credential summary">
        <div class="bk-meta-col">
          <span>License</span>
          <strong id="brokerMetaLicense">Licensed Broker</strong>
        </div>
        <div class="bk-meta-col">
          <span>Validity</span>
          <strong id="brokerMetaValidity">Checking…</strong>
        </div>
        <div class="bk-meta-col">
          <span>Status</span>
          <strong id="brokerMetaStatus">Pending</strong>
        </div>
        <a class="bk-owner-pill" href="<?= htmlspecialchars(sfc_path('/profile.php'), ENT_QUOTES, 'UTF-8') ?>" title="Manage broker profile">
          <?php if ($brokerAvatar !== ''): ?>
            <img class="bk-owner-avatar" src="<?= htmlspecialchars($brokerAvatar, ENT_QUOTES, 'UTF-8') ?>" alt="">
          <?php else: ?>
            <span class="bk-owner-initials" aria-hidden="true"><?= htmlspecialchars($brokerInitials ?: 'B', ENT_QUOTES, 'UTF-8') ?></span>
          <?php endif; ?>
          <span class="bk-owner-copy">
            <small>Broker</small>
            <strong id="brokerMetaOwner"><?= htmlspecialchars($userName, ENT_QUOTES, 'UTF-8') ?></strong>
          </span>
        </a>
      </div>
    </div>
  </header>

  <div id="brokerFeedback" class="broker-feedback" role="status" hidden></div>

  <!-- 5 Sculpted Matte Alabaster Metric Tiles (Image 2 KPI Row) -->
  <section id="brokerStats" class="broker-kpi-grid bk-kpi-strip" aria-label="Listing statistics" aria-live="polite">
    <!-- Populated dynamically by renderStats() -->
  </section>

  <!-- Asymmetric Split: Left Matte Architectural Rail + Right Atmospheric Frosted-Glass Stage -->
  <div class="bk-split-grid">
    <!-- LEFT MATTE RAIL -->
    <aside class="bk-left-rail">
      <!-- Handshake Credential Pass Card (Image 2 Participant Capsule Motif) -->
      <section id="brokerVerification" class="broker-verification-card bk-handshake-card" aria-label="Broker verification">
        <span>Loading verification…</span>
      </section>

      <!-- Faceted Filter Chips + Inbox & Documents Card (Image 2 Left Facets Motif) -->
      <div class="bk-facets-card">
        <div class="bk-facet-group">
          <div class="bk-facet-head">
            <h3>Review Status <span id="bkStatusTotal">(0)</span></h3>
            <button type="button" class="bk-filter-reset-ico" id="bkResetFilterBtn" title="Show all listings" aria-label="Reset status filter">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
            </button>
          </div>
          <div id="bkStatusChips" class="bk-chip-cloud" role="group" aria-label="Filter listings by review status">
            <!-- Populated dynamically by renderStats() -->
          </div>
        </div>

        <div class="bk-facet-divider"></div>

        <!-- Messages & Visits Drawer -->
        <details class="broker-sidebar-card bk-rail-drawer" id="brokerMessagesDetails" open>
          <summary class="broker-sidebar-summary bk-drawer-head">
            <span class="bk-drawer-title">
              Messages &amp; Visits <span id="brokerMessageCount" class="bk-drawer-count">0</span>
            </span>
            <span class="bk-drawer-chevron" aria-hidden="true">▾</span>
          </summary>
          <div class="broker-sidebar-body bk-drawer-body">
            <div class="broker-message-grid">
              <div id="brokerThreadList" class="broker-thread-list"></div>
              <div id="brokerThreadView" class="broker-thread-view" hidden>
                <p class="broker-empty">Choose a conversation.</p>
              </div>
            </div>
          </div>
        </details>

        <div class="bk-facet-divider"></div>

        <!-- Document Requests Drawer -->
        <details class="broker-sidebar-card bk-rail-drawer" id="brokerDocumentsDetails" open>
          <summary class="broker-sidebar-summary bk-drawer-head">
            <span class="bk-drawer-title">
              Document Requests <span id="brokerDocumentCount" class="bk-drawer-count">0</span>
            </span>
            <span class="bk-drawer-chevron" aria-hidden="true">▾</span>
          </summary>
          <div class="broker-sidebar-body bk-drawer-body">
            <div id="brokerDocumentList" class="broker-document-list"></div>
          </div>
        </details>

        <div class="bk-facet-divider"></div>

        <!-- Quick Workspace Shortcuts -->
        <div class="bk-facet-group">
          <div class="bk-facet-head">
            <h3>Quick Links</h3>
          </div>
          <div class="bk-chip-cloud">
            <a class="bk-chip-pill" href="<?= htmlspecialchars(sfc_path('/property-ranking.php'), ENT_QUOTES, 'UTF-8') ?>">Priority board &nearr;</a>
            <a class="bk-chip-pill" href="<?= htmlspecialchars(sfc_path('/property-explorer.php'), ENT_QUOTES, 'UTF-8') ?>">3D City Map &nearr;</a>
            <a class="bk-chip-pill" href="<?= htmlspecialchars(sfc_path('/profile.php'), ENT_QUOTES, 'UTF-8') ?>">PRC Credentials &nearr;</a>
          </div>
        </div>
      </div>
    </aside>

    <!-- RIGHT ATMOSPHERIC FROSTED-GLASS STAGE (Image 2 Signature Coastal Teal-Slate Glass Panel) -->
    <section class="broker-panel broker-listings-panel bk-glass-stage" aria-labelledby="brokerListingsTitle">
      <!-- Oversized Frosted Search Header (Image 2 'Search in Transcript' Motif) -->
      <div class="bk-stage-search-bar">
        <div class="bk-stage-search-input-wrap">
          <svg class="bk-stage-search-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input id="brokerSearch" type="search" placeholder="Search listings by title, barangay, or reference…" aria-label="Search your listings">
        </div>
        <div class="bk-stage-controls">
          <div class="broker-select-wrap bk-glass-select-wrap">
            <select id="brokerStatusFilter" aria-label="Listing review status">
              <option value="all">All statuses</option>
              <option value="approved">Accepted</option>
              <option value="pending_review">Pending</option>
              <option value="rejected">Declined</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <a class="bk-stage-rank-link" href="<?= htmlspecialchars(sfc_path('/property-ranking.php'), ENT_QUOTES, 'UTF-8') ?>">Rankings &nearr;</a>
        </div>
      </div>

      <!-- Hatched Glass Pipeline Bar (Image 2 'Customer sentiment' Timeline Motif) -->
      <div class="bk-pipeline-section" id="brokerPipelineTrack" aria-label="Listing review pipeline">
        <!-- Populated dynamically by renderStats() -->
      </div>

      <!-- Frosted Glass Listings Stream (Image 2 Translucent Rows Motif) -->
      <div class="bk-stage-list-head">
        <h2 id="brokerListingsTitle">Your Portfolio</h2>
        <span class="bk-stage-note">LEBDO &amp; CAO review every submission · MCE &amp; IAI scores appear after city assessment</span>
      </div>

      <div id="brokerListings" class="bk-glass-listings" aria-live="polite">
        <p class="broker-empty">Loading your listings…</p>
      </div>
    </section>
  </div>
</main>
<?php require __DIR__ . '/app/Support/property-wizard-view.php'; ?>
<dialog id="brokerLandValuesDialog" class="zlv-dialog" aria-labelledby="brokerLandValues-title">
    <?php require_once __DIR__ . '/app/Support/zoning-land-values-view.php'; sfc_zoning_land_values_panel(true); ?>
</dialog>
<script type="application/json" id="cityAssessmentWeights"><?= json_encode(\App\Support\PropertyAssessment::WEIGHTS) ?></script>
<script type="application/json" id="brokerCategoryData"><?= json_encode($categories, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/nearby-editor.js<?= sfc_asset_version('js/nearby-editor.js') ?>" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/admin-location.js<?= sfc_asset_version('js/admin-location.js') ?>" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/admin-assessment.js<?= sfc_asset_version('js/admin-assessment.js') ?>" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/vendor/geoman/leaflet-geoman.js" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/vendor/turf/turf.min.js" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/property-editor-tools.js<?= sfc_asset_version('js/property-editor-tools.js') ?>" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/property-intake-controls.js<?= sfc_asset_version('js/property-intake-controls.js') ?>" defer></script>
<script src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/property-wizard.js<?= sfc_asset_version('js/property-wizard.js') ?>" defer></script>
<script type="module" src="<?= htmlspecialchars($context['assetBase'], ENT_QUOTES, 'UTF-8') ?>/js/broker-workspace.js<?= htmlspecialchars(sfc_asset_version('js/broker-workspace.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
<?php sfc_render_footer($context); ?>
