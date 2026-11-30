<?php
declare(strict_types=1);

require __DIR__ . '/app/Support/web.php';
require_once __DIR__ . '/app/Support/account-view.php';
require_once __DIR__ . '/app/Support/profile.php';

sfc_require_any_role(['investor', 'seller', 'admin'], sfc_path('/investor-login.php'));
$context = sfc_web_context();
$user = sfc_current_user();
$error = '';
$fieldErrors = [];
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    try {
        sfc_update_own_profile($user, $_POST, $_FILES['profile_photo'] ?? null, $_FILES);
        header('Location: ' . sfc_path('/profile.php?saved=1'));
        exit;
    } catch (SfcAuthValidationException $exception) {
        $fieldErrors = $exception->errors();
        $error = $exception->getMessage();
    } catch (InvalidArgumentException $exception) {
        $error = $exception->getMessage();
    }
}
$broker = $user['role'] === 'seller' ? sfc_seller_profile_repository()->findOrInitializeByUser($user) : null;
$dashboard = match ($user['role']) { 'seller' => '/seller-dashboard.php', 'admin' => '/admin-dashboard.php', default => '/investor-dashboard.php' };
$accountLabel = match ($user['role']) { 'seller' => 'Licensed Broker', 'admin' => 'City Staff', default => 'Property Investor' };
$department = $user['role'] === 'admin' ? sfc_admin_department($user) : null;
$needsConsent = ($user['privacyConsentVersion'] ?? null) !== sfc_privacy_consent_version();
$photoUrl = !empty($user['profileImageUrl']) ? sfc_path('/' . ltrim($user['profileImageUrl'], '/')) : '';
$userName = trim((string) ($_POST['name'] ?? $user['name'] ?? 'Member'));
$nameTokens = preg_split('/\s+/', $userName) ?: [$userName];
$heroFirstLine = $nameTokens[0] ?? 'Member';
$heroSecondLine = count($nameTokens) > 1 ? implode(' ', array_slice($nameTokens, 1)) : '';
$initial = mb_strtoupper(mb_substr($heroFirstLine, 0, 1) . (count($nameTokens) > 1 ? mb_substr((string) end($nameTokens), 0, 1) : ''));

$isEmailVerified = !empty($user['emailVerifiedAt']) || !empty($user['emailVerified']);
$currentPhone = trim((string) ($_POST['phone'] ?? $broker['phone'] ?? $user['phone'] ?? ''));
$currentAddress = trim((string) ($_POST['address_line'] ?? $broker['addressLine'] ?? $user['address'] ?? ''));
$currentPrcNo = trim((string) ($_POST['prc_registration_no'] ?? $broker['prcRegistrationNo'] ?? ''));
$currentPrcValid = trim((string) ($_POST['prc_valid_until'] ?? $broker['prcValidUntil'] ?? ''));
$currentCity = trim((string) ($_POST['city'] ?? ($broker['city'] ?? 'San Fernando City')));
$currentAgency = trim((string) ($_POST['company_name'] ?? ($broker['companyName'] ?? '')));
$hasBothPrcDocs = $broker !== null && !empty($broker['frontDocument']) && !empty($broker['backDocument']);

if ($broker !== null) {
    $brokerAppStatus = (string) ($broker['applicationStatus'] ?? 'draft');
    $heroStatusLabel = match ($brokerAppStatus) {
        'verified' => 'PRC Verified',
        'pending_review' => 'Under Review',
        'corrections_requested' => 'Action Needed',
        'rejected' => 'Declined',
        'suspended' => 'Suspended',
        'blocked' => 'Restricted',
        default => 'PRC Pending',
    };
    $heroStatusTone = match ($brokerAppStatus) {
        'verified' => 'is-verified',
        'pending_review', 'corrections_requested', 'draft' => 'is-pending',
        default => 'is-danger',
    };
    $heroSubline = $currentAgency !== '' ? $currentAgency : ($currentCity !== '' ? $currentCity : 'San Fernando, La Union');
    $roleBarMeta = $currentPrcNo !== '' ? 'PRC #' . $currentPrcNo : $user['email'];
} elseif ($user['role'] === 'admin') {
    $heroStatusLabel = ($department ?: 'CICTO') . ' Officer';
    $heroStatusTone = 'is-verified';
    $heroSubline = 'City of San Fernando, La Union';
    $roleBarMeta = ($department ?: 'CICTO') . ' · Operations';
} else {
    $heroStatusLabel = $isEmailVerified ? 'Verified Investor' : 'Investor Account';
    $heroStatusTone = $isEmailVerified ? 'is-verified' : 'is-neutral';
    $heroSubline = 'San Fernando, La Union';
    $roleBarMeta = $user['email'];
}

