<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/account-view.php';
require_once __DIR__ . '/app/Support/LocusMascot.php';

$context = sfc_web_context();
$user = $context['user'];
if (!is_array($user) || !in_array($user['role'] ?? '', ['investor', 'seller'], true)) {
    header('Location: ' . sfc_path('/investor-login.php'));
    exit;
}
header('Cache-Control: no-store');
$newAccount = ($_SESSION['sfc_welcome_mode'] ?? '') === 'new';
$_SESSION['sfc_account_greeting'] = $newAccount ? 'new' : 'returning';
unset($_SESSION['sfc_welcome_mode']);
$firstName = trim((string) ($user['firstName'] ?? ''));
if ($firstName === '') {
    $firstName = explode(' ', trim((string) ($user['name'] ?? '')))[0];
}
$broker = $user['role'] === 'seller';
$pending = $broker && !sfc_broker_can_submit($user);
$brokerStatus = 'Application review pending';
$brokerMessage = 'Your LOCUS-SF broker application has been received and is awaiting review. We will notify you by email once a decision has been made.';
if ($pending && !$newAccount) {
    $profile = sfc_seller_profile_repository()->findByUserId((int) $user['id']);
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    if (!empty($profile['prcValidUntil']) && $profile['prcValidUntil'] < $today) {
        $brokerStatus = 'PRC registration has expired';
        $brokerMessage = 'Update your PRC validity and both ID images in your profile, then submit your application for authorized CAO or LEBDO review.';
    } elseif (($profile['applicationStatus'] ?? '') === 'verified' && empty($user['emailVerifiedAt'])) {
        $brokerStatus = 'Email verification required';
        $brokerMessage = 'Your broker application is approved. Verify ownership of your email address to enable listing submission.';
    } elseif (empty($profile['frontDocument']) || empty($profile['backDocument'])) {
        $brokerStatus = 'PRC ID images required';
        $brokerMessage = 'Upload the front and back of your PRC ID in your profile and submit your application for review.';
    } elseif (($profile['applicationStatus'] ?? '') === 'corrections_requested') {
        $brokerStatus = 'Corrections requested';
        $brokerMessage = 'Review the feedback in your profile, update the requested credentials or images, and submit your application again.';
    } elseif (($user['identityVerificationStatus'] ?? '') === 'rejected' || ($profile['applicationStatus'] ?? '') === 'rejected') {
        $brokerStatus = 'Verification needs your attention';
        $brokerMessage = 'Review the feedback in your broker workspace and update your application before submitting property listings.';
    }
}

$liveSiteCount = null;
try {
    $container = sfc_app_container();
    $pdo = $container['pdo'] ?? null;
    if ($pdo instanceof PDO) {
        $stmt = $pdo->query("SELECT COUNT(*) FROM properties WHERE approval_state = 'approved' AND status = 'Available'");
        $count = $stmt ? (int) $stmt->fetchColumn() : 0;
        if ($count > 0) {
            $liveSiteCount = $count;
        }
    }
} catch (\Throwable $e) {
    $liveSiteCount = null;
}

$destination = $broker ? '/seller-dashboard.php' : '/investor-dashboard.php';
$welcomeCopy = $pending
    ? $brokerMessage
    : ($broker
        ? 'Your workspace is ready. Continue to your listings and city review messages.'
        : 'Discover your next opportunity in San Fernando City.');
$mascotGreeting = $broker
    ? ($newAccount
        ? 'Mabuhay, ' . $firstName . '! Your broker application is in.'
        : 'Welcome back, ' . $firstName . '! Your broker workspace is ready.')
    : ($newAccount
        ? 'Mabuhay, ' . $firstName . '! Welcome to San Fernando City!'
        : 'Welcome back, ' . $firstName . '! Tap me or my 3D city map!');
