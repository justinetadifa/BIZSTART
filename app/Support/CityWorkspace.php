<?php
declare(strict_types=1);

function sfc_render_city_workspace(array $context, string $heading, string $description, string $mode): void
{
    $e = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    $isLoopNetView = $mode === 'investor' && ($_GET['view'] ?? '') !== 'saved';
    $firstName = trim((string) ($context['user']['firstName'] ?? '')) ?: explode(' ', trim((string) ($context['user']['name'] ?? 'Investor')))[0];
    $greeting = ($_SESSION['sfc_account_greeting'] ?? '') === 'new' ? 'Welcome' : 'Welcome back';
    ?>
<?php if ($isLoopNetView && !function_exists('sfc_render_investment_assistant')): ?>
<div class="city-hero-frame">
  <div class="city-accent-stripe city-accent-stripe-top" aria-hidden="true">
    <span class="stripe-segment stripe-red"></span>
    <span class="stripe-segment stripe-blue"></span>
  </div>
  <section class="tw-relative tw-overflow-hidden tw-bg-ink tw-text-white" aria-labelledby="investorHeroTitle">
    <img class="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-object-cover tw-opacity-20" src="<?= $e($context['assetBase']) ?>/images/locusherosec.png" alt="" fetchpriority="high">
    <div class="city-container tw-relative tw-py-10 md:tw-py-14">
      <h1 id="investorHeroTitle" class="city-hero-title">YOUR NEXT<br>OPPORTUNITY<br>STARTS HERE.</h1>
      <p class="city-hero-subtitle">Find a place for your business. Explore local properties with<br>city assessments and clear investment insights.</p>
    <form id="cityHeroSearch" class="tw-grid tw-max-w-3xl tw-grid-cols-1 tw-gap-2 tw-rounded-xl tw-border tw-border-white/20 tw-bg-white tw-p-2 sm:tw-grid-cols-[1fr_190px_auto]" role="search" aria-label="Find a property">
      <label class="tw-min-w-0"><span class="tw-sr-only">Property or barangay</span><input id="citySearchGlass" class="tw-w-full tw-border-0 tw-bg-transparent tw-text-ink" type="search" placeholder="Property or barangay" autocomplete="off"></label>
      <label class="tw-min-w-0"><span class="tw-sr-only">Property type</span><select id="cityHeroCategory" class="tw-w-full tw-border-0 tw-bg-paper tw-text-ink"><option value="">All property types</option></select></label>
      <button id="citySearchSubmit" class="tw-min-h-11 tw-rounded-lg tw-border-0 tw-bg-ink tw-px-6 tw-py-2.5 tw-text-sm tw-font-semibold tw-text-white hover:tw-bg-slate-800" type="submit">Find properties</button>
    </form>
    <div class="tw-mt-5 tw-flex tw-flex-wrap tw-gap-2" aria-label="Quick property types">
      <?php foreach (['Retail' => ['Shops & retail','tw-bg-amber-50 tw-text-amber-900'], 'Office' => ['Office spaces','tw-bg-blue-50 tw-text-blue-900'], 'Hospitality' => ['Hospitality','tw-bg-rose-50 tw-text-rose-900'], 'Land' => ['Land & lots','tw-bg-stone-100 tw-text-stone-800']] as $category => [$label,$color]): ?>
      <button type="button" data-quick-category="<?= $e($category) ?>" aria-pressed="false" class="tw-min-h-10 tw-rounded-lg tw-border tw-border-transparent tw-px-4 tw-py-2 tw-text-xs tw-font-semibold <?= $color ?> hover:tw-border-white"><?= $e($label) ?> <span aria-hidden="true">↗</span></button>
      <?php endforeach; ?>
    </div>
  </div>
</section>
</div>
<div class="city-container tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-4 tw-border-b tw-border-line tw-py-6">
  <div><h2 class="tw-mb-1 tw-text-lg"><?= $greeting ?>, <?= $e($firstName) ?>.</h2><p class="tw-m-0 tw-text-sm">Your next opportunity starts with the right site.</p></div>
  <div class="tw-flex tw-flex-wrap tw-gap-2"><a class="tw-inline-flex tw-items-center tw-gap-2 tw-rounded-lg tw-border tw-border-line tw-bg-white tw-px-4 tw-py-2.5 tw-text-xs tw-font-semibold" href="<?= $e(sfc_path('/property-ranking.php')) ?>"><span class="tw-w-4 tw-h-4"><?= sfc_icon('ranking') ?></span> Priority board</a><a class="tw-inline-flex tw-items-center tw-gap-2 tw-rounded-lg tw-border tw-border-line tw-bg-white tw-px-4 tw-py-2.5 tw-text-xs tw-font-semibold" href="<?= $e(sfc_path('/property-explorer.php')) ?>"><span class="tw-w-4 tw-h-4"><?= sfc_icon('map') ?></span> Map</a><a class="tw-px-3 tw-py-2.5 tw-text-xs tw-font-semibold tw-text-amber" href="<?= $e(sfc_path('/index.php#why-invest')) ?>">Why San Fernando? ↗</a></div>
</div>
<?php endif; ?>

<?php if ($mode === 'ranking'): ?>
<div class="priority-hero-frame tw-relative tw-overflow-hidden tw-bg-[#0B1528] tw-text-white tw-border-b tw-border-slate-800" aria-labelledby="priorityBoardTitle">
  <img class="tw-absolute tw-inset-0 tw-h-full tw-w-full tw-object-cover tw-opacity-30" src="<?= $e($context['assetBase']) ?>/images/locusherosec.png" alt="" fetchpriority="high">
  <div class="tw-absolute tw-inset-0 tw-bg-gradient-to-r tw-from-[#0B1528]/95 tw-via-[#0B1528]/80 tw-to-[#0B1528]/60"></div>
  <div class="city-container tw-relative tw-py-8 sm:tw-py-10 tw-flex tw-flex-col lg:tw-flex-row tw-items-start lg:tw-items-center tw-justify-between tw-gap-6">
    <div class="tw-max-w-xl">
      <div class="tw-flex tw-items-center tw-gap-1.5 tw-text-[11px] tw-font-bold tw-tracking-widest tw-uppercase tw-text-slate-300/80 tw-mb-2.5">
        <span aria-hidden="true">→</span>
        <span>Property workspace</span>
      </div>
      <div class="tw-flex tw-items-stretch tw-gap-3.5">
        <div class="tw-w-1.5 tw-bg-[#9E1B22] tw-rounded-full tw-shrink-0"></div>
        <div>
          <h1 id="priorityBoardTitle" class="tw-text-3xl sm:tw-text-4xl tw-font-extrabold tw-text-white tw-tracking-tight tw-m-0" style="font-family: 'Poppins', 'Inter', sans-serif;">Priority board</h1>
          <p class="tw-text-sm sm:tw-text-base tw-text-slate-300 tw-mt-1.5 tw-mb-0">City assessments, side by side.</p>
        </div>
      </div>
    </div>

    <!-- Floating Stats Widget -->
    <div class="priority-stats-widget tw-bg-white tw-rounded-[24px] tw-shadow-xl tw-p-4 sm:tw-p-5 tw-border tw-border-slate-100 tw-text-slate-800 tw-shrink-0">
      <div class="priority-stat-primary tw-flex tw-items-center tw-gap-3">
        <div class="tw-text-[#9E1B22] tw-shrink-0 tw-p-1">
          <svg class="tw-w-6 sm:tw-w-7 tw-h-6 sm:tw-h-7" fill="currentColor" viewBox="0 0 24 24">
            <path d="M4 19h4V9H4v10zm6 0h4V5h-4v14zm6 0h4v-7h-4v7z"/>
          </svg>
        </div>
        <div class="tw-text-left">
          <strong class="tw-block tw-text-2xl sm:tw-text-3xl tw-font-extrabold tw-text-slate-900 tw-leading-tight" id="priorityStatTotal">—</strong>
          <span class="tw-block tw-text-[11px] tw-font-medium tw-text-slate-500 tw-mt-0.5">Total properties</span>
        </div>
      </div>
      <div class="priority-stat-divider tw-w-px tw-h-9 tw-bg-slate-200"></div>
      <div class="tw-text-left">
        <div class="tw-flex tw-items-center tw-gap-1.5">
          <span class="tw-w-2 tw-h-2 tw-rounded-full tw-bg-amber-500"></span>
          <strong class="tw-text-2xl sm:tw-text-3xl tw-font-extrabold tw-text-slate-900 tw-leading-tight" id="priorityStatReview">—</strong>
        </div>
        <span class="tw-block tw-text-[11px] tw-font-medium tw-text-slate-500 tw-mt-0.5">Awaiting review</span>
      </div>
      <div class="priority-stat-divider tw-w-px tw-h-9 tw-bg-slate-200"></div>
      <div class="tw-text-left">
        <div class="tw-flex tw-items-center tw-gap-1.5">
          <span class="tw-w-2 tw-h-2 tw-rounded-full tw-bg-emerald-500"></span>
          <strong class="tw-text-2xl sm:tw-text-3xl tw-font-extrabold tw-text-slate-900 tw-leading-tight" id="priorityStatPublished">—</strong>
        </div>
        <span class="tw-block tw-text-[11px] tw-font-medium tw-text-slate-500 tw-mt-0.5">Published</span>
      </div>
      <div class="priority-stat-divider tw-w-px tw-h-9 tw-bg-slate-200"></div>
      <div class="tw-text-left">
        <div class="tw-flex tw-items-center tw-gap-1.5">
          <span class="tw-w-2 tw-h-2 tw-rounded-full tw-bg-[#11224D]"></span>
          <strong class="tw-text-2xl sm:tw-text-3xl tw-font-extrabold tw-text-slate-900 tw-leading-tight" id="priorityStatNeedsAssessment">—</strong>
        </div>
        <span class="tw-block tw-text-[11px] tw-font-medium tw-text-slate-500 tw-mt-0.5">Needs assessment</span>
      </div>
    </div>
  </div>
</div>
<?php endif; ?>

<main class="city-container city-workspace" id="propertyResults">
  <?php sfc_investor_view_control($context); ?>
  <?php if ($mode === 'explorer'): ?>
  <header class="rx-explorer-header">
    <div class="rx-header-copy">
      <span class="rx-kicker">SAN FERNANDO CITY, LA UNION · CARTOGRAPHIC &amp; VALUATION INTELLIGENCE</span>
      <h1 id="mapExplorerTitle" class="rx-title">San Fernando Map &amp; Land Values</h1>
      <p class="rx-subtitle">Explore commercial, industrial, residential, and agricultural land indicators backed by official BIR DO 045-2019 zonal schedules across all 59 barangays.</p>
    </div>
    <div class="rx-header-actions">
      <a class="rx-pill-btn" href="<?= $e(sfc_path('/zoning-land-values.php')) ?>">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <span>BIR Schedule Table &nearr;</span>
      </a>
      <a class="rx-pill-btn" id="rxOfficialSourceLink" href="https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy_copy.zip" target="_blank" rel="noopener noreferrer">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        <span>Official BIR Schedule &nearr;</span>
      </a>
      <a class="rx-pill-btn is-primary" href="<?= $e(sfc_path('/property-ranking.php')) ?>">
        <span>Priority Board</span>
        <span aria-hidden="true">&nearr;</span>
      </a>
    </div>
  </header>

  <!-- Row 1: 4 Rexora-Style Sculpted White Metric KPI Cards (100% Live Official BIR + Listing Data) -->
  <section class="rx-kpi-grid" aria-label="San Fernando land valuation overview">
    <article class="rx-kpi-card" data-rx-kpi="bir">
      <div class="rx-kpi-head">
        <span>Official BIR Reference Rows</span>
        <span class="rx-kpi-ico is-emerald" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        </span>
      </div>
      <strong class="rx-kpi-val" id="rxKpiTotalRows">1,542</strong>
      <div class="rx-kpi-foot">
        <span class="rx-delta is-lime" id="rxKpiBarangays">59 Barangays</span>
        <button type="button" class="rx-kpi-link" data-rx-zone-jump="all">DO 045-2019 &nearr;</button>
      </div>
    </article>

    <article class="rx-kpi-card" data-rx-kpi="commercial">
      <div class="rx-kpi-head">
        <span>Commercial Corridor Peak</span>
        <span class="rx-kpi-ico is-orange" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M9 20v-6h6v6"/></svg>
        </span>
      </div>
      <strong class="rx-kpi-val" id="rxKpiCommercialPeak">₱35,028<small>/m²</small></strong>
      <div class="rx-kpi-foot">
        <span class="rx-delta is-orange" id="rxKpiCommercialCount">277 CR/CC rows</span>
        <button type="button" class="rx-kpi-link" data-rx-zone-jump="commercial">Highlight &nearr;</button>
      </div>
    </article>

    <article class="rx-kpi-card" data-rx-kpi="industrial">
      <div class="rx-kpi-head">
        <span>Industrial Zone Peak</span>
        <span class="rx-kpi-ico is-blue" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20h20"/><path d="M3 20V8l6 4V8l6 4V4h6v16"/></svg>
        </span>
      </div>
      <strong class="rx-kpi-val" id="rxKpiIndustrialPeak">₱9,150<small>/m²</small></strong>
      <div class="rx-kpi-foot">
        <span class="rx-delta is-blue" id="rxKpiIndustrialCount">3 brgys · Poro SEZ</span>
        <button type="button" class="rx-kpi-link" data-rx-zone-jump="industrial">Highlight &nearr;</button>
      </div>
    </article>

    <article class="rx-kpi-card" data-rx-kpi="listings">
      <div class="rx-kpi-head">
        <span>Active City Listings</span>
        <span class="rx-kpi-ico is-crimson" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        </span>
      </div>
      <strong class="rx-kpi-val" id="rxKpiListingsCount">—</strong>
      <div class="rx-kpi-foot">
        <span class="rx-delta is-neutral">Asking prices separate</span>
        <a class="rx-kpi-link" href="#rxListingsSection">Browse &nearr;</a>
      </div>
    </article>
  </section>

  <!-- Row 2: SHOWSTOPPER Interactive San Fernando Map + Docked Zoning & Land Values Studio -->
  <section class="rx-map-bento" aria-label="Interactive San Fernando City land-use and valuation map">
    <div class="rx-map-card">
      <div class="rx-map-topbar">
        <div class="rx-map-heading-group">
          <h2>San Fernando City Zone &amp; Valuation Map</h2>
          <p id="rxMapFilterStatus">Interactive land-classification indicators across 59 barangays (BIR DO 045-2019 · Effective Aug 2, 2019)</p>
        </div>
        <div class="rx-zone-filter-bar" role="group" aria-label="Filter San Fernando map zone indicators" id="rxZoneFilters">
          <button type="button" class="rx-zone-pill is-active" data-rx-zone="all" aria-pressed="true">All Zones</button>
          <button type="button" class="rx-zone-pill is-commercial" data-rx-zone="commercial" aria-pressed="false"><i aria-hidden="true"></i>Commercial</button>
          <button type="button" class="rx-zone-pill is-industrial" data-rx-zone="industrial" aria-pressed="false"><i aria-hidden="true"></i>Industrial</button>
          <button type="button" class="rx-zone-pill is-residential" data-rx-zone="residential" aria-pressed="false"><i aria-hidden="true"></i>Residential</button>
          <button type="button" class="rx-zone-pill is-agricultural" data-rx-zone="agricultural" aria-pressed="false"><i aria-hidden="true"></i>Agricultural</button>
          <button type="button" class="rx-zone-pill is-institutional" data-rx-zone="institutional" aria-pressed="false"><i aria-hidden="true"></i>Institutional</button>
        </div>
      </div>

      <div class="city-map-panel rx-map-inner">
        <div class="city-map-stage rx-map-stage">
          <div class="city-map-controls">
            <div class="city-map-segmented" role="group" aria-label="Map style switcher">
              <button type="button" class="is-active" data-layer-btn="canvas">Map</button>
              <button type="button" data-layer-btn="streets">Terrain</button>
              <button type="button" data-layer-btn="satellite">Satellite</button>
            </div>
            <div class="city-map-ctrl-actions">
              <button type="button" id="cityZoningLandValues" class="city-map-btn zlv-map-toggle" aria-controls="explorerLandValues" aria-expanded="true">Inspector</button>
              <button type="button" id="cityMapFit" class="city-map-btn" title="Fit San Fernando City">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"/></svg>
                <span>Fit view</span>
              </button>
            </div>
          </div>
          <div class="city-map-canvas rx-map-canvas" id="cityPropertyMap"></div>
          <div class="rx-map-floating-legend" aria-label="San Fernando map land-use indicators">
            <span><i class="is-commercial"></i>Commercial</span>
            <span><i class="is-industrial"></i>Industrial</span>
            <span><i class="is-residential"></i>Residential</span>
            <span><i class="is-agricultural"></i>Agricultural</span>
            <span><i class="is-institutional"></i>Institutional</span>
            <span class="rx-legend-sep"><i class="is-listing"></i>Asking-price listing</span>
          </div>
        </div>

        <div class="city-map-options rx-map-dock">
          <div class="city-map-layer-chips">
            <label class="city-map-layer-chip is-zones" title="Toggle San Fernando BIR land-classification zone indicators">
              <input type="checkbox" id="rxZoneIndicatorsToggle" class="tw-sr-only" checked>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
              <span>Zone indicators</span>
            </label>
            <label class="city-map-layer-chip is-biz" data-investor-advanced title="Toggle local competitor and partner points">
              <input type="checkbox" id="cityNearbyBusinesses" class="tw-sr-only">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M9 20v-6h6v6"/></svg>
              <span>Nearby businesses</span>
            </label>
            <label class="city-map-layer-chip is-flood" title="Toggle mapped flood susceptibility zones">
              <input type="checkbox" id="cityMapFloodOverlay" class="tw-sr-only">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="M2 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="M12 3l4.5 6.5a4.5 4.5 0 1 1-9 0L12 3z"/></svg>
              <span>Flood susceptibility</span>
            </label>
            <label class="city-map-layer-chip is-fault" title="Toggle PHIVOLCS active fault lines">
              <input type="checkbox" id="cityMapFaultOverlay" class="tw-sr-only">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2 12 7 12 10 5 14 19 17 12 22 12"/></svg>
              <span>Fault lines</span>
            </label>
          </div>
          <div class="city-map-dock-meta">
            <span class="rx-map-honest-note">Zone indicators reflect BIR DO 045-2019 classifications · CPDO zoning certified separately</span>
            <span id="cityMapContext" role="status"></span>
          </div>
        </div>
      </div>
    </div>

    <!-- Docked Right Studio Inspector Card (Always cleanly side-by-side on desktop) -->
    <div class="rx-inspector-shell">
      <?php require_once __DIR__ . '/zoning-land-values-view.php'; sfc_zoning_land_values_panel(); ?>
    </div>
  </section>

  <!-- Row 3: Rexora Analytics Bento (Hatched Peak Rate Chart + Top San Fernando Corridors) -->
  <section class="rx-analytics-grid" aria-label="San Fernando zonal valuation breakdown">
    <article class="rx-chart-card">
      <div class="rx-chart-head">
        <div>
          <span class="rx-card-eyebrow">Peak Official BIR Zonal Rate by Barangay</span>
          <div class="rx-chart-hero-row">
            <strong id="rxChartPeakRate">₱35,028<small>/m²</small></strong>
            <span class="rx-delta is-lime" id="rxChartBadge">DO 045-2019 · Top 12</span>
          </div>
          <p class="rx-chart-caption" id="rxChartCaption">Click any barangay column to focus the San Fernando map and inspect exact street-level BIR rows.</p>
        </div>
        <div class="rx-chart-legend" id="rxChartLegend">
          <span><i class="is-muted"></i>Other corridors</span>
          <span><i class="is-active"></i>Selected corridor</span>
        </div>
      </div>
      <div class="rx-hatched-chart" id="rxHatchedBarChart" role="list" aria-label="Top San Fernando barangays by official BIR peak rate">
        <div class="rx-chart-loading">Loading official BIR DO 045-2019 breakdown…</div>
      </div>
    </article>

    <article class="rx-corridors-card">
      <div class="rx-corridors-head">
        <div>
          <h2>Top Valuation Corridors</h2>
          <p id="rxCorridorsSub">Ranked by highest official BIR DO 045-2019 rate</p>
        </div>
        <span class="rx-corridor-tag" id="rxCorridorsFilterTag">All Zones</span>
      </div>
      <div class="rx-corridors-list" id="rxCorridorsList" role="list">
        <div class="rx-chart-loading">Loading corridors…</div>
      </div>
    </article>
  </section>

  <!-- Row 4: Active San Fernando City Investment Listings (Separate Asking Prices) -->
  <section class="rx-listings-section" id="rxListingsSection" aria-label="Active property listings">
    <div class="rx-listings-head">
      <div>
        <h2>Active Properties in San Fernando City</h2>
        <p>Seller and broker asking prices are kept strictly separate from official BIR zonal valuations.</p>
      </div>
      <span id="cityResultsCount" class="rx-results-pill">Loading…</span>
    </div>
  <?php elseif ($mode !== 'ranking' && (!$isLoopNetView || function_exists('sfc_render_investment_assistant'))): ?>
  <div class="city-page-heading tw-flex-wrap tw-items-start">
    <div><h1><?= $e($heading) ?></h1><p><?= $e($description) ?></p></div>
    <?php if ($mode === 'investor'): ?>
      <a class="city-button city-button-secondary" href="<?= $e(sfc_path('/property-explorer.php')) ?>"><?= sfc_icon('map') ?> Map view</a>
    <?php elseif ($mode === 'compare'): ?>
      <div class="tw-flex tw-items-center tw-gap-2">
        <a class="city-button city-button-secondary tw-text-xs" href="<?= $e(sfc_path('/property-explorer.php')) ?>"><?= sfc_icon('map') ?> Explore catalog</a>
        <a class="city-button city-button-secondary tw-text-xs" href="<?= $e(sfc_path('/property-ranking.php')) ?>"><span class="tw-w-4 tw-h-4"><?= sfc_icon('ranking') ?></span> Priority board</a>
      </div>
    <?php endif; ?>
  </div>
  <?php endif; ?>

  <?php if ($mode === 'investor'): ?>
<section class="tw-mb-7 tw-grid tw-grid-cols-3 tw-gap-2 sm:tw-gap-4" aria-label="City property statistics">
    <?php foreach (['cityAreaStat' => ['Available land','hectares','tw-bg-amber-50'], 'cityPropertiesStat' => ['Available sites','properties','tw-bg-blue-50'], 'cityVisitsStat' => ['Site visits','recorded visits','tw-bg-stone-100']] as $id => [$label,$unit,$color]): ?>
    <div class="city-stat tw-rounded-xl tw-border tw-border-line tw-p-3 sm:tw-p-5 <?= $color ?>"><span class="tw-text-[11px] tw-font-semibold tw-text-muted"><?= $e($label) ?></span><strong class="tw-mt-1 tw-text-2xl tw-text-ink" id="<?= $id ?>">—</strong><span class="tw-text-[10px] tw-text-muted"><?= $e($unit) ?></span></div>
    <?php endforeach; ?>
  </section>
  <?php endif; ?>

  <?php if ($mode !== 'compare'): ?>
  <?php if ($mode === 'explorer'): ?>
  <form class="tw-bg-white tw-rounded-2xl tw-border tw-border-slate-200/90 tw-shadow-sm tw-p-2.5 sm:tw-p-3.5 tw-flex tw-flex-wrap tw-items-center tw-gap-2.5 sm:tw-gap-3 tw-mb-4" id="cityFilters" role="search" aria-label="Refine listings">
    <!-- Search -->
    <div class="tw-relative tw-flex-1 tw-min-w-[180px]">
      <div class="tw-absolute tw-left-3.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <circle cx="11" cy="11" r="7"/>
          <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-4.3-4.3"/>
        </svg>
      </div>
      <input id="citySearch" type="search" placeholder="Search property or barangay" autocomplete="off" class="tw-w-full tw-pl-10 tw-pr-3.5 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-text-slate-800 tw-bg-transparent placeholder:tw-text-slate-400 focus:tw-outline-none focus:tw-border-[#9E1B22] focus:tw-ring-1 focus:tw-ring-[#9E1B22] tw-transition-all">
    </div>

    <!-- Category (Property Type) -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[150px]">
      <div class="tw-absolute tw-left-3 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-500">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8">
          <rect x="3" y="3" width="7" height="7" rx="1.5"/>
          <rect x="14" y="3" width="7" height="7" rx="1.5"/>
          <rect x="3" y="14" width="7" height="7" rx="1.5"/>
          <rect x="14" y="14" width="7" height="7" rx="1.5"/>
        </svg>
      </div>
      <select id="cityCategory" class="tw-w-full tw-pl-9 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="">All property types</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Listing Purpose -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[130px]">
      <select id="cityListingPurpose" class="tw-w-full tw-px-3 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="">All purposes</option>
        <option value="sale">For Sale</option>
        <option value="lease">For Lease</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Suitable for CLUP (City Validated) -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[160px]">
      <select id="cityAllowedUse" class="tw-w-full tw-px-3 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="">Suitable for (CLUP): All</option>
        <option value="Commercial">Commercial</option>
        <option value="Residential">Residential</option>
        <option value="Office / IT-BPM">Office / IT-BPM</option>
        <option value="Industrial">Industrial</option>
        <option value="Institutional">Institutional</option>
        <option value="Tourism">Tourism</option>
        <option value="Agricultural">Agricultural</option>
        <option value="Mixed-Use">Mixed-Use</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Utilities -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[130px]">
      <select id="cityUtilities" class="tw-w-full tw-px-3 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="">Utilities: All</option>
        <option value="electricity">Electricity available</option>
        <option value="water">Water available</option>
        <option value="fiber">Fiber internet</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Flood hazard screening -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[140px]">
      <select id="cityHazard" class="tw-w-full tw-px-3 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="">Flood risk: All</option>
        <option value="low_flood">Low flood only</option>
        <option value="moderate_flood">Low or Moderate flood</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Subcategory (hidden if not populated) -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[140px]" id="citySubcategoryWrapper" style="display: none;">
      <select id="citySubcategory" disabled class="tw-w-full tw-px-3 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer disabled:tw-opacity-50 disabled:tw-cursor-not-allowed tw-transition-all">
        <option value="">All subcategories</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Sort -->
    <div class="tw-relative tw-w-full sm:tw-w-auto sm:tw-min-w-[120px]">
      <div class="tw-absolute tw-left-3 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-500">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 4v12m0 0l4-4m-4 4l-4-4"/>
        </svg>
      </div>
      <select id="citySort" class="tw-w-full tw-pl-9 tw-pr-8 tw-py-2 tw-rounded-xl tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-white hover:tw-border-slate-300 focus:tw-outline-none focus:tw-border-[#9E1B22] tw-appearance-none tw-cursor-pointer tw-transition-all">
        <option value="newest">Newest</option>
        <option value="iai" data-investor-advanced-sort>IAI score</option>
        <option value="mce" data-investor-advanced-sort>MCE score</option>
        <option value="price">Sale price: low to high</option>
        <option value="area">Area: largest</option>
      </select>
      <div class="tw-absolute tw-right-2.5 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
    </div>

    <!-- Reset filters -->
    <button type="button" id="cityResetFilters" class="tw-inline-flex tw-items-center tw-gap-1.5 tw-px-3.5 tw-py-2 tw-text-sm tw-font-semibold tw-text-[#9E1B22] hover:tw-text-[#80141a] hover:tw-bg-red-50/70 tw-rounded-xl tw-transition-colors tw-whitespace-nowrap tw-border-0 tw-bg-transparent tw-cursor-pointer">
      <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
      </svg>
      <span>Reset</span>
    </button>
  </form>
  <?php elseif ($mode === 'ranking'): ?>
  <form class="tw-bg-white tw-rounded-[24px] tw-border tw-border-slate-200/80 tw-shadow-[0_4px_24px_-2px_rgba(17,34,77,0.05)] tw-p-4 sm:tw-p-5 tw-flex tw-flex-wrap lg:tw-flex-nowrap tw-items-end tw-gap-3.5 sm:tw-gap-4 tw-mb-6" id="cityFilters" role="search" aria-label="Refine listings">
    <!-- Search -->
    <div class="tw-relative tw-flex-1 tw-min-w-[240px]">
      <div class="tw-absolute tw-left-4 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
        <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <circle cx="11" cy="11" r="7"/>
          <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-4.3-4.3"/>
        </svg>
      </div>
      <input id="citySearch" type="search" placeholder="Search property, barangay, or keyword..." autocomplete="off" class="tw-w-full tw-pl-11 tw-pr-4 tw-py-2.5 tw-rounded-full tw-border tw-border-slate-200 tw-text-sm tw-text-slate-800 tw-bg-slate-50/70 placeholder:tw-text-slate-400 hover:tw-border-slate-300 focus:tw-bg-white focus:tw-outline-none focus:tw-border-[#9E1B22] focus:tw-ring-2 focus:tw-ring-[#9E1B22]/15 tw-transition-all">
    </div>

    <!-- Category -->
    <div class="tw-w-full sm:tw-w-auto sm:tw-min-w-[160px]">
      <span class="tw-block tw-text-[11px] tw-font-semibold tw-text-slate-500 tw-mb-1.5 tw-ml-1">Category</span>
      <div class="tw-relative">
        <select id="cityCategory" class="tw-w-full tw-pl-4 tw-pr-9 tw-py-2.5 tw-rounded-full tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-slate-50/70 hover:tw-bg-white hover:tw-border-slate-300 focus:tw-bg-white focus:tw-outline-none focus:tw-border-[#9E1B22] focus:tw-ring-2 focus:tw-ring-[#9E1B22]/15 tw-appearance-none tw-cursor-pointer tw-transition-all">
          <option value="">All categories</option>
        </select>
        <div class="tw-absolute tw-right-3 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
          <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
          </svg>
        </div>
      </div>
    </div>

    <!-- Subcategory -->
    <div class="tw-w-full sm:tw-w-auto sm:tw-min-w-[170px]">
      <span class="tw-block tw-text-[11px] tw-font-semibold tw-text-slate-500 tw-mb-1.5 tw-ml-1">Subcategory</span>
      <div class="tw-relative">
        <select id="citySubcategory" disabled class="tw-w-full tw-pl-4 tw-pr-9 tw-py-2.5 tw-rounded-full tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-slate-50/70 hover:tw-bg-white hover:tw-border-slate-300 focus:tw-bg-white focus:tw-outline-none focus:tw-border-[#9E1B22] focus:tw-ring-2 focus:tw-ring-[#9E1B22]/15 tw-appearance-none tw-cursor-pointer disabled:tw-opacity-50 disabled:tw-cursor-not-allowed tw-transition-all">
          <option value="">All subcategories</option>
        </select>
        <div class="tw-absolute tw-right-3 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
          <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
          </svg>
        </div>
      </div>
    </div>

    <!-- Sort by -->
    <div class="tw-w-full sm:tw-w-auto sm:tw-min-w-[190px]">
      <span class="tw-block tw-text-[11px] tw-font-semibold tw-text-slate-500 tw-mb-1.5 tw-ml-1">Sort by</span>
      <div class="tw-relative">
        <select id="citySort" class="tw-w-full tw-pl-4 tw-pr-9 tw-py-2.5 tw-rounded-full tw-border tw-border-slate-200 tw-text-sm tw-font-medium tw-text-slate-700 tw-bg-slate-50/70 hover:tw-bg-white hover:tw-border-slate-300 focus:tw-bg-white focus:tw-outline-none focus:tw-border-[#9E1B22] focus:tw-ring-2 focus:tw-ring-[#9E1B22]/15 tw-appearance-none tw-cursor-pointer tw-transition-all">
          <option value="iai" data-investor-advanced-sort>IAI score (High to Low)</option>
          <option value="mce" data-investor-advanced-sort>MCE score (High to Low)</option>
          <option value="price_asc">Sale price: Low to High (unknown last)</option>
          <option value="price_desc">Sale price: High to Low (unknown last)</option>
          <option value="area">Area: Largest</option>
          <option value="newest" selected>Newest</option>
        </select>
        <div class="tw-absolute tw-right-3 tw-top-1/2 tw--translate-y-1/2 tw-pointer-events-none tw-text-slate-400">
          <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
          </svg>
        </div>
      </div>
    </div>

    <!-- View Switcher -->
    <div class="tw-w-full sm:tw-w-auto">
      <span class="tw-block tw-text-[11px] tw-font-semibold tw-text-slate-500 tw-mb-1.5 tw-ml-1">View</span>
      <div class="tw-inline-flex tw-items-center tw-rounded-full tw-border tw-border-slate-200 tw-bg-slate-100/80 tw-p-1" role="group" aria-label="View layout">
        <button type="button" id="priorityViewList" class="tw-p-2 tw-rounded-full tw-bg-[#11224D] tw-text-white tw-border-0 tw-cursor-pointer hover:tw-opacity-90 tw-shadow-xs tw-transition-all" aria-pressed="true" title="List view">
          <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
          </svg>
        </button>
        <button type="button" id="priorityViewGrid" class="tw-p-2 tw-rounded-full tw-bg-transparent tw-text-slate-500 hover:tw-text-slate-900 tw-border-0 tw-cursor-pointer tw-transition-all" aria-pressed="false" title="Grid view">
          <svg class="tw-w-4 tw-h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"/>
          </svg>
        </button>
      </div>
    </div>
  </form>
  <?php else: ?>
  <form class="city-toolbar tw-rounded-xl tw-border tw-border-line tw-bg-white tw-p-4" id="cityFilters" role="search" aria-label="Refine listings">
    <label class="city-field"><span>Search</span><input id="citySearch" type="search" placeholder="Property or barangay" autocomplete="off"></label>
    <label class="city-field"><span>Category</span><select id="cityCategory"><option value="">All categories</option></select></label>
    <label class="city-field"><span>Subcategory</span><select id="citySubcategory" disabled><option value="">All subcategories</option></select></label>
    <label class="city-field"><span>Sort by</span><select id="citySort"><option value="newest">Newest</option><option value="iai" data-investor-advanced-sort>IAI score</option><option value="mce" data-investor-advanced-sort>MCE score</option><option value="price">Sale price: low to high (unknown last)</option><option value="area">Area: largest</option></select></label>
  </form>
  <?php endif; ?>
  <p id="cityViewSortNote" class="city-assessment-note" role="status" hidden></p>
  
  <?php if ($mode !== 'ranking' && $mode !== 'explorer'): ?>
  <div class="city-results-line tw-mb-3">
    <span id="cityResultsCount" class="tw-text-xs sm:tw-text-sm tw-text-slate-500 tw-font-medium">Loading…</span>
    <?php if ($mode === 'investor'): ?>
    <label><input type="checkbox" id="citySavedOnly"> Saved only</label>
    <?php endif; ?>
  </div>
  <?php endif; ?>
  <?php endif; ?>

  <div class="city-compare-tray tw-bg-white tw-rounded-[24px] tw-border tw-border-slate-200/90 tw-shadow-[0_8px_24px_-4px_rgba(17,34,77,0.06)] tw-p-3.5 sm:tw-px-6 sm:tw-py-4 tw-flex tw-items-center tw-justify-between tw-gap-4 tw-mb-6" id="cityCompareTray" hidden>
    <div class="tw-flex tw-items-center tw-gap-2.5">
      <span class="tw-w-7 tw-h-7 tw-rounded-full tw-bg-blue-50 tw-text-[#11224D] tw-flex tw-items-center tw-justify-center tw-shrink-0">
        <svg class="tw-w-3.5 tw-h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
        </svg>
      </span>
      <span id="cityCompareCount" class="tw-text-xs sm:tw-text-sm tw-font-semibold tw-text-slate-800"></span>
    </div>
    <a class="city-button city-button-small locus-compare-tray-btn tw-rounded-full tw-bg-[#8B151B] hover:tw-bg-[#731015] tw-text-white tw-font-bold tw-text-xs sm:tw-text-sm tw-px-5 sm:tw-px-6 tw-py-2 tw-shadow-sm hover:tw-shadow tw-transition-all tw-no-underline" href="<?= $e(sfc_path('/compare-decision.php')) ?>">Compare</a>
  </div>

  <?php if ($mode === 'explorer'): ?>
    <div class="city-property-grid rx-property-grid" id="cityPropertyGrid" aria-live="polite"><div class="city-loading">Loading properties…</div></div>
  </section>
  <?php elseif ($mode === 'ranking'): ?>
  <section id="cityRankingTable" aria-live="polite"><div class="city-loading">Loading assessments…</div></section>
  <p class="city-assessment-note" data-investor-basic>Basic view shows listing facts. Advanced view adds assessment scores and recorded scientific ranks.</p>
  <details class="city-assessment-note" data-investor-advanced>
    <summary>Assessment method</summary>
    <p id="cityAssessmentMethod"></p>
    <p>Context tags describe the assessor’s view of the site. Suitability is subject to zoning, records, and site checks.</p>
  </details>
  <?php elseif ($mode === 'compare'): ?>
  <div class="city-compare-matrix" id="cityCompareMatrix" aria-live="polite"><div class="city-loading">Loading comparison…</div></div>
  <p class="city-assessment-note">Add up to three properties from the property list. Hazard information stays visible in both views.</p>
  <p class="city-assessment-note" data-investor-advanced>MCE and IAI use completed city assessments. Missing ratings remain pending.</p>
  <?php else: ?>
  <div class="city-property-grid" id="cityPropertyGrid" aria-live="polite"><div class="city-loading">Loading properties…</div></div>
  <?php endif; ?>

  <?php if ($context['user'] === null): ?>
  <div class="city-account-gate">
    <div>
      <h3>Explore every opportunity.</h3>
      <p>This preview shows three listings. Log in for the full catalogue.</p>
    </div>
    <a class="city-button" href="<?= $e(sfc_path('/investor-login.php')) ?>">Log in</a>
  </div>
  <?php endif; ?>
</main>

<script type="module" src="<?= $e($context['assetBase']) ?>/js/city-workspace.js<?= sfc_asset_version('js/city-workspace.js') ?>"></script>
<?php
}