$removePhotoChecked = !empty($_POST['remove_photo']);
$hasActivePhoto = $photoUrl !== '' && !$removePhotoChecked;
$prcReady = $broker !== null && (($broker['applicationStatus'] ?? '') === 'verified' || ($currentPrcNo !== '' && $currentPrcValid !== '' && $hasBothPrcDocs));

$readinessItems = [
    ['key' => 'identity', 'label' => 'Identity', 'weight' => 20, 'done' => $userName !== ''],
    ['key' => 'photo', 'label' => 'Portrait', 'weight' => 20, 'done' => $hasActivePhoto],
    ['key' => 'contact', 'label' => 'Contact', 'weight' => 20, 'done' => $currentPhone !== ''],
    ['key' => 'address', 'label' => 'Address', 'weight' => 20, 'done' => $currentAddress !== ''],
    $broker !== null
        ? ['key' => 'credential', 'label' => 'PRC License', 'weight' => 20, 'done' => $prcReady]
        : ['key' => 'credential', 'label' => 'Email Status', 'weight' => 20, 'done' => $isEmailVerified],
];
$readinessScore = 0;
foreach ($readinessItems as $item) {
    if ($item['done']) {
        $readinessScore += $item['weight'];
    }
}
$readinessSubtitle = $readinessScore >= 100 ? 'Complete Profile' : ($readinessScore >= 80 ? 'Almost Complete' : 'Needs Details');

$fieldValue = static fn (string $name, mixed $default): string => sfc_account_escape($_POST[$name] ?? $default ?? '');
$buttonClass = 'tw-inline-flex tw-min-h-[42px] tw-items-center tw-justify-center tw-gap-2 tw-rounded-lg tw-border tw-border-solid tw-border-[#d8dee8] tw-bg-white tw-px-4 tw-py-2.5 tw-text-sm tw-font-semibold tw-text-[#11224D] hover:tw-bg-[#F8F9FA] focus-visible:tw-outline focus-visible:tw-outline-2 focus-visible:tw-outline-offset-2 focus-visible:tw-outline-[#11224D]';
$renderField = static function (string $name, string $label, string $type, mixed $default, bool $required = false, string $autocomplete = '', int $maxLength = 255) use ($fieldValue): void {
    ?>
    <label class="profile-field-label">
      <div class="label-text-row">
        <span><?= sfc_account_escape($label) ?><?php if ($required): ?> <span class="pf-req">*</span><?php endif; ?></span>
        <?php if (!$required && in_array($name, ['phone', 'company_name'], true)): ?>
        <span class="optional-tag">Optional</span>
        <?php endif; ?>
      </div>
      <div class="profile-input-wrapper">
        <input class="profile-input-field" type="<?= sfc_account_escape($type) ?>" name="<?= sfc_account_escape($name) ?>" value="<?= $fieldValue($name, $default) ?>" maxlength="<?= $maxLength ?>" <?= $required ? 'required' : '' ?> <?= $autocomplete !== '' ? 'autocomplete="' . sfc_account_escape($autocomplete) . '"' : '' ?> <?= $type === 'tel' ? 'inputmode="tel"' : '' ?>>
      </div>
    </label>
    <?php
};

$brokerNeedsPrcSubmit = $broker !== null && (($broker['applicationStatus'] ?? '') !== 'verified' || !$hasBothPrcDocs);
$defaultTab = ($broker !== null && ($error !== '' || !empty($fieldErrors))) ? 'credentials' : 'overview';

sfc_render_head('Your profile | LOCUS-SF', $context, ['page' => 'profile', 'role' => $user['role']]);
?>
<?php sfc_render_header($context); ?>
<link rel="stylesheet" href="<?= sfc_account_escape($context['assetBase']) ?>/css/profile.css<?= sfc_account_escape(sfc_asset_version('css/profile.css')) ?>">
<?php if ($broker !== null): ?><link rel="stylesheet" href="<?= sfc_account_escape($context['assetBase']) ?>/css/broker-verification.css<?= sfc_account_escape(sfc_asset_version('css/broker-verification.css')) ?>"><?php endif; ?>

