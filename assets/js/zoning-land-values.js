import { api } from './api.js';

const { apiBase = 'api', csrfToken = '' } = window.SFC_APP_CONFIG || {};
const endpoint = `${apiBase}/zoning-land-values.php`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const number = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 8 });
const units = { m2: 'm²', ha: 'ha', linear_m: 'linear m', lm: 'linear m' };
const colors = { commercial: '#e07823', industrial: '#2873cb', agricultural: '#27834d' };
const unitLabel = unit => units[unit] || unit || '';
const rate = (amount, unit) => amount != null && amount !== '' && Number.isFinite(Number(amount))
  ? `₱${number.format(Number(amount))}${unit ? ` / ${unitLabel(unit)}` : ''}` : 'Rate unavailable';
const parts = values => values.filter(Boolean).map(escape).join(' · ');
const layerColor = value => /^(?:#[\da-f]{6}|hsl\(\d{1,3} 55% 42%\))$/i.test(value || '') ? value : '';

function link(url, label) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return '';
  return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

function sourceLine(source, locator = '') {
  if (!source) return '';
  const document = parts([source.issuer, source.document, source.version !== source.document ? source.version : null]);
  const dates = parts([source.effectiveDate && `Effective ${source.effectiveDate}`, source.verifiedAt && `Verified ${String(source.verifiedAt).slice(0, 10)}`]);
  return `<div class="zlv-source">${document ? `<span>${document}</span>` : ''}${locator ? `<span>${escape(locator)}</span>` : ''}${dates ? `<span>${dates}</span>` : ''}${link(source.sourceUrl || source.url, 'View source')}</div>`;
}

function renderSourceBanner(overview) {
  const sources = overview?.valuationSources || [];
  if (!sources.length) {
    return '<span>Official BIR pricing reference unavailable.</span>';
  }
  const primary = sources.find(s => s.kind === 'bir') || sources[0];
  const rows = Number(primary.recordCount || 0).toLocaleString('en-PH');
  const brgys = Number(primary.barangayCount || 0);
  const meta = parts([
    primary.effectiveDate ? `Effective ${primary.effectiveDate}` : null,
    rows !== '0' ? `${rows} official rows${brgys ? ` · ${brgys} barangays` : ''}` : null,
  ]);
  const zoningNote = overview?.hasZoningMap === false
    ? '<small class="zlv-banner-note">Official zoning map overlay pending CPDO upload · BIR valuation search active</small>'
    : '';
  return `<div class="zlv-banner-top"><strong>${escape(primary.document || 'BIR Zonal Values')}</strong>${link(primary.sourceUrl, 'View source')}</div>
    ${meta ? `<span class="zlv-banner-meta">${meta}</span>` : ''}${zoningNote}`;
}

function referenceMarkup(row, attach, historical = false) {
  const name = row.kind === 'bir' ? 'Official BIR zonal value' : 'City Assessor Schedule of Market Values';
  const locator = [row.worksheet ? String(row.worksheet).trim() : '', row.row ? `Row ${row.row}` : ''].filter(Boolean).join(' · ');
  const id = /^\d+$/.test(String(row.id)) ? Number(row.id) : 0;
  const sourceUnit = row.sourceUnit && row.sourceUnit !== row.unit ? row.sourceUnit : '';
  const street = row.effectiveStreet || row.street || '';
  const vicinity = row.effectiveVicinity || row.vicinity || '';
  const coverage = parts([row.barangay, street, vicinity]);
  const classCode = row.classCode || row.originalClassCode;
  const classDesc = row.classLabel ? `${classCode} (${row.classLabel})` : classCode;
  return `<article class="zlv-reference">
    <div class="zlv-reference-top">
      <span class="zlv-reference-type">${name}</span>
      ${classCode ? `<span class="zlv-class-chip">${escape(classDesc)}</span>` : ''}
    </div>
    <strong>${escape(rate(row.rate, row.unit === 'other' ? row.sourceUnit : row.unit))}</strong>
    ${coverage ? `<p class="zlv-coverage">${coverage}</p>` : ''}
    ${row.frontage ? `<p>Frontage: ${escape(row.frontage)}</p>` : ''}
    ${row.reviewNote ? `<p class="zlv-review-note">${escape(row.reviewNote)}</p>` : ''}
    ${sourceUnit ? `<p>Original BIR rate: ${escape(rate(row.sourceRate, sourceUnit))}</p>` : ''}
    ${historical ? `<p class="zlv-reference-state">Broker-submitted reference for city review${row.source?.current === false ? ' · Historical schedule' : ''}</p>`
      : `<p class="zlv-reference-state">${row.match === 'exact' ? 'Matches supplied valuation details' : 'Candidate rate — confirm parcel coverage &amp; class'}</p>`}
    ${sourceLine(row.source, locator)}
    ${attach && id ? `<button type="button" class="zlv-button zlv-button-secondary" data-zlv-attach="${id}">Use as BIR reference</button>` : ''}
  </article>`;
}

function renderZoning(zoning) {
  const districts = (zoning?.districts || []).map(district => `<article class="zlv-district">
    <strong>${parts([district.code, district.name])}</strong>
    ${district.ordinance || district.provision ? `<p>${parts([district.ordinance, district.provision])}</p>` : ''}
    ${sourceLine(district.source)}
  </article>`).join('');
  const overlays = (zoning?.overlays || []).map(overlay => `<article class="zlv-district"><strong>Overlay · ${parts([overlay.code, overlay.name])}</strong><p>${parts([overlay.ordinance, overlay.provision])}</p>${sourceLine(overlay.source)}</article>`).join('');
  const issues = (zoning?.issues || []).map(issue => `<li>${escape(issue)}</li>`).join('');
  return `${districts}${overlays}${issues ? `<ul class="zlv-issues">${issues}</ul>` : ''}
    ${zoning?.status !== 'verified' || issues ? `<p class="zlv-reference-state">Official zoning verification required</p><p>${link(zoning?.verificationUrl, 'Request zoning verification from CPDO')}</p>` : ''}`;
}

function renderBusiness(result, activity) {
  if (!activity) return '<p>Choose an activity to check the rule for this location.</p>';
  const statuses = { permitted: 'Permitted by rule', conditional: 'Conditional', prohibited: 'Prohibited', needs_verification: 'Needs verification' };
  const status = result?.status || 'needs_verification';
  const conditions = Array.isArray(result?.conditions) ? result.conditions : result?.conditions ? [result.conditions] : [];
  const related = (result?.relatedProvisions || []).map(rule => `<div class="zlv-district">
    <p>${parts([rule.districtCode, rule.ordinance, rule.provision])}</p>
    ${rule.conditions?.length ? `<ul class="zlv-issues">${rule.conditions.map(condition => `<li>${escape(condition)}</li>`).join('')}</ul>` : ''}
    ${sourceLine(rule.source)}</div>`).join('');
  return `<p><span class="zlv-use-status" data-status="${escape(status)}">${statuses[status] || 'Needs verification'}</span></p>
    ${result?.ordinance || result?.provision ? `<p>${parts([result.ordinance, result.provision])}</p>` : ''}
    ${conditions.length ? `<ul class="zlv-issues">${conditions.map(condition => `<li>${escape(condition)}</li>`).join('')}</ul>` : ''}
    ${sourceLine(result?.source)}${related}`;
}

function renderValuation(valuation, listing, attach, displayUnit) {
  const status = valuation?.status;
  const refs = valuation?.references || [];
  const totalMatches = Number(valuation?.totalMatches ?? refs.length);
  const references = refs.map(row => referenceMarkup(row, attach)).join('');
  const asking = Object.entries(listing?.askingPrices || {}).map(([label, value]) =>
    `<div><span>${label === 'Lease price' ? 'Listing asking rent' : 'Listing asking price'}</span><strong>${escape(String(value).replace(/^PHP /, '₱'))}</strong></div>`).join('');
  const attached = listing?.attachedReference;
  const attachedRate = displayUnit === 'ha' ? attached?.ratePerHectare : attached?.ratePerSqm;
  const attachedMarkup = attached ? referenceMarkup(attachedRate == null ? attached : { ...attached, rate: attachedRate, unit: displayUnit }, false, true) : '';
  const empty = valuation?.sources?.length ? 'No BIR DO 045-2019 rows matched that query. Try a barangay name (e.g. Barangay I, Catbangen, Sevilla) or street name (e.g. Quezon Avenue, Rizal Ave).' : 'No effective published land value schedule is available.';
  const confirmations = Array.isArray(valuation?.confirmations) ? valuation.confirmations : [];
  const confirmHtml = (status === 'needs_verification' && refs.length > 0)
    ? `<div class="zlv-confirm-box" role="note">
        <strong>${refs.length === 1 ? 'Confirm applicability before relying on this rate' : `${totalMatches} official BIR candidate rates could apply`}</strong>
        ${confirmations.length ? `<p>Confirm these parcel details against the title, tax declaration, or BIR DO 045-2019 schedule:</p><ul>${confirmations.map(item => `<li>${escape(item)}</li>`).join('')}</ul>` : '<p>Confirm exact barangay, street segment, frontage, and BIR classification.</p>'}
      </div>`
    : '';
  return `<div class="zlv-valuation${asking ? ' zlv-with-asking' : ''}">
    <div>
      ${confirmHtml}
      ${references || `<p>${empty}</p>${(valuation?.sources || []).map(source => sourceLine(source)).join('')}`}
      ${valuation?.truncated ? `<p class="zlv-truncated">Showing the first ${refs.length} of ${totalMatches} matching rows. Refine by barangay, street, or BIR class to narrow results.</p>` : ''}
      ${attachedMarkup}
    </div>
    ${asking ? `<aside class="zlv-asking" aria-label="Listing asking prices (separate from BIR zonal values)">${asking}<small class="zlv-asking-note">Seller/broker asking price — kept separate from official BIR zonal values.</small></aside>` : ''}</div>`;
}

const viewData = new Map();
async function getJson(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The zoning and land value service is unavailable.');
  return result;
}

function getViewData(view) {
  if (!viewData.has(view)) viewData.set(view, getJson(`${endpoint}?view=${view}`).catch(error => {
    viewData.delete(view);
    throw error;
  }));
  return viewData.get(view);
}

export function setupZoningLandValues(panel, { broker = false, close, onAttach, onLocation, onMap, onOverview, localProperties = () => [] } = {}) {
  const child = name => panel.querySelector(`[data-zlv-${name}]`);
  const search = child('search');
  const activityInput = child('activity');
  const options = child('activity-options');
  const searchResults = child('search-results');
  const fields = ['barangay', 'street', 'vicinity', 'frontage', 'classCode'];
  let selected = {};
  let criteria = {};
  let activity = null;
  let activities = [];
  let locations = [];
  let references = [];
  let activeRequest;
  let searchRevision = 0;
  let moveToListing = false;
  let visible = false;

  function message(text) {
    const element = child('message');
    element.textContent = text;
    element.hidden = !text;
  }

  async function lookup() {
    activeRequest?.abort();
    const request = new AbortController();
    activeRequest = request;
    const { propertyId, lat, lng, geometry } = selected;
    const payload = { ...criteria, unit: child('unit').value };
    if (propertyId) payload.propertyId = propertyId;
    else if (lat != null && lng != null) Object.assign(payload, { lat, lng });
    if (activity) payload.activity = activity.code;
    if (geometry && !propertyId) payload.geometry = geometry;
    const post = Boolean(payload.geometry);
    const url = post ? endpoint : `${endpoint}?${new URLSearchParams(payload)}`;
    const options = post ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(payload) } : {};
    references = [];
    child('rates').querySelectorAll('[data-zlv-attach]').forEach(button => { button.disabled = true; });
    message('Checking published sources…');
    try {
      const result = await getJson(url, { ...options, signal: request.signal });
      if (request !== activeRequest || !visible) return;
      const point = result.listing || selected;
      child('selection').textContent = result.listing
        ? [point.name, point.barangay, point.geometry ? 'Listing boundary' : point.lat != null ? 'Listing pin' : 'Location recorded by address'].filter(Boolean).join(' · ')
        : selected.label || (criteria.q ? `Search results for ${criteria.q}` : 'Valuation address search');
      if (result.listing && search.elements.barangay.value === '') search.elements.barangay.value = result.listing.barangay || '';
      child('zoning').innerHTML = renderZoning(result.zoning);
      child('business').innerHTML = renderBusiness(result.zoning?.businessUse, activity);
      child('rates').innerHTML = renderValuation(result.valuation, result.listing, broker, payload.unit);
      references = result.valuation?.references || [];
      if (result.listing && moveToListing) {
        moveToListing = false;
        onLocation?.(point, true);
      }
      message('');
    } catch (error) {
      if (request !== activeRequest || error.name === 'AbortError') return;
      references = [];
      child('zoning').innerHTML = '<p>Could not check zoning coverage.</p>';
      child('business').innerHTML = renderBusiness(null, activity);
      child('rates').innerHTML = '<p>Could not check published references.</p>';
      message(error.message);
    }
  }

  function select(target, move = false) {
    selected = target || {};
    moveToListing = Boolean(selected.propertyId);
    criteria = {};
    if (selected.barangay) criteria.barangay = selected.barangay;
    if (selected.street) criteria.street = selected.street;
    if (selected.classCode) criteria.classCode = selected.classCode;
    fields.forEach(key => { search.elements[key].value = criteria[key] || ''; });
    search.elements.q.value = '';
    searchResults.replaceChildren();
    searchRevision++;
    if (selected.label) child('selection').textContent = selected.label;
    onLocation?.(selected, move);
    lookup();
  }

  async function open(target, focus = true) {
    if (!visible) {
      panel.hidden = false;
      visible = true;
      if (focus) panel.querySelector('h2')?.focus({ preventScroll: true });
      getViewData(broker ? 'activities' : 'map').then(result => {
        if (!visible) return;
        activities = result.activities || [];
        const banner = child('source-banner');
        if (banner) {
          banner.innerHTML = renderSourceBanner(result.overview);
        }
        const legend = child('legend');
        if (legend) {
          const districtItems = (result.map?.legend || []).filter(item => item.key !== 'unverified');
          legend.innerHTML = districtItems.length
            ? districtItems.map(item => `<span><i style="--zlv-swatch:${layerColor(item.color) || '#71717a'}"></i> ${escape(item.label)}</span>`).join('')
              + '<span><i class="zlv-unknown-swatch"></i> Uncovered area</span>'
            : '<span><i class="zlv-unknown-swatch"></i> Official CPDO zoning map not yet added (BIR valuation search active)</span>';
        }
        onMap?.(result.map);
        onOverview?.(result.overview);
        showActivityOptions();
      }).catch(() => {
        if (visible) {
          onMap?.(null);
          options.textContent = 'Activity search is temporarily unavailable.';
        }
      });
    }
    if (target) select(target, Boolean(target.propertyId));
  }

  function hide() {
    visible = false;
    activeRequest?.abort();
    searchRevision++;
    panel.hidden = true;
    activity = null;
    activityInput.value = '';
    options.replaceChildren();
    child('business').innerHTML = renderBusiness(null, null);
  }

  function showActivityOptions() {
    const query = activityInput.value.trim().toLowerCase();
    if (!query || activity) return;
    const matches = activities.filter(item => `${item.label} ${item.category || ''} ${item.code}`.toLowerCase().includes(query)).slice(0, 8);
    options.innerHTML = matches.length
      ? `<ul class="zlv-options">${matches.map(item => `<li><button type="button" data-zlv-use="${escape(item.code)}">${escape(item.label)}</button></li>`).join('')}</ul>`
      : '<p>No matching activities. Try a different activity name.</p>';
  }

  child('close').addEventListener('click', close);
  child('unit').addEventListener('change', lookup);
  activityInput.addEventListener('input', () => {
    if (activity) {
      activity = null;
      child('business').innerHTML = renderBusiness(null, null);
    }
    options.replaceChildren();
    showActivityOptions();
  });
  options.addEventListener('click', event => {
    const button = event.target.closest('[data-zlv-use]');
    if (!button) return;
    activity = activities.find(item => item.code === button.dataset.zlvUse) || null;
    if (!activity) return;
    activityInput.value = activity.label;
    activityInput.focus({ preventScroll: true });
    options.replaceChildren();
    lookup();
  });
  child('rates').addEventListener('click', event => {
    const id = Number(event.target.closest('[data-zlv-attach]')?.dataset.zlvAttach);
    const row = references.find(item => Number(item.id) === id);
    if (row) onAttach?.(row);
  });

  search.addEventListener('submit', async event => {
    event.preventDefault();
    const revision = ++searchRevision;
    searchResults.replaceChildren();
    const query = search.elements.q.value.trim();
    if (event.submitter?.name === 'applyAddress') {
      criteria = Object.fromEntries(fields.map(key => [key, search.elements[key].value.trim()]).filter(([, value]) => value));
      lookup();
      return;
    }
    if (!query) return;
    if (!broker && !selected.propertyId) {
      selected = {};
      onLocation?.(selected);
      fields.forEach(key => { search.elements[key].value = ''; });
    }
    criteria = { q: query };
    lookup();
    if (broker) return;
    const local = localProperties().filter(property => `${property.name} ${property.subname || ''}`.toLowerCase().includes(query.toLowerCase())).slice(0, 6)
      .map(property => ({ kind: 'property', propertyId: property.id, label: property.name, subtitle: property.barangay }));
    try {
      const response = await api.locationSearch(query);
      if (revision !== searchRevision) return;
      const other = (response.search?.results || []).filter(item => !item.propertyId || !local.some(property => property.propertyId === item.propertyId));
      locations = [...local, ...other].slice(0, 8);
    } catch {
      if (revision !== searchRevision) return;
      locations = local;
    }
    searchResults.innerHTML = locations.length ? `<ul class="zlv-options">${locations.map((item, index) => `<li><button type="button" data-zlv-location="${index}"><strong>${escape(item.label)}</strong>${item.subtitle ? `<small>${escape(item.subtitle)}</small>` : ''}</button></li>`).join('')}</ul>` : '';
  });

  searchResults.addEventListener('click', event => {
    const button = event.target.closest('[data-zlv-location]');
    const location = button && locations[Number(button.dataset.zlvLocation)];
    if (!location) return;
    if (location.propertyId) {
      select({ propertyId: location.propertyId, label: location.label }, true);
      return;
    }
    // A geocoded address or barangay center is navigation context only.
    const barangay = location.barangay;
    select({ barangay, label: `${location.label} · Choose the site on the map` });
    if (!barangay) {
      criteria = { q: location.label };
      lookup();
    }
    onLocation?.({ ...location, approximate: true }, true);
  });

  return { open, hide, select, isOpen: () => visible };
}

