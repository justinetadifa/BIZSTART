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
$welcomeCopy = $pending
    ? $brokerMessage
    : ($broker
        ? 'Your listings, city reviews, and investor inquiries are ready.'
        : 'Your San Fernando property workspace is ready.');

sfc_render_head(($newAccount ? 'Welcome' : 'Welcome back') . ' | LOCUS-SF', $context, ['page' => 'city-account-welcome', 'role' => $user['role']]);
sfc_account_assets($context);
sfc_render_header($context);
?>
<main class="account-page account-auth account-welcome-page">
  <div class="welcome-stage-shell">
    <section class="account-welcome-card<?= $broker ? ' is-broker-welcome' : '' ?>" data-auth-arrival aria-labelledby="welcomeTitle">
      <div class="auth-arrival-art" aria-hidden="true">
        <?php \App\Support\LocusMascot::renderRig([
            'assetBase' => $context['assetBase'],
            'variant' => 'hero',
            'interactive' => false,
            'entrance' => true,
            'welcomeGreeting' => '',
        ]); ?>
      </div>

      <div class="auth-arrival-content">
        <div class="auth-welcome-text">
          <p class="welcome-kicker">
            <span class="welcome-kicker-dot" aria-hidden="true"></span>
            <?= ($broker && $newAccount) ? 'Application received' : 'LOCUS-SF · San Fernando, La Union' ?>
          </p>

          <h1 id="welcomeTitle" class="welcome-heading">
            <?= sfc_account_escape($greetingPrefix) ?>, <span><?= sfc_account_escape($firstName) ?></span>
          </h1>

          <p class="account-welcome-copy"><?= sfc_account_escape($welcomeCopy) ?></p>

          <?php if ($pending): ?>
          <p class="account-welcome-status"><span aria-hidden="true"></span><?= sfc_account_escape($brokerStatus) ?></p>
          <?php endif; ?>

          <?php if ($broker && $pending): ?>
          <div class="broker-email-status">
            <strong>Email ownership: <?= !empty($user['emailVerifiedAt']) || !empty($user['emailVerified']) ? 'Verified' : 'Not yet verified' ?></strong>
            <p data-email-delivery-status role="status" aria-live="polite">Checking email delivery status…</p>
            <div class="broker-email-actions">
              <?php if (empty($user['emailVerifiedAt']) && empty($user['emailVerified'])): ?>
              <button type="button" data-resend-verification>Resend verification email</button>
              <?php endif; ?>
              <a href="<?= sfc_account_escape(sfc_path('/profile.php')) ?>">View application &rarr;</a>
            </div>
          </div>
          <?php endif; ?>
        </div>

        <div class="account-submit-wrap">
          <a class="account-submit" href="<?= sfc_account_escape(sfc_path($destination)) ?>" data-welcome-cta>
            <span class="account-submit-text"><?= $broker ? 'Open broker workspace' : 'Explore properties' ?></span>
            <svg class="account-submit-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </a>
          <span class="welcome-enter-hint">Press <kbd>Enter</kbd> to continue</span>
        </div>
      </div>
    </section>
  </div>
</main>
<script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/auth-arrival.js<?= sfc_account_escape(sfc_asset_version('js/auth-arrival.js')) ?>"></script>
<?php if ($broker && $pending): ?><script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/broker-verification.js<?= sfc_account_escape(sfc_asset_version('js/broker-verification.js')) ?>"></script><?php endif; ?>
<?php sfc_render_footer($context); ?>