<main class="profile-grand-page pf-stage">
  <div class="pf-board" data-profile-role="<?= sfc_account_escape($user['role']) ?>" data-email-verified="<?= $isEmailVerified ? '1' : '0' ?>" data-prc-verified="<?= ($broker !== null && ($broker['applicationStatus'] ?? '') === 'verified') ? '1' : '0' ?>" data-prc-docs="<?= $hasBothPrcDocs ? '1' : '0' ?>">
    <?php if ($error !== ''): ?>
    <div class="profile-flash-message is-error" role="alert">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
      <span><?= sfc_account_escape($error) ?></span>
    </div>
    <?php endif; ?>
    <?php if (($_GET['saved'] ?? '') === '1'): ?>
    <div class="profile-flash-message is-success" role="status">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      <span>Your profile has been updated and saved.</span>
    </div>
    <?php endif; ?>

    <form method="post" enctype="multipart/form-data" id="profileForm" class="pf-layout" aria-labelledby="profileTitle">
      <input type="hidden" name="_csrf" value="<?= sfc_account_escape(sfc_csrf_token()) ?>">
      <input id="profilePhotoInput" class="tw-peer tw-sr-only" type="file" name="profile_photo" accept="image/jpeg,image/png,image/webp" aria-describedby="profilePhotoHint profilePhotoStatus">

      <!-- LEFT COLUMN: Editorial Identity Showcase Rail (Image 2 Signature Left Column) -->
      <aside class="pf-identity-rail" aria-label="Profile identity and completeness">
        <!-- 1. Portrait Hero Showcase Card -->
        <section class="pf-hero-card">
          <div class="pf-hero-copy">
            <div class="pf-hero-name-group">
              <h1 id="profileTitle" class="pf-hero-name">
                <span id="pfHeroFirst"><?= sfc_account_escape($heroFirstLine) ?></span>
                <?php if ($heroSecondLine !== ''): ?>
                <span id="pfHeroSecond" class="pf-hero-second"><?= sfc_account_escape($heroSecondLine) ?></span>
                <?php else: ?>
                <span id="pfHeroSecond" class="pf-hero-second" hidden></span>
                <?php endif; ?>
              </h1>
              <p class="pf-hero-sub" id="pfHeroSub"><?= sfc_account_escape($heroSubline) ?></p>
            </div>
            <span class="pf-hero-badge <?= sfc_account_escape($heroStatusTone) ?>">
              <i class="pf-status-dot" aria-hidden="true"></i>
              <?= sfc_account_escape($heroStatusLabel) ?>
            </span>
          </div>

          <div class="pf-portrait-stage">
            <img id="profileAvatarPhoto" <?= $photoUrl !== '' ? 'src="' . sfc_account_escape($photoUrl) . '"' : '' ?> alt="Your profile portrait" width="220" height="240" class="pf-portrait-img" <?= $photoUrl === '' ? 'hidden' : '' ?>>
            <span id="profileAvatarInitial" class="pf-portrait-monogram" aria-hidden="true" <?= $photoUrl !== '' ? 'hidden' : '' ?>><?= sfc_account_escape($initial ?: 'U') ?></span>
            <label for="profilePhotoInput" class="pf-portrait-trigger" title="Change profile photo" aria-label="Change profile photo">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
            </label>
          </div>
        </section>

        <!-- 2. Role & Quick Action Pill Strip -->
        <div class="pf-role-card">
          <div class="pf-role-copy">
            <strong><?= sfc_account_escape($accountLabel) ?></strong>
            <span id="pfRoleMeta"><?= sfc_account_escape($roleBarMeta) ?></span>
          </div>
          <div class="pf-role-actions">
            <label for="profilePhotoInput" class="pf-circle-btn is-light" title="Upload or crop photo" aria-label="Upload or crop photo">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            </label>
            <a class="pf-circle-btn is-accent" href="<?= sfc_account_escape(sfc_path($dashboard)) ?>" title="Back to dashboard" aria-label="Back to dashboard">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
            </a>
          </div>
        </div>

        <!-- 3. Expandable Basic Information Snapshot -->
        <details class="pf-basic-card" open>
          <summary class="pf-basic-head">
            <span>Basic Information</span>
            <span class="pf-chevron-circle" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </span>
          </summary>
          <div class="pf-basic-body">
            <dl class="pf-snapshot-list">
              <div>
                <dt>Email</dt>
                <dd><?= sfc_account_escape($user['email']) ?></dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd id="pfSnapPhone"><?= $currentPhone !== '' ? sfc_account_escape($currentPhone) : 'Not provided' ?></dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd id="pfSnapAddress"><?= $currentAddress !== '' ? sfc_account_escape($currentAddress) : 'Not provided' ?></dd>
              </div>
            </dl>
            <div class="pf-photo-micro-controls">
              <p id="profilePhotoHint" class="pf-photo-hint">JPG, PNG or WEBP · Crop before saving</p>
              <noscript><p class="pf-photo-hint">Up to 2 MB and 4 megapixels.</p></noscript>
              <p id="profilePhotoStatus" class="profile-photo-status" role="status" aria-live="polite"></p>
              <div class="pf-photo-sub-actions">
                <button id="profilePhotoUndo" type="button" class="pf-inline-link" hidden>Undo photo change</button>
                <?php if ($photoUrl !== ''): ?>
                <label class="pf-remove-toggle" for="profilePhotoRemove">
                  <input id="profilePhotoRemove" type="checkbox" name="remove_photo" value="1" <?= $removePhotoChecked ? 'checked' : '' ?>>
                  <span>Remove photo</span>
                </label>
                <?php endif; ?>
                <a class="pf-inline-link" href="<?= sfc_account_escape(sfc_path('/privacy.php')) ?>">Privacy policy &nearr;</a>
              </div>
            </div>
          </div>
        </details>

        <!-- 4. Profile Readiness & Hatched Completeness Meters (Image 2 'Job Match' Signature Motif) -->
        <section class="pf-readiness-stack" aria-label="Profile completeness">
          <div class="pf-readiness-head">
            <div class="pf-readiness-title">
              <strong><?= $broker !== null ? 'Broker Readiness' : 'Profile Strength' ?></strong>
              <span>Live account verification</span>
            </div>
            <div class="pf-readiness-score">
              <strong id="pfReadinessPct"><?= (int) $readinessScore ?>%</strong>
              <small id="pfReadinessSub"><?= sfc_account_escape($readinessSubtitle) ?></small>
            </div>
          </div>

          <div class="pf-meter-list" id="pfReadinessList">
            <?php foreach ($readinessItems as $item): ?>
            <div class="pf-meter-row <?= $item['done'] ? 'is-complete' : 'is-missing' ?>" data-meter-key="<?= sfc_account_escape($item['key']) ?>">
              <span class="pf-meter-label"><?= sfc_account_escape($item['label']) ?></span>
              <span class="pf-meter-pill">
                <i aria-hidden="true"></i>
                <em data-meter-val><?= $item['done'] ? '+' . $item['weight'] . '%' : '0%' ?></em>
              </span>
              <span class="pf-hatch-track" aria-hidden="true">
                <span class="pf-hatch-fill" style="width: <?= $item['done'] ? '100%' : '32%' ?>"></span>
              </span>
            </div>
            <?php endforeach; ?>
          </div>
        </section>
      </aside>

      <!-- RIGHT COLUMN: Floating Obsidian Pill Switcher + Crisp White Studio Sheet + Floating Action Dock -->
      <div class="pf-right-column">
        <!-- Top Obsidian Floating Pill Bar (Image 2 Top-Right Motif) -->
        <div class="pf-top-nav-row">
          <nav class="pf-obsidian-bar" aria-label="Profile workspace sections">
            <button type="button" class="pf-obs-tab <?= $defaultTab === 'overview' ? 'is-active' : '' ?>" data-pf-tab="overview" aria-pressed="<?= $defaultTab === 'overview' ? 'true' : 'false' ?>">
              <i class="pf-obs-dot" aria-hidden="true"></i> Profile
            </button>
            <?php if ($broker !== null): ?>
            <button type="button" class="pf-obs-tab <?= $defaultTab === 'credentials' ? 'is-active' : '' ?>" data-pf-tab="credentials" aria-pressed="<?= $defaultTab === 'credentials' ? 'true' : 'false' ?>">
              <i class="pf-obs-dot" aria-hidden="true"></i> PRC Credentials
            </button>
            <?php elseif ($user['role'] === 'admin'): ?>
            <button type="button" class="pf-obs-tab" data-pf-tab="department" aria-pressed="false">
              <i class="pf-obs-dot" aria-hidden="true"></i> Department
            </button>
            <?php endif; ?>
            <button type="button" class="pf-obs-tab" data-pf-tab="preferences" aria-pressed="false">
              <i class="pf-obs-dot" aria-hidden="true"></i> Sound &amp; UX
            </button>
            <button type="button" class="pf-obs-tab" data-pf-tab="all" aria-pressed="false">
              <i class="pf-obs-dot" aria-hidden="true"></i> All Sections
            </button>
          </nav>

          <a class="pf-back-pill" href="<?= sfc_account_escape(sfc_path($dashboard)) ?>">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            <span>Dashboard</span>
          </a>
        </div>

        <!-- Main Sculpted Pure-White Studio Sheet -->
        <div class="pf-white-sheet">
          <!-- Sheet Toolbar: Soft Warm-Stone Sub-Pills + Circular Utility Buttons -->
          <div class="pf-sheet-toolbar">
            <div class="pf-subpill-group" role="tablist" aria-label="Quick section jump">
              <button type="button" class="pf-subpill <?= $defaultTab === 'overview' ? 'is-active' : '' ?>" data-pf-subpill="overview">Personal Information</button>
              <?php if ($broker !== null): ?>
              <button type="button" class="pf-subpill <?= $defaultTab === 'credentials' ? 'is-active' : '' ?>" data-pf-subpill="credentials">Broker Registration</button>
              <?php endif; ?>
              <button type="button" class="pf-subpill" data-pf-subpill="preferences">Sound Preferences</button>
            </div>
            <div class="pf-utility-circles">
              <label for="profilePhotoInput" class="pf-util-circle" title="Change profile photo" aria-label="Change profile photo">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
              </label>
              <button type="button" class="pf-util-circle" onclick="window.LocusSound?.preview()" title="Preview interface sound" aria-label="Preview interface sound">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
              </button>
            </div>
          </div>

          <!-- SECTION 01: Personal Details -->
          <section class="pf-section-block" data-pf-panel="overview" <?= $defaultTab === 'credentials' ? 'hidden' : '' ?>>
            <div class="pf-entry-head">
              <span class="pf-entry-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              </span>
              <div class="pf-entry-meta">
                <div class="pf-entry-title-line">
                  <h2>Personal details</h2>
                  <span class="pf-entry-stamp"><?= sfc_account_escape($accountLabel) ?></span>
                </div>
                <p>Showcase who you are across LOCUS-SF listings, messages, and city reviews.</p>
              </div>
            </div>

            <div class="pf-entry-body">
              <div class="profile-fields-grid">
                <?php $renderField('name', 'Complete name', 'text', $user['name'], true, 'name', 140); ?>
                <?php $renderField('phone', 'Contact number', 'tel', $broker['phone'] ?? $user['phone'] ?? '', $broker !== null, 'tel', 30); ?>
                <label class="profile-field-label is-full">
                  <div class="label-text-row">
                    <span>Complete address<?php if ($broker !== null): ?> <span class="pf-req">*</span><?php endif; ?></span>
                    <?php if ($broker === null): ?><span class="optional-tag">Optional</span><?php endif; ?>
                  </div>
                  <textarea class="profile-textarea-field" name="address_line" rows="3" maxlength="255" autocomplete="street-address" placeholder="Unit, building, street, and barangay" <?= $broker !== null ? 'required' : '' ?>><?= $fieldValue('address_line', $broker['addressLine'] ?? $user['address'] ?? '') ?></textarea>
                </label>
              </div>
            </div>
          </section>

          <?php if ($user['role'] === 'admin'): ?>
          <!-- SECTION 02 (Admin): Department Operations -->
          <section class="pf-section-block" data-pf-panel="department">
            <div class="pf-entry-head">
              <span class="pf-entry-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 7v14M21 7v14M6 11h2M6 15h2M11 11h2M11 15h2M16 11h2M16 15h2M9 3h6v4H9z"/></svg>
              </span>
              <div class="pf-entry-meta">
                <div class="pf-entry-title-line">
                  <h2><?= sfc_account_escape($department ?: 'CICTO') ?> Administrative Department</h2>
                  <span class="pf-entry-stamp">City Government</span>
                </div>
                <p>City of San Fernando · Department Operations &amp; Listing Management</p>
              </div>
            </div>
          </section>
          <?php endif; ?>

          <?php if ($broker !== null): ?>
          <!-- SECTION 02 (Broker): PRC Registration & Verification Studio -->
          <section class="pf-section-block" data-pf-panel="credentials" <?= $defaultTab === 'overview' ? '' : '' ?>>
            <div class="pf-entry-head">
              <span class="pf-entry-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
              </span>
              <div class="pf-entry-meta">
                <div class="pf-entry-title-line">
                  <h2>Broker registration &amp; PRC credentials</h2>
                  <span class="pf-entry-stamp"><?= sfc_account_escape($heroStatusLabel) ?></span>
                </div>
                <p>Authorized CAO or LEBDO reviewers verify your license and both PRC ID images. Updating credentials sends your application for review.</p>
              </div>
            </div>

            <div class="pf-entry-body">
              <details id="profileRegistration" class="pf-prc-disclosure" <?= $defaultTab === 'credentials' || $error !== '' || $broker['applicationStatus'] !== 'verified' || !$hasBothPrcDocs || !$isEmailVerified ? 'open' : '' ?>>
                <summary class="pf-prc-summary">
                  <span>PRC registration &amp; ID attachments</span>
                  <span class="pf-prc-summary-meta"><?= $currentPrcNo !== '' ? 'PRC #' . sfc_account_escape($currentPrcNo) : 'Add credentials' ?> &middot; <?= $hasBothPrcDocs ? '2/2 IDs saved' : 'IDs required' ?></span>
                </summary>

                <div class="pf-prc-inner">
                  <div class="broker-email-status pf-email-card">
                    <strong>Email ownership: <?= $isEmailVerified ? 'Verified' : 'Not yet verified' ?></strong>
                    <p><?= $isEmailVerified ? 'Your email is verified. Broker application approval is a separate review.' : 'Open the verification link sent to your email. Listing submission requires verified email and an approved application.' ?></p>
                    <p data-email-delivery-status role="status" aria-live="polite">Checking the latest verification email delivery status…</p>
                    <?php if (!$isEmailVerified): ?><button type="button" data-resend-verification>Resend verification email</button><?php endif; ?>
                  </div>

                  <?php if (!empty($broker['reviewNotes'])): ?>
                  <div class="pf-review-note-card">
                    <strong>LEBDO / CAO Review Feedback</strong>
                    <p><?= nl2br(sfc_account_escape($broker['reviewNotes'])) ?></p>
                  </div>
                  <?php endif; ?>

                  <div class="profile-fields-grid">
                    <?php $renderField('prc_registration_no', 'PRC registration number', 'text', $broker['prcRegistrationNo'] ?? '', false, '', 20); ?>
                    <?php $renderField('prc_valid_until', 'PRC ID valid until', 'date', $broker['prcValidUntil'] ?? ''); ?>
                    <?php $renderField('city', 'City / municipality', 'text', $broker['city'], true, 'address-level2', 120); ?>
                    <?php $renderField('company_name', 'Agency / brokerage', 'text', $broker['companyName'] ?? '', false, 'organization', 190); ?>
                  </div>

                  <div class="broker-id-grid pf-id-grid">
                    <?php $GLOBALS['sfc_account_form_prefix'] = 'profile'; $GLOBALS['sfc_account_field_errors'] = $fieldErrors; sfc_broker_document_field('front', $broker['frontDocument'] ?? null, (int) $user['id'], false); ?>
                    <?php sfc_broker_document_field('back', $broker['backDocument'] ?? null, (int) $user['id'], false); ?>
                  </div>
                  <p class="pf-field-caption">Both PRC ID images are required to submit your application and are visible only to you and authorized city reviewers.</p>

                  <?php if (!empty($broker['reviewHistory'])): ?>
                  <details class="broker-review-history pf-history-details"><summary>Application review history</summary><ol>
                    <?php foreach ($broker['reviewHistory'] as $review): ?><li><strong><?= sfc_account_escape(ucwords(str_replace('_', ' ', $review['decision'] ?? ''))) ?></strong> · <?= sfc_account_escape($review['createdAt'] ?? '') ?><br><?= sfc_account_escape($review['reviewerName'] ?? 'Authorized reviewer') ?>: <?= sfc_account_escape($review['reason'] ?? '') ?></li><?php endforeach; ?>
                  </ol></details>
                  <?php endif; ?>
                </div>
              </details>
            </div>
          </section>
          <?php endif; ?>

          <!-- SECTION 03: Sound & Interface Preferences -->
          <section class="pf-section-block" data-pf-panel="preferences" <?= $defaultTab === 'credentials' ? 'hidden' : '' ?>>
            <div class="pf-entry-head">
              <span class="pf-entry-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              </span>
              <div class="pf-entry-meta">
                <div class="pf-entry-title-line">
                  <h2 id="profilePreferencesTitle">Sound &amp; interface preferences</h2>
                  <button type="button" class="pf-preview-pill" onclick="window.LocusSound?.preview()">Preview sound</button>
                </div>
                <p>Customize tactile audio feedback as you navigate properties and review pages.</p>
              </div>
            </div>

            <div class="pf-entry-body">
              <div class="pf-pref-stack">
                <label class="pf-pref-row">
                  <span class="pf-pref-copy">
                    <strong>Interface sounds</strong>
                    <small>Subtle clicks on tabs, buttons, and modal transitions</small>
                  </span>
                  <span class="locus-ios-switch">
                    <input type="checkbox" id="profileSoundToggle" role="switch" onchange="window.LocusSound?.setEnabled(this.checked)">
                    <span class="locus-ios-slider"></span>
                  </span>
                </label>
                <label class="pf-pref-row">
                  <span class="pf-pref-copy">
                    <strong>Scroll feedback</strong>
                    <small>Soft tactile audio cues when scrolling property sections</small>
                  </span>
                  <span class="locus-ios-switch">
                    <input type="checkbox" id="profileSoundScrollToggle" role="switch" onchange="window.LocusSound?.setScrollEnabled(this.checked)">
                    <span class="locus-ios-slider"></span>
                  </span>
                </label>
              </div>
            </div>
          </section>

          <?php if ($needsConsent): ?>
          <div class="pf-consent-wrap">
            <label class="profile-consent-card">
              <input type="checkbox" name="privacy_consent" value="1" required <?= !empty($_POST['privacy_consent']) ? 'checked' : '' ?>>
              <span><?= sfc_account_escape(sfc_privacy_consent_text()) ?> <a class="tw-text-[#9E1B22] tw-underline tw-underline-offset-2" href="https://privacy.gov.ph/data-privacy-act-/" target="_blank" rel="noopener noreferrer">Read RA 10173</a></span>
            </label>
          </div>
          <?php endif; ?>

          <!-- Signature Centered Floating Bottom Action Dock (Image 2 Bottom Pill Cluster — Clear of Mascot) -->
          <div class="pf-floating-dock-wrap">
            <div class="pf-floating-dock" role="region" aria-label="Profile save actions">
              <label for="profilePhotoInput" class="pf-dock-circle is-light" title="Change photo" aria-label="Change photo">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
              </label>
              <a class="pf-dock-circle is-dark" href="<?= sfc_account_escape(sfc_path($dashboard)) ?>" title="Cancel and return to dashboard" aria-label="Cancel and return to dashboard">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </a>
              <?php if ($brokerNeedsPrcSubmit): ?>
              <button type="submit" name="action" value="submit_prc" class="pf-dock-secondary">
                <span>Submit PRC</span>
              </button>
              <?php endif; ?>
              <button type="submit" class="pf-dock-primary" id="pfSaveBtn">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                <span>Save profile</span>
                <i class="pf-dirty-dot" id="pfDirtyDot" hidden aria-hidden="true"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  </div>
