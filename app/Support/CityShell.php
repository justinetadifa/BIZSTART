<?php
declare(strict_types=1);

require_once __DIR__ . '/PropertyCatalog.php';
require_once __DIR__ . '/HelpCenter.php';

function sfc_render_head(string $title, array $context, array $bodyData = []): void
{
    $page = (string) ($bodyData['page'] ?? '');
    $propertyInterface = in_array($page, ['city-investor', 'city-explorer', 'city-ranking', 'city-details', 'city-compare', 'broker-workspace', 'admin-listings'], true)
        || ($page === 'admin-workspace' && basename((string) ($_SERVER['SCRIPT_NAME'] ?? '')) === 'admin-properties.php');
    if ($propertyInterface) { $bodyData['property-style'] = 'editorial'; }
    $user = $context['user'];
    $config = [
        'appName' => $context['appName'], 'basePath' => $context['basePath'],
        'apiBase' => $context['apiBase'], 'assetBase' => $context['assetBase'],
        'mapTileUrl' => $context['mapTileUrl'], 'mapAttribution' => $context['mapAttribution'],
        'role' => $user['role'] ?? 'guest', 'user' => $user, 'csrfToken' => sfc_csrf_token(),
        'sessionSecurity' => [
            'enabled' => $user !== null, 'role' => $user['role'] ?? 'guest',
            'timeoutSeconds' => sfc_inactivity_timeout_seconds($user['role'] ?? null),
            'warningSeconds' => 60, 'pingUrl' => sfc_path('/api/session-ping.php'),
            'logoutUrl' => sfc_path('/logout.php'),
            'loginUrl' => sfc_path(match ($user['role'] ?? '') { 'admin' => '/admin-login.php', 'seller' => '/seller-login.php', default => '/investor-login.php' }),
            'expired' => $user === null && !empty($GLOBALS['sfc_session_timed_out']),
            'expiredRole' => $user === null && is_string($GLOBALS['sfc_session_timed_out_role'] ?? null) ? $GLOBALS['sfc_session_timed_out_role'] : null,
            'expiredLoginUrl' => sfc_path(match ($GLOBALS['sfc_session_timed_out_role'] ?? '') { 'admin' => '/admin-login.php?reason=timeout', 'seller' => '/seller-login.php?reason=timeout', default => '/investor-login.php?reason=timeout' }),
        ],
        'policy' => (require dirname(__DIR__) . '/config.php')['policy'],
        'barangays' => \App\Support\PropertyCatalog::barangays(),
    ];
    if (in_array($page, ['admin-workspace', 'broker-workspace'], true)) {
        require_once __DIR__ . '/PropertyAssessmentService.php';
        $weightConfiguration = \App\Support\PropertyAssessmentService::publicWeightConfiguration();
        $config['mceWeights'] = $weightConfiguration['weights'];
        $config['mceVersion'] = $weightConfiguration['version'];
    }
    $e = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    $legacy = (!str_starts_with($page, 'city-') || $page === 'city-pipeline') && !in_array($page, ['broker-workspace', 'admin-workspace', 'admin-listings', 'profile', 'investor-login', 'seller-login', 'admin-login'], true);
    $GLOBALS['sfc_legacy_page'] = $legacy;
    ?>
<!DOCTYPE html>
<html lang="en"<?= $page === 'city-landing' ? ' data-home-motion="on"' : '' ?>>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= $e($title) ?></title>
  <base href="<?= $e(($context['basePath'] ?: '') . '/') ?>">
  <link rel="icon" href="<?= $e($context['assetBase']) ?>/images/logoLocusRedBlue.png">
  <script>window.SFC_APP_CONFIG = <?= json_encode($config, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?>;</script>
  <?php if (in_array($page, ['admin-workspace', 'broker-workspace'], true)): ?>
  <script defer src="<?= $e($context['assetBase']) ?>/js/mce-active-weights.js<?= sfc_asset_version('js/mce-active-weights.js') ?>"></script>
  <?php endif; ?>
  <script src="<?= $e($context['assetBase']) ?>/js/investor-view.js<?= sfc_asset_version('js/investor-view.js') ?>"></script>
  <?php if (in_array($page, ['city-explorer', 'broker-workspace'], true)): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/zoning-land-values.css<?= sfc_asset_version('css/zoning-land-values.css') ?>">
  <?php endif; ?>
  <?php if ($legacy): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/portal.css">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/blue-button.css<?= sfc_asset_version('css/blue-button.css') ?>">
  <?php foreach (['decision-reports' => 'reports', 'city-pipeline' => 'pipeline', 'scenario-simulator' => 'simulator', 'admin-showcase' => 'admin'] as $key => $style): if ($page === $key): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/<?= $style ?>.css">
  <?php endif; endforeach; endif; ?>
  <?php if ($page === 'decision-reports'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/reports-polish.css<?= sfc_asset_version('css/reports-polish.css') ?>"><?php endif; ?>
  <?php if (in_array($page, ['city-explorer', 'city-details', 'admin-workspace', 'admin-dashboard', 'broker-workspace'], true)): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/vendor/leaflet/leaflet.css">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/vendor/leaflet/MarkerCluster.css">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/city-map-crexi.css<?= sfc_asset_version('css/city-map-crexi.css') ?>">
  <script src="<?= $e($context['assetBase']) ?>/vendor/leaflet/leaflet.js"></script>
  <script src="<?= $e($context['assetBase']) ?>/vendor/leaflet/leaflet.markercluster.js"></script>
  <?php endif; ?>
  <?php if ($user !== null): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/session-guard.css"><?php endif; ?>
  <link rel="preload" href="<?= $e($context['assetBase']) ?>/fonts/dm-sans-variable.woff2" as="font" type="font/woff2" crossorigin>
  <?php if ($page === 'city-landing'): ?>
  <link rel="preload" href="<?= $e($context['assetBase']) ?>/fonts/archivo-black.ttf" as="font" type="font/ttf" crossorigin>
  <?php endif; ?>
  <?php if (in_array($page, ['city-explorer', 'city-details', 'admin-workspace', 'broker-workspace'], true)): ?>
  <link rel="preconnect" href="https://server.arcgisonline.com" crossorigin>
  <link rel="dns-prefetch" href="https://tile.openstreetmap.org">
  <?php endif; ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-foundation.css<?= sfc_asset_version('css/locus-foundation.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/city-minimal.css<?= sfc_asset_version('css/city-minimal.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/city-navbar-ios.css<?= sfc_asset_version('css/city-navbar-ios.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/city-footer.css<?= sfc_asset_version('css/city-footer.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/workspace-polish.css<?= sfc_asset_version('css/workspace-polish.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-presentation.css<?= sfc_asset_version('css/locus-presentation.css') ?>">
  <?php if (in_array($page, ['city-account-welcome', 'investor-login', 'seller-login', 'admin-login'], true)): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/account.css<?= sfc_asset_version('css/account.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/auth-interface.css<?= sfc_asset_version('css/auth-interface.css') ?>">
  <?php endif; ?>
  <?php if ($page === 'city-landing'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/home-glance.css<?= sfc_asset_version('css/home-glance.css') ?>"><?php endif; ?>
  <?php if ($page === 'city-landing'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/civic-metrics.css<?= sfc_asset_version('css/civic-metrics.css') ?>"><?php endif; ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/password-visibility.css<?= sfc_asset_version('css/password-visibility.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/help-center.css<?= sfc_asset_version('css/help-center.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-mascot.css<?= sfc_asset_version('css/locus-mascot.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/sound-system.css<?= sfc_asset_version('css/sound-system.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-hud.css<?= sfc_asset_version('css/locus-hud.css') ?>">
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-score-gauge.css<?= sfc_asset_version('css/locus-score-gauge.css') ?>">
  <?php if ($page === 'city-landing'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/home-discovery.css<?= sfc_asset_version('css/home-discovery.css') ?>"><?php endif; ?>
  <?php if ($page === 'city-landing'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/home-hero.css<?= sfc_asset_version('css/home-hero.css') ?>"><?php endif; ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-motion.css<?= sfc_asset_version('css/locus-motion.css') ?>">
  <?php if ($propertyInterface || $page === 'city-landing'): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/property-editorial.css<?= sfc_asset_version('css/property-editorial.css') ?>">
  <?php endif; ?>
  <?php if ($page === 'city-investor'): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/property-editorial-assistant.css<?= sfc_asset_version('css/property-editorial-assistant.css') ?>">
  <?php endif; ?>
  <?php if (in_array($page, ['city-details', 'city-compare'], true)): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/property-editorial-details.css<?= sfc_asset_version('css/property-editorial-details.css') ?>">
  <?php elseif ($propertyInterface): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/property-editorial-workspaces.css<?= sfc_asset_version('css/property-editorial-workspaces.css') ?>">
  <?php endif; ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/locus-interactions.css<?= sfc_asset_version('css/locus-interactions.css') ?>">
  <?php if ($page === 'city-details'): ?>
  <?php foreach (['property-details', 'v2-assessment', 'business-opportunities', 'property-presentation'] as $style): ?>
  <link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/<?= $style ?>.css<?= sfc_asset_version('css/' . $style . '.css') ?>">
  <?php endforeach; ?>
  <?php foreach (['property-workspace', 'property-score-graphic', 'property-dashboard-frame', 'property-dashboard-cards', 'property-dashboard-map', 'property-mobile-editorial'] as $style): ?>
  <link rel="stylesheet" media="screen" href="<?= $e($context['assetBase']) ?>/css/<?= $style ?>.css<?= sfc_asset_version('css/' . $style . '.css') ?>">
  <?php endforeach; endif; ?>
  <?php if ($page === 'city-landing'): ?><link rel="stylesheet" href="<?= $e($context['assetBase']) ?>/css/home-experience.css<?= sfc_asset_version('css/home-experience.css') ?>"><?php endif; ?>
  <script defer src="<?= $e($context['assetBase']) ?>/js/sound-manager.js<?= sfc_asset_version('js/sound-manager.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/locus-hud.js<?= sfc_asset_version('js/locus-hud.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/locus-score-gauge.js<?= sfc_asset_version('js/locus-score-gauge.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/password-visibility.js<?= sfc_asset_version('js/password-visibility.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/help-center.js<?= sfc_asset_version('js/help-center.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/locus-mascot.js<?= sfc_asset_version('js/locus-mascot.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/city-shell.js<?= sfc_asset_version('js/city-shell.js') ?>"></script>
  <script defer src="<?= $e($context['assetBase']) ?>/js/locus-motion.js<?= sfc_asset_version('js/locus-motion.js') ?>"></script>
  <?php if ($page === 'city-landing'): ?><script defer src="<?= $e($context['assetBase']) ?>/js/home-glance.js<?= sfc_asset_version('js/home-glance.js') ?>"></script><?php endif; ?>
  <?php if ($page === 'city-landing'): ?><script defer src="<?= $e($context['assetBase']) ?>/js/home-hero.js<?= sfc_asset_version('js/home-hero.js') ?>"></script><?php endif; ?>
  <?php if ($page === 'city-landing'): ?><script defer src="<?= $e($context['assetBase']) ?>/js/home-experience.js<?= sfc_asset_version('js/home-experience.js') ?>"></script><?php endif; ?>
</head>
<body <?php foreach ($bodyData as $key => $value): ?>data-<?= $e((string) $key) ?>="<?= $e((string) $value) ?>" <?php endforeach; ?>>
  <div class="locus-map-backdrop" aria-hidden="true"></div>
<?php
}

function sfc_investor_view_control(array $context): void
{
    if (!in_array($context['user']['role'] ?? 'guest', ['investor', 'guest'], true)) { return; }
    ?>
    <div class="investor-view-toolbar no-print" data-investor-view-toolbar hidden>
      <div class="investor-view-intro"><span class="investor-view-label">Investor view</span><p data-investor-view-description>Start with the essentials. Explore the assessment when you are ready.</p></div>
      <div class="investor-view-control" data-investor-view-control role="group" aria-label="Investor view">
        <span class="investor-view-pill" aria-hidden="true"></span>
        <button type="button" data-investor-mode="basic" aria-pressed="true">Basic</button>
        <button type="button" data-investor-mode="advanced" aria-pressed="false" aria-label="Advanced view">Advanced</button>
      </div>
      <span class="investor-view-announcement" data-investor-view-announcement role="status" aria-live="polite"></span>
    </div>
    <?php
}

function sfc_navigation_home(string $role): string
{
    return match ($role) {
        'admin' => '/admin-dashboard.php',
        'seller' => '/seller-dashboard.php',
        'investor' => '/investor-dashboard.php',
        default => '/index.php',
    };
}

function sfc_navigation_items(string $role): array
{
    return match ($role) {
        'admin' => [['Overview', '/admin-dashboard.php', 'admin'], ['Listings', '/admin-properties.php', 'admin-properties'], ['Priority board', '/property-ranking.php', 'ranking'], ['Map', '/property-explorer.php', 'explorer'], ['Land Values', '/zoning-land-values.php', 'land-values'], ['Intelligence & Reports', '/city-intelligence.php', 'intelligence']],
        'seller' => [['My listings', '/seller-dashboard.php', 'seller'], ['Priority board', '/property-ranking.php', 'ranking'], ['Map', '/property-explorer.php', 'explorer'], ['Land Values', '/zoning-land-values.php', 'land-values']],
        'investor' => [['Properties', '/investor-dashboard.php', 'investor'], ['Find Agent', '/investor-dashboard.php?view=agents', 'agents'], ['Priority board', '/property-ranking.php', 'ranking'], ['Map', '/property-explorer.php', 'explorer'], ['Land Values', '/zoning-land-values.php', 'land-values'], ['Compare', '/compare-decision.php', 'compare'], ['Saved', '/investor-dashboard.php?view=saved', 'saved']],
        default => [['Properties', '/index.php#properties', 'properties'], ['Map', '/property-explorer.php', 'explorer'], ['Land Values', '/zoning-land-values.php', 'land-values'], ['Why San Fernando', '/index.php#why-invest', 'why'], ['About', '/index.php#about', 'about']],
    };
}

function sfc_render_header(array $context, string $active = ''): void
{
    $user = $context['user'];
    $role = $user['role'] ?? 'guest';
    $home = sfc_navigation_home($role);
    $items = sfc_navigation_items($role);
    $e = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    ?>
  <div class="city-top-accent-line" aria-hidden="true"></div>
  <header class="city-header" data-locus-interaction="off">
    <div class="city-container city-nav">
      <a class="city-brand" href="<?= $e(sfc_path($home)) ?>">
        <span class="city-brand-badge"><img src="<?= $e($context['assetBase']) ?>/images/logoLocusRedBlue.png" alt="" width="38" height="38"></span>
        <span class="city-brand-text"><strong>LOCUS<span>-SF</span></strong><small>San Fernando, La Union</small></span>
      </a>
      <button type="button" class="city-menu-button" id="cityMenuButton" aria-controls="cityNavigation" aria-expanded="false" aria-label="Open navigation">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M4.5 9h15"/><path d="M4.5 15h15"/></svg>
      </button>
      <div class="city-navigation" id="cityNavigation">
        <nav aria-label="Main navigation"><?php foreach ($items as [$label, $href, $key]): ?><a href="<?= $e(sfc_path($href)) ?>" <?= $active === $key ? 'aria-current="page"' : '' ?> class="<?= $active === $key ? 'is-active' : '' ?>"><?= $e($label) ?></a><?php endforeach; ?></nav>
        <div class="city-account-links">
          <?php if ($user !== null): ?>
          <button class="city-updates-button" type="button" id="cityUpdatesButton" aria-haspopup="dialog" aria-controls="cityUpdatesDialog">Updates <span id="cityUpdatesCount" hidden></span></button>
          <a class="city-profile-link" href="<?= $e(sfc_path('/profile.php')) ?>"><?php if (!empty($user['profileImageUrl'])): ?><img src="<?= $e(sfc_path('/' . ltrim($user['profileImageUrl'], '/'))) ?>" alt="" width="28" height="28"><?php endif; ?><span>Profile</span></a>
          <a class="city-signout-link" href="<?= $e(sfc_path('/logout.php')) ?>">Sign out</a>
          <?php else: ?>
          <a class="city-login-link" href="<?= $e(sfc_path('/investor-login.php')) ?>">Log in</a>
          <a class="city-button city-button-small city-cta-button" href="<?= $e(sfc_path('/investor-login.php?mode=register')) ?>">Create account</a>
          <?php endif; ?>
        </div>
      </div>
    </div>
  </header>
<?php
}

function sfc_render_footer(array $context): void
{
    $user = $context['user'] ?? null;
    $role = $user['role'] ?? 'guest';
    $home = sfc_navigation_home($role);
    $year = date('Y');
    $e = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    ?>
  <footer class="city-footer" role="contentinfo">
    <div class="city-container city-footer-shell">
      <div class="city-footer-grid">
        <div class="city-footer-col city-footer-brand-col">
          <div class="city-footer-brand-row">
            <a class="city-footer-brand" href="<?= $e(sfc_path($home)) ?>">
              <span class="city-footer-mark"><img src="<?= $e($context['assetBase']) ?>/images/logoLocusRedBlue.png" alt="LOCUS-SF" width="34" height="34" loading="lazy"></span>
              <span class="city-footer-brand-text">
                <strong class="city-footer-logo">LOCUS<span>-SF</span></strong>
                <span class="city-footer-location">San Fernando, La Union</span>
              </span>
            </a>
            <button type="button" class="city-footer-mobile-top" onclick="window.scrollTo({ top: 0, behavior: 'smooth' }); return false;" aria-label="Back to top">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
            </button>
          </div>
          <p class="city-footer-summary">Location intelligence and multi-criteria site evaluation for investments in the City of San Fernando, La Union.</p>
          <p class="city-footer-partners">In collaboration with <strong>LEBDO</strong> &middot; <strong>City Assessor&rsquo;s Office</strong> &middot; <strong>CICTO</strong></p>
        </div>

        <div class="city-footer-col city-footer-acc-col">
          <button type="button" class="city-footer-heading city-footer-acc-trigger" data-footer-acc-trigger aria-expanded="false" aria-controls="cityFooterExploreNav">
            <span>Explore</span>
            <svg class="city-footer-acc-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="city-footer-acc-panel" id="cityFooterExploreNav">
            <nav class="city-footer-nav" aria-label="Explore LOCUS-SF">
              <a href="<?= $e(sfc_path('/property-explorer.php')) ?>">Property explorer</a>
              <a href="<?= $e(sfc_path('/zoning-land-values.php')) ?>">BIR Land Values</a>
              <a href="<?= $e(sfc_path('/property-ranking.php')) ?>">Priority board</a>
              <a href="<?= $e(sfc_path('/index.php#properties')) ?>">Featured properties</a>
              <a href="<?= $e(sfc_path('/index.php#why-invest')) ?>">Why San Fernando</a>
              <a href="<?= $e(sfc_path('/index.php#about')) ?>">About LOCUS-SF</a>
            </nav>
          </div>
        </div>

        <div class="city-footer-col city-footer-acc-col">
          <button type="button" class="city-footer-heading city-footer-acc-trigger" data-footer-acc-trigger aria-expanded="false" aria-controls="cityFooterPortalsNav">
            <span>Portals &amp; Tools</span>
            <svg class="city-footer-acc-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="city-footer-acc-panel" id="cityFooterPortalsNav">
            <nav class="city-footer-nav" aria-label="Portals and system tools">
              <?php if ($user !== null): ?>
              <a href="<?= $e(sfc_path($home)) ?>">My dashboard</a>
              <a href="<?= $e(sfc_path('/profile.php')) ?>">Account profile</a>
              <?php else: ?>
              <a href="<?= $e(sfc_path('/investor-login.php')) ?>">Investor login</a>
              <?php endif; ?>
              <a href="<?= $e(sfc_path('/seller-login.php')) ?>">Broker access</a>
              <a href="<?= $e(sfc_path('/admin-login.php')) ?>">City access</a>
              <button type="button" class="city-footer-link" onclick="window.openLocusHelp ? window.openLocusHelp() : null; return false;">Help &amp; FAQ</button>
              <button type="button" class="city-footer-link" id="cityFooterSoundBtn" onclick="window.openLocusHelp ? window.openLocusHelp('sounds') : null; return false;">Sound settings</button>
            </nav>
          </div>
        </div>

        <div class="city-footer-col city-footer-office-col">
          <h2 class="city-footer-heading">Investment Office</h2>
          <div class="city-footer-concierge-meta">
            <p class="city-footer-concierge-venue">Permanent Business One Stop Shop Building<span>City of San Fernando, La Union</span></p>
            <p class="city-footer-office-hours">Mon&ndash;Fri &middot; 8:00 AM &ndash; 5:00 PM</p>
            <div class="city-footer-contact-actions">
              <a class="city-footer-phone-pill" href="tel:+63726197170" aria-label="Call City Investment Trunkline (072) 619 - 7170">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span>(072) 619 - 7170</span>
              </a>
              <a class="city-footer-portal-link" href="https://www.sanfernandocity.gov.ph/business-in-the-city/" target="_blank" rel="noopener noreferrer">Official city portal <span aria-hidden="true">&nearr;</span></a>
            </div>
          </div>
        </div>
      </div>

      <div class="city-footer-bottom">
        <div class="city-footer-legal">
          <span>&copy; <?= $e($year) ?> LOCUS-SF &middot; City Government of San Fernando, La Union</span>
          <span class="city-footer-dot" aria-hidden="true">&middot;</span>
          <span class="city-footer-statute">Decision-support platform &middot; RA 10173 compliant</span>
        </div>
        <nav class="city-footer-links" aria-label="Footer navigation">
          <a href="<?= $e(sfc_path('/privacy.php')) ?>">Privacy notice</a>
          <button type="button" class="city-footer-top-btn" onclick="window.scrollTo({ top: 0, behavior: 'smooth' }); return false;" aria-label="Back to top">Back to top <span aria-hidden="true">&uarr;</span></button>
        </nav>
      </div>
    </div>
  </footer>
  <?php if (!empty($context['user'])): ?>
  <dialog class="city-updates-dialog" id="cityUpdatesDialog" aria-labelledby="cityUpdatesTitle">
    <div class="city-updates-header">
      <div class="city-updates-title-row">
        <h2 class="city-updates-title" id="cityUpdatesTitle">Updates</h2>
        <button type="button" class="city-updates-close-btn" id="cityUpdatesClose" aria-label="Close updates">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <p class="city-updates-subtitle">Stay up to date with the latest activity in LOCUS-SF.</p>
      <button class="city-updates-read-all-btn" type="button" id="cityUpdatesRead">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
        <span>Mark all read</span>
      </button>
      <div class="city-updates-divider"></div>
    </div>
    <div id="cityUpdatesList" class="city-updates-list" aria-live="polite">Loading…</div>
  </dialog>
  <script defer src="<?= $e($context['assetBase']) ?>/js/city-notifications.js<?= sfc_asset_version('js/city-notifications.js') ?>"></script>
  <?php endif; ?>
  <?php if (!empty($context['user'])): ?><script src="<?= $e($context['assetBase']) ?>/js/session-guard.js<?= sfc_asset_version('js/session-guard.js') ?>"></script><?php endif; ?>
  <?php if (!empty($GLOBALS['sfc_legacy_page'])): ?><script type="module" src="<?= $e($context['assetBase']) ?>/js/portal.js<?= sfc_asset_version('js/portal.js') ?>"></script><?php endif; ?>

  <?php \App\Support\HelpCenter::render(); ?>
</body>
</html>
<?php
}