const ZONE_META = {
  commercial:    { label: 'Commercial',    short: 'CR', color: '#f97316', fill: '#fb923c', soft: '#fff7ed', text: '#c2410c', birCode: 'CR' },
  industrial:    { label: 'Industrial',    short: 'I',  color: '#2563eb', fill: '#3b82f6', soft: '#eff6ff', text: '#1d4ed8', birCode: 'I' },
  residential:   { label: 'Residential',   short: 'RR', color: '#7c3aed', fill: '#8b5cf6', soft: '#f5f3ff', text: '#6d28d9', birCode: 'RR' },
  agricultural:  { label: 'Agricultural',  short: 'A',  color: '#16a34a', fill: '#22c55e', soft: '#f0fdf4', text: '#15803d', birCode: '' },
  institutional: { label: 'Institutional', short: 'X',  color: '#0d9488', fill: '#14b8a6', soft: '#f0fdfa', text: '#0f766e', birCode: 'X' },
};
const DEFAULT_CALLOUT_HUBS = new Set(['barangay ii', 'sevilla', 'poro', 'lingsat', 'pias', 'bungro']);
const fmtPeso = (val) => `₱${new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 }).format(Number(val || 0))}`;

export function setupExplorerLandValues(map, localProperties) {
  const panel = document.getElementById('explorerLandValues');
  const toggle = document.getElementById('cityZoningLandValues');
  if (!panel || !toggle) return null;
  const stage = panel.closest('.city-map-stage') || document.querySelector('.city-map-stage');
  const isDockedInspector = Boolean(panel.closest('.rx-inspector-shell'));
  const pane = map.createPane('zoning-coverage');
  pane.classList.add('zlv-map-coverage');
  const indicatorPane = map.createPane('zoning-indicators');
  indicatorPane.style.zIndex = '340';
  const calloutPane = map.createPane('zoning-callouts');
  calloutPane.style.zIndex = '460';

  const hatch = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  hatch.classList.add('zlv-map-hatch');
  hatch.setAttribute('aria-hidden', 'true');
  hatch.innerHTML = '<defs><pattern id="zlv-hatching" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="#68717d" stroke-width="2" opacity=".35"/></pattern><mask id="zlv-uncovered" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="white"/><g fill="black" fill-rule="evenodd"></g></mask></defs><rect width="100%" height="100%" fill="url(#zlv-hatching)" mask="url(#zlv-uncovered)"/>';
  pane.append(hatch);
  pane.hidden = true;

  let layer;
  let point;
  let features = [];
  let animation;
  let hatchZoom;
  const cutouts = hatch.querySelector('g');

  // Interactive San Fernando 59-barangay Zone Indicator Atlas State
  const zoneHaloGroup = L.layerGroup().addTo(map);
  const zoneCalloutGroup = L.layerGroup().addTo(map);
  let atlasData = null;
  let activeZone = 'all';
  let selectedBarangayKey = null;
  let showZoneIndicators = true;
  let initialInspectorSeeded = false;

  function zoneRateFor(barangay, zone) {
    if (zone !== 'all' && barangay.classes?.[zone]) {
      return barangay.classes[zone].maxRate;
    }
    return barangay.maxRate;
  }

  function zoneClassFor(barangay, zone) {
    return zone === 'all' ? (barangay.dominantClass || 'agricultural') : zone;
  }

  function filteredBarangays(zone = activeZone) {
    const all = atlasData?.barangays || [];
    const list = zone === 'all'
      ? all.slice()
      : all.filter(b => Number(b.classes?.[zone]?.count || 0) > 0);
    list.sort((a, b) => zoneRateFor(b, zone) - zoneRateFor(a, zone) || a.name.localeCompare(b.name));
    return list;
  }

  function selectBarangayFromAtlas(barangay, fly = true) {
    if (!barangay) return;
    selectedBarangayKey = barangay.key;
    const zKey = zoneClassFor(barangay, activeZone);
    const zMeta = ZONE_META[zKey] || ZONE_META.commercial;
    renderZoneOverlays(false);
    renderHatchedBarChart();
    renderTopCorridors();

    const target = {
      barangay: barangay.name,
      classCode: activeZone !== 'all' && zMeta.birCode ? zMeta.birCode : '',
      lat: barangay.lat,
      lng: barangay.lng,
      approximate: true,
      label: `${barangay.name} (${barangay.district}) · Official BIR ${activeZone === 'all' ? 'DO 045-2019' : zMeta.label} rates`,
    };
    if (!view.isOpen()) {
      open(target, false);
    } else {
      view.select(target, false);
    }
    if (fly && barangay.lat != null && barangay.lng != null) {
      map.flyTo([barangay.lat, barangay.lng], 14, {
        animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        duration: 0.55,
      });
    }
  }

  function renderAtlasKpis(atlas) {
    const summary = atlas?.summary;
    if (!summary) return;
    const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setText('rxKpiTotalRows', Number(summary.totalRows || 0).toLocaleString('en-PH'));
    setText('rxKpiBarangays', `${summary.barangayCount || 59} Barangays`);
    const comm = summary.classTotals?.commercial;
    const ind = summary.classTotals?.industrial;
    if (comm) {
      set('rxKpiCommercialPeak', `${fmtPeso(comm.maxRate)}<small>/m²</small>`);
      setText('rxKpiCommercialCount', `${comm.count} CR/CC rows`);
    }
    if (ind) {
      set('rxKpiIndustrialPeak', `${fmtPeso(ind.maxRate)}<small>/m²</small>`);
      setText('rxKpiIndustrialCount', `${ind.barangays} brgys · ${ind.count} I rows`);
    }
    const srcLink = document.getElementById('rxOfficialSourceLink');
    if (srcLink && summary.sourceUrl) srcLink.href = summary.sourceUrl;
  }

  function renderZoneOverlays(fitFiltered = false) {
    zoneHaloGroup.clearLayers();
    zoneCalloutGroup.clearLayers();
    if (!showZoneIndicators || !atlasData?.barangays?.length) return;

    const list = filteredBarangays(activeZone);
    const maxPeak = Math.max(1, ...list.map(b => zoneRateFor(b, activeZone)));
    const latLngs = [];

    // Choose crisp non-overlapping obsidian callout anchors so the map feels editorial, never cluttered.
    const calloutKeys = new Set();
    if (activeZone === 'all') {
      list.forEach(b => { if (DEFAULT_CALLOUT_HUBS.has(b.key)) calloutKeys.add(b.key); });
    } else {
      list.slice(0, activeZone === 'industrial' ? 4 : 5).forEach(b => calloutKeys.add(b.key));
    }
    if (selectedBarangayKey) calloutKeys.add(selectedBarangayKey);

    list.forEach(barangay => {
      if (barangay.lat == null || barangay.lng == null) return;
      const zKey = zoneClassFor(barangay, activeZone);
      const meta = ZONE_META[zKey] || ZONE_META.agricultural;
      const rateVal = zoneRateFor(barangay, activeZone);
      const ratio = Math.sqrt(Math.max(0.08, rateVal / maxPeak));
      const isSelected = barangay.key === selectedBarangayKey;
      const radius = Math.round((isSelected ? 420 : 210) + ratio * 230);
      latLngs.push([barangay.lat, barangay.lng]);

      const classList = Object.entries(barangay.classes || {})
        .map(([k, info]) => `${ZONE_META[k]?.label || k} (${info.count})`)
        .join(' · ');

      const halo = L.circle([barangay.lat, barangay.lng], {
        pane: 'zoning-indicators',
        radius,
        color: meta.color,
        weight: isSelected ? 2.5 : (zKey === 'industrial' ? 1.9 : 1.25),
        opacity: isSelected ? 0.96 : 0.72,
        fillColor: meta.fill,
        fillOpacity: isSelected ? 0.36 : (activeZone === 'all' ? (zKey === 'industrial' ? 0.28 : 0.21) : 0.30),
        dashArray: zKey === 'industrial' ? '5 4' : null,
      });

      const dot = L.circleMarker([barangay.lat, barangay.lng], {
        pane: 'zoning-indicators',
        radius: isSelected ? 7.5 : 5,
        color: '#ffffff',
        weight: 2,
        fillColor: meta.color,
        fillOpacity: 1,
      });

      const tipHtml = `<div class="rx-map-tip">
        <div class="rx-map-tip-head"><span class="rx-tip-dot" style="background:${meta.color}"></span><strong>${escape(barangay.name)}</strong></div>
        <small>${escape(barangay.district)}</small>
        <div class="rx-map-tip-rate">${activeZone === 'all' ? `Range ${fmtPeso(barangay.minRate)} – ${fmtPeso(barangay.maxRate)}/m²` : `${escape(meta.label)} peak ${fmtPeso(rateVal)}/m²`}</div>
        <div class="rx-map-tip-classes">${escape(classList)}</div>
        <em>Click to load official BIR DO 045-2019 rows</em>
      </div>`;

      if (isSelected) {
        zoneHaloGroup.addLayer(L.circle([barangay.lat, barangay.lng], {
          pane: 'zoning-indicators',
          interactive: false,
          radius: radius + 160,
          color: meta.color,
          weight: 1.6,
          opacity: 0.55,
          fill: false,
          dashArray: '4 5',
        }));
      }

      halo.bindTooltip(tipHtml, { sticky: true, direction: 'top', className: 'rx-leaflet-tooltip', offset: [0, -8] });
      dot.bindTooltip(tipHtml, { direction: 'top', className: 'rx-leaflet-tooltip', offset: [0, -8] });
      halo.on('click', (e) => { L.DomEvent.stopPropagation(e); selectBarangayFromAtlas(barangay, false); });
      dot.on('click', (e) => { L.DomEvent.stopPropagation(e); selectBarangayFromAtlas(barangay, false); });
      zoneHaloGroup.addLayer(halo);
      zoneHaloGroup.addLayer(dot);

      if (calloutKeys.has(barangay.key)) {
        const shortName = barangay.name.replace(/^Barangay\s+/i, 'Brgy ');
        const calloutIcon = L.divIcon({
          className: 'rx-callout-wrapper',
          iconSize: null,
          iconAnchor: [70, 44],
          html: `<button type="button" class="rx-map-callout ${isSelected ? 'is-selected' : ''}" data-zone="${zKey}">
            <span class="rx-callout-dot" style="background:${meta.color}"></span>
            <span class="rx-callout-text">
              <small>${escape(shortName)} · ${escape(meta.label)}</small>
              <strong>${escape(fmtPeso(rateVal))}/m²</strong>
            </span>
          </button>`,
        });
        const calloutMarker = L.marker([barangay.lat, barangay.lng], {
          pane: 'zoning-callouts',
          icon: calloutIcon,
          zIndexOffset: isSelected ? 600 : 120,
        });
        calloutMarker.on('click', (e) => { L.DomEvent.stopPropagation(e); selectBarangayFromAtlas(barangay, false); });
        zoneCalloutGroup.addLayer(calloutMarker);
      }
    });

    if (fitFiltered && latLngs.length) {
      const bounds = L.latLngBounds(latLngs);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [52, 52], maxZoom: activeZone === 'industrial' ? 14 : 13, animate: true });
      }
    }
  }

  function renderHatchedBarChart() {
    const host = document.getElementById('rxHatchedBarChart');
    if (!host || !atlasData?.barangays?.length) return;
    const list = filteredBarangays(activeZone).slice(0, 12);
    if (!list.length) {
      host.innerHTML = '<p class="rx-chart-loading">No official BIR rows for this zone filter.</p>';
      return;
    }
    const activeItem = list.find(b => b.key === selectedBarangayKey) || list[0];
    const maxVal = Math.max(1, ...list.map(b => zoneRateFor(b, activeZone)));
    const zKey = zoneClassFor(activeItem, activeZone);
    const zMeta = ZONE_META[zKey] || ZONE_META.commercial;
    const peakEl = document.getElementById('rxChartPeakRate');
    const badgeEl = document.getElementById('rxChartBadge');
    if (peakEl) peakEl.innerHTML = `${fmtPeso(zoneRateFor(activeItem, activeZone))}<small>/m²</small>`;
    if (badgeEl) badgeEl.textContent = `${activeZone === 'all' ? 'DO 045-2019' : zMeta.label} · ${activeItem.name}`;

    host.style.setProperty('--rx-bar-accent', zMeta.color);
    host.style.setProperty('--rx-bar-accent-soft', zMeta.fill);

    host.innerHTML = `<div class="rx-bars-stage">${list.map((b, idx) => {
      const val = zoneRateFor(b, activeZone);
      const pct = Math.max(12, Math.round((val / maxVal) * 100));
      const isFocus = b.key === activeItem.key;
      const barZone = zoneClassFor(b, activeZone);
      const barMeta = ZONE_META[barZone] || ZONE_META.commercial;
      const shortLabel = b.name.replace(/^Barangay\s+/i, 'Brgy ').slice(0, 11);
      const rowCount = activeZone === 'all' ? b.rowCount : (b.classes?.[activeZone]?.count || b.rowCount);
      return `<button type="button" class="rx-bar-col ${isFocus ? 'is-active' : ''}" data-rx-bar="${escape(b.key)}" style="--bar-color:${barMeta.color}" title="${escape(b.name)}: ${escape(fmtPeso(val))}/m² (${rowCount} BIR rows)">
        ${isFocus ? `<span class="rx-bar-tooltip">
          <strong>${escape(b.name)}</strong>
          <span><i style="background:${barMeta.color}"></i>${escape(fmtPeso(val))}/m²</span>
          <small>${rowCount} BIR ${rowCount === 1 ? 'row' : 'rows'} · ${escape(barMeta.label)}</small>
        </span>` : ''}
        <span class="rx-bar-track">
          <span class="rx-bar-fill" style="height:${pct}%"></span>
        </span>
        <span class="rx-bar-label">${escape(shortLabel)}</span>
      </button>`;
    }).join('')}</div>`;

    host.querySelectorAll('[data-rx-bar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = list.find(b => b.key === btn.dataset.rxBar);
        if (target) selectBarangayFromAtlas(target, true);
      });
    });
  }

  function renderTopCorridors() {
    const host = document.getElementById('rxCorridorsList');
    if (!host || !atlasData?.barangays?.length) return;
    const list = filteredBarangays(activeZone).slice(0, 6);
    const tagEl = document.getElementById('rxCorridorsFilterTag');
    const subEl = document.getElementById('rxCorridorsSub');
    const zoneLabel = activeZone === 'all' ? 'All Zones' : (ZONE_META[activeZone]?.label || activeZone);
    if (tagEl) tagEl.textContent = zoneLabel;
    if (subEl) subEl.textContent = activeZone === 'all'
      ? 'Highest peak official BIR DO 045-2019 rates across San Fernando'
      : `Top San Fernando barangays with official BIR ${zoneLabel} rows`;

    host.innerHTML = list.map(b => {
      const zKey = zoneClassFor(b, activeZone);
      const meta = ZONE_META[zKey] || ZONE_META.commercial;
      const val = zoneRateFor(b, activeZone);
      const rowCount = activeZone === 'all' ? b.rowCount : (b.classes?.[activeZone]?.count || b.rowCount);
      const isSelected = b.key === selectedBarangayKey;
      return `<button type="button" class="rx-corridor-row ${isSelected ? 'is-active' : ''}" data-rx-corridor="${escape(b.key)}">
        <span class="rx-corridor-badge" style="background:${meta.soft};color:${meta.text};border-color:${meta.color}33">${escape(meta.short)}</span>
        <span class="rx-corridor-info">
          <strong>${escape(b.name)}</strong>
          <small>${escape(b.district)} · ${rowCount} BIR ${rowCount === 1 ? 'row' : 'rows'}</small>
        </span>
        <span class="rx-corridor-rate">
          <strong>${escape(fmtPeso(val))}</strong>
          <small>/ m² peak</small>
        </span>
      </button>`;
    }).join('');

    host.querySelectorAll('[data-rx-corridor]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = list.find(b => b.key === btn.dataset.rxCorridor);
        if (target) selectBarangayFromAtlas(target, true);
      });
    });
  }

  function setZoneFilter(zone, fit = true) {
    activeZone = ZONE_META[zone] ? zone : 'all';
    document.querySelectorAll('#rxZoneFilters [data-rx-zone]').forEach(btn => {
      const active = btn.dataset.rxZone === activeZone;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const statusEl = document.getElementById('rxMapFilterStatus');
    const filtered = filteredBarangays(activeZone);
    if (statusEl) {
      if (activeZone === 'all') {
        statusEl.textContent = `Showing all ${filtered.length} San Fernando barangays · Official BIR DO 045-2019 land-classification indicators`;
      } else {
        const meta = ZONE_META[activeZone];
        const totalInZone = atlasData?.summary?.classTotals?.[activeZone]?.count || 0;
        statusEl.textContent = `Highlighting ${filtered.length} San Fernando barangays with ${meta.label} BIR rows (${totalInZone} official records)`;
      }
    }
    if (filtered.length && (!selectedBarangayKey || !filtered.some(b => b.key === selectedBarangayKey))) {
      selectedBarangayKey = filtered[0].key;
    }
    renderZoneOverlays(fit);
    renderHatchedBarChart();
    renderTopCorridors();
  }

  document.querySelectorAll('#rxZoneFilters [data-rx-zone]').forEach(btn => {
    btn.addEventListener('click', () => setZoneFilter(btn.dataset.rxZone, true));
  });
  document.querySelectorAll('[data-rx-zone-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      setZoneFilter(btn.dataset.rxZoneJump, true);
      document.querySelector('.rx-map-bento')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  document.getElementById('rxZoneIndicatorsToggle')?.addEventListener('change', (event) => {
    showZoneIndicators = event.target.checked;
    renderZoneOverlays(false);
  });

  function drawHatch() {
    if (pane.hidden) return;
    const size = map.getSize();
    hatch.setAttribute('width', size.x);
    hatch.setAttribute('height', size.y);
    L.DomUtil.setPosition(hatch, map.containerPointToLayerPoint([0, 0]));
    const origin = map.getPixelBounds().min;
    cutouts.setAttribute('transform', `translate(${-origin.x} ${-origin.y})`);
    const zoom = map.getZoom();
    if (zoom === hatchZoom) return;
    hatchZoom = zoom;
    const paths = features.filter(feature => !feature.properties?.isOverlay).flatMap(feature => {
      const { type, coordinates } = feature.geometry;
      const polygons = type === 'Polygon' ? [coordinates] : coordinates;
      return polygons.map(polygon => polygon.map(ring => 'M' + ring.map(([lng, lat]) => {
        const pixel = map.project([lat, lng], zoom).round();
        return `${pixel.x} ${pixel.y}`;
      }).join('L') + 'Z').join(''));
    });
    cutouts.innerHTML = paths.map(path => `<path d="${path}"/>`).join('');
  }

  function scheduleHatch() {
    cancelAnimationFrame(animation);
    animation = requestAnimationFrame(drawHatch);
  }

  function displayMap(data) {
    if (layer) map.removeLayer(layer);
    features = (data?.geojson?.features || []).filter(feature => ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type));
    hatchZoom = null;
    if (!features.length) {
      pane.hidden = true;
      return;
    }
    pane.hidden = false;
    const legend = new Map((data?.legend || []).map(item => [item.key, item.color]));
    layer = L.geoJSON({ type: 'FeatureCollection', features }, {
      interactive: false,
      style: feature => {
        const properties = feature.properties || {};
        const category = properties.category?.toLowerCase();
        const color = layerColor(properties.color || legend.get(properties.categoryKey)) || colors[category] || '#7159a8';
        const overlay = properties.overlay || properties.isOverlay;
        return { color, weight: overlay ? 2.2 : 1.6, fillColor: color, fillOpacity: overlay ? 0.12 : 0.37, dashArray: overlay ? '5 4' : null };
      },
    }).addTo(map);
    scheduleHatch();
  }

  function handleOverview(overview) {
    if (!overview?.atlas) return;
    atlasData = overview.atlas;
    renderAtlasKpis(atlasData);
    const urlParams = new URLSearchParams(window.location.search);
    const paramZone = String(urlParams.get('zone') || '').toLowerCase();
    const paramBarangay = String(urlParams.get('barangay') || '').trim().toLowerCase();
    if (!initialInspectorSeeded && ZONE_META[paramZone]) {
      activeZone = paramZone;
      document.querySelectorAll('#rxZoneFilters [data-rx-zone]').forEach(btn => {
        const active = btn.dataset.rxZone === activeZone;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    const matchedParamBrgy = paramBarangay
      ? atlasData.barangays?.find(b => b.key === paramBarangay || b.name.toLowerCase() === paramBarangay)
      : null;
    if (matchedParamBrgy && !initialInspectorSeeded) {
      selectedBarangayKey = matchedParamBrgy.key;
    } else if (!selectedBarangayKey && atlasData.barangays?.length) {
      const list = filteredBarangays(activeZone);
      selectedBarangayKey = (list[0] || atlasData.barangays[0]).key;
    }
    renderZoneOverlays(Boolean(paramZone && ZONE_META[paramZone]));
    renderHatchedBarChart();
    renderTopCorridors();
    // Auto-populate the docked right studio inspector on initial desktop load with the focused corridor so investors immediately see live official BIR rows.
    if (!initialInspectorSeeded && isDockedInspector && view.isOpen() && !urlParams.get('propertyId') && atlasData.barangays?.length) {
      initialInspectorSeeded = true;
      const targetBrgy = matchedParamBrgy || filteredBarangays(activeZone)[0] || atlasData.barangays[0];
      const zMeta = ZONE_META[activeZone];
      view.select({
        barangay: targetBrgy.name,
        classCode: activeZone !== 'all' && zMeta?.birCode ? zMeta.birCode : '',
        lat: targetBrgy.lat,
        lng: targetBrgy.lng,
        approximate: true,
        label: `${targetBrgy.name} (${targetBrgy.district}) · Official BIR ${activeZone === 'all' ? 'DO 045-2019' : zMeta.label} rates`,
      }, false);
      if (matchedParamBrgy && matchedParamBrgy.lat != null && matchedParamBrgy.lng != null) {
        map.flyTo([matchedParamBrgy.lat, matchedParamBrgy.lng], 14, { animate: false });
      }
    }
  }

  const close = () => {
    view.hide();
    pane.hidden = true;
    if (layer) map.removeLayer(layer);
    if (point) map.removeLayer(point);
    stage?.classList.remove('zlv-is-open');
    document.querySelector('.rx-map-bento')?.classList.add('is-inspector-collapsed');
    toggle.setAttribute('aria-expanded', 'false');
    setTimeout(() => map.invalidateSize(), 200);
    toggle.focus({ preventScroll: true });
  };
  const view = setupZoningLandValues(panel, {
    close, onMap: displayMap, onOverview: handleOverview, localProperties,
    onLocation(location, move) {
      if (point) { map.removeLayer(point); point = null; }
      const side = (isDockedInspector || matchMedia('(max-width: 760px)').matches) ? 0 : panel.offsetWidth;
      if (location.geometry && move) {
        const bounds = L.geoJSON(location.geometry).getBounds();
        if (bounds.isValid()) map.fitBounds(bounds, { maxZoom: 17, paddingTopLeft: [30, 40], paddingBottomRight: [side + 30, 40] });
      }
      if (location.lat == null || location.lng == null) return;
      const latLng = [location.lat, location.lng];
      if (!location.approximate) point = L.circleMarker(latLng, { interactive: false, radius: 6, color: '#fff', weight: 2, fillColor: '#172743', fillOpacity: 1 }).addTo(map);
      if (move && !location.geometry) {
        const zoom = location.approximate ? 15 : 17;
        map.setView(map.unproject(map.project(latLng, zoom).add([side / 2, 0]), zoom), zoom);
      }
    },
  });

  function open(target, focus = true) {
    stage?.classList.add('zlv-is-open');
    document.querySelector('.rx-map-bento')?.classList.remove('is-inspector-collapsed');
    toggle.setAttribute('aria-expanded', 'true');
    if (features.length) {
      pane.hidden = false;
      scheduleHatch();
    } else {
      pane.hidden = true;
    }
    if (matchMedia('(max-width: 760px)').matches) stage?.scrollIntoView({ block: 'start' });
    setTimeout(() => map.invalidateSize(), 180);
    return view.open(target, focus);
  }

  toggle.addEventListener('click', () => view.isOpen() ? close() : open());
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  map.on('move zoom resize', scheduleHatch);
  map.on('click', ({ latlng }) => {
    if (view.isOpen()) view.select({ lat: latlng.lat, lng: latlng.lng, label: `${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)} · Selected map point` });
  });
  // Always hydrate San Fernando's 59-barangay zone indicators, KPI cards, hatched bar chart, and corridors immediately (shares cached viewData promise with open()).
  getViewData('map').then(data => {
    if (data?.overview) handleOverview(data.overview);
  }).catch(() => {});
  return { open, isOpen: view.isOpen, setZoneFilter };
}
