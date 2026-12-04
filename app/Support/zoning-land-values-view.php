<?php
declare(strict_types=1);

function sfc_zoning_land_values_panel(bool $broker = false): void
{
    $id = $broker ? 'brokerLandValues' : 'explorerLandValues';
    ?>
    <section id="<?= $id ?>" class="zlv-panel" aria-labelledby="<?= $id ?>-title" <?= $broker ? '' : 'hidden' ?>>
      <div class="zlv-heading">
        <div><h2 id="<?= $id ?>-title" tabindex="-1">Zoning &amp; Land Values</h2><p>San Fernando City, La Union · Official BIR Pricing Reference</p></div>
        <button type="button" class="zlv-close" data-zlv-close aria-label="Close zoning and land values">&times;</button>
      </div>
      <div class="zlv-scroll">
        <div class="zlv-source-banner" data-zlv-source-banner aria-live="polite">
          <span>Loading official BIR DO 045-2019 schedule…</span>
        </div>

        <form data-zlv-search role="search" aria-label="Search for a location or valuation reference">
          <label for="<?= $id ?>-search">Search barangay, street, subdivision<?= $broker ? '' : ', or listing' ?></label>
          <div class="zlv-input-row">
            <input type="search" id="<?= $id ?>-search" name="q" maxlength="160" autocomplete="off" placeholder="<?= $broker ? 'e.g. Quezon Avenue, Rizal Ave, Catbangen' : 'e.g. Quezon Avenue, Rizal Ave, Catbangen, or listing' ?>">
            <button type="submit" class="zlv-button">Search</button>
          </div>
          <div data-zlv-search-results></div>
          <details class="zlv-address">
            <summary>Refine by barangay, street, vicinity, or class</summary>
            <p>Filter candidate BIR rates using details from your title, tax declaration, or site survey.</p>
            <div class="zlv-fields">
              <label>Barangay<input name="barangay" maxlength="160" placeholder="e.g. Barangay I"></label>
              <label>Street or subdivision<input name="street" maxlength="160" placeholder="e.g. Quezon Avenue"></label>
              <label>Vicinity or segment<input name="vicinity" maxlength="180" placeholder="e.g. Selwyn-Ma-Cho"></label>
              <label>Frontage rule<input name="frontage" maxlength="180"></label>
              <label>BIR class code<input name="classCode" maxlength="32" placeholder="e.g. CR, RR, I, A"></label>
            </div>
            <button type="submit" name="applyAddress" class="zlv-button zlv-button-secondary">Apply filters</button>
          </details>
        </form>

        <p class="zlv-selection" data-zlv-selection><?= $broker ? 'Search a barangay or street to check official BIR zonal values.' : 'Search a barangay, street, or listing—or click a listing pin on the map.' ?></p>
        <p class="zlv-message" role="status" aria-live="polite" data-zlv-message hidden></p>

        <section class="zlv-section zlv-section-primary" aria-labelledby="<?= $id ?>-rates">
          <div class="zlv-section-heading">
            <h3 id="<?= $id ?>-rates">Official BIR land value references</h3>
            <label class="zlv-unit">Unit <select data-zlv-unit aria-label="Reference display unit"><option value="m2">₱/m²</option><option value="ha">₱/ha</option></select></label>
          </div>
          <div data-zlv-rates><p>Search a barangay, street, or subdivision to look up official BIR DO 045-2019 rates. Asking prices are always shown separately.</p></div>
        </section>

        <?php if (!$broker): ?>
        <div class="zlv-legend" aria-label="Zoning map legend">
          <strong>Map legend</strong>
          <div data-zlv-legend><span><i class="zlv-unknown-swatch"></i> Official zoning map not yet added</span></div>
          <span><i class="zlv-price-swatch"></i> Listing asking-price pin (separate from BIR rate)</span>
        </div>
        <?php endif; ?>

        <section class="zlv-section" aria-labelledby="<?= $id ?>-zoning">
          <h3 id="<?= $id ?>-zoning">Official zoning district</h3>
          <div data-zlv-zoning><p>Select a mapped location to check official CPDO zoning coverage when available.</p></div>
        </section>
        <section class="zlv-section" aria-labelledby="<?= $id ?>-activity-title">
          <h3 id="<?= $id ?>-activity-title">Check a business use</h3>
          <label for="<?= $id ?>-activity">Proposed activity</label>
          <input type="search" id="<?= $id ?>-activity" data-zlv-activity placeholder="Search activities" autocomplete="off">
          <div data-zlv-activity-options></div>
          <div data-zlv-business><p>Choose an activity to check the rule for this location.</p></div>
        </section>
      </div>
    </section>
    <?php
}
