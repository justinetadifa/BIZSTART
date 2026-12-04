<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/account-view.php';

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
$brokerMessage = 'Your broker application has been received and is awaiting CAO/LEBDO review. We will notify you by email once approved.';
if ($pending && !$newAccount) {
    $profile = sfc_seller_profile_repository()->findByUserId((int) $user['id']);
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    if (!empty($profile['prcValidUntil']) && $profile['prcValidUntil'] < $today) {
        $brokerStatus = 'PRC registration expired';
        $brokerMessage = 'Update your PRC validity and ID images in your profile, then resubmit for CAO/LEBDO review.';
    } elseif (($profile['applicationStatus'] ?? '') === 'verified' && empty($user['emailVerifiedAt'])) {
        $brokerStatus = 'Email verification required';
        $brokerMessage = 'Your broker application is approved. Verify your email address to enable listing submission.';
    } elseif (empty($profile['frontDocument']) || empty($profile['backDocument'])) {
        $brokerStatus = 'PRC ID images required';
        $brokerMessage = 'Upload both sides of your PRC ID in your profile to complete verification.';
    } elseif (($profile['applicationStatus'] ?? '') === 'corrections_requested') {
        $brokerStatus = 'Corrections requested';
        $brokerMessage = 'Review the feedback in your profile, update the requested credentials, and resubmit.';
    } elseif (($user['identityVerificationStatus'] ?? '') === 'rejected' || ($profile['applicationStatus'] ?? '') === 'rejected') {
        $brokerStatus = 'Verification needs attention';
        $brokerMessage = 'Review the feedback in your workspace and update your application before submitting listings.';
    }
}

$destination = $broker ? '/seller-dashboard.php' : '/investor-dashboard.php';
$greetingPrefix = $newAccount ? 'Welcome' : 'Welcome back';
$welcomeCopy = match (true) {
    $pending => 'Open your broker workspace to review your application and next steps.',
    $broker => 'Manage your listings, track city reviews, and respond to investor inquiries.',
    default => 'Browse verified properties and compare sites in San Fernando.',
};
$shortcuts = $broker ? [
    '/seller-dashboard.php#brokerMessagesDetails' => 'Messages and visits',
    '/seller-dashboard.php#brokerDocumentsDetails' => 'Document requests',
    '/profile.php' => 'Broker profile',
] : [
    '/investor-dashboard.php?view=saved' => 'Saved properties',
    '/compare-decision.php' => 'Compare sites',
    '/zoning-land-values.php' => 'BIR land values',
];

sfc_render_head(($newAccount ? 'Welcome' : 'Welcome back') . ' | LOCUS-SF', $context, ['page' => 'city-account-welcome', 'role' => $user['role']]);
sfc_account_assets($context);
sfc_render_header($context);
?>
<main class="account-page account-auth account-welcome-page">
  <section class="welcome-workspace" data-auth-arrival data-arrival-settled="true" aria-labelledby="welcomeTitle">
    <header class="welcome-intro">
      <div class="welcome-greeting">
        <p class="welcome-role"><?= $broker ? 'Broker workspace' : 'Investor workspace' ?></p>
        <h1 id="welcomeTitle"><?= sfc_account_escape($greetingPrefix) ?><?php if ($firstName !== ''): ?>, <?= sfc_account_escape($firstName) ?><?php endif; ?></h1>
      </div>
      <img class="welcome-mascot" src="<?= sfc_account_escape($context['assetBase'] . '/images/locus-sf-mascot.png' . sfc_asset_version('images/locus-sf-mascot.png')) ?>" alt="" width="682" height="1024" decoding="async">
      <p class="account-welcome-copy"><?= sfc_account_escape($welcomeCopy) ?></p>
      <a class="welcome-continue" href="<?= sfc_account_escape(sfc_path($destination)) ?>" data-welcome-cta aria-keyshortcuts="Enter">
        <span><?= $broker ? 'Open broker workspace' : 'Explore properties' ?></span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </a>
    </header>

    <?php if ($pending): ?>
      <section class="welcome-services" aria-labelledby="welcomeApplicationTitle">
        <h2 id="welcomeApplicationTitle">Your application</h2>
        <div class="welcome-application">
          <p class="welcome-application-status"><?= sfc_account_escape($brokerStatus) ?></p>
          <p><?= sfc_account_escape($brokerMessage) ?></p>
          <div class="welcome-email-status">
            <strong>Email ownership: <?= !empty($user['emailVerifiedAt']) || !empty($user['emailVerified']) ? 'Verified' : 'Not yet verified' ?></strong>
            <p data-email-delivery-status role="status" aria-live="polite">Checking email delivery status…</p>
          </div>
          <div class="welcome-application-actions">
            <?php if (empty($user['emailVerifiedAt']) && empty($user['emailVerified'])): ?>
              <button type="button" data-resend-verification>Resend verification email</button>
            <?php endif; ?>
            <a href="<?= sfc_account_escape(sfc_path('/profile.php')) ?>">View application <span aria-hidden="true">&rarr;</span></a>
          </div>
        </div>
      </section>
    <?php else: ?>
      <nav class="welcome-services" aria-labelledby="welcomeShortcutsTitle">
        <h2 id="welcomeShortcutsTitle">Shortcuts</h2>
        <ul class="welcome-shortcuts">
          <?php foreach ($shortcuts as $path => $label): ?>
            <li><a href="<?= sfc_account_escape(sfc_path($path)) ?>"><span><?= sfc_account_escape($label) ?></span><span aria-hidden="true">&rarr;</span></a></li>
          <?php endforeach; ?>
        </ul>
      </nav>
    <?php endif; ?>
  </section>
</main>
<script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/auth-arrival.js<?= sfc_account_escape(sfc_asset_version('js/auth-arrival.js')) ?>"></script>
<?php if ($broker && $pending): ?><script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/broker-verification.js<?= sfc_account_escape(sfc_asset_version('js/broker-verification.js')) ?>"></script><?php endif; ?>
<?php sfc_render_footer($context); ?>
