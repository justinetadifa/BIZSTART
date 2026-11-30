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

function referenceMarkup(row, attach, historical = false) {
  const name = row.kind === 'bir' ? 'BIR valuation reference' : 'City Assessor Schedule of Market Values';
  const locator = [row.worksheet, row.row ? `Row ${row.row}` : ''].filter(Boolean).join(' / ');
  const id = /^\d+$/.test(String(row.id)) ? Number(row.id) : 0;
  const sourceUnit = row.sourceUnit && row.sourceUnit !== row.unit ? row.sourceUnit : '';
  const coverage = parts([row.barangay, row.street || row.effectiveStreet, row.vicinity || row.effectiveVicinity]);
  const classCode = row.classCode || row.originalClassCode;
  return `<article class="zlv-reference">
    <span class="zlv-reference-type">${name}</span>
    <strong>${escape(rate(row.rate, row.unit === 'other' ? row.sourceUnit : row.unit))}</strong>
    ${coverage ? `<p>${coverage}</p>` : ''}
    ${classCode ? `<p>Valuation class ${escape(classCode)}</p>` : ''}
    ${row.frontage ? `<p>Frontage ${escape(row.frontage)}</p>` : ''}
    ${row.reviewNote ? `<p>${escape(row.reviewNote)}</p>` : ''}
    ${sourceUnit ? `<p>Source rate ${escape(rate(row.sourceRate, sourceUnit))}</p>` : ''}
    ${historical ? `<p class="zlv-reference-state">Broker-submitted reference for city review${row.source?.current === false ? ' · Historical schedule' : ''}</p>`
      : `<p class="zlv-reference-state">${row.match === 'exact' ? 'Matches supplied valuation details' : 'Possible reference row'}</p>`}
    ${sourceLine(row.source, locator)}
    ${attach && id ? `<button type="button" class="zlv-button zlv-button-secondary" data-zlv-attach="${id}">Attach for city review</button>` : ''}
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
    ${zoning?.status !== 'verified' || issues ? `<p class="zlv-reference-state">Needs verification</p><p>${link(zoning?.verificationUrl, 'Request zoning verification from CPDO')}</p>` : ''}`;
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
  const references = (valuation?.references || []).map(row => referenceMarkup(row, attach)).join('');
  const asking = Object.entries(listing?.askingPrices || {}).map(([label, value]) =>
    `<div><span>${label === 'Lease price' ? 'Asking rent' : 'Asking price'}</span><strong>${escape(String(value).replace(/^PHP /, '₱'))}</strong></div>`).join('');
  const attached = listing?.attachedReference;
  const attachedRate = displayUnit === 'ha' ? attached?.ratePerHectare : attached?.ratePerSqm;
  const attachedMarkup = attached ? referenceMarkup(attachedRate == null ? attached : { ...attached, rate: attachedRate, unit: displayUnit }, false, true) : '';
  const empty = valuation?.sources?.length ? 'No published reference rows match. Refine the address to look up more specific coverage.' : 'No effective published land value schedule is available.';
  return `<div class="zlv-valuation${asking ? ' zlv-with-asking' : ''}">
    <div>${status === 'needs_verification' ? '<p class="zlv-reference-state">Exact rate needs verification</p>' : ''}
    ${references || `<p>${empty}</p>${(valuation?.sources || []).map(source => sourceLine(source)).join('')}`}
    ${valuation?.truncated ? '<p>Refine the address to see more specific rows.</p>' : ''}
    ${attachedMarkup}</div>
    ${asking ? `<aside class="zlv-asking" aria-label="Listing asking prices">${asking}</aside>` : ''}</div>`;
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

export function setupZoningLandValues(panel, { broker = false, close, onAttach, onLocation, onMap, localProperties = () => [] } = {}) {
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
    criteria = selected.barangay ? { barangay: selected.barangay } : {};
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
        const legend = child('legend');
        if (legend) {
          legend.innerHTML = (result.map?.legend || []).filter(item => item.key !== 'unverified').map(item => `<span><i style="--zlv-swatch:${layerColor(item.color) || '#71717a'}"></i> ${escape(item.label)}</span>`).join('')
            + '<span><i class="zlv-unknown-swatch"></i> Unavailable or unverified coverage</span>';
        }
        onMap?.(result.map);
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

export function setupExplorerLandValues(map, localProperties) {
  const panel = document.getElementById('explorerLandValues');
  const toggle = document.getElementById('cityZoningLandValues');
  if (!panel || !toggle) return null;
  const stage = panel.closest('.city-map-stage');
  const pane = map.createPane('zoning-coverage');
  pane.classList.add('zlv-map-coverage');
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

  const close = () => {
    view.hide();
    pane.hidden = true;
    if (layer) map.removeLayer(layer);
    if (point) map.removeLayer(point);
    stage.classList.remove('zlv-is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus({ preventScroll: true });
  };
  const view = setupZoningLandValues(panel, {
    close, onMap: displayMap, localProperties,
    onLocation(location, move) {
      if (point) { map.removeLayer(point); point = null; }
      const side = matchMedia('(max-width: 760px)').matches ? 0 : panel.offsetWidth;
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
    stage.classList.add('zlv-is-open');
    toggle.setAttribute('aria-expanded', 'true');
    pane.hidden = false;
    scheduleHatch();
    if (matchMedia('(max-width: 760px)').matches) stage.scrollIntoView({ block: 'start' });
    return view.open(target, focus);
  }

  toggle.addEventListener('click', () => view.isOpen() ? close() : open());
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  map.on('move zoom resize', scheduleHatch);
  map.on('click', ({ latlng }) => {
    if (view.isOpen()) view.select({ lat: latlng.lat, lng: latlng.lng, label: `${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)} · Selected map point` });
  });
  return { open, isOpen: view.isOpen };
}
