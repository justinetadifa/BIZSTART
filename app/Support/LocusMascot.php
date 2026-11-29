<?php
declare(strict_types=1);

namespace App\Support;

/**
 * Reusable articulated LOCUS-SF mascot component.
 * Renders the multi-layer interactive rig (waving right arm, blinking head with
 * cursor tracking, and 3D perspective folding/unfolding San Fernando City map).
 */
final class LocusMascot
{
    /**
     * Render the articulated interactive mascot puppet.
     *
     * @param array $options [
     *   'assetBase' => string,
     *   'variant' => 'hero'|'dialog'|'compact',
     *   'interactive' => bool,
     *   'entrance' => bool,
     *   'speech' => string,
     *   'ariaLabel' => string,
     *   'extraClass' => string,
     * ]
     */
    public static function renderRig(array $options = []): void
    {
        $assetBase = rtrim((string) ($options['assetBase'] ?? sfc_path('/assets')), '/');
        $variant = (string) ($options['variant'] ?? 'hero');
        $interactive = (bool) ($options['interactive'] ?? true);
        $entrance = (bool) ($options['entrance'] ?? ($variant === 'hero'));
        $speech = trim((string) ($options['speech'] ?? ''));
        $welcomeGreeting = trim((string) ($options['welcomeGreeting'] ?? ''));
        $ariaLabel = (string) ($options['ariaLabel'] ?? 'LOCUS-SF mascot — click to wave or fold the San Fernando City map');
        $extraClass = trim((string) ($options['extraClass'] ?? ''));

        $e = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
        $ver = static fn (string $rel): string => function_exists('sfc_asset_version') ? sfc_asset_version($rel) : '';
        $layerUrl = static fn (string $file): string => $e($assetBase . '/images/mascot/' . $file . $ver('images/mascot/' . $file));

        $classes = ['locus-mascot', 'locus-mascot--' . $variant];
        if ($interactive) {
            $classes[] = 'is-interactive';
        }
        if ($entrance) {
            $classes[] = 'has-entrance';
        }
        if ($extraClass !== '') {
            $classes[] = $extraClass;
        }
        $tag = $interactive ? 'button' : 'div';
        ?>
        <<?= $tag ?>
          <?= $interactive ? 'type="button"' : '' ?>
          class="<?= $e(implode(' ', $classes)) ?>"
          data-locus-mascot
          data-mascot-variant="<?= $e($variant) ?>"
          <?= $entrance ? 'data-mascot-entrance="true"' : '' ?>
          <?= $welcomeGreeting !== '' ? 'data-mascot-greeting="' . $e($welcomeGreeting) . '"' : '' ?>
          <?= $interactive ? 'aria-label="' . $e($ariaLabel) . '"' : 'aria-hidden="true"' ?>
        >
          <span class="locus-mascot__floor-shadow" aria-hidden="true"></span>
          <span class="locus-mascot__wave-arcs" aria-hidden="true">
            <i class="locus-mascot__wave-arc locus-mascot__wave-arc--1"></i>
            <i class="locus-mascot__wave-arc locus-mascot__wave-arc--2"></i>
          </span>
          <span class="locus-mascot__sparkles" aria-hidden="true">
            <span class="locus-mascot__spark locus-mascot__spark--1"></span>
            <span class="locus-mascot__spark locus-mascot__spark--2"></span>
            <span class="locus-mascot__spark locus-mascot__spark--3"></span>
            <span class="locus-mascot__spark locus-mascot__spark--4"></span>
            <span class="locus-mascot__spark locus-mascot__spark--5"></span>
          </span>
          <span class="locus-mascot__holo-pins" aria-hidden="true">
            <svg class="locus-mascot__holo-pin locus-mascot__holo-pin--1" viewBox="0 0 24 24" fill="none"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12Z" fill="#b91c1c" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>
            <svg class="locus-mascot__holo-pin locus-mascot__holo-pin--2" viewBox="0 0 24 24" fill="none"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12Z" fill="#d97706" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>
            <svg class="locus-mascot__holo-pin locus-mascot__holo-pin--3" viewBox="0 0 24 24" fill="none"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12Z" fill="#1d4ed8" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>
          </span>

          <span class="locus-mascot__rig" aria-hidden="true">
            <img class="locus-mascot__layer locus-mascot__body" src="<?= $layerUrl('body.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">

            <span class="locus-mascot__arm-right">
              <img class="locus-mascot__layer" src="<?= $layerUrl('arm-right.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">
            </span>

            <span class="locus-mascot__head">
              <img class="locus-mascot__layer" src="<?= $layerUrl('head.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">
              <span class="locus-mascot__eye-glint locus-mascot__eye-glint--left"></span>
              <span class="locus-mascot__eye-glint locus-mascot__eye-glint--right"></span>
              <span class="locus-mascot__blush locus-mascot__blush--left"></span>
              <span class="locus-mascot__blush locus-mascot__blush--right"></span>
              <span class="locus-mascot__eyelid locus-mascot__eyelid--left"></span>
              <span class="locus-mascot__eyelid locus-mascot__eyelid--right"></span>
            </span>

            <span class="locus-mascot__map-holder">
              <span class="locus-mascot__map-radar"></span>
              <span class="locus-mascot__map-axis">
                <span class="locus-mascot__map-flap locus-mascot__map-flap--left">
                  <span class="locus-mascot__map-unrotate">
                    <img class="locus-mascot__layer" src="<?= $layerUrl('map-left.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">
                  </span>
                  <span class="locus-mascot__map-crease-shade"></span>
                </span>
                <span class="locus-mascot__map-flap locus-mascot__map-flap--right">
                  <span class="locus-mascot__map-unrotate">
                    <img class="locus-mascot__layer" src="<?= $layerUrl('map-right.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">
                    <span class="locus-mascot__map-pin-pulse"></span>
                  </span>
                  <span class="locus-mascot__map-crease-glow"></span>
                </span>
              </span>
            </span>

            <span class="locus-mascot__hand-left">
              <img class="locus-mascot__layer" src="<?= $layerUrl('hand-left.png') ?>" alt="" width="682" height="1024" decoding="async" draggable="false">
            </span>
          </span>

          <?php if ($interactive): ?>
          <span class="locus-mascot__bubble" data-mascot-bubble role="status" aria-live="polite"<?= $speech === '' ? ' hidden' : '' ?>><?= $e($speech) ?></span>
          <?php endif; ?>
        </<?= $tag ?>>
        <?php
    }
}