</main>

<dialog id="profilePhotoDialog" aria-labelledby="profilePhotoDialogTitle" aria-describedby="profilePhotoDialogHint" class="tw-m-auto tw-w-[calc(100%-32px)] tw-max-w-[490px] tw-max-h-[calc(100dvh-32px)] tw-overflow-y-auto tw-rounded-2xl tw-border tw-border-solid tw-border-[#dfe3e9] tw-bg-white tw-p-5 tw-font-sans tw-text-[#11224D] tw-shadow-xl backdrop:tw-bg-[#11224D]/50 sm:tw-p-7 [@media(max-height:500px)_and_(min-width:480px)]:tw-max-w-[700px] [@media(max-height:500px)_and_(min-width:480px)]:tw-p-5">
  <div class="tw-mb-4 tw-flex tw-items-start tw-justify-between tw-gap-4 [@media(max-height:500px)_and_(min-width:480px)]:tw-mb-3">
    <div><h2 id="profilePhotoDialogTitle" class="tw-mb-1 tw-text-xl tw-font-semibold">Adjust your photo</h2><p id="profilePhotoDialogHint" class="tw-mb-0 tw-text-xs tw-text-[#697284] [@media(max-height:500px)_and_(min-width:480px)]:tw-hidden">Drag to position. Use the slider to zoom.</p></div>
    <button id="profilePhotoClose" type="button" class="tw-flex tw-h-8 tw-w-8 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-full tw-border-0 tw-bg-[#F8F9FA] tw-text-xl tw-text-[#697284]" aria-label="Cancel photo crop">&times;</button>
  </div>
  <div class="tw-grid tw-grid-cols-1 tw-gap-x-5 [@media(max-height:500px)_and_(min-width:480px)]:tw-grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [@media(max-height:500px)_and_(min-width:480px)]:tw-items-center">
    <div class="tw-relative tw-mx-auto tw-aspect-square tw-w-full tw-max-w-[clamp(120px,calc(100dvh-380px),320px)] tw-overflow-hidden tw-rounded-xl tw-bg-[#edf0f4] [@media(max-height:500px)_and_(min-width:480px)]:tw-max-w-[min(220px,calc(100dvh-130px))]">
      <canvas id="profileCropCanvas" width="640" height="640" tabindex="0" role="img" aria-label="Photo crop. Drag to move, or use arrow keys. Hold Shift for larger steps." aria-describedby="profileCropKeyboardHint" class="tw-block tw-h-full tw-w-full tw-cursor-grab tw-touch-none focus-visible:tw-outline-offset-[-4px]"></canvas>
      <div class="tw-pointer-events-none tw-absolute tw-inset-0 tw-rounded-full tw-border-2 tw-border-solid tw-border-white/80 tw-shadow-[0_0_0_80px_rgba(17,34,77,0.22)]" aria-hidden="true"></div>
    </div>
    <div class="tw-min-w-0">
      <p id="profileCropKeyboardHint" class="tw-mb-0 tw-mt-2 tw-text-center tw-text-[11px] tw-text-[#697284] [@media(max-height:500px)_and_(min-width:480px)]:tw-mt-0 [@media(max-height:500px)_and_(min-width:480px)]:tw-text-left">Arrow keys move. Shift moves faster.</p>
      <div class="tw-mt-5 tw-flex tw-items-center tw-gap-4 [@media(max-height:500px)_and_(min-width:480px)]:tw-mt-3">
        <div class="tw-min-w-0 tw-flex-1"><label for="profileCropZoom" class="tw-flex tw-items-center tw-justify-between tw-text-xs tw-font-semibold"><span>Zoom</span><output id="profileCropZoomValue" for="profileCropZoom" class="tw-font-normal tw-text-[#697284]">100%</output></label><input id="profileCropZoom" class="tw-mt-2 tw-h-6 tw-min-h-0 tw-w-full tw-border-0 tw-p-0 tw-accent-[#11224D]" type="range" min="1" max="3" step="0.01" value="1"></div>
        <canvas id="profileCropPreview" width="80" height="80" class="tw-h-14 tw-w-14 tw-shrink-0 tw-rounded-full tw-ring-2 tw-ring-[#dfe3e9]" role="img" aria-label="Preview of your profile photo"></canvas>
      </div>
      <div class="tw-mt-3 tw-flex tw-justify-center [@media(max-height:500px)_and_(min-width:480px)]:tw-mt-0"><button id="profileCropReset" type="button" class="tw-min-h-[36px] tw-border-0 tw-bg-transparent tw-px-3 tw-py-1 tw-text-xs tw-font-medium tw-text-[#697284] hover:tw-text-[#11224D]">Reset position</button></div>
      <p id="profileCropError" class="tw-mb-0 tw-mt-2 tw-text-xs tw-text-[#9E1B22]" role="alert" hidden></p>
      <div class="tw-mt-4 tw-flex tw-items-center tw-justify-end tw-gap-3 tw-border-0 tw-border-t tw-border-solid tw-border-[#e5e8ee] tw-pt-4 [@media(max-height:500px)_and_(min-width:480px)]:tw-mt-2 [@media(max-height:500px)_and_(min-width:480px)]:tw-pt-3"><button id="profileCropCancel" type="button" class="<?= $buttonClass ?>">Cancel</button><button id="profileCropApply" type="button" class="tw-min-h-[42px] tw-rounded-lg tw-border-0 tw-bg-[#11224D] tw-px-5 tw-py-2.5 tw-text-sm tw-font-semibold tw-text-white hover:tw-bg-[#22365f] disabled:tw-opacity-60">Use photo</button></div>
    </div>
  </div>
</dialog>
<script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/profile-photo.js<?= sfc_account_escape(sfc_asset_version('js/profile-photo.js')) ?>"></script>
<?php if ($broker !== null): ?><script defer src="<?= sfc_account_escape($context['assetBase']) ?>/js/broker-verification.js<?= sfc_account_escape(sfc_asset_version('js/broker-verification.js')) ?>"></script><?php endif; ?>
<?php sfc_render_footer($context); ?>
