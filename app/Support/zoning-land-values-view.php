<?php
declare(strict_types=1);

function sfc_zoning_land_values_panel(bool $broker = false): void
{
    $id = $broker ? 'brokerLandValues' : 'explorerLandValues';
    ?>
    <section id="<?= $id ?>" class="zlv-panel" aria-labelledby="<?= $id ?>-title" <?= $broker ? '' : 'hidden' ?>>
      <div class="zlv-heading">
        <div><h2 id="<?= $id ?>-title" tabindex="-1">Zoning &amp; Land Values</h2><p>San Fernando City, La Union</p></div>
        <button type="button" class="zlv-close" data-zlv-close aria-label="Close zoning and land values">&times;</button>
      </div>
      <div class="zlv-scroll">
        <form data-zlv-search role="search" aria-label="Search for a location or valuation reference">
          <label for="<?= $id ?>-search">Search by barangay, street, subdivision<?= $broker ? '' : ' or property' ?></label>
          <div class="zlv-input-row">
            <input type="search" id="<?= $id ?>-search" name="q" maxlength="160" autocomplete="off" placeholder="Search by name">
            <button type="submit" class="zlv-button">Search</button>
          </div>
          <div data-zlv-search-results></div>
          <details class="zlv-address">
            <summary>Refine valuation match</summary>
            <p>Use the location and valuation class on your records.</p>
            <div class="zlv-fields">
              <label>Barangay<input name="barangay" maxlength="160"></label>
              <label>Street or subdivision<input name="street" maxlength="160"></label>
              <label>Vicinity or segment<input name="vicinity" maxlength="180"></label>
              <label>Frontage rule<input name="frontage" maxlength="180"></label>
              <label>Valuation class code<input name="classCode" maxlength="32"></label>
            </div>
            <button type="submit" name="applyAddress" class="zlv-button zlv-button-secondary">Check address</button>
          </details>
        </form>
        <?php if (!$broker): ?>
        <div class="zlv-legend" aria-label="Zoning map legend">
          <strong>Map legend</strong>
          <div data-zlv-legend><span><i class="zlv-unknown-swatch"></i> Unavailable or unverified coverage</span></div>
          <span><i class="zlv-price-swatch"></i> Listing price marker</span>
        </div>
        <?php endif; ?>
        <p class="zlv-selection" data-zlv-selection><?= $broker ? 'Search for a land value reference.' : 'Tap the map, select a listing, or search for a land value reference.' ?></p>
        <p class="zlv-message" role="status" aria-live="polite" data-zlv-message hidden></p>
        <section class="zlv-section" aria-labelledby="<?= $id ?>-zoning">
          <h3 id="<?= $id ?>-zoning">Zoning district</h3>
          <div data-zlv-zoning><p>Select a location to check verified map coverage.</p></div>
        </section>
        <section class="zlv-section" aria-labelledby="<?= $id ?>-activity-title">
          <h3 id="<?= $id ?>-activity-title">Check a business use</h3>
          <label for="<?= $id ?>-activity">Proposed activity</label>
          <input type="search" id="<?= $id ?>-activity" data-zlv-activity placeholder="Search activities" autocomplete="off">
          <div data-zlv-activity-options></div>
          <div data-zlv-business><p>Choose an activity to check the rule for this location.</p></div>
        </section>
        <section class="zlv-section" aria-labelledby="<?= $id ?>-rates">
          <div class="zlv-section-heading">
            <h3 id="<?= $id ?>-rates">Land value references</h3>
            <label class="zlv-unit">Display unit <select data-zlv-unit aria-label="Reference display unit"><option value="m2">₱/m²</option><option value="ha">₱/ha</option></select></label>
          </div>
          <div data-zlv-rates><p>Search a barangay, street, or subdivision to find published rates.</p></div>
        </section>
      </div>
    </section>
    <?php
}