$highlights = $broker
    ? [
        ['My Listings', '/seller-dashboard.php'],
        ['Priority Board', '/property-ranking.php'],
        ['3D City Map', '/property-explorer.php'],
    ]
    : [
        [$liveSiteCount !== null ? ($liveSiteCount . ' Live Sites') : 'Live Sites', '/investor-dashboard.php'],
        ['59 Barangays', '/property-explorer.php'],
        ['MCE Site Scores', '/property-ranking.php'],
    ];

sfc_render_head('Welcome | LOCUS-SF', $context, ['page' => 'city-account-welcome', 'role' => $user['role']]);
sfc_account_assets($context);
sfc_render_header($context);
?>
<main class="account-page account-auth account-welcome-page" style="--account-map: url('<?= sfc_account_escape(sfc_account_art($context)) ?>')">
  <div class="welcome-bg-rings" aria-hidden="true">
    <span></span><span></span><span></span>
  </div>

  <div class="welcome-stage-shell">
    <div class="welcome-card-frame" data-welcome-tilt data-welcome-sky="sunrise">
      <section class="account-welcome-card<?= $broker ? ' is-broker-welcome' : '' ?>" data-auth-arrival aria-labelledby="welcomeTitle">
        <div class="welcome-sky" aria-hidden="true">
          <span class="welcome-sky__flare"></span>
          <span class="welcome-sky__rays"></span>
          <span class="welcome-sky__sheen"></span>
          <canvas class="welcome-sky__canvas" data-welcome-particles></canvas>
          <!-- Bespoke San Fernando City coastal & civic horizon silhouette -->
          <svg class="welcome-sky__skyline" viewBox="0 0 640 120" preserveAspectRatio="none" fill="none">
            <path class="skyline-hills" d="M0 108 Q85 88 158 98 T316 92 T476 84 T640 98 L640 120 L0 120 Z" fill="url(#sfcHillGrad)"/>
            <g class="skyline-landmarks">
              <!-- Poro Point Lighthouse -->
              <rect x="448" y="64" width="6" height="24" rx="1"/>
              <path d="M446 64 L451 56 L456 64 Z"/>
              <circle class="skyline-beacon" cx="451" cy="59" r="3"/>
              <!-- City Hall civic pavilion -->
              <rect x="486" y="70" width="44" height="20" rx="2"/>
              <path d="M482 70 L508 60 L534 70 Z"/>
              <!-- Cathedral twin bell towers -->
              <rect x="548" y="60" width="9" height="30" rx="1"/>
              <rect x="569" y="60" width="9" height="30" rx="1"/>
              <rect x="556" y="72" width="14" height="18"/>
              <path d="M547 60 L552.5 52 L558 60 Z M568 60 L573.5 52 L579 60 Z"/>
              <!-- Pagoda Hill silhouette -->
              <path d="M598 76 L610 68 L622 76 Z M601 69 L610 62 L619 69 Z M604 63 L610 56 L616 63 Z"/>
              <rect x="605" y="76" width="10" height="16"/>
            </g>
            <defs>
              <linearGradient id="sfcHillGrad" x1="320" y1="78" x2="320" y2="120" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#df973c" stop-opacity="0.18"/>
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div class="welcome-top-pills">
          <button type="button" class="welcome-sky-pill" data-welcome-sky-toggle title="Switch card sky mood (Sunrise · Coastal Bay · Twilight)">
            <span class="welcome-sky-pill__icon" data-welcome-sky-icon aria-hidden="true">☀</span>
            <span data-welcome-clock>PHT</span>
          </button>
          <span class="auth-arrival-status">Signed in to LOCUS-SF</span>
        </div>

        <div class="auth-arrival-art">
          <?php \App\Support\LocusMascot::renderRig([
              'assetBase' => $context['assetBase'],
              'variant' => 'hero',
              'interactive' => true,
              'entrance' => true,
              'welcomeGreeting' => $mascotGreeting,
              'ariaLabel' => 'LOCUS-SF mascot waving with the San Fernando City map — click to wave or fold the map',
          ]); ?>
        </div>

        <div class="auth-arrival-content">
          <div class="auth-welcome-text">
            <?php if ($broker && $newAccount): ?>
            <p class="account-eyebrow">APPLICATION RECEIVED</p>
            <?php endif; ?>
            <h1 id="welcomeTitle">
              <span class="welcome-script<?= !$newAccount ? ' is-returning' : '' ?>"><?= $newAccount ? 'Welcome!' : 'Welcome back!' ?></span>
              <strong class="welcome-name"><?= sfc_account_escape($firstName) ?>!</strong>
            </h1>
            <span class="welcome-ornament" aria-hidden="true"><i></i></span>
            <p class="account-welcome-copy"><?= sfc_account_escape($welcomeCopy) ?></p>

            <?php if (!$pending): ?>
            <div class="welcome-feature-pills" aria-label="Quick workspace highlights">
              <?php foreach ($highlights as [$hLabel, $hHref]): ?>
              <a class="welcome-feature-pill" href="<?= sfc_account_escape(sfc_path($hHref)) ?>"><?= sfc_account_escape($hLabel) ?></a>
              <?php endforeach; ?>
            </div>
            <?php endif; ?>

            <?php if ($pending): ?>
            <p class="account-welcome-status"><span aria-hidden="true"></span> <?= sfc_account_escape($brokerStatus) ?></p>
            <?php endif; ?>
            <?php if ($broker): ?>
            <div class="broker-email-status">
              <strong>Email ownership: <?= !empty($user['emailVerifiedAt']) || !empty($user['emailVerified']) ? 'Verified' : 'Not yet verified' ?></strong>
              <p>Authorized CAO or LEBDO personnel review your application. Verified email and application approval are both required for broker listing privileges.</p>
              <p data-email-delivery-status role="status" aria-live="polite">Checking email delivery status…</p>
              <?php if (empty($user['emailVerifiedAt']) && empty($user['emailVerified'])): ?><button type="button" data-resend-verification>Resend verification email</button><?php endif; ?>
              <p><a href="<?= sfc_account_escape(sfc_path('/profile.php')) ?>">View application and email verification</a></p>
            </div>
            <?php endif; ?>
          </div>

          <div class="account-submit-wrap">
            <a class="account-submit" href="<?= sfc_account_escape(sfc_path($destination)) ?>" data-welcome-cta>
              <span class="account-submit-text"><?= $broker ? 'Go to broker workspace' : 'Explore properties' ?></span>
              <span class="account-submit-badge" aria-hidden="true">
                <svg class="account-submit-arrow" viewBox="0 0 24 24" fill="none"><path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
            </a>
            <button type="button" class="auth-arrival-skip" data-arrival-skip hidden>Skip animation</button>
          </div>
        </div>
      </section>
    </div>

    <div class="welcome-ambient-bar" aria-label="Interactive welcome controls">
      <button type="button" class="welcome-ambient-chip" data-welcome-mascot-btn="wave">
        <span class="welcome-ambient-dot" aria-hidden="true"></span>Wave hello
      </button>
      <button type="button" class="welcome-ambient-chip" data-welcome-mascot-btn="fold">
        <span class="welcome-ambient-dot welcome-ambient-dot--navy" aria-hidden="true"></span>Fold 3D map
      </button>
      <button type="button" class="welcome-ambient-chip" data-welcome-sky-toggle>
        <span class="welcome-ambient-dot welcome-ambient-dot--sky" aria-hidden="true"></span><span data-welcome-sky-label>Sky: Sunrise</span>
      </button>
      <span class="welcome-ambient-hint">Press <kbd>Enter</kbd> to continue</span>
    </div>
  </div>
</main>
<script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/auth-arrival.js<?= sfc_account_escape(sfc_asset_version('js/auth-arrival.js')) ?>"></script>
<?php if ($broker): ?><script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/broker-verification.js<?= sfc_account_escape(sfc_asset_version('js/broker-verification.js')) ?>"></script><?php endif; ?>
<?php sfc_render_footer($context); ?>
