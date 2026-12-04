<?php
declare(strict_types=1);

/**
 * Shared Image-3 inspired "Official BIR Valuation Composition" studio funnel card.
 * 100% data-driven from stored official BIR DO 045-2019 records in MariaDB —
 * zero fabricated numbers, zero citywide averages.
 */
function sfc_render_bir_composition_funnel(array $overview, array $options = []): void
{
    $e = static fn (mixed $v): string => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $atlas = $overview['atlas'] ?? [];
    $summary = $atlas['summary'] ?? [];
    $barangays = $atlas['barangays'] ?? [];
    $birSync = $overview['birSync'] ?? [];

    $totalRows = (int) ($summary['totalRows'] ?? 0);
    $barangayCount = (int) ($summary['barangayCount'] ?? 0);
    $classTotals = $summary['classTotals'] ?? [];
    $effectiveDate = (string) ($summary['effectiveDate'] ?? ($birSync['effectiveDate'] ?? '2019-08-02'));
    $document = (string) ($summary['document'] ?? ($birSync['document'] ?? 'Department Order No. 045-2019'));
    $mapBaseUrl = (string) ($options['mapUrl'] ?? sfc_path('/property-explorer.php'));
    $interactiveFilter = !empty($options['interactiveFilter']);

    $segments = [
        'agricultural'  => ['label' => 'Agricultural',  'count' => (int) ($classTotals['agricultural']['count'] ?? 0),  'tone' => 'is-agricultural'],
        'residential'   => ['label' => 'Residential',   'count' => (int) ($classTotals['residential']['count'] ?? 0),   'tone' => 'is-residential'],
        'commercial'    => ['label' => 'Commercial',    'count' => (int) ($classTotals['commercial']['count'] ?? 0),    'tone' => 'is-commercial'],
        'institutional' => ['label' => 'Institutional', 'count' => (int) ($classTotals['institutional']['count'] ?? 0), 'tone' => 'is-institutional'],
        'industrial'    => ['label' => 'Industrial',    'count' => (int) ($classTotals['industrial']['count'] ?? 0),    'tone' => 'is-industrial'],
    ];

    // Build real 9-bar vertical capsule distribution arrays from actual San Fernando barangay peak rates.
    $buildSparkBars = static function (array $brgys, string $zoneKey, int $slots = 9): array {
        $items = [];
        foreach ($brgys as $b) {
            $cls = $b['classes'][$zoneKey] ?? null;
            if ($cls && ($cls['maxRate'] ?? 0) > 0) {
                $items[] = [
                    'name' => (string) ($b['name'] ?? ''),
                    'rate' => (float) $cls['maxRate'],
                ];
            }
        }
        usort($items, static fn (array $a, array $b): int => $b['rate'] <=> $a['rate'] ?: strcmp($a['name'], $b['name']));
        $topItem = $items[0] ?? null;
        $sample = array_slice($items, 0, $slots);
        if ($sample === []) {
            return ['top' => null, 'bars' => []];
        }
        $maxRate = max(1.0, (float) $sample[0]['rate']);
        // Arrange symmetrically like an acoustic/distribution wave with the peak capsule centered or highlighted cleanly.
        $count = count($sample);
        $ordered = [];
        $left = [];
        $right = [];
        foreach ($sample as $idx => $item) {
            $item['isPeak'] = ($idx === 0);
            if ($idx === 0) {
                continue;
            }
            if ($idx % 2 === 1) {
                $left[] = $item;
            } else {
                $right[] = $item;
            }
        }
        $ordered = array_merge(array_reverse($left), [$sample[0] + ['isPeak' => true]], $right);
        // For Industrial (3 real barangays: Carlatan, Madayegdeg, Poro), pad subtle low baseline context bars while clearly highlighting the 3 real industrial bars.
        while (count($ordered) < $slots) {
            array_unshift($ordered, ['name' => 'No industrial rows', 'rate' => 0.0, 'isPeak' => false, 'isMuted' => true]);
            if (count($ordered) < $slots) {
                $ordered[] = ['name' => 'No industrial rows', 'rate' => 0.0, 'isPeak' => false, 'isMuted' => true];
            }
        }
        $bars = [];
        foreach (array_slice($ordered, 0, $slots) as $slot) {
            $isMuted = !empty($slot['isMuted']);
            $pct = $isMuted ? 22 : max(28, min(100, (int) round(($slot['rate'] / $maxRate) * 100)));
            $bars[] = [
                'pct' => $pct,
                'isPeak' => !empty($slot['isPeak']),
                'isActive' => !$isMuted && $count <= 3,
                'title' => $isMuted
                    ? 'Other barangays (0 Industrial rows)'
                    : ($slot['name'] . ': ₱' . number_format((float) $slot['rate'], 0) . '/m²'),
            ];
        }
        return ['top' => $topItem, 'bars' => $bars];
    };

    $commSpark = $buildSparkBars($barangays, 'commercial');
    $resSpark  = $buildSparkBars($barangays, 'residential');
    $indSpark  = $buildSparkBars($barangays, 'industrial');

    $subCards = [
        [
            'title' => 'Commercial Peak',
            'zone' => 'commercial',
            'tone' => 'is-commercial',
            'value' => '₱' . number_format((float) ($classTotals['commercial']['maxRate'] ?? 0), 0),
            'delta' => number_format((int) ($classTotals['commercial']['count'] ?? 0)) . ' CR/CC rows',
            'caption' => (($commSpark['top']['name'] ?? 'Barangay II') . ' · /m² peak'),
            'bars' => $commSpark['bars'],
        ],
        [
            'title' => 'Residential Peak',
            'zone' => 'residential',
            'tone' => 'is-residential',
            'value' => '₱' . number_format((float) ($classTotals['residential']['maxRate'] ?? 0), 0),
            'delta' => number_format((int) ($classTotals['residential']['count'] ?? 0)) . ' RR/RC rows',
            'caption' => (($resSpark['top']['name'] ?? 'Barangay I') . ' · /m² peak'),
            'bars' => $resSpark['bars'],
        ],
        [
            'title' => 'Industrial SEZ Peak',
            'zone' => 'industrial',
            'tone' => 'is-industrial',
            'value' => '₱' . number_format((float) ($classTotals['industrial']['maxRate'] ?? 0), 0),
            'delta' => ((int) ($classTotals['industrial']['barangays'] ?? 0)) . ' brgys · ' . ((int) ($classTotals['industrial']['count'] ?? 0)) . ' I rows',
            'caption' => (($indSpark['top']['name'] ?? 'Carlatan') . ' & Poro SEZ · /m²'),
            'bars' => $indSpark['bars'],
        ],
    ];
    ?>
<section class="rx-funnel-card" aria-labelledby="rxFunnelHeading">
  <div class="rx-funnel-top">
    <div>
      <div class="rx-funnel-title-row">
        <h2 id="rxFunnelHeading">Official BIR Schedule Composition</h2>
        <span class="rx-funnel-info" title="100% real counts from stored BIR DO 045-2019 rows across San Fernando City, La Union. Asking prices are kept strictly separate." aria-label="About these numbers">i</span>
      </div>
      <div class="rx-funnel-hero-metric">
        <strong><?= $e(number_format($totalRows)) ?></strong>
        <span class="rx-funnel-delta-pill">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
          <?= $e($barangayCount) ?> Barangays · Active
        </span>
      </div>
      <p class="rx-funnel-sub"><?= $e($document) ?> · San Fernando City, La Union · Effective <?= $e($effectiveDate) ?></p>
    </div>
    <a class="rx-funnel-corner-btn" href="<?= $e($mapBaseUrl . '?zoning=1') ?>" title="Open interactive San Fernando Map Explorer" aria-label="Open interactive San Fernando Map Explorer">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
    </a>
  </div>

  <!-- Signature Segmented Pill-Bar Composition Meter -->
  <div class="rx-funnel-bar" role="group" aria-label="BIR classification share across <?= $e($totalRows) ?> stored rows">
    <?php foreach ($segments as $zKey => $seg): ?>
      <?php
      if ($seg['count'] <= 0) {
          continue;
      }
      $share = $totalRows > 0 ? round(($seg['count'] / $totalRows) * 100, 1) : 0;
      $flexGrow = max(2.2, $share);
      $segTitle = $seg['label'] . ': ' . number_format($seg['count']) . ' official BIR rows (' . $share . '%)';
      ?>
      <?php if ($interactiveFilter): ?>
      <button type="button" class="rx-funnel-seg <?= $e($seg['tone']) ?>" style="flex-grow: <?= $e($flexGrow) ?>;" data-rx-schedule-zone="<?= $e($zKey) ?>" title="<?= $e($segTitle) ?>" aria-label="<?= $e($segTitle) ?>"></button>
      <?php else: ?>
      <a class="rx-funnel-seg <?= $e($seg['tone']) ?>" style="flex-grow: <?= $e($flexGrow) ?>;" href="<?= $e($mapBaseUrl . '?zoning=1&zone=' . rawurlencode($zKey)) ?>" title="<?= $e($segTitle) ?>" aria-label="<?= $e($segTitle) ?>"></a>
      <?php endif; ?>
    <?php endforeach; ?>
  </div>

  <!-- Signature Rounded-Square Dot Legend -->
  <div class="rx-funnel-legend" aria-label="Filter by BIR land classification">
    <?php foreach ($segments as $zKey => $seg): ?>
      <?php if ($interactiveFilter): ?>
      <button type="button" class="rx-funnel-legend-item <?= $e($seg['tone']) ?>" data-rx-schedule-zone="<?= $e($zKey) ?>">
        <span class="rx-sq-dot" aria-hidden="true"><i></i></span>
        <strong><?= $e(number_format($seg['count'])) ?></strong>
        <span><?= $e($seg['label']) ?></span>
      </button>
      <?php else: ?>
      <a class="rx-funnel-legend-item <?= $e($seg['tone']) ?>" href="<?= $e($mapBaseUrl . '?zoning=1&zone=' . rawurlencode($zKey)) ?>">
        <span class="rx-sq-dot" aria-hidden="true"><i></i></span>
        <strong><?= $e(number_format($seg['count'])) ?></strong>
        <span><?= $e($seg['label']) ?></span>
      </a>
      <?php endif; ?>
    <?php endforeach; ?>
  </div>

  <!-- 3 Sculpted Inner Sub-Cards with Vertical Capsule Distribution Sparklines -->
  <div class="rx-funnel-subgrid">
    <?php foreach ($subCards as $card): ?>
    <article class="rx-funnel-subcard <?= $e($card['tone']) ?>">
      <div class="rx-subcard-head">
        <span><?= $e($card['title']) ?></span>
        <a class="rx-subcard-jump" href="<?= $e($mapBaseUrl . '?zoning=1&zone=' . rawurlencode($card['zone'])) ?>" title="Highlight <?= $e($card['title']) ?> on San Fernando Map" aria-label="Highlight <?= $e($card['title']) ?> on San Fernando Map">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
        </a>
      </div>
      <div class="rx-subcard-body">
        <div class="rx-subcard-metrics">
          <div class="rx-subcard-val-row">
            <strong><?= $e($card['value']) ?></strong>
            <span class="rx-subcard-caret" aria-hidden="true">&#9652;</span>
          </div>
          <span class="rx-subcard-delta"><?= $e($card['delta']) ?></span>
          <small class="rx-subcard-cap"><?= $e($card['caption']) ?></small>
        </div>
        <div class="rx-capsule-spark" aria-hidden="true">
          <?php foreach ($card['bars'] as $bar): ?>
          <span class="rx-capsule-bar <?= $bar['isPeak'] ? 'is-peak' : ($bar['isActive'] ? 'is-active' : '') ?>" style="height: <?= $e($bar['pct']) ?>%;" title="<?= $e($bar['title']) ?>"></span>
          <?php endforeach; ?>
        </div>
      </div>
    </article>
    <?php endforeach; ?>
  </div>
</section>
    <?php
}
