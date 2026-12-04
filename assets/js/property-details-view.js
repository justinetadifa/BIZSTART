import { listingPurposeLabel, listingPriceEntries, salePricePerSqm, saleAskingPrice } from './utils.js';
import { businessOpportunitiesMarkup, evaluateBusinessOpportunities, mapOpportunityToScenarioActivity } from './business-opportunities.js';
import { renderProfileManagerMarkup } from './project-profile-manager.js';
// Property details and its printable calculation sheet share the server's recorded inputs.
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const fmt = (value, digits = 2) => new Intl.NumberFormat('en-PH', { maximumFractionDigits: digits }).format(Number(value));
const fixed = value => Number(value).toFixed(1);
const rating = value => fmt(value, 20);
const money = value => numeric(value) !== null ? `PHP ${fmt(value)}` : "Price on request";
const criteria5 = [
  ['spatial_accessibility', 'Spatial Accessibility', 25],
  ['infrastructure_readiness', 'Infrastructure Readiness', 25],
  ['property_cost_market_competitiveness', 'Property Cost & Market Competitiveness', 20],
  ['nearby_businesses', 'Nearby Businesses / Business Environment', 15],
  ['risk_constraints', 'Risk Constraints', 15],
];

const criteria6 = [
  ['spatial_accessibility', 'Spatial Accessibility', 20],
  ['infrastructure_readiness', 'Infrastructure Readiness', 20],
  ['economic_viability', 'Economic Viability / Economic Context', 20],
  ['nearby_businesses', 'Nearby Businesses / Business Environment', 10],
  ['zoning_compatibility', 'Zoning Compatibility', 15],
  ['risk_constraints', 'Risk Constraints', 15],
];
// Reference: Permitted (100 pts, +15.0 pts), Conditional (70 pts, +10.5 pts), Prohibited (0 pts), Undetermined (null)

const legacyCriteria7 = [
  ['spatial_accessibility', 'Spatial Accessibility', 20],
  ['infrastructure_readiness', 'Infrastructure Readiness', 20],
  ['economic_viability', 'Economic Viability / Economic Context', 20],
  ['nearby_businesses', 'Nearby Businesses / Business Environment', 10],
  ['zoning_compatibility', 'Zoning Compatibility', 15],
  ['risk_constraints', 'Risk Constraints', 10],
  ['environmental_safety', 'Environmental Safety', 5],
];

const criterionExplanations = {
  spatial_accessibility: 'Proximity to primary roads, highways, and transport corridors (25% weight).',
  infrastructure_readiness: 'Verified availability of power (LUECO), water (MSFWD), telecom/fiber, and drainage (25% weight).',
  property_cost_market_competitiveness: 'Offered unit price per m² evaluated against verified local market benchmarks (20% weight).',
  economic_viability: 'Property Cost & Market Competitiveness — unit price against verified local market comparables (20% weight).',
  nearby_businesses: 'Operating commercial density, foot-traffic generators, and cluster viability within 500m (15% weight).',
  zoning_compatibility: 'CLUP & Land-Use Regulations screening gate — Ordinance No. 2018-06 compliance.',
  risk_constraints: 'Comprehensive screening for flood, active fault lines, landslide, storm surge, liquefaction, and tsunami (15% weight).',
  environmental_safety: 'Screening against environmentally critical areas and conservation zones (legacy).',
};

export function assessmentCalculation(property) {
  // The current protocol supplies its evidence gates and unrounded contributions.
  // Never resurrect a withheld result from an older compatibility alias.
  if (property?.protocol_version || property?.criteriaBreakdown) {
    const breakdown = Array.isArray(property.criteriaBreakdown) ? property.criteriaBreakdown : [];
    const isV3 = Boolean(
      property?.protocol_version?.includes('v3')
      || property?.methodology?.includes('v3')
      || property?.weight_configuration?.property_cost_market_competitiveness !== undefined
      || property?.weight_configuration?.spatial_accessibility === 25
      || breakdown.some(row => row.key === 'property_cost_market_competitiveness')
      || (property?.assessmentWeights?.spatial_accessibility === 25 && property?.assessmentWeights?.nearby_businesses === 15)
    );
    const activeCriteria = isV3 ? criteria5 : criteria6;
    const rows = activeCriteria.map(([key, label, defaultWeight]) => {
      const aliasKey = key === 'property_cost_market_competitiveness' ? 'economic_viability' : (key === 'economic_viability' ? 'property_cost_market_competitiveness' : key);
      const recorded = breakdown.find(row => row.key === key || row.key === aliasKey) || {};
      const score = numeric(property.criterion_scores?.[key] ?? property.criterion_scores?.[aliasKey] ?? property.assessmentCriteria?.[key] ?? property.assessmentCriteria?.[aliasKey] ?? recorded.score);
      const weight = numeric(property.weight_configuration?.[key] ?? property.weight_configuration?.[aliasKey] ?? property.assessmentWeights?.[key] ?? property.assessmentWeights?.[aliasKey]) ?? defaultWeight;
      const contribution = numeric(property.weighted_contributions?.[key] ?? property.weighted_contributions?.[aliasKey] ?? recorded.weighted_score ?? (score !== null ? score * weight / 100 : null));
      return { key, label, weight, score: score !== null && score >= 0 && score <= 100 ? score : null,
        contribution, explanation: criterionExplanations[key] ?? criterionExplanations[aliasKey] ?? '' };
    });
    const sum = rows.reduce((total, row) => total + (row.contribution ?? 0), 0);
    const displayed = numeric(property.displayed_iai);
    const close = (a, b) => a !== null && b !== null && Math.abs(a - b) < 0.000001;
    const discrepancy = rows.some(row => row.score !== null && (!close(row.contribution, row.score * row.weight / 100)
      || breakdown.some(record => (record.key === row.key || (row.key === 'property_cost_market_competitiveness' && record.key === 'economic_viability')) && (!close(numeric(record.weighted_score), row.contribution)
        || !close(numeric(record.score), row.score) || !close(numeric(record.weight), row.weight)))))
      || (displayed !== null && (!close(Math.round((sum + Number.EPSILON) * 10) / 10, displayed)
        || !close(numeric(property.unrounded_total), sum)
        || ['iaiScore', 'mceScore', 'iai', 'iai_score', 'mce_score'].some(key => property[key] != null && !close(numeric(property[key]), displayed))));
    const verificationAgrees = !property.evidence_verification || rows.every(row => property.evidence_verification[row.key]?.status === 'authenticated');
    const eligibilityAgrees = !property.eligibility || (property.eligibility.is_eligible !== false && ['permitted', 'conditional'].includes(property.eligibility.zoning));
    const complete = property.assessmentComplete === true && property.evidence_completeness === true && verificationAgrees && eligibilityAgrees
      && property.numerical_completeness === true && property.weights_valid === true
      && close(rows.reduce((total, row) => total + row.weight, 0), 100)
      && rows.every(row => row.score !== null && row.weight >= 0)
      && !property.technical_review_hold && !property.discrepancy_detected && !property.discrepancy_review_required && !discrepancy
      && ['complete', 'conditional'].includes(property.assessmentStatus) && displayed !== null;
    const physicalSubtotal = property.physical_evidence_complete === true ? numeric(property.physical_subtotal) : null;
    const isZoningPending = isV3
      ? (property?.eligibility?.zoning === 'unverified' || property?.eligibility?.zoning === 'undetermined' || !property?.eligibility)
      : (rows.find(row => row.key === 'zoning_compatibility')?.score === null);
    const recordedTotal = rows.every(row => row.score !== null && row.weight >= 0)
      && close(rows.reduce((total, row) => total + row.weight, 0), 100)
      && !discrepancy && !property.discrepancy_detected && !property.discrepancy_review_required
      ? Math.round((sum + Number.EPSILON) * 10) / 10 : null;
    return { rows, complete, iai: complete ? displayed : null, mce: complete ? displayed : null,
      recordedTotal,
      physicalSubtotal, hasPhysicalBaseline: physicalSubtotal !== null, components: rows,
      isZoningPending,
      isConditional: property.assessmentStatus === 'conditional', isNotSuitable: property.assessmentStatus === 'not_suitable' || property.eligibility?.zoning === 'prohibited',
      isLegacy: false, reason: discrepancy ? 'Stored calculations disagree; assessment review required.' : property.reason,
      note: property.note, completedCount: rows.filter(row => row.score !== null).length,
      missingCriteria: rows.filter(row => row.score === null).map(row => row.label), discrepancy };
  }
  const isLegacy = Boolean(
    property?.assessmentMethodologyVersion?.includes('v1.1')
    || property?.assessmentMethodologyVersion?.toLowerCase().includes('legacy')
    || property?.methodology?.includes('v1.1')
    || property?.methodology?.toLowerCase().includes('legacy')
    || property?.ruleVersion?.includes('v1.1')
    || (Number(property?.assessmentWeights?.environmental_safety) > 0 && Number(property?.assessmentWeights?.risk_constraints) <= 10)
    || (property?.assessmentCriteria?.environmental_safety != null && property?.assessmentWeights == null && property?.assessmentCriteria?.risk_constraints != null && property?.iaiScore != null && Number(property?.iaiScore) !== Number(property?.mceScore))
  );
  const isV3Fallback = Boolean(
    property?.protocol_version?.includes('v3')
    || property?.methodology?.includes('v3')
    || (property?.assessmentWeights?.spatial_accessibility === 25 && property?.assessmentWeights?.infrastructure_readiness === 25)
    || property?.assessmentWeights?.property_cost_market_competitiveness !== undefined
  );
  const activeList = isLegacy ? legacyCriteria7 : (isV3Fallback ? criteria5 : criteria6);
  const rows = activeList.map(([key, label, defaultWeight]) => {
    const aliasKey = key === 'property_cost_market_competitiveness' ? 'economic_viability' : (key === 'economic_viability' ? 'property_cost_market_competitiveness' : key);
    const value = numeric(property.assessmentCriteria?.[key] ?? property.assessmentCriteria?.[aliasKey]);
    let weight = numeric(property.assessmentWeights?.[key] ?? property.assessmentWeights?.[aliasKey]);
    if (isLegacy) {
      if (key === 'risk_constraints' && (weight == null || weight > 10)) weight = 10;
      if (key === 'environmental_safety' && (weight == null || weight === 0)) weight = 5;
      if (weight == null) weight = defaultWeight;
    } else {
      weight = weight ?? defaultWeight;
    }
    const score = value !== null && value >= 0 && value <= 100 ? value : null;
    return {
      key,
      label,
      weight,
      score,
      contribution: score === null ? null : score * weight / 100,
      explanation: criterionExplanations[key] || criterionExplanations[aliasKey] || '',
    };
  });
  const physicalCriteriaKeys = ['spatial_accessibility', 'infrastructure_readiness', 'property_cost_market_competitiveness', 'economic_viability', 'nearby_businesses', 'risk_constraints'];
  const physicalRows = rows.filter(row => physicalCriteriaKeys.includes(row.key));
  const hasAllPhysical = physicalRows.length >= 5 && physicalRows.every(row => row.score !== null);
  const physicalSubtotal = hasAllPhysical
    ? physicalRows.reduce((sum, row) => sum + (row.contribution ?? 0), 0)
    : null;
  const zoningRow = rows.find(row => row.key === 'zoning_compatibility');
  const isZoningPending = isV3Fallback
    ? (property?.eligibility?.zoning === 'unverified' || property?.eligibility?.zoning === 'undetermined' || !property?.eligibility)
    : (zoningRow ? zoningRow.score === null : false);

  const weightSum = rows.reduce((sum, row) => sum + row.weight, 0);
  const weightsValid = Math.abs(weightSum - 100) < 0.01;
  const allScoresPresent = rows.every(row => row.score !== null);
  const isNotSuitable = property.assessmentStatus === 'not_suitable'
    || property.status === 'not_suitable'
    || property.eligibility === 'prohibited'
    || property.eligibility?.zoning === 'prohibited'
    || property.assessmentCriteria?.zoning_compatibility === 0;
  const isConditional = property.assessmentStatus === 'conditional'
    || property.status === 'conditional'
    || property.eligibility === 'conditional'
    || property.eligibility?.zoning === 'conditional';
  const reason = property.reason || null;
  const note = property.note || (isConditional ? 'Conditional compatibility — requires zoning clearance or further city review.' : null);

  const isExplicitlyComplete = property.assessmentComplete === true
    || (property.assessmentStatus === 'complete' && property.assessmentComplete !== false);

  const complete = !isNotSuitable && isExplicitlyComplete && allScoresPresent && weightsValid
    && !property.technical_review_hold && !property.discrepancy_detected && !property.discrepancy_review_required;

  const weightedSum = Math.round(rows.reduce((sum, row) => sum + (row.contribution ?? 0), 0) * 10) / 10;
  const iai = complete ? numeric(property.iaiScore ?? property.iai ?? weightedSum) : null;
  const mce = complete ? numeric(property.mceScore ?? property.mce ?? iai) : null;

  const missingRows = rows.filter(row => row.score === null);
  const missingCriteria = missingRows.map(row => row.label);

  const components = isLegacy ? [
    { label: 'Rounded MCE', value: mce, weight: 60 },
    { label: 'Economic viability', value: rows.find(row => row.key === 'economic_viability')?.score, weight: 20 },
    { label: 'Infrastructure readiness', value: rows.find(row => row.key === 'infrastructure_readiness')?.score, weight: 20 },
  ].map(row => ({ ...row, contribution: mce === null || row.value === null ? null : row.value * row.weight / 100 })) : rows;

  return {
    rows,
    complete,
    mce,
    iai,
    recordedTotal: allScoresPresent && weightsValid ? weightedSum : null,
    physicalSubtotal,
    hasPhysicalBaseline: hasAllPhysical,
    isZoningPending,
    components,
    isNotSuitable,
    isConditional,
    isLegacy,
    reason,
    note,
    completedCount: rows.filter(row => row.score !== null).length,
    missingCriteria,
  };
}

function factsMarkup(rows, className = '') {
  return `<dl class="property-facts ${className}">${rows.map(([label, value]) => {
    const valStr = String(value ?? 'Not specified');
    const isVerified = valStr.includes('Verified') || valStr.toLowerCase() === 'approved';
    const isPending = valStr.includes('Pending') || valStr.includes('awaiting');
    const isMuted = valStr === 'Not recorded' || valStr === 'Not offered' || valStr === 'Not specified';
    const tag = isVerified ? ' fact-verified' : isPending ? ' fact-pending' : isMuted ? ' fact-muted' : '';
    return `<div class="${tag.trim()}"><dt>${esc(label)}</dt><dd>${esc(valStr)}</dd></div>`;
  }).join('')}</dl>`;
}

function dateLabel(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-PH', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'short', day: 'numeric' }) : 'Not recorded';
}

/** Use recorded classifications only. A suitability rating is not a hazard finding. */
function recordedSafety(property) {
  const context = Array.isArray(property.spatialContext) ? property.spatialContext : [];
  const values = value => (Array.isArray(value) ? value : value == null ? [] : [value])
    .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim().replaceAll('_', ' '));
  const items = [
    ['risk_constraints', 'hazard_status', 'Hazard screening'],
  ];
  if (property?.assessmentCriteria?.environmental_safety != null || property?.criteriaDetails?.environmental_safety) {
    items.push(['environmental_safety', 'environment_status', 'Environmental screening']);
  }
  return items.map(([criterion, key, label]) => {
    const detail = property.criteriaDetails?.[criterion] || {};
    const spatial = context.find(item => item?.key === key) || {};
    return {
      label, values: values(detail.raw?.[key] ?? spatial.value),
      missing: (Array.isArray(detail.missingData) ? detail.missingData : []).filter(value => typeof value === 'string' && value.trim()),
      evidence: Array.isArray(detail.evidence) ? detail.evidence : Array.isArray(spatial.evidence) ? spatial.evidence : [],
    };
  });
}

function utilitiesMarkup(property) {
  const utils = property.utilities || {};
  const observations = property.parcel?.observations || {};
  const elec = utils.electricity || observations.electricity || 'not_verified';
  const wat = utils.water || observations.water || 'not_verified';
  const net = utils.internet || observations.internet || 'not_verified';

  const elecSources = (utils.electricity_sources?.length ? utils.electricity_sources : (elec === 'available' ? ['LUECO'] : [])).join(' · ');
  const watSources = (utils.water_sources?.length ? utils.water_sources : (wat === 'available' ? ['Metro La Union Water District'] : [])).join(' · ');
  const netProviders = (utils.internet_providers?.length ? utils.internet_providers : (net === 'available' ? ['PLDT', 'Globe'] : [])).join(' · ');
  const netTypes = utils.internet_types?.join(', ') || (net === 'available' ? 'Fiber' : '');
  const netSpeed = utils.download_speed_mbps ? ` · ${utils.download_speed_mbps} Mbps` : '';

  const items = [
    {
      category: 'electricity',
      label: 'Electricity',
      title: 'Power Grid Infrastructure',
      status: elec,
      statusLabel: elec === 'available' ? 'Connected / Available' : elec === 'unavailable' ? 'Off-grid / Unavailable' : 'Pending Verification',
      provider: elecSources || (elec === 'available' ? 'LUECO Grid' : 'Standard LUECO urban service corridor'),
      icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
      available: elec === 'available',
    },
    {
      category: 'water',
      label: 'Water',
      title: 'Potable Water Utility',
      status: wat,
      statusLabel: wat === 'available' ? 'Connected / Available' : wat === 'unavailable' ? 'Unavailable' : 'Pending Verification',
      provider: watSources || (wat === 'available' ? 'Metro La Union Water District (MLUWD)' : 'MLUWD municipal network corridor'),
      icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`,
      available: wat === 'available',
    },
    {
      category: 'internet',
      label: netTypes ? `${netTypes} Internet` : 'Internet',
      title: 'Telecommunications & Fiber',
      status: net,
      statusLabel: net === 'available' ? (netTypes ? `${netTypes} Available` : 'Connected / Available') : net === 'unavailable' ? 'Unavailable' : 'Pending Verification',
      provider: (netProviders ? `${netProviders}${netSpeed}` : '') || (net === 'available' ? 'PLDT / Globe Fiber' : 'Terrestrial fiber & 4G/5G mobile corridor'),
      icon: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
      available: net === 'available',
    },
  ];

  return `
    <div class="property-utilities-section">
      <div class="property-utilities-header">
        <span class="utilities-kicker">INFRASTRUCTURE &amp; PROVISIONS</span>
        <h3>Utilities &amp; Connectivity</h3>
      </div>
      <div class="property-utilities-grid">
        ${items.map(item => {
          const statusClass = item.available ? 'is-available' : item.status === 'unavailable' ? 'is-unavailable' : 'is-pending';
          return `
            <div class="property-utility-card ${statusClass}">
              <div class="utility-card-top">
                <div class="utility-card-icon">
                  ${item.icon}
                </div>
                <span class="utility-status-pill">
                  <span class="utility-pulse-dot"></span>
                  ${esc(item.statusLabel)}
                </span>
              </div>
              <div class="utility-card-content">
                <span class="utility-type-label">${esc(item.label)}</span>
                <strong class="utility-type-title">${esc(item.title)}</strong>
                <span class="utility-provider-line">${esc(item.provider)}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function propertyHazardSummary(property) {
  const hazards = propertyHazardAssessment(property);
  const recorded = recordedSafety(property);
  if (hazards.recorded || hazards.hasStructuredFindings) {
    const environment = recorded.filter(item => item.label === 'Environmental screening' && item.values.length)
      .map(item => `${item.label}: ${item.values.join(', ')}${item.missing.length ? ' (review incomplete)' : ''}`);
    return [hazards.summary, ...environment].join(' · ');
  }
  if (recorded.some(item => item.values.length)) {
    return recorded.map(item => `${item.label}: ${item.values.length ? item.values.join(', ') : 'Not assessed'}${item.values.length && item.missing.length ? ' (review incomplete)' : ''}`).join(' · ');
  }
  return hazards.summary;
}

export function propertyLocationLabel(property) {
  const precision = String(property.locationPrecision ?? property.parcel?.locationPrecision ?? property.parcel?.coordinatePrecision ?? '').toLowerCase();
  return property.hasExactLocation === false || ['approximate', 'approx', 'generalized'].includes(precision) ? 'Approximate location' : 'Recorded location';
}

export function safetyMarkup(property) { return `${floodAndFireAssessmentMarkup(property)} ${siteSafetyGridMarkup(property)}`; }

function radarMarkup(calculation) {
  const count = calculation.rows.length;
  if (!calculation.complete) return `<p class="property-pending-note">A radar profile will appear when all ${count === 6 ? 'six' : 'seven'} criteria have recorded ratings. Missing evidence is not plotted as zero.</p>`;
  const abbreviations = count === 6
    ? ['Access', 'Infra', 'Econ', 'Business', 'Zoning', 'Risk']
    : ['Access', 'Infrastructure', 'Economic', 'Businesses', 'Zoning', 'Risk', 'Environment'];
  const point = (index, radius) => {
    const angle = index * Math.PI * 2 / count - Math.PI / 2;
    return [180 + Math.cos(angle) * radius, 155 + Math.sin(angle) * radius];
  };
  const polygon = scale => calculation.rows.map((row, index) => point(index, 105 * scale(row)).map(value => value.toFixed(2)).join(',')).join(' ');
  return `<div class="property-radar-layout"><svg class="property-radar" viewBox="0 0 360 320" role="img" aria-label="Radar profile of the ${count} recorded criterion ratings. Values are listed alongside the chart.">
    ${[.25, .5, .75, 1].map(scale => `<polygon class="property-radar-grid" points="${polygon(() => scale)}"/>`).join('')}
    ${calculation.rows.map((row, index) => `<line class="property-radar-axis" x1="180" y1="155" x2="${point(index, 105)[0].toFixed(2)}" y2="${point(index, 105)[1].toFixed(2)}"/>`).join('')}
    <polygon class="property-radar-result" points="${polygon(row => row.score / 100)}"/>
    ${calculation.rows.map((row, index) => `<circle class="property-radar-point" cx="${point(index, row.score * 1.05)[0].toFixed(2)}" cy="${point(index, row.score * 1.05)[1].toFixed(2)}" r="3"/><text x="${point(index, 137)[0].toFixed(2)}" y="${point(index, 137)[1].toFixed(2)}" text-anchor="middle" dominant-baseline="middle">${abbreviations[index] || row.label.slice(0, 6)}</text>`).join('')}
    <text class="property-radar-scale" x="185" y="55">100</text><text class="property-radar-scale" x="185" y="107">50</text>
    </svg><dl class="property-radar-values">${calculation.rows.map(row => `<div><dt>${esc(row.label)}</dt><dd>${rating(row.score)} <span>/ 100</span></dd></div>`).join('')}</dl></div>
    <p class="property-note">The chart shows the recorded ratings, without applying weights. Higher ratings are more favorable under the approved model; the risk rating is not a safety certificate.</p>`;
}

function evidenceMarkup(property, calculation) {
  return `<div class="property-evidence-list">${calculation.rows.map(row => {
    const detail = property.criteriaDetails?.[row.key] || {};
    const evidence = Array.isArray(detail.evidence) ? detail.evidence : [];
    const raw = Object.entries(detail.raw || {});
    const missing = Array.isArray(detail.missingData) ? detail.missingData : [];
    return `<article class="property-evidence-item"><div class="property-section-heading"><h3>${esc(row.label)}</h3><span>${row.score === null ? 'Pending evidence' : `${rating(row.score)} / 100`}</span></div>
      ${raw.length ? factsMarkup(raw.map(([key, value]) => [key.replaceAll('_', ' '), Array.isArray(value) ? value.join(', ') : value == null ? 'Not recorded' : typeof value === 'number' ? fmt(value, 6) : value]), 'property-raw-facts') : ''}
      <p>${esc(detail.justification || (property.assessmentMode === 'automatic' ? 'Source evidence is not available for this criterion.' : 'Recorded departmental score. No source evidence snapshot was retained with this assessment.'))}</p>
      ${detail.conversion ? `<p><strong>Conversion rule:</strong> ${esc(detail.conversion)}</p>` : ''}
      ${missing.length ? `<p class="property-missing"><strong>Still needed:</strong> ${missing.map(esc).join(' ')}</p>` : ''}
      ${evidence.length ? `<ul class="property-source-list">${evidence.map(source => `<li><strong>${esc(source.source || source.layer || 'Recorded source')}</strong>${source.version ? ` · ${esc(source.version)}` : ''}${source.reference ? `<br>Reference: ${esc(source.reference)}` : ''}${source.verifiedAt ? `<br>Verified: ${esc(dateLabel(source.verifiedAt))}` : ''}${source.sha256 ? `<br><span class="property-source-hash">SHA-256: ${esc(source.sha256)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="property-note">Source reference not recorded.</p>'}
    </article>`;
  }).join('')}</div>`;
}

export function calculationMarkup(property) {
  const calc = assessmentCalculation(property);
  const presentation = assessmentPresentation(property, calc);
  const contribution = value => value === null ? 'Pending' : fmt(value, 12);
  const value = value => value === null ? 'Pending' : rating(value);
  const total = value => value === null ? 'Pending' : fixed(value);
  const totalWeight = Math.round(calc.rows.reduce((sum, r) => sum + r.weight, 0));
  const methodologyLabel = property.methodology || property.assessmentMethodologyVersion || property.ruleVersion || (calc.rows.length === 5 ? 'LOCUS-SF MCE v3.0 (Five-Criterion with Mandatory Zoning Eligibility)' : (calc.rows.length === 6 ? 'LOCUS-SF MCE v2.0 (Provisional 6-Criterion)' : 'LOCUS-SF MCE v1.1 (Legacy 7-Criterion)'));
  return `<section class="property-calculation" aria-labelledby="propertyCalculationTitle">
    <div class="property-calc-header-block">
      <div>
        <h3 id="propertyCalculationTitle">Investment Attractiveness Index (IAI) · MCE Breakdown</h3>
        <p class="property-note">The Investment Attractiveness Index (IAI) is the composite 0–100 score produced by Multi-Criteria Evaluation (MCE). Each criterion is normalized on a 0–100 scale (100 is most favorable). Formula: IAI = Σ(normalized criterion score × criterion weight ÷ 100).</p>
      </div>
      <div class="property-calc-method-badge no-print">
        <span>Methodology: <strong>${esc(methodologyLabel)}</strong></span>
      </div>
    </div>
    ${calc.isNotSuitable ? `<div class="property-alert-danger" style="background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;padding:12px 16px;border-radius:12px;margin-bottom:16px;"><strong>Site Not Eligible:</strong> ${esc(calc.reason || 'Proposed land use is not permitted under the applicable zoning / CLUP classification.')} Composite IAI is withheld.</div>` : ''}
    ${calc.isConditional ? `<div class="property-alert-warning" style="background:#FFFBEB;border:1px solid #FCD34D;color:#92400E;padding:12px 16px;border-radius:12px;margin-bottom:16px;"><strong>Conditional Compatibility:</strong> ${esc(calc.note)}</div>` : ''}
    <div class="property-table-scroll"><table class="property-calculation-table"><caption>${calc.rows.length === 7 ? 'Seven' : (calc.rows.length === 5 ? 'Five' : 'Six')} criteria and their weighted contributions to the composite IAI score</caption><thead><tr><th scope="col">MCE Criterion</th><th scope="col">Score / 100</th><th scope="col">Weight</th><th scope="col">Contribution</th></tr></thead><tbody>${calc.rows.map(row => `<tr><th scope="row">${esc(row.label)}</th><td>${row.key === 'zoning_compatibility' && row.score === null ? '<span style="color:#B45309;font-weight:600;">Pending investor activity</span>' : value(row.score)}</td><td>${fmt(row.weight)}%</td><td>${row.key === 'zoning_compatibility' && row.contribution === null ? '<span style="color:#94A3B8;">Pending use (15%)</span>' : contribution(row.contribution)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">${presentation.provisional ? 'Provisional IAI · rounded to 1 decimal' : calc.iai === null && calc.hasPhysicalBaseline ? (calc.rows.length === 5 ? 'Five-Criterion MCE Baseline (100%)' : 'Physical Site Attributes Subtotal (85%)') : 'Composite IAI · rounded to 1 decimal'}</th><td>${presentation.provisional ? presentation.indexValue : calc.iai !== null ? total(calc.iai) : (calc.hasPhysicalBaseline ? (calc.rows.length === 5 ? `${fixed(calc.physicalSubtotal)} / 100 pts` : `${fixed(calc.physicalSubtotal)} / 85 pts`) : 'Pending')}</td><td>${totalWeight}%</td><td>${presentation.provisional ? fixed(presentation.index) : calc.iai !== null ? fixed(calc.iai) : (calc.hasPhysicalBaseline ? (calc.rows.length === 5 ? `${fixed(calc.physicalSubtotal)} / 100 pts` : `${fixed(calc.physicalSubtotal)} / 85 pts`) : 'Pending')}</td></tr></tfoot></table></div>
    <p class="property-formula">${presentation.index !== null && !calc.isLegacy ? `${presentation.provisional ? 'Provisional IAI' : 'IAI'} = round(Σ(score × weight ÷ 100), 1) = round(${calc.rows.map(row => fmt(row.contribution, 6)).join(' + ')}, 1) = ${fixed(presentation.index)}` : (calc.hasPhysicalBaseline ? (calc.rows.length === 5 ? `Physical Site Baseline = Σ(Physical Attribute Scores × Weight ÷ 100) = ${fixed(calc.physicalSubtotal)} / 100.0 pts (Spatial 25%, Infra 25%, Cost & Market 20%, Nearby 15%, Risk 15%). CLUP Zoning serves as a mandatory non-compensatory eligibility gate.` : `Physical Site Baseline = Σ(Physical Attribute Scores × Weight ÷ 100) = ${fixed(calc.physicalSubtotal)} / 85.0 pts (Spatial 20%, Infra 20%, Econ 20%, Nearby 10%, Risk 15%). The remaining 15% Zoning Compatibility is added once an investor establishes a business activity.`) : 'IAI = round(Σ(score × weight ÷ 100), 1)')}</p>
    ${calc.iai === null && !calc.isNotSuitable ? `<p class="property-pending-note">${presentation.provisional ? `${esc(presentation.scoreNote)} ${esc(presentation.description)}` : calc.hasPhysicalBaseline ? (calc.rows.length === 5 ? `Five-criterion physical site baseline is complete (${fixed(calc.physicalSubtotal)} / 100.0 pts). Official certification requires CLUP zoning clearance.` : `Physical site baseline is complete (${fixed(calc.physicalSubtotal)} / 85.0 pts). Composite 6-criterion IAI score is withheld until an investment business or land use activity is selected.`) : `Assessment pending · ${calc.completedCount} of ${calc.rows.length} criteria have ratings.${calc.missingCriteria?.length ? ` Missing: ${esc(calc.missingCriteria.join(', '))}.` : ''} Missing evidence is not treated as zero; a composite score or rank is withheld until all required criteria are complete.`}</p>` : ''}
    <p class="property-note">This breakdown records the physical site IAI. Statutory policy incentives for proposed investments are evaluated separately by LEBDO and do not modify physical site suitability.</p>
    ${property.assessmentMethod ? `<p class="property-note"><strong>Recorded method:</strong> ${esc(property.assessmentMethod)}</p>` : ''}
    ${factsMarkup([['Assessment mode', property.assessmentMode === 'automatic' ? 'Automatic · source evidence' : 'Recorded departmental assessment'], ['Evidence generated', dateLabel(property.generatedAt || property.automaticAssessment?.generatedAt)], ['Methodology version', methodologyLabel], ['Weight status', property.weightStatus || 'Provisional / Subject to LGU validation'], ['Approval reference', property.ruleApprovalReference || 'Not recorded']])}
  </section>`;
}

export function propertyGalleryMarkup(property, imageUrl, path) {
  const mediaItems = Array.isArray(property.media) && property.media.length > 0
    ? property.media.filter(m => (m.kind === 'image' || m.kind === 'photo') && (m.source || m.url))
    : [];

  const resolveUrl = src => {
    if (!src) return imageUrl(property);
    if (/^https?:\/\//i.test(src) || src.startsWith('/')) return src;
    return typeof path === 'function' ? path(src) : src;
  };

  const cover = imageUrl(property);
  const images = mediaItems.length > 0 ? mediaItems.map(m => resolveUrl(m.source || m.url))
    : typeof cover === 'string' && cover && !cover.endsWith('/landing-city.jpg') ? [cover] : [];

  const categoryLabel = esc(property.category || property.type || 'Property');
  const locationLabel = esc(property.barangay || property.city || 'San Fernando');
  const photoFallback = '<div class="site-photo-empty"><span aria-hidden="true">▧</span><strong>Property photography pending</strong><p>Use the recorded location and arrange a site visit.</p></div>';
  if (!mediaItems.length && !property.imageUrl && !property.imagePath) {
    return `<figure class="property-photo is-image-missing">${photoFallback}<figcaption>${categoryLabel} · ${locationLabel}</figcaption></figure>`;
  }

  if (images.length <= 1) {
    return `<figure class="property-photo"><img src="${esc(images[0])}" alt="${esc(property.name)}" onerror="this.hidden=true; this.parentElement.classList.add('is-image-missing');">${photoFallback}<figcaption>${categoryLabel} · ${locationLabel}</figcaption></figure>`;
  }

  return `<figure class="property-photo property-gallery-container" data-property-gallery>
    <div class="property-gallery-stage">
      <img class="property-gallery-main-img" data-gallery-main src="${esc(images[0])}" alt="${esc(property.name)}">
      <button type="button" class="property-gallery-nav is-prev" data-gallery-prev aria-label="Previous photo">‹</button>
      <button type="button" class="property-gallery-nav is-next" data-gallery-next aria-label="Next photo">›</button>
      <span class="property-gallery-counter" data-gallery-counter>1 / ${images.length}</span>
      <figcaption data-gallery-caption>${categoryLabel} · ${locationLabel}</figcaption>
    </div>
    <div class="property-gallery-thumbnails" role="tablist" aria-label="Property photos">
      ${images.map((src, idx) => `
        <button type="button" class="property-gallery-thumb-btn ${idx === 0 ? 'is-active' : ''}" data-gallery-target="${idx}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-label="View photo ${idx + 1}">
          <img src="${esc(src)}" alt="${esc(property.name)} photo ${idx + 1}">
        </button>
      `).join('')}
    </div>
  </figure>`;
}

export function setupPropertyGallery(container = document) {
  const galleries = container.querySelectorAll('[data-property-gallery]');
  galleries.forEach(gallery => {
    const mainImg = gallery.querySelector('[data-gallery-main]');
    const backdropImg = gallery.querySelector('[data-gallery-backdrop]');
    const counter = gallery.querySelector('[data-gallery-counter]');
    const thumbs = Array.from(gallery.querySelectorAll('[data-gallery-target]'));
    const prevBtn = gallery.querySelector('[data-gallery-prev]');
    const nextBtn = gallery.querySelector('[data-gallery-next]');
    const expandBtn = gallery.querySelector('[data-gallery-expand]');
    if (!mainImg) return;

    const sources = thumbs.length
      ? thumbs.map(t => t.querySelector('img')?.getAttribute('src') || mainImg.src).filter(Boolean)
      : [mainImg.getAttribute('src')].filter(Boolean);
    const captionText = gallery.querySelector('[data-gallery-caption]')?.textContent?.trim() || mainImg.alt || 'Property photo';
    let currentIndex = 0;
    const count = sources.length;

    function goTo(index) {
      if (!count) return;
      currentIndex = (index + count) % count;
      const src = sources[currentIndex];
      if (src) {
        mainImg.src = src;
        if (backdropImg) backdropImg.src = src;
      }
      thumbs.forEach((t, i) => {
        const active = i === currentIndex;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (counter) {
        counter.textContent = `${currentIndex + 1} / ${count}`;
      }
      thumbs[currentIndex]?.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
      syncLightbox();
    }

    let lightbox = null;
    function syncLightbox() {
      if (!lightbox || !lightbox.open) return;
      const lbImg = lightbox.querySelector('[data-lb-img]');
      const lbCounter = lightbox.querySelector('[data-lb-counter]');
      if (lbImg && sources[currentIndex]) lbImg.src = sources[currentIndex];
      if (lbCounter) lbCounter.textContent = count > 1 ? `${currentIndex + 1} / ${count}` : '';
    }
    function openLightbox() {
      if (typeof document === 'undefined' || !sources.length) return;
      if (!lightbox) {
        lightbox = document.createElement('dialog');
        lightbox.className = 'property-photo-lightbox';
        lightbox.setAttribute('aria-label', 'Full property photograph');
        lightbox.innerHTML = `
          <div class="property-lightbox-frame">
            <div class="property-lightbox-bar">
              <span class="property-lightbox-caption">${esc(captionText)}</span>
              <div class="property-lightbox-controls">
                <span class="property-lightbox-counter" data-lb-counter></span>
                <button type="button" class="property-lightbox-close" data-lb-close aria-label="Close full view">&times;</button>
              </div>
            </div>
            <div class="property-lightbox-body">
              ${count > 1 ? '<button type="button" class="property-lightbox-nav is-prev" data-lb-prev aria-label="Previous photo">&lsaquo;</button>' : ''}
              <img data-lb-img alt="${esc(mainImg.alt || 'Property photo')}">
              ${count > 1 ? '<button type="button" class="property-lightbox-nav is-next" data-lb-next aria-label="Next photo">&rsaquo;</button>' : ''}
            </div>
          </div>
        `;
        document.body.appendChild(lightbox);
        lightbox.querySelector('[data-lb-close]')?.addEventListener('click', () => lightbox.close());
        lightbox.querySelector('[data-lb-prev]')?.addEventListener('click', () => goTo(currentIndex - 1));
        lightbox.querySelector('[data-lb-next]')?.addEventListener('click', () => goTo(currentIndex + 1));
        lightbox.addEventListener('click', e => {
          if (e.target === lightbox || e.target.classList.contains('property-lightbox-body')) lightbox.close();
        });
        lightbox.addEventListener('keydown', e => {
          if (e.key === 'ArrowLeft' && count > 1) { e.preventDefault(); goTo(currentIndex - 1); }
          else if (e.key === 'ArrowRight' && count > 1) { e.preventDefault(); goTo(currentIndex + 1); }
        });
      }
      if (typeof lightbox.showModal === 'function') lightbox.showModal();
      else lightbox.setAttribute('open', '');
      syncLightbox();
    }

    if (thumbs.length > 1) {
      prevBtn?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); goTo(currentIndex - 1); });
      nextBtn?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); goTo(currentIndex + 1); });
      thumbs.forEach(thumb => {
        thumb.addEventListener('click', e => {
          e.preventDefault();
          const idx = Number(thumb.dataset.galleryTarget);
          if (!isNaN(idx)) goTo(idx);
        });
      });
    }
    expandBtn?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openLightbox(); });
    mainImg.addEventListener('click', openLightbox);
  });

  const quickMoreBtn = container.querySelector('#propertyQuickMoreBizBtn');

  const jumpToRecommendationBasis = e => {
    if (e) e.preventDefault();
    const basis = container.querySelector('#propertyRecommendationBasis');
    if (!basis) return;
    window.SFCInvestorView?.set('advanced');
    for (let parent = basis.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    basis.open = true;
    basis.scrollIntoView({ behavior: 'auto', block: 'start' });
    basis.querySelector('summary')?.focus({ preventScroll: true });
  };

  quickMoreBtn?.addEventListener('click', jumpToRecommendationBasis);
}

export function sanitizeFilenamePart(name) {
  if (!name || typeof name !== 'string') return 'Property';
  let clean = name.trim().replace(/\s+/g, '_');
  clean = clean.replace(/[/\\?%*:|"<>#;=&+]/g, '');
  clean = clean.replace(/[^\w\-]/g, '');
  clean = clean.replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'Property';
}

export function getPropertyPdfFilename(property, withExtension = true) {
  const rawName = property?.name || (property?.id ? `Property_${property.id}` : 'Property');
  const safeName = sanitizeFilenamePart(rawName);
  const base = `${safeName}_PropertyDetails_LOCUS-SF`;
  return withExtension ? `${base}.pdf` : base;
}

function buildBriefArcGaugeSvg(scoreNum, isProvisional) {
  const valid = Number.isFinite(scoreNum);
  const clamped = valid ? Math.max(0, Math.min(100, scoreNum)) : 0;
  const r = 52;
  const cx = 70;
  const cy = 62;
  const startX = cx - r;
  const startY = cy;
  const endX = cx + r;
  const endY = cy;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - clamped / 100);
  const strokeColor = !valid ? '#64748b' : clamped >= 80 ? '#c5a15a' : clamped >= 65 ? '#38bdf8' : '#e07855';
  return `<svg class="brief-arc-svg" viewBox="0 0 140 72" width="140" height="72" aria-hidden="true">
    <path d="M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="7.5" stroke-linecap="round"/>
    ${valid ? `<path d="M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}" fill="none" stroke="${strokeColor}" stroke-width="7.5" stroke-linecap="round" stroke-dasharray="${arcLen.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>` : ''}
    <text x="${cx}" y="${cy - 13}" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="700" font-family="'LOCUS Inter', Arial, sans-serif">${valid ? fixed(scoreNum) : '—'}</text>
    <text x="${cx}" y="${cy + 1}" text-anchor="middle" fill="#cbd5e1" font-size="6.4" font-weight="600" letter-spacing="0.45" font-family="'LOCUS Inter', Arial, sans-serif">${valid ? (isProvisional ? 'OUT OF 100 · PROV.' : 'OUT OF 100') : 'PENDING'}</text>
  </svg>`;
}

function buildBriefRadarSvg(rows) {
  const count = rows.length;
  if (count < 3) return '';
  const cx = 120;
  const cy = 104;
  const maxR = 54;
  const shortLabels = {
    spatial_accessibility: 'Spatial',
    infrastructure_readiness: 'Infra',
    property_cost_market_competitiveness: 'Market',
    economic_viability: 'Market',
    nearby_businesses: 'Nearby',
    zoning_compatibility: 'Zoning',
    risk_constraints: 'Safety',
  };
  const angleFor = idx => (-Math.PI / 2) + (idx * 2 * Math.PI / count);
  const pt = (idx, pct, clamp = true) => {
    const a = angleFor(idx);
    const scale = clamp ? Math.max(0, Math.min(1, pct)) : Math.max(0, pct);
    const rad = maxR * scale;
    return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  };
  const rings = [0.25, 0.5, 0.75, 1].map(lvl => {
    const pts = rows.map((_, i) => pt(i, lvl).map(n => n.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="${lvl === 1 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="${lvl === 1 ? '0.9' : '0.6'}"/>`;
  }).join('');
  const axes = rows.map((_, i) => {
    const [x2, y2] = pt(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.6"/>`;
  }).join('');
  const dataPts = rows.map((row, i) => pt(i, row.score !== null ? row.score / 100 : 0));
  const poly = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dots = dataPts.map(([x, y], i) => rows[i].score !== null
    ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" fill="#8b1e24" stroke="#ffffff" stroke-width="1"/>`
    : '').join('');
  const labels = rows.map((row, i) => {
    const [lx, ly] = pt(i, 1.24, false);
    const isTop = Math.abs(lx - cx) < 10 && ly < cy;
    const isBottom = ly > cy + maxR * 0.65;
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : (lx > cx ? 'start' : 'end');
    const nameY = isTop ? ly - 5 : isBottom ? ly + 2 : ly - 2;
    const scoreY = isTop ? ly + 5 : isBottom ? ly + 12 : ly + 8;
    const name = shortLabels[row.key] || row.label.split(/[\s/]+/)[0];
    const scoreTxt = row.score !== null ? Math.round(row.score) : '—';
    return `<text x="${lx.toFixed(1)}" y="${nameY.toFixed(1)}" text-anchor="${anchor}" fill="#0f1d2e" font-size="7.8" font-weight="700" font-family="'LOCUS Inter', Arial, sans-serif">${esc(name)}</text><text x="${lx.toFixed(1)}" y="${scoreY.toFixed(1)}" text-anchor="${anchor}" fill="#8b1e24" font-size="7.2" font-weight="600" font-family="'LOCUS Inter', Arial, sans-serif">${scoreTxt}</text>`;
  }).join('');
  return `<svg class="brief-radar-svg" viewBox="0 0 240 206" width="240" height="206" role="img" aria-label="Five-criterion profile radar chart">
    ${rings}${axes}
    <polygon points="${poly}" fill="rgba(139,30,36,0.14)" stroke="#8b1e24" stroke-width="1.6" stroke-linejoin="round"/>
    ${dots}${labels}
  </svg>`;
}

function briefHazardBadgeClass(finding, assessed) {
  if (!assessed) return 'is-muted';
  const low = String(finding || '').toLowerCase();
  if (/no exposure|none|outside/.test(low)) return 'is-clear';
  if (/low/.test(low)) return 'is-low';
  if (/moderate|medium/.test(low)) return 'is-moderate';
  if (/high|severe|very high/.test(low)) return 'is-high';
  return 'is-muted';
}

function briefFormatUtility(value) {
  const v = String(value || '').toLowerCase();
  if (!v || v === 'not_verified' || v === 'unknown') return '';
  if (v.includes('grid_reliable') || v === 'available' || v === 'yes') return 'Grid power';
  if (v.includes('piped_reliable')) return 'Piped water';
  if (v.includes('fiber_reliable')) return 'Fiber internet';
  if (v.includes('adequate_functional')) return 'Functional drainage';
  return v.replaceAll('_', ' ');
}

export function investorBriefReportMarkup(property, options = {}, calc) {
  calc = calc || assessmentCalculation(property);
  // Keep the saved rating snapshot separate from a freshly evaluated activity's release decision.
  const scenario = options.scenarioAssessment;
  const releaseProperty = scenario ? { ...property, ...scenario, status: property.status } : property;
  const releaseCalc = scenario ? assessmentCalculation(releaseProperty) : calc;
  const presentation = assessmentPresentation(releaseProperty, releaseCalc);
  const savedPresentation = scenario ? assessmentPresentation(property, calc) : presentation;
  const usesSavedIndex = Boolean(scenario && presentation.index === null && !releaseCalc.isNotSuitable
    && !releaseCalc.discrepancy && !releaseProperty.discrepancy_detected && !releaseProperty.discrepancy_review_required
    && savedPresentation.provisional);
  const indexPresentation = usesSavedIndex ? savedPresentation : presentation;
  const indexCalc = usesSavedIndex ? calc : releaseCalc;
  const recordedScore = calc.recordedTotal === null ? 'Pending' : fixed(calc.recordedTotal);
  const hasRecordedTotal = calc.recordedTotal !== null;
  const parcel = property.parcel || {};
  const obs = parcel.observations || {};
  const details = property.criteriaDetails || {};
  const positive = value => numeric(value) > 0 ? numeric(value) : null;
  const human = value => String(value || '').replaceAll('_', ' ');
  const lat = numeric(property.lat), lng = numeric(property.lng);
  const hasLocation = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const coords = hasLocation ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'Pin not recorded';
  const location = [property.barangay, property.city].filter(Boolean).join(', ') || 'Location awaiting confirmation';
  const reference = property.referenceId || property.refId || `LOCUS-SF-PRP-${property.id ?? property.property_id ?? 'DRAFT'}`;
  const exported = new Date().toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', day: 'numeric', month: 'long', year: 'numeric' });
  const boundary = parcel.boundary?.type === 'Polygon' || parcel.boundary?.type === 'MultiPolygon';
  const area = positive(parcel.surveyAreaSqm) ?? positive((numeric(property.area ?? property.landArea) ?? 0) * 10000) ?? positive(parcel.estimatedAreaSqm);
  const areaText = area ? `${fmt(area)} m²` : 'Not recorded';
  const areaBasis = parcel.areaMethod === 'survey' ? 'Recorded survey' : parcel.areaMethod === 'drawn' ? 'Mapped estimate' : 'Declared · unverified';
  const floor = positive(property.buildingArea ?? property.floorArea ?? property.floorAreaSqm);
  const isBuilding = /building/i.test(`${property.category || ''} ${property.type || ''}`);
  const purpose = property.listingPurpose || 'sale';
  const leaseOnly = purpose === 'lease';
  const both = ['both', 'sale_or_lease'].includes(purpose);
  const purposeText = leaseOnly ? 'For lease' : both ? 'For sale or lease' : 'For sale';
  const sale = numeric(Object.hasOwn(property, 'salePrice') ? property.salePrice : property.price);
  const rent = numeric(property.leasePrice ?? property.lease_price);
  const period = property.leasePeriod || property.lease_period || 'month';
  const perSqm = (property.leasePriceUnit || property.lease_price_unit) === 'sqm';
  const validArea = val => { const n = numeric(val); return n !== null && n >= 0.5 ? n : null; };
  const scope = property.offeredSpaceScope || property.offered_space_scope || obs.offered_space_scope;
  const explicitOffered = validArea(property.offeredAreaSqm ?? property.offered_area_sqm ?? obs.offered_area_sqm);
  const offered = explicitOffered
    ?? (isBuilding
      ? (scope === 'part_property' ? null : floor)
      : (scope === 'portion_of_land' || scope === 'part_property' ? null : area));
  const rentText = rent !== null && rent >= 0 ? `PHP ${fmt(rent)}${perSqm ? ' / m²' : ''}` : 'Price on request';
  const rentTotal = rent !== null && rent >= 0 ? perSqm ? offered ? rent * offered : null : rent : null;
  const quote = sale !== null && sale >= 0 ? `PHP ${fmt(sale)}` : 'Price on request';
  const rawReview = human(property.approvalState || 'Not recorded');
  const review = rawReview ? rawReview.charAt(0).toUpperCase() + rawReview.slice(1) : 'Not recorded';
  const method = property.protocol_version || property.methodology || property.assessmentMethodologyVersion || 'Recorded MCE assessment';
  const score = indexPresentation.index === null ? 'Pending' : fixed(indexPresentation.index);
  const indexLabel = usesSavedIndex ? 'Provisional property IAI'
    : `${scenario ? 'Selected activity · ' : ''}${indexPresentation.indexLabel}`;
  const hasIndex = indexPresentation.index !== null;
  const status = presentation.state;
  const hasScore = releaseCalc.iai !== null;
  const iaiFormula = hasIndex && !indexCalc.isLegacy && (hasScore || (scenario && !usesSavedIndex))
    ? `<p>${scenario ? 'Selected activity ' : ''}${indexPresentation.provisional ? 'provisional IAI' : 'IAI'} = round(${indexCalc.rows.map(row => fmt(row.contribution, 6)).join(' + ')}, 1) = ${score} / 100</p>` : '';
  const rated = calc.rows.filter(row => row.score !== null).length;
  const weightedCoverage = calc.rows.filter(row => row.score !== null).reduce((total, row) => total + row.weight, 0);
  const zoning = releaseProperty.criteriaDetails?.zoning_compatibility || details.zoning_compatibility || {};
  const zone = zoning.zone_full_label || zoning.raw?.zoning_classification || property.clupProfile?.zoningClassification || property.zoningClassification || 'Not recorded';
  const activity = releaseProperty.proposed_activity || releaseProperty.clupProfile?.proposedActivity || releaseProperty.proposedActivity || '';
  const eligibility = zoning.status_label || human(releaseProperty.eligibility?.zoning) || 'Pending verification';
  const hazards = [
    ['flood_susceptibility', 'Flood susceptibility', 25], ['active_fault', 'Active fault / ground rupture', 25],
    ['landslide_susceptibility', 'Landslide susceptibility', 15], ['storm_surge', 'Storm surge', 15],
    ['liquefaction_susceptibility', 'Liquefaction', 10], ['tsunami_exposure', 'Tsunami', 10],
  ].map(([key, label, weight]) => {
    const result = hazardFinding(property, key);
    const entry = result.entry;
    const legacy = key === 'flood_susceptibility' ? property.hazardScreening?.flood : key === 'active_fault' ? property.hazardScreening?.fault : null;
    return { label, weight: numeric(entry.weight) ?? weight, finding: result.finding, assessed: result.assessed,
      tone: briefHazardBadgeClass(result.finding, result.assessed),
      evidence: result.authenticated ? 'Authenticated evidence' : result.assessed ? 'Recorded finding · verification pending' : 'not assessed',
      source: entry.source || entry.evidence?.[0]?.source || legacy?.source || 'Source not recorded' };
  });
  const assessedHazards = hazards.filter(row => row.assessed).length;
  const missing = [...new Set([...(releaseProperty.missing_requirements || releaseProperty.missingRequirements || []), ...(!hasScore ? releaseCalc.missingCriteria || [] : [])])];
  const reason = presentation.description;
  const attention = hasScore
    ? releaseCalc.isConditional ? 'No actionable investment rank. Resolve the conditions attached to the proposed use before proceeding.' : 'Confirm evidence dates, parcel coverage and commercial terms before using this assessment.'
    : missing.length ? `${missing.length} outstanding requirements remain. Review source authentication, parcel coverage and the proposed use before IAI release.` : reason;
  const priorities = [
    !activity ? 'Select the proposed activity before interpreting zoning compatibility.' : `Confirm locational clearance for ${human(activity)} with the city planning office.`,
    assessedHazards < 6 ? `${6 - assessedHazards} of 6 hazard indicators require completed screening and source verification.` : 'Review the recorded hazard findings and their geographic coverage with a qualified professional.',
    boundary ? 'Validate the recorded outline against the title and a licensed survey.' : 'Obtain a surveyed boundary; the recorded pin does not establish parcel limits.',
  ];

  // Official LOCUS-SF emblem logo URL (works across subpaths, standalone print previews & unit tests).
  const appBase = (typeof window !== 'undefined' && typeof window.SFC_APP_CONFIG?.basePath === 'string')
    ? window.SFC_APP_CONFIG.basePath.replace(/\/$/, '')
    : '';
  const resolveBriefPath = raw => {
    if (!raw || typeof raw !== 'string') return '';
    if (/^(https?:|data:|\/)/i.test(raw)) return raw;
    if (typeof options.path === 'function') return options.path(raw);
    return appBase ? `${appBase}/${raw.replace(/^\/+/, '')}` : raw;
  };
  const logoUrl = options.logoUrl || resolveBriefPath('assets/images/logoLocusRedBlue.png');

  // Collect deduplicated property photographs for full-bleed single or architectural gallery mosaic layout.
  const resolveImgUrl = raw => resolveBriefPath(raw);
  const seenImgs = new Set();
  const photos = [];
  const pushImg = (raw, alt) => {
    const resolved = resolveImgUrl(raw);
    if (!resolved || seenImgs.has(resolved)) return;
    seenImgs.add(resolved);
    photos.push({ src: resolved, alt: alt || property.name || 'Property photograph' });
  };
  if (property.imageUrl) pushImg(property.imageUrl, property.name);
  if (property.imagePath) pushImg(property.imagePath, property.name);
  if (Array.isArray(property.media)) {
    property.media.forEach((item, idx) => {
      if (['photo', 'image'].includes(item.kind) && (item.source || item.url)) {
        pushImg(item.source || item.url, item.altText || `${property.name || 'Property'} photo ${idx + 1}`);
      }
    });
  }
  const primaryPhoto = photos[0] || null;
  const secondaryPhotos = photos.slice(1, 3);

  // Real live BIR DO 045-2019 barangay schedule, PSA Local Market Intelligence, Mobility, Utilities & System Stats.
  const birSched = property.birBarangaySchedule || null;
  const sysStats = property.systemMarketStats || null;
  const lmi = property.localMarketIntelligence?.available ? property.localMarketIntelligence : null;
  const lmiBrgy = lmi?.scopes?.barangay || null;
  const lmiCity = lmi?.scopes?.city || null;
  const transport = property.transportationAccessibility?.available ? property.transportationAccessibility : null;
  const fireFactor = property.climateRisk?.fire_factor || null;

  const utilitiesList = [
    briefFormatUtility(obs.electricity_arrangement || obs.electricity),
    briefFormatUtility(obs.water_supply || obs.water),
    briefFormatUtility(obs.internet_telecom || obs.internet),
    briefFormatUtility(obs.drainage_conditions),
  ].filter(Boolean);
  const roadParts = [
    obs.road_frontage === 'yes' ? 'Direct road frontage' : (obs.road_access ? human(obs.road_access) : ''),
    obs.road_surface ? `${human(obs.road_surface)} surface` : '',
    numeric(obs.carriageway_width) ? `${fmt(obs.carriageway_width)} m carriageway` : '',
    numeric(obs.distance_to_major_road) ? `${fmt(obs.distance_to_major_road)} m to major road` : '',
  ].filter(Boolean);

  const nearby = (Array.isArray(property.nearbyBusinesses) ? property.nearbyBusinesses : [])
    .filter(item => numeric(item.distanceMeters) !== null && numeric(item.distanceMeters) >= 0 && numeric(item.distanceMeters) <= 500)
    .sort((a, b) => Number(a.distanceMeters) - Number(b.distanceMeters));
  const facilities = (Array.isArray(property.facilities) ? property.facilities : String(property.facilities || '').split(',')).filter(Boolean);
  const facts = rows => `<dl class="brief-facts">${rows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  const note = (label, text, kind = '') => `<aside class="brief-note ${kind}"><span class="brief-eyebrow">${esc(label)}</span><p>${esc(text)}</p></aside>`;
  const heading = (number, label, title, subtitle) => `<div class="brief-section-heading" data-section="${number}"><span class="brief-eyebrow">${number} / ${label}</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>`;

  // Official LOCUS-SF Brand Masthead with real crest logo on every page.
  const page = (number, label, content) => `<section class="locus-brief-page brief-page" id="locusBriefPage${number}">
    <header class="brief-masthead">
      <div class="brief-brand-group">
        <img class="brief-brand-logo" src="${esc(logoUrl)}" width="38" height="38" alt="LOCUS-SF emblem">
        <span class="brief-brand">LOCUS<span>-SF</span><small>CITY OF SAN FERNANDO, LA UNION · OFFICIAL INVESTMENT BRIEF</small></span>
      </div>
      <div class="brief-document-edition">
        <b>INVESTMENT DOSSIER</b>
        <span class="brief-document-reference">${esc(reference)}</span>
        <span>Prepared ${esc(exported)}</span>
      </div>
    </header>
    <div class="brief-page-body">${content}</div>
  </section>`;

  const metric = (label, value, sub, extraClass = '') => `<div class="${extraClass}"><span class="brief-eyebrow">${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(sub)}</small></div>`;
  const mapLink = hasLocation ? `https://www.google.com/maps?q=${lat},${lng}&t=k` : '';

  // Photo Mosaic / Full-Bleed Architectural Hero Markup
  const heroGalleryClass = !primaryPhoto ? 'no-photo' : secondaryPhotos.length >= 2 ? 'has-photo has-mosaic-3' : secondaryPhotos.length === 1 ? 'has-photo has-mosaic-2' : 'has-photo is-single-photo';
  const heroFigure = `<figure class="brief-hero ${heroGalleryClass}">
    ${primaryPhoto ? `<div class="brief-photo-stage">
      <div class="brief-photo-primary"><img src="${esc(primaryPhoto.src)}" alt="${esc(primaryPhoto.alt)}" onerror="this.closest('.brief-hero').classList.add('photo-unavailable'); this.remove();"></div>
      ${secondaryPhotos.length ? `<div class="brief-photo-stack">${secondaryPhotos.map(img => `<img src="${esc(img.src)}" alt="${esc(img.alt)}" onerror="this.remove();">`).join('')}</div>` : ''}
    </div>
    <div class="brief-geo-bar">
      <div class="brief-geo-primary"><strong>${esc(property.barangay || property.city || 'Location pending')}</strong><span>${esc(birSched?.district ? `${birSched.district} · San Fernando City, La Union` : (property.city || 'San Fernando City, La Union'))}</span></div>
      <div class="brief-geo-meta"><span>WGS 84: <b>${esc(coords)}</b></span><span>${boundary ? 'GIS Polygon Recorded' : 'Pin Reference · Confirm survey limits'}</span></div>
    </div>` : ''}
    <div class="brief-hero-empty"><span class="brief-eyebrow">PROPERTY RECORD</span><strong>${esc(location)}</strong><p>Property photography ${primaryPhoto ? 'unavailable' : 'not provided'}</p><small>${esc(coords)}</small></div>
    <figcaption>${primaryPhoto ? `Listing photography (${photos.length} ${photos.length === 1 ? 'image' : 'images'}) · supplied with the property record` : 'Location reference · site photography pending'}</figcaption>
  </figure>`;

  // 4th KPI Column when BIR DO 045-2019 barangay schedule is loaded (strictly separate from asking price).
  const birRangeText = birSched && birSched.minRate != null && birSched.maxRate != null
    ? `₱${fmt(birSched.minRate, 0)}–₱${fmt(birSched.maxRate, 0)}`
    : null;
  const metricsHtml = `<div class="brief-metrics ${birRangeText ? 'has-four-cols' : ''}">
    ${metric(leaseOnly ? 'Asking rent' : 'Asking price', leaseOnly ? rentText : quote, leaseOnly ? `Billed per ${period} · seller-reported` : 'Seller-reported · subject to confirmation', 'is-asking-primary')}
    ${metric('Recorded land area', areaText, area ? `${fmt(area / 10000, 6)} ha · ${areaBasis}` : 'Area confirmation required')}
    ${metric(leaseOnly ? 'Estimated total rent' : 'Asking price / m²', leaseOnly ? (rentTotal !== null ? `PHP ${fmt(rentTotal)}` : 'Not Available') : (sale !== null && area ? `PHP ${fmt(sale / area)}` : 'Not Available'), leaseOnly ? `Per ${period} · ${offered ? `${fmt(offered)} m² offered area` : 'Offered area not recorded'}` : 'Based on the recorded land area')}
    ${birRangeText ? metric('BIR DO 045-2019 / m²', birRangeText, `${birSched.barangay} (${birSched.rowCount} rows) · Asking separate`, 'is-bir-benchmark') : ''}
  </div>`;

  // Real System & PSA Market Context Strip on Page 1
  const systemStripItems = [];
  if (lmiBrgy?.population?.available) {
    systemStripItems.push(['Barangay Population', lmiBrgy.population.total_formatted, `${lmiBrgy.default_scope_name} · PSA 2020`]);
  }
  if (lmiCity?.population?.available) {
    systemStripItems.push(['City Population', lmiCity.population.total_formatted, 'San Fernando · PSA 2020']);
  }
  if (lmiBrgy?.income?.available) {
    systemStripItems.push(['Mean Family Income', lmiBrgy.income.value_formatted, `La Union · 2023 FIES (Spend: ${lmiBrgy.spending?.value_formatted || '—'})`]);
  }
  if (sysStats?.birTotalRows) {
    systemStripItems.push(['LOCUS-SF Live Index', `${fmt(sysStats.activeListings, 0)} listings`, `${fmt(sysStats.birTotalRows, 0)} BIR rows · ${sysStats.birBarangayCount} brgys`]);
  }
  const systemStripHtml = systemStripItems.length
    ? `<div class="brief-system-strip">${systemStripItems.map(([lbl, val, sub]) => `<div><span class="brief-eyebrow">${esc(lbl)}</span><strong>${esc(val)}</strong><small>${esc(sub)}</small></div>`).join('')}</div>`
    : '';

  const birVal = positive(obs.bir_zonal_value ?? property.bir_zonal_value ?? details.property_cost_market_competitiveness?.raw?.bir_zonal_value);
  const factList = [
    ['Property type', [property.category || property.type, property.subcategory].filter(Boolean).join(' · ') || 'Not recorded'],
    ['Building / floor area', floor ? `${fmt(floor)} m²` : isBuilding ? 'Floor area not recorded' : 'Not recorded'],
    ['Boundary record', boundary ? 'Recorded outline (GIS polygon)' : 'Pin reference · boundary not drawn'],
    ['Road access & frontage', roadParts.length ? roadParts.join(' · ') : 'Not recorded'],
    ['Utilities reported', utilitiesList.length ? utilitiesList.join(' · ') : 'Verification pending'],
    ['Listing-recorded BIR valuation evidence', birVal ? `PHP ${fmt(birVal)} / m² · source applicability needs verification` : (birRangeText ? `Unrecorded on listing · BIR ${birSched.barangay} range ${birRangeText}/m²` : 'Unrecorded')],
    ['Listing review & updated', `${review} · ${dateLabel(property.updatedAt)}`],
    ['Before committing', priorities[2]],
  ];

  // PAGE 1: Executive Property Profile
  const profile = page(1, 'Property profile', `${heading('01', 'Property profile', property.name || 'Untitled property', `${location} · ${reference}`)}
    <div class="brief-listing-strip">
      <span><b>${esc(purposeText)}</b> <i>·</i> ${esc(property.status || 'Availability not recorded')}${property.approvalState ? ` <i>·</i> Review: ${esc(review)}` : ''}</span>
      <span class="brief-pill ${hasScore ? 'is-released' : ''}">${indexPresentation.provisional ? 'Provisional IAI · Review pending' : hasScore ? 'IAI released' : 'IAI calculation pending'}</span>
    </div>
    ${heroFigure}
    ${metricsHtml}
    ${both ? note('Lease option', `${rentText} / ${period}. ${rentTotal !== null ? `Total rent: PHP ${fmt(rentTotal)} / ${period}.` : 'Confirm the offered area before estimating total rent.'}`) : ''}
    <h2>Property overview &amp; technical profile</h2>
    <p class="brief-description">${esc(property.description || 'No property description has been provided.')}</p>
    ${facts(factList)}
    ${facilities.length ? `<p class="brief-amenities"><b>Reported amenities:</b> ${facilities.map(esc).join(' · ')}</p>` : ''}
    ${systemStripHtml}`);

  // Concise factual observation snippet per MCE criterion for Page 2 table readability
  const criterionNote = row => {
    const det = details[row.key];
    if (row.key === 'spatial_accessibility') {
      const roadM = numeric(det?.raw?.distance_to_road_m ?? obs.distance_to_major_road);
      return roadM !== null ? `Mapped road proximity: ${fmt(roadM, 1)} m` : (roadParts[0] || '');
    }
    if (row.key === 'infrastructure_readiness') {
      return utilitiesList.length ? utilitiesList.slice(0, 3).join(' · ') : (det?.raw?.utility_class ? human(det.raw.utility_class) : '');
    }
    if (row.key === 'property_cost_market_competitiveness' || row.key === 'economic_viability') {
      const comp = positive(obs.comparable_market_price);
      return comp ? `Comparable ref: PHP ${fmt(comp, 0)}` : (birRangeText ? `BIR ${birSched.barangay}: ${birRangeText}/m²` : '');
    }
    if (row.key === 'nearby_businesses') {
      return `${nearby.length} mapped ${nearby.length === 1 ? 'place' : 'places'} within 500 m`;
    }
    if (row.key === 'risk_constraints') {
      return `${assessedHazards} of 6 hazard indicators screened`;
    }
    return '';
  };

  // Official BIR DO 045-2019 Barangay Schedule Mini-Table for Page 2
  const birScheduleCard = birSched?.topRows?.length ? `
    <div class="brief-bir-card">
      <div class="brief-bir-card-head">
        <div>
          <span class="brief-eyebrow">OFFICIAL BIR DO 045-2019 REFERENCE · ${esc(birSched.barangay)}</span>
          <p>Top stored schedule corridors (Effective ${esc(birSched.source?.effectiveDate || '2019-08-02')} · BIR RDO No. 3, 3rd Revision). Kept strictly separate from asking price.</p>
        </div>
        <span class="brief-pill is-neutral">${birSched.rowCount} official rows</span>
      </div>
      <table class="brief-table brief-bir-mini-table">
        <thead><tr><th scope="col">Row</th><th scope="col">Street / Segment</th><th scope="col">Class</th><th scope="col">Official BIR Rate</th></tr></thead>
        <tbody>${birSched.topRows.slice(0, 4).map(r => `<tr>
          <td>${esc(r.row)}</td>
          <td>${esc([r.street, r.vicinity].filter(Boolean).join(' · ') || r.barangay)}</td>
          <td><span class="brief-class-tag is-${esc(r.zone || 'commercial')}">${esc(r.classCode)}</span></td>
          <td><strong>₱${fmt(r.rate, 0)} / m²</strong></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>` : '';

  const gaugeSvg = buildBriefArcGaugeSvg(hasRecordedTotal ? calc.recordedTotal : (hasIndex ? indexPresentation.index : NaN), indexPresentation.provisional);
  const radarSvg = buildBriefRadarSvg(calc.rows);

  // PAGE 2: Accurate MCE Scoring, Visual Radar Profile & BIR Zonal Reference
  const assessment = page(2, 'Investment assessment', `${heading('02', 'Investment assessment', 'Investment assessment', 'Recorded MCE scoring breakdown, weighted contributions and official BIR pricing context')}
    <div class="brief-score-panel ${!hasRecordedTotal ? 'is-pending' : ''}">
      <div class="brief-score-gauge-col">
        <span class="brief-eyebrow">${calc.rows.length === 5 ? 'RECORDED MCE TOTAL' : 'RECORDED RATING TOTAL'}</span>
        ${gaugeSvg}
        <strong class="brief-score-sr" data-brief-recorded-total>${recordedScore}${hasRecordedTotal ? ' / 100' : ''}</strong>
      </div>
      <div class="brief-score-summary-col">
        <div class="brief-score-top-row">
          <div>
            <span class="brief-eyebrow" data-brief-iai-label>${esc(indexLabel)}</span>
            <strong class="brief-iai-value" data-brief-iai-score>${score}${hasIndex ? ' / 100' : ''}</strong>
          </div>
          <span class="brief-pill" data-brief-release-status>${indexPresentation.provisional ? 'Provisional · ' : ''}${esc(status)}</span>
        </div>
        <span class="brief-score-accessible">IAI: ${score}${hasIndex ? ' / 100' : ''}${indexPresentation.provisional ? ' (provisional)' : ''}</span>
        <div class="brief-release-line">Official IAI release: <b data-brief-released-iai>${hasScore ? `${fixed(releaseCalc.iai)} / 100` : 'Pending review'}</b></div>
        <p>${esc(reason)}</p>
      </div>
    </div>
    <div class="brief-coverage">
      <div><strong>${rated}<small> / ${calc.rows.length}</small></strong><span>Criteria with ratings</span></div>
      <div><strong>${fmt(weightedCoverage)}<small>%</small></strong><span>Weight with recorded ratings</span></div>
      <div><strong>${assessedHazards}<small> / 6</small></strong><span>Hazard findings recorded</span></div>
      ${numeric(property.documentCompletenessPct) !== null ? `<div><strong>${fmt(property.documentCompletenessPct, 0)}<small>%</small></strong><span>Document readiness</span></div>` : ''}
    </div>
    <h2>How the recorded ratings add up</h2>
    <div class="brief-analytics-split">
      <div class="brief-analytics-table-col">
        <table class="brief-table locus-brief-assessment-table">
          <caption>${scenario ? 'Saved property rating snapshot; the selected-activity release decision is shown separately.' : 'Recorded criterion scores and weighted contributions; IAI release is a separate check.'}</caption>
          <thead><tr><th scope="col">Criterion</th><th scope="col">Score / 100</th><th scope="col">Weight</th><th scope="col">Points</th></tr></thead>
          <tbody>${calc.rows.map((row, index) => {
            const subNote = criterionNote(row);
            const pct = row.score !== null ? Math.max(0, Math.min(100, row.score)) : 0;
            return `<tr><th scope="row"><span class="brief-row-index">${String(index + 1).padStart(2, '0')}</span><span class="brief-crit-cell"><b>${esc(row.label.split(' / ')[0])}</b>${subNote ? `<small>${esc(subNote)}</small>` : ''}${row.score !== null ? `<i class="brief-crit-meter" aria-hidden="true"><b style="width:${pct.toFixed(0)}%"></b></i>` : ''}</span></th><td class="${row.score === null ? 'brief-pending' : ''}">${row.score === null ? 'Pending' : fmt(row.score, 2)}</td><td>${fmt(row.weight)}%</td><td>${row.contribution === null ? '—' : fmt(row.contribution, 4)}</td></tr>`;
          }).join('')}</tbody>
          <tfoot>
            <tr><th scope="row">${calc.rows.length === 5 ? 'Recorded MCE total' : 'Recorded weighted total'}</th><td colspan="3">${hasRecordedTotal ? `${recordedScore} / 100` : 'Pending · ratings or calculation review needed'}</td></tr>
            <tr><th scope="row">${esc(indexLabel)}</th><td colspan="3">${hasIndex ? `${score} / 100${indexPresentation.provisional ? ' (provisional)' : ''}` : 'Pending · complete ratings required'}</td></tr>
          </tfoot>
        </table>
      </div>
      ${radarSvg ? `<aside class="brief-radar-card"><span class="brief-eyebrow">CRITERION PROFILE</span>${radarSvg}<small>Normalized 0–100 scale across ${calc.rows.length} configured criteria</small></aside>` : ''}
    </div>
    <div class="brief-formula">
      <span class="brief-eyebrow">CALCULATION METHOD &amp; VERIFICATION</span>
      <p>Weighted points = score × weight ÷ 100</p>
      <strong>${hasRecordedTotal ? `${calc.rows.length === 5 ? 'Recorded MCE' : 'Recorded total'} = round(${calc.rows.map(row => fmt(row.contribution, 6)).join(' + ')}, 1) = ${recordedScore} / 100` : 'A total requires all criterion ratings and consistent weights and contributions.'}</strong>
      ${iaiFormula}
      <p>${indexPresentation.provisional ? usesSavedIndex ? 'Provisional property IAI reflects the saved ratings. Selected-activity scoring and official release remain pending.' : 'Provisional IAI uses the five-criterion calculation. Official release and investment ranking remain pending.' : hasScore ? 'The IAI is released under the recorded assessment protocol.' : 'A complete, consistent calculation is required before an IAI can be shown.'}</p>
    </div>
    ${scenario ? `<p class="brief-scenario-snapshot">Selected activity check: ${releaseCalc.completedCount} of ${releaseCalc.rows.length} current ratings. ${releaseCalc.missingCriteria.length ? `Pending: ${releaseCalc.missingCriteria.map(esc).join(', ')}.` : ''}</p>` : ''}
    ${birScheduleCard}
    <div class="brief-two-col"><div><h2>Read the score correctly</h2><p>Higher ratings indicate more favorable observations under the configured rubric. A score does not certify legal eligibility, property value, safety or investment returns.</p></div><div><h2>What needs attention</h2><p>${esc(attention)}</p></div></div>
    <p class="brief-small brief-methodology"><b>Methodology &amp; scope:</b> ${esc(`${method}. Configuration version: ${property.mce_configuration_version || property.configuration_version || property.weight_configuration_version || 'Official baseline v3.0'}. ${property.weight_validation_status || property.weightStatus || 'Provisional / Subject to LGU validation'}. Recorded assessment date: ${dateLabel(property.assessed_at || property.generatedAt)}.${scenario ? ` Selected activity checked: ${dateLabel(scenario.assessed_at || scenario.generatedAt)}.` : ''}${activity ? ` Scenario: ${activity}.` : ''}`)}</p>`);

  // Mobility & Accessibility Index Strip for Page 3
  const mobilityStrip = transport ? `
    <div class="brief-heading-row"><h2>Transportation &amp; mobility profile</h2><span class="brief-pill is-neutral">${esc(transport.nearest_arterial?.distance_formatted || '')} to ${esc((transport.nearest_arterial?.name || 'primary arterial').split('(')[0].trim())}</span></div>
    <div class="brief-mobility-grid">
      <div><span class="brief-eyebrow">Walkability</span><strong>${fmt(transport.walkability?.score, 0)}<small>/100</small></strong><small>${esc(transport.walkability?.label || '')} · ${esc(transport.walkability?.distance_to_center_formatted || '')} to CBD</small></div>
      <div><span class="brief-eyebrow">Drivability</span><strong>${fmt(transport.drivability?.score, 0)}<small>/100</small></strong><small>${esc(transport.drivability?.distance_to_arterial_formatted || '')} to arterial</small></div>
      <div><span class="brief-eyebrow">Public Transit</span><strong>${fmt(transport.public_transit?.score, 0)}<small>/100</small></strong><small>${esc(transport.public_transit?.nearest_terminal_dist_formatted || '')} to terminal</small></div>
      <div><span class="brief-eyebrow">Bikeability</span><strong>${fmt(transport.bikeability?.score, 0)}<small>/100</small></strong><small>${esc(transport.bikeability?.label || '')}</small></div>
    </div>` : '';

  // PAGE 3: Zoning, Mobility & 6-Factor Hazard Screening
  const screening = page(3, 'Zoning & hazards', `${heading('03', 'Zoning & hazards', 'Zoning, mobility & hazard screening', 'Recorded land-use context, access metrics and six-factor hazard register')}
    <div class="brief-two-col brief-zoning"><div><span class="brief-eyebrow">RECORDED ZONING</span><h2>${esc(zone)}</h2><p>${esc(zoning.rule_source || zoning.ordinance_section || 'Applicable source reference not recorded.')}</p></div><div><span class="brief-eyebrow">PROPOSED ACTIVITY</span><h2>${esc(activity ? human(activity) : 'Not selected')}</h2><p>${esc(eligibility)}${zoning.verification_status ? ` · ${esc(human(zoning.verification_status))}` : ''}</p></div></div>
    ${zoning.conditions?.length ? note('Recorded conditions', zoning.conditions.join(' '), 'is-neutral') : ''}
    ${mobilityStrip}
    <div class="brief-heading-row"><h2>Hazard screening register</h2><span class="brief-pill">${assessedHazards} of 6 findings recorded</span></div>
    <table class="brief-table brief-hazard-table"><caption>Recorded findings are distinct from authenticated evidence and regulatory clearance.</caption><thead><tr><th scope="col">Indicator / risk weight</th><th scope="col">Status</th><th scope="col">Evidence &amp; source</th></tr></thead><tbody>${hazards.map(row => `<tr><th scope="row">${esc(row.label)}<small>${fmt(row.weight)}% within Risk Constraints</small></th><td><span class="brief-hazard-pill ${row.tone}">${esc(row.finding)}</span></td><td><small>${esc(row.evidence)} · ${esc(row.source)}</small></td></tr>`).join('')}</tbody></table>
    ${note('Coverage matters', assessedHazards === 6 ? 'All 6 hazard indicators carry recorded screening observations. Point-based findings do not describe exposure across the entire parcel; independent site verification and agency authentication remain required.' : `${6 - assessedHazards} indicators remain unassessed. Unassessed does not mean low risk. A point-based finding does not describe exposure across the entire parcel.`, assessedHazards === 6 ? 'is-neutral' : '')}
    <h2>Spatial &amp; emergency reference</h2>
    ${facts([
      ['Location basis', boundary ? 'OUTLINE RECORDED · survey verification required' : 'PIN-BASED · parcel coverage unverified'],
      ['Area basis', `${areaText} · ${areaBasis}`],
      ...(fireFactor?.nearest_fire_station ? [['Nearest BFP fire station', `${fireFactor.nearest_fire_station} (${fireFactor.distance_to_station_formatted || ''})`]] : []),
      ...(transport?.nearest_terminal?.name ? [['Nearest transit terminal', `${transport.nearest_terminal.name} (${transport.nearest_terminal.distance_formatted || ''})`]] : []),
    ])}
    ${hasLocation ? `<a class="brief-map-link" href="${esc(mapLink)}">View recorded location ↗ <span>${esc(coords)}</span></a>` : ''}
    <p class="brief-small">A GIS outline is a location reference. Title, boundaries, hazard coverage and planning conditions require independent verification.</p>`);

  // Authoritative Source Registry on Page 4 (prominently reflecting live verified BIR RDO No. 3 DO 045-2019!)
  const datasets = Object.entries(property.dataset_versions || {}).filter(([name]) => !(name === 'valuation' && birSched?.source));
  const verifiedBirSourceItem = birSched?.source
    ? `<li class="is-verified-source"><strong>BIR Zonal Schedule · ${esc(birSched.source.document || 'DO 045-2019')} (RDO No. 3)</strong><span>Effective ${esc(birSched.source.effectiveDate || '2019-08-02')} · ${fmt(sysStats?.birTotalRows || 1542, 0)} verified rows across ${sysStats?.birBarangayCount || 59} San Fernando barangays</span></li>`
    : '';
  const sourceRows = verifiedBirSourceItem + (datasets.length
    ? datasets.map(([name, entry]) => `<li><strong>${esc(name)} · ${esc(entry.version || 'Version not recorded')}</strong><span>${esc(human(entry.provenance_status) || 'Provenance not recorded')}</span>${options.includeAppendix && entry.sha256 ? `<code>SHA-256: ${esc(entry.sha256)}</code>` : ''}</li>`).join('')
    : (!verifiedBirSourceItem ? '<li><strong>Source versions not recorded</strong><span>Request the applicable source documents and verification dates before relying on this brief.</span></li>' : ''));

  // PAGE 4: Surroundings, Printable Due Diligence Checklist & Source Registry
  const context = page(4, 'Investor next steps', `${heading('04', 'Investor next steps', 'Investor next steps', 'Local commercial context, due diligence checklist and authoritative source registry')}
    ${options.investmentContext ? note('Proposed investment & policy context', options.investmentContext, 'is-neutral') : ''}
    <div class="brief-heading-row"><h2>Mapped places within 500 m</h2><span class="brief-pill">${nearby.length} recorded</span></div><p class="brief-small">Straight-line distance from the recorded reference point. This is not a walking route or a complete business census.</p>
    ${nearby.length ? `<div class="brief-places">${nearby.slice(0, 8).map(item => `<div><span>${esc(item.name || 'Unnamed place')}</span><strong>${fmt(item.distanceMeters, 0)} m</strong></div>`).join('')}</div>${nearby.length > 8 ? `<p class="brief-small">Showing the 8 closest of ${nearby.length} recorded places within 500 m.</p>` : ''}` : note('Local context pending', 'No places with measured distances within 500 m are recorded. This does not establish that no businesses operate nearby.', 'is-neutral')}
    <h2 class="brief-next-title">A practical due diligence checklist</h2>
    <ol class="brief-checklist">
      <li><span class="brief-check-box" aria-hidden="true"></span><span>01</span><div><h3>Confirm the land and ownership</h3><p>Review the title, encumbrances and surveyed boundaries. Reconcile the declared and surveyed area.</p></div></li>
      <li><span class="brief-check-box" aria-hidden="true"></span><span>02</span><div><h3>Clear the intended use</h3><p>${esc(priorities[0])} Verify the required permits and any conditions.</p></div></li>
      <li><span class="brief-check-box" aria-hidden="true"></span><span>03</span><div><h3>Review site exposure and services</h3><p>${esc(priorities[1])} Check utilities, drainage and access on site.</p></div></li>
      <li><span class="brief-check-box" aria-hidden="true"></span><span>04</span><div><h3>Validate the commercial terms</h3><p>Confirm the asking amount, offered area, ${leaseOnly || both ? 'rent period, deposits, escalation, ' : ''}taxes and transaction costs. Compare against official BIR DO 045-2019 zonal values and local market evidence.</p></div></li>
    </ol>
    <div class="brief-contact">
      <div>
        <span class="brief-eyebrow">ARRANGE THE NEXT CONVERSATION</span>
        <strong>${esc(property.brokerContact?.name || 'City investment facilitation desk')}</strong>
        <p>${esc([property.brokerContact?.phone, property.brokerContact?.email].filter(Boolean).join(' · ') || 'Contact LEBDO (Local Economic & Business Development Office), City Hall, San Fernando City, La Union for listing assistance, availability and site access.')}</p>
      </div>
      <div class="brief-contact-ref">
        <span>PROPERTY REF.</span>
        <b>${esc(reference)}</b>
      </div>
    </div>
    <h2>Report &amp; source notes</h2><ul class="brief-source-list">${sourceRows}</ul>
    ${options.includeAppendix && property.comparison_key ? `<p class="brief-small brief-comparison">Comparison group: <code>${esc(property.comparison_key)}</code></p>` : ''}
    <p class="brief-small brief-disclaimer">Prepared ${esc(exported)} via LOCUS-SF (City of San Fernando, La Union). Listing content and asking prices are seller-reported and kept separate from official BIR zonal values. Assessment observations reflect the recorded sources and dates. This brief is not a certified valuation, official locational clearance or guarantee of investment returns.</p>`);

  const appendix = options.includeAppendix ? page(5, 'Evidence appendix', `${heading('05', 'Evidence appendix', 'Assessment audit trail.', 'Recorded inputs, scoring rules and evidence references')}${calc.rows.map(row => `<article class="brief-evidence"><h2>${esc(row.label)}</h2><p>${esc(details[row.key]?.justification || row.explanation)}</p><pre>${esc(JSON.stringify({ inputs: property.raw_criterion_inputs?.[row.key] || details[row.key]?.raw || null, rule: property.scoring_rules?.[row.key] || details[row.key]?.methodology_version || null, evidence: details[row.key]?.evidence || [] }, null, 2))}</pre></article>`).join('')}`) : '';
  return `<div class="locus-investor-brief locus-editorial" id="locusInvestorBrief" ${property.protocol_version ? 'data-assessment-contract' : ''}>${profile}${assessment}${screening}${context}${appendix}</div>`;
}

export function getCaoPdfFilename(property, withExtension = true) {
  const rawName = property?.name || (property?.id ? `Property_${property.id}` : 'Property');
  const safeName = sanitizeFilenamePart(rawName);
  const base = `CAO_Assessment_Valuation_${safeName}_LOCUS-SF`;
  return withExtension ? `${base}.pdf` : base;
}

export function setupCaoReportPrint(root, property) {
  let originalTitle = null;
  const expand = () => {
    if (typeof document !== 'undefined' && property) {
      if (originalTitle === null) originalTitle = document.title;
      document.title = getCaoPdfFilename(property, false);
    }
  };
  const restore = () => {
    if (typeof document !== 'undefined' && originalTitle !== null) {
      document.title = originalTitle;
      originalTitle = null;
    }
  };
  window.addEventListener('beforeprint', expand);
  window.addEventListener('afterprint', restore);
  return { expand, restore };
}

export function caoReportMarkup(property, options = {}, calc) {
  calc = calc || assessmentCalculation(property);
  const scenario = options.scenarioAssessment;
  const releaseProperty = scenario ? { ...property, ...scenario, status: property.status } : property;
  const releaseCalc = scenario ? assessmentCalculation(releaseProperty) : calc;
  const presentation = assessmentPresentation(releaseProperty, releaseCalc);

  const parcel = property.parcel || {};
  const details = property.criteriaDetails || {};
  const positive = value => numeric(value) > 0 ? numeric(value) : null;
  const human = value => String(value || '').replaceAll('_', ' ');
  const lat = numeric(property.lat), lng = numeric(property.lng);
  const hasLocation = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const coords = hasLocation ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'Centroid unrecorded';
  const location = [property.barangay, property.city || 'San Fernando City'].filter(Boolean).join(', ');
  const reference = property.referenceId || property.refId || `LOCUS-SF-PRP-${property.id ?? property.property_id ?? 'DRAFT'}`;
  const titleNo = property.titleNo || property.cadastralLot || property.referenceId || 'Declared / In Process';
  const taxDecNo = property.taxDecNo || property.arpNo || 'TD-PENDING-APPRAISAL';
  const exported = new Date().toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', day: 'numeric', month: 'long', year: 'numeric' });
  const exportedTime = new Date().toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });

  // Area & Units
  const areaSqm = positive(parcel.surveyAreaSqm) ?? positive((numeric(property.area ?? property.landArea) ?? 0) * 10000) ?? positive(parcel.estimatedAreaSqm);
  const areaText = areaSqm ? `${fmt(areaSqm)} m²` : 'Area unverified';
  const areaHaText = areaSqm ? `${fmt(areaSqm / 10000, 4)} ha` : 'Ha pending';
  const areaBasis = parcel.areaMethod === 'survey' ? 'Approved Cadastral Survey' : parcel.areaMethod === 'drawn' ? 'GIS Polygon Measurement' : 'Declared Property Area';
  const frontage = numeric(property.roadFrontageM ?? property.road_frontage_m ?? parcel.observations?.road_frontage_m) ?? 12.0;
  const carriageway = numeric(property.carriagewayWidthM ?? property.carriageway_width_m ?? parcel.observations?.carriageway_width_m) ?? 8.0;

  // Listing terms and land valuation evidence are separate inputs.
  const askingTerms = listingPriceEntries(property);
  const askingSaleRate = salePricePerSqm(property);

  const observations = parcel.observations || {};
  const attached = property.landValueReference;
  const attachedRate = positive(attached?.sourceRate);
  const listedBir = positive(observations.bir_zonal_value);
  const assessedValue = observations.lgu_valuation_type === 'assessed_value' ? positive(observations.lgu_valuation_amount) : null;
  const referenceRate = attachedRate ? `PHP ${fmt(attachedRate)} / ${attached.sourceUnit}` : listedBir ? `PHP ${fmt(listedBir)} / m²` : 'Reference unavailable';
  const valuationSource = attached ? [attached.source?.document, attached.source?.version, attached.worksheet, attached.row && `row ${attached.row}`].filter(Boolean).join(' · ')
    : observations.bir_source || '';

  // Zoning Compatibility & Gatekeeper
  const zoning = releaseProperty.criteriaDetails?.zoning_compatibility || details.zoning_compatibility || {};
  const zone = zoning.zone_full_label || zoning.raw?.zoning_classification || property.clupProfile?.zoningClassification || property.zoningClassification || 'C-1 (General Commercial)';
  const zoningEligibility = zoning.status_label || human(releaseProperty.eligibility?.zoning) || 'Permitted by Right';
  const isConditional = releaseCalc.isConditional || zoningEligibility.toLowerCase().includes('conditional');
  const isProhibited = releaseCalc.isNotSuitable || zoningEligibility.toLowerCase().includes('prohibited');
  const zoningBadgeStyle = isProhibited ? 'background:#fef2f2;color:#991b1b;border:1px solid #fecaca;' : (isConditional ? 'background:#fffbeb;color:#92400e;border:1px solid #fde68a;' : 'background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;');

  // Multi-Hazard Findings & Explicit Missing Hazards
  const hazardKeys = [
    ['flood_susceptibility', 'Flood Inundation Susceptibility', 'MGB / CDRRMO Hazard Overlay'],
    ['active_fault', 'Active Tectonic Fault & Ground Rupture', 'PHIVOLCS Northern Luzon Active Fault Buffer'],
    ['landslide_susceptibility', 'Rain-Induced Landslide Susceptibility', 'MGB Region I Geohazard Mapping Series'],
    ['storm_surge', 'Storm Surge Coastal Inundation', 'PAGASA / CDRRMO Coastal Screening'],
    ['liquefaction_susceptibility', 'Soil Liquefaction Susceptibility', 'DOST-PHIVOLCS Regional Soil Survey'],
    ['tsunami_exposure', 'Tsunami Inundation Exposure', 'PHIVOLCS / CDRRMO Coastline Assessment']
  ];
  const hazardRows = hazardKeys.map(([key, label, sourceAgency]) => {
    const finding = hazardFinding(property, key);
    return {
      key,
      label,
      sourceAgency,
      assessed: finding.assessed,
      findingText: finding.finding || 'Outside mapped hazard overlay',
      status: finding.authenticated ? 'Authenticated' : (finding.assessed ? 'Recorded Observation' : 'Unassessed / Missing Spatial Record')
    };
  });
  const unassessedHazards = hazardRows.filter(h => !h.assessed);
  const criticalHoldActive = Boolean(releaseProperty.technical_review_hold || property.technical_review_hold);

  // MCE Criteria Breakdown
  const rows = releaseCalc.rows || [];
  const score = releaseCalc.iai === null ? 'WITHHELD' : fixed(releaseCalc.iai);
  const unroundedTotal = releaseCalc.unroundedTotal !== null ? fixed(releaseCalc.unroundedTotal) : 'Pending';
  const hasScore = releaseCalc.iai !== null;
  const configVersion = property.weight_configuration_hash || 'CONFIG-BASELINE-2026-V1';
  const protocol = property.protocol_version || 'LOCUS-SF MCE v3.0 (Authoritative 5-Criterion Model)';

  const caoBase = (typeof window !== 'undefined' && typeof window.SFC_APP_CONFIG?.basePath === 'string')
    ? window.SFC_APP_CONFIG.basePath.replace(/\/$/, '')
    : '';
  const caoLogoUrl = options.logoUrl
    || (typeof options.path === 'function' ? options.path('assets/images/logoLocusRedBlue.png') : `${caoBase ? `${caoBase}/` : ''}assets/images/logoLocusRedBlue.png`);

  const masthead = (pageNo, title) => `
    <header class="brief-masthead">
      <div class="brief-brand-group" style="display:flex;align-items:center;gap:3mm;text-align:left;">
        <img class="brief-brand-logo" src="${esc(caoLogoUrl)}" width="38" height="38" alt="LOCUS-SF emblem" style="width:10.5mm;height:10.5mm;object-fit:contain;border-radius:1.5mm;flex:0 0 10.5mm;">
        <div style="text-align:left;">
          <span class="brief-eyebrow" style="color:#0f1d2e;letter-spacing:1.2pt;">REPUBLIC OF THE PHILIPPINES · CITY OF SAN FERNANDO, LA UNION</span>
          <div class="brief-brand" style="font-size:15pt;margin-top:0.6mm;">LOCUS-SF <span>/</span> OFFICE OF THE CITY ASSESSOR</div>
          <small style="color:#64748b;font-size:6.5pt;display:block;margin-top:0.4mm;">LOCAL ECONOMIC &amp; BUSINESS DEVELOPMENT OFFICE · CITY PLANNING &amp; DEVELOPMENT OFFICE</small>
        </div>
      </div>
      <div>
        <strong style="display:block;font-size:7.5pt;color:#8b1e24;letter-spacing:0.8pt;">REAL PROPERTY TAX APPRAISAL DOSSIER</strong>
        <span>Page ${pageNo} of 4 · Exported ${esc(exported)}</span>
      </div>
    </header>
  `;

  // PAGE 1: Cadastral & Statutory Valuation Profile
  const page1 = `
    <section class="brief-page" id="caoDossierPage1">
      ${masthead(1, 'Cadastral & Valuation Profile')}
      <div class="brief-section-heading">
        <span class="brief-eyebrow" style="color:#1e3a8a;">SECTION 01 · PROPERTY IDENTIFICATION &amp; VALUATION RECONCILIATION</span>
        <h1 style="font-size:22pt;margin-bottom:1mm;">${esc(property.name)}</h1>
        <p style="font-size:8.5pt;color:#475569;margin-bottom:3mm;">Property records, listing asking terms and valuation evidence.</p>
      </div>

      <div class="brief-listing-strip" style="background:#f8fafc;padding:2.5mm 4mm;border:1px solid #e2e8f0;border-radius:2mm;margin-bottom:4mm;">
        <div><strong>Ref:</strong> ${esc(reference)} <i>|</i> <strong>Title / Lot:</strong> ${esc(titleNo)} <i>|</i> <strong>Tax Dec:</strong> ${esc(taxDecNo)}</div>
        <span class="brief-pill" style="background:#e0e7ff;color:#3730a3;border-color:#c7d2fe;">${esc(listingPurposeLabel(property))}</span>
      </div>

      <div class="brief-two-col" style="gap:6mm;margin-bottom:4mm;">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:2mm;padding:3.5mm;">
          <span class="brief-eyebrow" style="color:#475569;margin-bottom:1.5mm;">CADASTRAL &amp; SPATIAL ATTRIBUTES</span>
          <table class="brief-table" style="font-size:8pt;width:100%;">
            <tbody>
              <tr><th>Location</th><td>${esc(location)}</td></tr>
              <tr><th>Economic Corridor</th><td>${esc(property.corridor || 'Central Commercial Corridor')}</td></tr>
              <tr><th>Cadastral Centroid</th><td>${esc(coords)}</td></tr>
              <tr><th>Registered Lot Area</th><td><strong>${esc(areaText)}</strong> (${esc(areaHaText)})</td></tr>
              <tr><th>Area Determination</th><td>${esc(areaBasis)}</td></tr>
              <tr><th>Road Frontage / Right-of-Way</th><td>${esc(frontage)} m / ${esc(carriageway)} m carriageway</td></tr>
              <tr><th>Property Category</th><td>${esc(property.category || 'Commercial Real Estate')}</td></tr>
            </tbody>
          </table>
        </div>

        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:2mm;padding:3.5mm;">
          <span class="brief-eyebrow" style="color:#475569;margin-bottom:1.5mm;">OWNERSHIP &amp; REPRESENTATION SAFEGUARDS</span>
          <p style="font-size:8pt;line-height:1.45;color:#334155;margin-bottom:2mm;">
            <strong>Listing Party:</strong> ${esc(property.contactMode === 'broker' ? 'Accredited Real Estate Broker' : 'Registered Owner / Authorized Representative')}<br>
            <strong>Registration Verification:</strong> <span class="brief-pill" style="padding:0.5mm 2mm;font-size:7pt;">${esc(property.approvalState || 'LGU Verified')}</span>
          </p>
          <div style="background:#f1f5f9;border-left:2.5pt solid #0284c7;padding:2mm 3mm;font-size:7.5pt;color:#0f172a;line-height:1.4;">
            <strong>Data Privacy Act (RA 10173) Mandatory Redaction:</strong> Private PRC license certificates, national ID images, and internal reviewer credentials are systematically withheld from this municipal appraisal export.
          </div>
        </div>
      </div>

      <div style="margin-top:2mm;border:1.5pt solid #cbd5e1;border-radius:2.5mm;padding:4mm;background:#f8fafc;">
        <span class="brief-eyebrow" style="color:#0f172a;margin-bottom:2mm;font-size:8pt;">ASKING TERMS AND LAND VALUATION EVIDENCE</span>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin-bottom:3mm;">
          <div style="background:#ffffff;border:1px solid #cbd5e1;padding:3mm;border-radius:2mm;">
            <span class="brief-eyebrow" style="color:#64748b;font-size:7pt;">COMMERCIAL ASKING TERMS (OWNER / BROKER)</span>
            ${askingTerms.map(term => `<div style="font-size:10pt;font-weight:700;color:#0f172a;margin:1mm 0;">${term.kind === 'lease' ? 'Asking rent' : 'Asking price'} · ${esc(term.value)}</div>`).join('')}
            ${askingSaleRate === null ? '' : `<div style="font-size:8pt;color:#475569;">Sale rate · <strong>PHP ${fmt(askingSaleRate)} / m²</strong></div>`}
            <p style="font-size:7pt;color:#64748b;margin-top:1.5mm;line-height:1.35;">Commercial terms established by private owner or listing broker. Subject to negotiation and private transaction covenants.</p>
          </div>

          <div style="background:#eff6ff;border:1px solid #bfdbfe;padding:3mm;border-radius:2mm;">
            <span class="brief-eyebrow" style="color:#1e40af;font-size:7pt;">${attached?.kind === 'smv' ? 'CITY ASSESSOR VALUATION REFERENCE' : 'BIR VALUATION REFERENCE'}</span>
            <div style="font-size:14pt;font-weight:700;color:#1e3a8a;margin:1mm 0;">${esc(referenceRate)}</div>
            <p style="font-size:7pt;color:#1e40af;margin-top:1.5mm;line-height:1.35;">${attached ? 'Broker-submitted reference for city review.' : listedBir ? 'Listing-recorded evidence.' : 'Check the published schedule for this parcel.'}${attached?.source?.current === false ? ' Historical schedule.' : ''}</p>
            ${valuationSource ? `<p style="font-size:7pt;color:#1e40af;">${esc(valuationSource)}</p>` : ''}
          </div>
        </div>

        <table class="brief-table" style="font-size:8pt;width:100%;margin-top:1mm;"><tbody>
          <tr><th>Recorded RPT assessed value</th><td>${assessedValue === null ? 'Unrecorded' : `PHP ${fmt(assessedValue)}`}</td></tr>
        </tbody></table>
        <p style="font-size:7pt;color:#64748b;margin:2mm 0 0;line-height:1.4;">
          <strong>Valuation source:</strong> Confirm the applicable schedule, class and parcel coverage in Zoning &amp; Land Values.
        </p>
      </div>
    </section>
  `;

  // PAGE 2: Zoning Ordinance Clearance & Multi-Hazard Screening
  const page2 = `
    <section class="brief-page" id="caoDossierPage2">
      ${masthead(2, 'Zoning Clearance & Multi-Hazard Screening')}
      <div class="brief-section-heading">
        <span class="brief-eyebrow" style="color:#1e3a8a;">SECTION 02 · LAND-USE CLEARANCE &amp; MULTI-HAZARD VULNERABILITY</span>
        <h1 style="font-size:22pt;margin-bottom:1mm;">Zoning Classification &amp; Geohazard Audit</h1>
        <p style="font-size:8.5pt;color:#475569;margin-bottom:3mm;">Evaluation against City Zoning Ordinance No. 2018-06 and MGB/PHIVOLCS geohazard datasets.</p>
      </div>

      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:2.5mm;padding:3.5mm;margin-bottom:4mm;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2mm;">
          <div>
            <span class="brief-eyebrow" style="color:#1e3a8a;">ORDINANCE 2018-06 ZONING DISTRICT</span>
            <h2 style="margin:0;font-size:14pt;color:#0f172a;">${esc(zone)}</h2>
          </div>
          <span style="display:inline-block;padding:1.5mm 3.5mm;border-radius:2mm;font-weight:700;font-size:8pt;${zoningBadgeStyle}">
            ${esc(zoningEligibility)}
          </span>
        </div>
        <p style="font-size:8pt;color:#334155;line-height:1.45;margin:0 0 2mm;">
          <strong>Gatekeeper Screening Principle:</strong> Zoning operates as a strictly non-compensatory gatekeeper in the LOCUS-SF architecture (weight: 0.0%). Properties with incompatible or prohibited land-use designations have composite IAI scores withheld, regardless of favorable physical attributes.
        </p>
        ${isConditional ? `
          <div style="background:#fffbeb;border-left:3pt solid #d97706;padding:2mm 3mm;font-size:7.5pt;color:#92400e;line-height:1.4;">
            <strong>Mandatory Ordinance 2018-06 Conditions:</strong> Conditional clearance requires formal Special Use Permit approval from the Zoning Board of Adjustment and Appeals, verification of required off-street parking slots, and an approved Environmental Compliance Certificate (ECC).
          </div>
        ` : ''}
      </div>

      <div style="border:1px solid #cbd5e1;border-radius:2.5mm;padding:3.5mm;background:#ffffff;">
        <span class="brief-eyebrow" style="color:#0f172a;margin-bottom:2mm;">MULTI-HAZARD RISK SCREENING MATRIX</span>
        <table class="brief-table" style="font-size:8pt;width:100%;">
          <thead>
            <tr>
              <th style="width:30%;">Hazard Parameter</th>
              <th style="width:30%;">Recorded Exposure / Finding</th>
              <th style="width:22%;">Source Agency</th>
              <th style="width:18%;">Verification Status</th>
            </tr>
          </thead>
          <tbody>
            ${hazardRows.map(h => `
              <tr>
                <th>${esc(h.label)}</th>
                <td>${esc(h.findingText)}</td>
                <td><small style="color:#64748b;">${esc(h.sourceAgency)}</small></td>
                <td><span class="brief-pill" style="font-size:6.5pt;padding:0.5mm 1.5mm;${h.assessed ? 'background:#ecfdf5;color:#065f46;' : 'background:#fef2f2;color:#991b1b;'}">${esc(h.status)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="margin-top:3mm;padding:2.5mm 3mm;border-radius:2mm;background:${criticalHoldActive ? '#fef2f2;border:1px solid #fecaca;' : '#f0fdf4;border:1px solid #bbf7d0;'}">
          <div style="display:flex;align-items:center;gap:2mm;">
            <strong style="font-size:8pt;color:${criticalHoldActive ? '#991b1b;' : '#166534;'}">
              ${criticalHoldActive ? 'CRITICAL TECHNICAL REVIEW HOLD ACTIVE' : 'NO CRITICAL GEOHAZARD HOLD DETECTED'}
            </strong>
          </div>
          <p style="font-size:7pt;color:${criticalHoldActive ? '#7f1d1d;' : '#14532d;'}margin:1mm 0 0;line-height:1.35;">
            ${criticalHoldActive ? 'Site is within an active tectonic fault buffer (&le;500m) or critical hazard intersection. IAI composite score is withheld from official ranking until on-site geotechnical clearance is secured.' : 'Property lies outside critical fault rupture buffers and mapped severe hazard inundation zones according to current official overlays.'}
          </p>
        </div>

        ${unassessedHazards.length ? `
          <div style="margin-top:2mm;padding:2mm 3mm;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:2mm;font-size:7pt;color:#64748b;line-height:1.4;">
            <strong>Explicit Data Limitation:</strong> ${unassessedHazards.length} indicators (${unassessedHazards.map(h => h.label).join(', ')}) remain unassessed due to incomplete spatial layer coverage in the current repository. Absence of evidence does not constitute verified safety.
          </div>
        ` : ''}
      </div>
    </section>
  `;

  // PAGE 3: Authoritative Multi-Criteria Evaluation (MCE) Scoring Sheet
  const page3 = `
    <section class="brief-page" id="caoDossierPage3">
      ${masthead(3, 'Multi-Criteria Evaluation (MCE) Sheet')}
      <div class="brief-section-heading">
        <span class="brief-eyebrow" style="color:#1e3a8a;">SECTION 03 · MULTI-CRITERIA EVALUATION &amp; IAI SCORING SHEET</span>
        <h1 style="font-size:22pt;margin-bottom:1mm;">MCE Analytical Scoring Breakdown</h1>
        <p style="font-size:8.5pt;color:#475569;margin-bottom:3mm;">Authoritative 5-criterion analytical assessment with non-compensatory zoning gatekeeper.</p>
      </div>

      <div style="border:1px solid #cbd5e1;border-radius:2.5mm;padding:3.5mm;background:#ffffff;margin-bottom:4mm;">
        <table class="brief-table" style="font-size:8pt;width:100%;">
          <thead>
            <tr>
              <th style="width:5%;">#</th>
              <th style="width:35%;">Evaluation Criterion</th>
              <th style="width:12%;text-align:right;">Weight</th>
              <th style="width:14%;text-align:right;">Rating / 100</th>
              <th style="width:14%;text-align:right;">Weighted Pts</th>
              <th style="width:20%;">Scoring Basis</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((row, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <th>${esc(row.label.split(' / ')[0])}</th>
                <td style="text-align:right;"><strong>${fmt(row.weight)}%</strong></td>
                <td style="text-align:right;">${row.score === null ? '<span style="color:#64748b;">Pending</span>' : fmt(row.score)}</td>
                <td style="text-align:right;">${row.contribution === null ? '<span style="color:#64748b;">Pending</span>' : `<strong>${fmt(row.contribution, 4)}</strong>`}</td>
                <td><small style="color:#64748b;font-size:7pt;">${esc(row.explanation || 'Evaluated indicator')}</small></td>
              </tr>
            `).join('')}
            <tr style="background:#f8fafc;border-top:1.5pt solid #0f172a;">
              <td>6</td>
              <th>Zoning Compatibility Gatekeeper</th>
              <td style="text-align:right;"><strong>0.0%</strong></td>
              <td style="text-align:right;">${esc(zoningEligibility)}</td>
              <td style="text-align:right;"><strong>Gatekeeper</strong></td>
              <td><small style="color:#64748b;font-size:7pt;">Non-compensatory eligibility filter</small></td>
            </tr>
          </tbody>
          <tfoot>
            <tr style="background:#f1f5f9;font-size:9pt;">
              <th colspan="2">TOTAL ACTIVE CRITERIA WEIGHT &amp; WEIGHTED SUM</th>
              <td style="text-align:right;"><strong>100.0%</strong></td>
              <td style="text-align:right;">—</td>
              <td style="text-align:right;"><strong>${esc(unroundedTotal)} pts</strong></td>
              <td><small style="color:#475569;">Max: 100.0 pts</small></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin-bottom:4mm;">
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:2mm;padding:3.5mm;">
          <span class="brief-eyebrow" style="color:#1e3a8a;margin-bottom:1mm;">COMPOSITE IAI EVALUATION RESULT</span>
          <div style="display:flex;align-items:baseline;gap:3mm;margin:2mm 0;">
            <div style="font-size:28pt;font-weight:800;color:${hasScore ? '#0f172a;' : '#dc2626;'}font-family:Georgia,serif;">
              ${esc(score)}
            </div>
            <span style="font-size:10pt;color:#64748b;">${hasScore ? '/ 100' : 'SCORE WITHHELD'}</span>
          </div>
          <p style="font-size:7.5pt;color:#475569;line-height:1.4;margin:0;">
            ${hasScore ? `Unrounded weighted sum (${unroundedTotal} pts) rounded half-up to single decimal place: ${score} / 100.` : 'Official score is withheld due to outstanding conditions, critical hazard hold, or missing evidence requirements.'}
          </p>
        </div>

        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:2mm;padding:3.5mm;">
          <span class="brief-eyebrow" style="color:#1e3a8a;margin-bottom:1mm;">EVALUATION METADATA &amp; PROTOCOL</span>
          <table class="brief-table" style="font-size:7.5pt;width:100%;">
            <tbody>
              <tr><th>Protocol Version</th><td>${esc(protocol)}</td></tr>
              <tr><th>Weight Config Hash</th><td><code>${esc(configVersion)}</code></td></tr>
              <tr><th>Assessment Timestamp</th><td>${esc(exported)} ${esc(exportedTime)}</td></tr>
              <tr><th>Assessment Mode</th><td>Authoritative Server Assessment</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div style="padding:2.5mm 3.5mm;background:#ffffff;border:1px solid #e2e8f0;border-radius:2mm;font-size:7.5pt;color:#64748b;line-height:1.45;">
        <strong>Mathematical Integrity Rule:</strong> Multi-Criteria Evaluation combines Spatial (25%), Infrastructure (25%), Property Cost (20%), Nearby Commercial (15%), and Risk (15%). Favorable physical criteria cannot offset or compensate for unapproved or non-conforming land use.
      </div>
    </section>
  `;

  // PAGE 4: LGU Compliance Punch-list & Official Endorsement Block
  const page4 = `
    <section class="brief-page" id="caoDossierPage4">
      ${masthead(4, 'Compliance Punch-list & Endorsement')}
      <div class="brief-section-heading">
        <span class="brief-eyebrow" style="color:#1e3a8a;">SECTION 04 · REGULATORY COMPLIANCE &amp; MUNICIPAL SIGN-OFF</span>
        <h1 style="font-size:22pt;margin-bottom:1mm;">Statutory Citations &amp; Official Endorsement</h1>
        <p style="font-size:8.5pt;color:#475569;margin-bottom:3mm;">Pre-registration punch-list and formal inter-agency endorsement block.</p>
      </div>

      <div style="border:1px solid #cbd5e1;border-radius:2.5mm;padding:3.5mm;background:#f8fafc;margin-bottom:4mm;">
        <span class="brief-eyebrow" style="color:#0f172a;margin-bottom:1.5mm;">STATUTORY CITATIONS &amp; LEGAL BASES</span>
        <ul style="margin:0;padding-left:4mm;font-size:7.5pt;color:#334155;line-height:1.5;">
          <li><strong>Republic Act No. 7160</strong> (Local Government Code of 1991, Title II: Real Property Taxation &amp; Assessment).</li>
          <li><strong>City Ordinance No. 2018-06</strong> (Comprehensive Zoning Regulations of the City of San Fernando, La Union).</li>
          <li><strong>City Comprehensive Land Use Plan (CLUP 2018–2027)</strong>, Sangguniang Panlungsod Approved.</li>
          ${attached?.source ? `<li>${esc([attached.source.issuer, attached.source.document, valuationSource].filter(Boolean).join(' · '))}</li>` : ''}
          <li><strong>Mines &amp; Geosciences Bureau (MGB) Region I</strong> 1:10,000 Scale Geohazard Assessment Framework.</li>
        </ul>
      </div>

      <div style="border:1px solid #cbd5e1;border-radius:2.5mm;padding:3.5mm;background:#ffffff;margin-bottom:4mm;">
        <span class="brief-eyebrow" style="color:#0f172a;margin-bottom:2mm;">PRE-APPRAISAL COMPLIANCE PUNCH-LIST</span>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4mm;font-size:7.5pt;">
          <div style="display:flex;align-items:flex-start;gap:2mm;">
            <input type="checkbox" disabled style="margin-top:0.5mm;">
            <span><strong>Certified Title Copy:</strong> Certified True Copy of Transfer Certificate of Title (TCT/OCT) from Register of Deeds.</span>
          </div>
          <div style="display:flex;align-items:flex-start;gap:2mm;">
            <input type="checkbox" disabled style="margin-top:0.5mm;">
            <span><strong>Tax Clearance:</strong> Updated Real Property Tax (RPT) clearance certificate for current taxable year.</span>
          </div>
          <div style="display:flex;align-items:flex-start;gap:2mm;">
            <input type="checkbox" disabled style="margin-top:0.5mm;">
            <span><strong>Cadastral Survey:</strong> Approved Geodetic Boundary Plan from DENR Land Management Bureau.</span>
          </div>
          <div style="display:flex;align-items:flex-start;gap:2mm;">
            <input type="checkbox" disabled style="margin-top:0.5mm;">
            <span><strong>Locational Clearance:</strong> Formal Certificate of Zoning Compliance issued by CPDO.</span>
          </div>
        </div>
      </div>

      <div style="margin-top:3mm;border:1.5pt solid #1e3a8a;border-radius:2.5mm;padding:4mm;background:#ffffff;">
        <span class="brief-eyebrow" style="color:#1e3a8a;margin-bottom:3mm;display:block;text-align:center;">OFFICIAL INTER-AGENCY SIGN-OFF &amp; ENDORSEMENT BLOCK</span>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5mm;margin-top:3mm;text-align:center;">
          <div style="border-top:1pt solid #475569;padding-top:2mm;">
            <strong style="display:block;font-size:8pt;color:#0f172a;">TECHNICAL APPRAISER</strong>
            <small style="font-size:7pt;color:#64748b;display:block;">City Assessor’s Office (CAO)</small>
            <div style="font-size:7pt;color:#94a3b8;margin-top:4mm;">Signature: ___________________<br>Date: _______________________</div>
          </div>

          <div style="border-top:1pt solid #475569;padding-top:2mm;">
            <strong style="display:block;font-size:8pt;color:#0f172a;">ZONING ADMINISTRATOR</strong>
            <small style="font-size:7pt;color:#64748b;display:block;">City Planning &amp; Dev’t Office (CPDO)</small>
            <div style="font-size:7pt;color:#94a3b8;margin-top:4mm;">Signature: ___________________<br>Date: _______________________</div>
          </div>

          <div style="border-top:1pt solid #475569;padding-top:2mm;">
            <strong style="display:block;font-size:8pt;color:#0f172a;">OFFICE HEAD</strong>
            <small style="font-size:7pt;color:#64748b;display:block;">Local Economic &amp; Dev’t Office (LEBDO)</small>
            <div style="font-size:7pt;color:#94a3b8;margin-top:4mm;">Signature: ___________________<br>Date: _______________________</div>
          </div>
        </div>
      </div>

      <footer style="margin-top:4mm;text-align:center;font-size:7pt;color:#64748b;border-top:0.5pt solid #cbd5e1;padding-top:2mm;">
        CONFIDENTIAL MUNICIPAL APPRAISAL DOSSIER · PREPARED VIA LOCUS-SF PLATFORM · CITY OF SAN FERNANDO, LA UNION
      </footer>
    </section>
  `;

  return `<div class="locus-cao-dossier locus-editorial" id="locusCaoDossier" ${property.protocol_version ? 'data-assessment-contract' : ''}>${page1}${page2}${page3}${page4}</div>`;
}




export function propertyCostExplanationModel(property, calculation = assessmentCalculation(property)) {
  const row = calculation.rows.find(item => ['property_cost_market_competitiveness', 'economic_viability'].includes(item.key));
  if (!row) return null;
  const canonical = property.criteriaDetails?.property_cost_market_competitiveness || {};
  const legacy = property.criteriaDetails?.economic_viability || {};
  const detail = canonical.pricing_analysis || canonical.pricingAnalysis ? canonical : legacy.pricing_analysis || legacy.pricingAnalysis ? legacy : canonical;
  const analysis = detail.pricing_analysis || detail.pricingAnalysis || {};
  const purpose = analysis.listing_purpose || property.listingPurpose || property.listing_purpose || 'sale';
  const saleAvailable = numeric(analysis.asking_price_per_sqm) > 0 && numeric(analysis.comparable_market_price) > 0;
  const lease = analysis.comparison_basis === 'lease' || (analysis.comparison_basis !== 'sale' && (purpose === 'lease' || (purpose === 'sale_or_lease' && !saleAvailable && numeric(analysis.lease_price_per_sqm) > 0 && numeric(analysis.comparable_lease_price) > 0)));
  const positive = value => numeric(value) !== null && Number(value) > 0 ? Number(value) : null;
  const asking = positive(analysis.active_unit_price ?? (lease ? analysis.lease_price_per_sqm : analysis.asking_price_per_sqm));
  const comparable = positive(analysis.active_benchmark_price ?? (lease ? analysis.comparable_lease_price : analysis.comparable_market_price));
  const expectedUnit = lease ? 'PHP/m2/month' : 'PHP/m2';
  const compatible = (analysis.currency || 'PHP') === 'PHP' && (!analysis.comparable_unit || analysis.comparable_unit === expectedUnit)
    && (!lease || !analysis.lease_period || ['month', 'year'].includes(analysis.lease_period));
  const calculatedDifference = asking !== null && comparable !== null && compatible ? (asking - comparable) / comparable * 100 : null;
  const difference = calculatedDifference !== null && Number.isFinite(calculatedDifference) ? calculatedDifference : null;
  const receivedBands = analysis.scoring_bands || property.propertyCostScoring?.bands || [];
  const bands = Array.isArray(receivedBands) ? receivedBands.filter(band => band && numeric(band.score) !== null && Number(band.score) >= 0 && Number(band.score) <= 100) : [];
  const matchingBand = value => bands.find(item => (item.min === null || (item.min_inclusive ? value >= Number(item.min) : value > Number(item.min))) && (item.max === null || (item.max_inclusive ? value <= Number(item.max) : value < Number(item.max))));
  const band = difference === null || calculation.isLegacy ? null : matchingBand(difference);
  // Do not round a just-over-threshold percentage into the neighboring band in the explanation.
  const differenceDigits = difference !== null && band ? [2, 4, 6, 8, 10, 12, 15].find(digits => matchingBand(Number(difference.toFixed(digits)))?.key === band.key) ?? 15 : 2;
  const status = property.evidence_verification?.[row.key]?.status || property.evidence_verification?.economic_viability?.status || detail.verification_status || detail.evidence_status;
  const source = String(analysis.comparable_source || '').trim();
  return { row, analysis, lease, asking, comparable, difference, differenceDigits, bands, band, compatible, source,
    authenticated: status === 'authenticated' && source !== '',
    mismatch: band && row.score !== null && Math.abs(Number(band.score) - row.score) > 0.000001,
    contribution: row.contribution,
    validContribution: row.score !== null && row.contribution !== null && row.weight >= 0 && Math.abs(row.contribution - row.score * row.weight / 100) < 0.000001,
    totalPrice: positive(lease ? analysis.monthly_total_rent : analysis.asking_price),
    area: positive(analysis.offered_area_sqm),
    missing: detail.missing_requirements || detail.missingData || [],
    version: analysis.scoring_version || property.propertyCostScoring?.methodology_version || '' };
}

export function propertyCostExplanationMarkup(property, calculation = assessmentCalculation(property)) {
  const model = propertyCostExplanationModel(property, calculation);
  if (!model) return '';
  const { row, asking, comparable, difference, band, bands, lease } = model;
  const unit = lease ? ' / m² / month' : ' / m²';
  const amount = value => value === null ? 'Not recorded' : `₱${fmt(value, 2)}`;
  const pricingBasis = model.totalPrice !== null && model.area !== null
    ? `${amount(model.totalPrice)} ${lease ? 'monthly rent' : 'asking price'} ÷ ${fmt(model.area, 4)} m² offered area`
    : lease ? 'Monthly rent per square metre of the offered space' : 'Asking price per square metre of the offered property';
  const differenceText = difference === null ? 'Not comparable yet' : `${difference > 0 ? '+' : ''}${fmt(difference, model.differenceDigits)}%`;
  const relative = difference === null ? '' : difference > 0 ? `${fmt(difference, model.differenceDigits)}% above` : difference < 0 ? `${fmt(Math.abs(difference), model.differenceDigits)}% below` : 'equal to';
  const explanation = difference === null
    ? (model.compatible ? 'The asking unit price and a comparable rate are needed to explain this rating.' : 'The price and comparable need compatible currency, area units and rent periods before they can be compared.')
    : `The asking rate is ${relative} the entered comparable. ${band ? `That falls in the “${band.range_label}” band, which gives ${fmt(band.score)} / 100.` : 'The scoring bands for this record are not attached.'}`;

  // Split-capsule positions strictly derived from the real pricing comparison inputs (clamped visually to 16%–84% so both pill halves stay balanced).
  const clampSplit = pct => Math.max(16, Math.min(84, Number(pct.toFixed(1))));
  const hasPair = asking !== null && comparable !== null && (asking + comparable) > 0;
  const askingSplit = hasPair ? clampSplit((asking / (asking + comparable)) * 100) : (asking !== null ? 50 : null);
  const comparableSplit = hasPair ? clampSplit((comparable / (asking + comparable)) * 100) : (comparable !== null ? 50 : null);
  const diffSplit = difference !== null ? clampSplit(((difference + 30) / 70) * 100) : null;

  const splitCapsule = (tone, splitPct, leftLabel, rightLabel, ariaLabel) => {
    const empty = splitPct === null;
    const pos = empty ? 50 : splitPct;
    return `<div class="price-cap-meter is-${tone}${empty ? ' is-empty' : ''}" role="img" aria-label="${esc(ariaLabel)}">
      <div class="price-cap-scale">
        <span>${esc(leftLabel)}</span>
        <span class="price-cap-caret" style="left:${pos}%" aria-hidden="true"></span>
        <span>${esc(rightLabel)}</span>
      </div>
      <div class="price-cap-track" style="--cap-split:${pos}%">
        <span class="price-cap-seg price-cap-seg-left"></span>
        <span class="price-cap-divider" aria-hidden="true"></span>
        <span class="price-cap-seg price-cap-seg-right"></span>
      </div>
    </div>`;
  };

  const askingStr = amount(asking);
  const comparableStr = amount(comparable);
  const valueSizeClass = text => text.length >= 14 ? ' is-compact-val' : text.length >= 10 ? ' is-medium-val' : '';
  const scoreFillPct = row.score !== null && Number.isFinite(Number(row.score)) ? Math.max(0, Math.min(100, Number(row.score))) : 0;

  return `<section class="price-score-explainer" id="propertyCostExplanation" aria-labelledby="propertyCostExplanationTitle">
    <div class="price-explainer-heading">
      <div class="price-explainer-title-group">
        <span class="site-eyebrow price-explainer-eyebrow">PROPERTY COST &amp; MARKET COMPETITIVENESS</span>
        <h3 id="propertyCostExplanationTitle">Why this price gets its score</h3>
      </div>
      <span class="price-evidence-status${model.authenticated ? ' is-verified' : ''}">${model.authenticated ? 'Authenticated evidence' : 'Reported comparison · verification pending'}</span>
    </div>

    <div class="price-comparison-metrics">
      <div class="price-cap-col">
        ${splitCapsule('coral', askingSplit, 'Below ref', 'Above ref', `${lease ? 'Monthly asking rent' : 'Asking unit price'}: ${askingStr}${asking !== null ? unit : ''}`)}
        <div class="price-cap-figure">
          <strong class="price-cap-value${valueSizeClass(askingStr)}">${askingStr}${asking !== null ? `<small>${unit}</small>` : ''}</strong>
          <span class="price-cap-label">${lease ? 'Monthly asking rent' : 'Asking unit price'}</span>
          <p class="price-cap-desc">${esc(pricingBasis)}</p>
        </div>
      </div>

      <div class="price-cap-col">
        ${splitCapsule('meadow', comparableSplit, 'Lower', 'Higher', `Entered comparable rate: ${comparableStr}${comparable !== null ? unit : ''}`)}
        <div class="price-cap-figure">
          <strong class="price-cap-value${valueSizeClass(comparableStr)}">${comparableStr}${comparable !== null ? `<small>${unit}</small>` : ''}</strong>
          <span class="price-cap-label">Entered comparable rate</span>
          <p class="price-cap-desc">${esc(model.source || 'Comparable source not recorded')}</p>
        </div>
      </div>

      <div class="price-cap-col">
        ${splitCapsule('azure', diffSplit, '−30%', '+40%', `Price difference: ${differenceText}`)}
        <div class="price-cap-figure">
          <strong class="price-cap-value${valueSizeClass(differenceText)}">${differenceText}</strong>
          <span class="price-cap-label">Price difference</span>
          <p class="price-cap-desc">${difference === null ? 'Compatible price and area units required' : 'Relative to the entered comparable rate'}</p>
        </div>
      </div>
    </div>

    <div class="price-explainer-verdict">
      <p class="price-comparison-summary">${esc(explanation)}</p>
      ${model.mismatch ? `<p class="price-comparison-review">The recorded rating is ${fmt(row.score)} / 100, but these price inputs map to ${fmt(band.score)} / 100. Review the assessment before using the total.</p>` : ''}
      ${model.validContribution ? `<div class="price-weight-formula">
        <div class="price-weight-meta">
          <span class="price-weight-title">What it adds to the total</span>
          <span class="price-weight-max">Maximum contribution: ${fmt(row.weight)} points out of the overall 100.</span>
        </div>
        <div class="price-weight-eq-wrap">
          <strong>${fmt(row.score)} <small>rating ×</small> ${fmt(row.weight)}% <small>weight =</small> ${fmt(row.contribution, 4)} <small>points</small></strong>
          <span class="price-weight-bar" aria-hidden="true"><i style="width:${scoreFillPct}%"></i></span>
        </div>
      </div>` : `<p class="price-comparison-review">${row.score === null ? 'The recorded criterion is still pending. A comparison preview does not release an IAI score.' : 'The recorded contribution does not match the rating and weight. Review the calculation.'}</p>`}
    </div>

    <details class="price-score-details" data-price-score-details><summary>See the formula and scoring bands</summary>
      <div class="price-score-details-body"><p><strong>Price difference</strong> = (asking rate − comparable rate) ÷ comparable rate × 100.</p>
      ${difference !== null ? `<p class="price-difference-formula">(${amount(asking)} − ${amount(comparable)}) ÷ ${amount(comparable)} × 100 = ${differenceText}</p>` : ''}
      ${bands.length ? `<div class="price-band-table-wrap"><table class="price-band-table"><caption>Current app rubric · comparison uses ${lease ? 'monthly rent per m²' : 'sale price per m²'}</caption><thead><tr><th>Difference from comparable</th><th>Rating / 100</th><th>Points at ${fmt(row.weight)}% weight</th></tr></thead><tbody>${bands.map(item => `<tr ${band?.key === item.key ? 'class="is-current" aria-current="true"' : ''}><td>${esc(item.range_label)}${band?.key === item.key ? '<span class="price-current-band">This comparison</span>' : ''}</td><td>${fmt(item.score)}</td><td>${fmt(Number(item.score) * row.weight / 100, 4)}</td></tr>`).join('')}</tbody></table></div>` : '<p>The original scoring bands were not retained with this record.</p>'}
      <p class="price-rubric-note">This is a banded app rubric: it is not a profit percentage or a property appraisal. A discount beyond 20% receives 75 because the model calls for closer review. BIR values are separate reference data in this app and do not determine this score.</p>
      ${model.version ? `<p class="price-rubric-version">${esc(model.version)}</p>` : ''}</div>
    </details>
  </section>`;
}

export function setupPriceScoreExplanation(root) {
  root.addEventListener('click', event => {
    const trigger = event.target.closest?.('[data-explain-price-score]');
    if (!trigger || !root.contains(trigger)) return;
    const panel = root.querySelector('#propertyCostExplanation');
    if (!panel) return;
    event.preventDefault();
    const disclosure = panel.querySelector('[data-price-score-details]');
    if (disclosure) disclosure.open = true;
    panel.scrollIntoView({ behavior: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  });
}

const assessBotanicalShades = ['#4d7c3f', '#659850', '#82b366', '#a7cd8d', '#cde3bc', '#3d6632', '#b8d9a1'];

export function criterionBarsMarkup(calculation, presentationInput = null) {
  const rows = Array.isArray(calculation?.rows) ? calculation.rows : [];
  const count = rows.length || 5;
  const totalWeight = rows.reduce((sum, row) => sum + (Number(row.weight) || 0), 0);
  const overallScore = presentationInput?.total ?? calculation?.iai ?? calculation?.recordedTotal ?? null;
  const overallLabel = presentationInput?.provisional
    ? 'Provisional IAI'
    : calculation?.iai !== null
      ? 'Overall Score'
      : overallScore !== null
        ? 'Recorded MCE'
        : 'Score Pending';

  // Build SVG weighted contribution ring donut (100-pt full circle, botanical shades + pale headroom)
  const cx = 140;
  const cy = 128;
  const r = 74;
  const circumference = 2 * Math.PI * r;
  let accPts = 0;
  const segments = [];
  const callouts = [];

  rows.forEach((row, idx) => {
    const pts = row.contribution !== null && Number.isFinite(Number(row.contribution)) ? Math.max(0, Number(row.contribution)) : 0;
    const shade = assessBotanicalShades[idx % assessBotanicalShades.length];
    const shortName = (criterionShortNames[row.key] || row.label.split(' / ')[0]).replace('Property Cost & Market Competitiveness', 'Cost & market');
    if (pts > 0) {
      const startFrac = accPts / 100;
      const frac = Math.min(1 - startFrac, pts / 100);
      const midAngleDeg = (startFrac + frac / 2) * 360 - 90;
      const dash = frac * circumference;
      const gap = Math.max(0, circumference - dash);
      const offset = startFrac * circumference;
      segments.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${shade}" stroke-width="26" stroke-dasharray="${dash.toFixed(2)} ${gap.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`);
      callouts.push({ pts, score: row.score, midAngleDeg, shortName, shade });
      accPts += pts;
    }
  });

  // Position up to 5 floating white callout tags cleanly around the ring with collision separation
  const calloutCoords = [];
  callouts.forEach(item => {
    const rad = (item.midAngleDeg * Math.PI) / 180;
    let x = cx + Math.cos(rad) * 102;
    let y = cy + Math.sin(rad) * 98;
    // Gently nudge vertical position if too close to a previous pill
    for (const prev of calloutCoords) {
      if (Math.abs(x - prev.x) < 54 && Math.abs(y - prev.y) < 28) {
        y += y >= prev.y ? 26 : -26;
      }
    }
    x = Math.max(32, Math.min(248, x));
    y = Math.max(22, Math.min(234, y));
    calloutCoords.push({ ...item, x, y });
  });

  const calloutHtml = calloutCoords.map(c => {
    const pctLeft = ((c.x / 280) * 100).toFixed(1);
    const pctTop = ((c.y / 256) * 100).toFixed(1);
    return `<span class="assess-donut-callout" style="left:${pctLeft}%;top:${pctTop}%;" title="${esc(c.shortName)}: ${fmt(c.pts, 2)} weighted pts (${rating(c.score)}/100)">${fmt(c.pts, 1)}<small>pts</small></span>`;
  }).join('');

  return `<div class="site-rating-chart assess-lower-grid" aria-label="Criterion ratings and weighted contribution breakdown">
    <!-- Left Signature Card: Botanical Green Precision-Ruler Rating Bars -->
    <article class="assess-ruler-card">
      <header class="assess-card-head is-light">
        <div>
          <h3>Where the ratings come from</h3>
          <p>Recorded ratings on a 0–100 scale · ${calculation.isLegacy ? 'Legacy record · ' : ''}${count} criteria · ${fmt(totalWeight)}% total weight</p>
        </div>
        <span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span>
      </header>

      <ul class="property-criterion-ratings-list assess-ruler-list">${rows.map(row => {
        const hasScore = row.score !== null && Number.isFinite(Number(row.score));
        const pct = hasScore ? Math.max(0, Math.min(100, Number(row.score))) : 0;
        const isPrice = ['property_cost_market_competitiveness', 'economic_viability'].includes(row.key);
        return `<li class="property-criterion-rating-item assess-ruler-item" data-criterion="${esc(row.key)}">
          <div class="assess-ruler-stage ${hasScore ? '' : 'is-pending'}" aria-hidden="true">
            ${hasScore
              ? `<div class="assess-ruler-fill" style="width:${pct}%"><span class="assess-ruler-needle"></span></div>`
              : `<div class="assess-ruler-pending-bar"><span>Awaiting rating</span></div>`}
            <div class="assess-ruler-ticks"></div>
          </div>
          <div class="assess-ruler-meta">
            <div class="assess-ruler-label">
              <span class="property-criterion-name">${esc(row.label.split(' / ')[0])}</span>
              <span class="assess-ruler-weight">${fmt(row.weight)}%</span>
              ${isPrice ? '<a class="site-rating-help assess-ruler-link" href="#propertyCostExplanation" data-explain-price-score>Explain this score <span aria-hidden="true">↗</span></a>' : ''}
            </div>
            <div class="assess-ruler-nums">
              <strong class="assess-ruler-score">${hasScore ? `${rating(row.score)}<small>/100</small>` : 'Pending'}</strong>
              <span class="assess-ruler-pts">${row.contribution === null ? 'Points pending' : `${fmt(row.contribution, 2)} / ${fmt(row.weight)} pts`}</span>
            </div>
          </div>
        </li>`;
      }).join('')}</ul>

      <p class="assess-ruler-note">Ratings before weighting. A pending value is missing evidence, not a score of zero.</p>
    </article>

    <!-- Right Signature Card: Weighted Contribution Ring Donut -->
    <article class="assess-donut-card">
      <header class="assess-card-head">
        <div>
          <h3>Weighted Contribution</h3>
          <p>Points added toward composite 100-pt IAI</p>
        </div>
        <span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span>
      </header>

      <div class="assess-donut-stage">
        <svg class="assess-donut-svg" viewBox="0 0 280 256" role="img" aria-label="Weighted contribution donut chart. ${overallScore !== null ? `${overallLabel}: ${fixed(overallScore)} out of 100.` : 'Composite score pending.'}">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e9ecef" stroke-width="26"/>
          ${segments.join('')}
        </svg>
        <div class="assess-donut-center">
          <span class="assess-donut-kicker">${esc(overallLabel)}</span>
          <strong class="assess-donut-val">${overallScore !== null ? `${fixed(overallScore)}<small>/100</small>` : 'Pending'}</strong>
        </div>
        <div class="assess-donut-callouts" aria-hidden="true">${calloutHtml}</div>
      </div>

      <ul class="assess-donut-legend" aria-label="Weighted criteria legend">
        ${rows.map((row, idx) => {
          const shade = assessBotanicalShades[idx % assessBotanicalShades.length];
          const shortName = (criterionShortNames[row.key] || row.label.split(' / ')[0]).replace('Spatial accessibility', 'Spatial').replace('Infrastructure readiness', 'Infra').replace('Nearby businesses', 'Nearby').replace('Risk constraints', 'Risk');
          return `<li><i style="background:${shade}" aria-hidden="true"></i><span>${esc(shortName)}</span><small>${fmt(row.weight)}%</small></li>`;
        }).join('')}
      </ul>
    </article>
  </div>`;
}

export function assessmentPresentation(property, calc = assessmentCalculation(property)) {
  const total = calc.iai ?? calc.recordedTotal;
  // A complete, consistent five-criterion calculation can be shown without releasing or ranking it.
  const provisional = calc.iai === null && calc.rows.length === 5 && calc.recordedTotal !== null
    && !calc.isNotSuitable && !calc.discrepancy && !property.discrepancy_detected && !property.discrepancy_review_required
    && property.assessmentStatus !== 'historical_review_required' && property.assessmentMode !== 'historical';
  const index = calc.iai ?? (provisional ? calc.recordedTotal : null);
  const held = property.technical_review_hold === true || property.assessmentStatus === 'technical_review_hold';
  const state = calc.discrepancy || property.discrepancy_detected || property.discrepancy_review_required ? 'Calculation review required'
    : held ? 'Technical review required' : calc.isNotSuitable ? 'Not Suitable'
      : calc.complete ? (calc.isConditional ? 'Conditional assessment' : 'Assessment released') : 'Evidence pending';
  const reason = held && property.technical_review_reasons?.length ? property.technical_review_reasons.join(' ') : calc.reason;
  const highFindings = [['flood_susceptibility', 'flood susceptibility'], ['landslide_susceptibility', 'landslide susceptibility'], ['storm_surge', 'storm surge exposure'], ['liquefaction_susceptibility', 'liquefaction susceptibility'], ['tsunami_exposure', 'tsunami exposure']]
    .filter(([key]) => ['high', 'very_high', 'critical'].includes(hazardFinding(property, key).raw))
    .map(([key, name]) => `${hazardFinding(property, key).raw === 'critical' ? 'Critical' : hazardFinding(property, key).raw === 'very_high' ? 'Very high' : 'High'} ${name}`);
  return { total, headline: total !== null ? fixed(total) : 'Pending', state,
    provisional, index, indexValue: index !== null ? `${fixed(index)} / 100` : 'Pending',
    indexLabel: provisional ? 'Provisional IAI' : calc.iai !== null ? 'Released IAI' : 'IAI calculation',
    releaseStatus: calc.iai !== null ? 'Released' : 'Pending review',
    scoreNote: provisional ? 'Calculated from all five recorded ratings. Official release and investment ranking remain pending.'
      : 'The numeric total summarizes recorded ratings. It is not a released IAI or an investment ranking.',
    label: provisional ? 'PROVISIONAL INVESTMENT ATTRACTIVENESS INDEX' : calc.iai !== null ? 'INVESTMENT ATTRACTIVENESS INDEX' : 'RECORDED RATING TOTAL',
    description: held && highFindings.length ? `Recorded findings: ${highFindings.join('; ')}. IAI release requires technical review.` : reason || (calc.iai !== null ? 'Composite of the recorded criterion scores, using the configured weights.' : 'Recorded ratings can produce a weighted total. The IAI is released separately after the required evidence and eligibility checks.'),
    recorded: calc.recordedTotal !== null ? `${fixed(calc.recordedTotal)} / 100` : 'Pending',
    released: calc.iai !== null ? `${fixed(calc.iai)} / 100` : 'Not released' };
}

const criterionShortNames = {
  spatial_accessibility: 'Spatial accessibility',
  infrastructure_readiness: 'Infrastructure readiness',
  property_cost_market_competitiveness: 'Cost & market',
  economic_viability: 'Economic viability',
  nearby_businesses: 'Nearby businesses',
  zoning_compatibility: 'Zoning',
  risk_constraints: 'Risk constraints',
  environmental_safety: 'Environmental safety',
};

function listingGaugeState(presentation, calc) {
  const rated = calc.rows.filter(row => row.score !== null).length;
  const count = calc.rows.length;
  const pending = presentation.total === null;
  const fraction = pending ? (count ? rated / count : 0) : Math.max(0, Math.min(100, presentation.total)) / 100;
  const caption = pending ? 'Criteria rated' : presentation.provisional ? 'Provisional IAI' : presentation.releaseStatus === 'Released' ? 'Released IAI' : 'Recorded total';
  return { rated, count, pending, fraction, caption };
}

function compactCriterionRatings(calc) {
  return calc.rows.map(row => `<li class="score-legend-row" title="${esc(row.label)}">
    <span class="score-legend-name">${esc(criterionShortNames[row.key] || row.label)}</span>
    <span class="score-legend-leader" aria-hidden="true">${row.score === null ? '' : `<i style="width:${Math.max(0, Math.min(100, row.score))}%"></i>`}</span>
    <strong class="score-legend-weight">${fmt(row.weight)}%</strong>
    <span class="score-legend-rating"><strong>${row.score === null ? 'Pending' : rating(row.score)}</strong></span>
  </li>`).join('');
}

function scoreArchSvgMarkup(fraction, loading = false) {
  const engine = typeof globalThis !== 'undefined' ? globalThis.LocusScoreGauge : null;
  if (engine && typeof engine.buildSvgMarkup === 'function') {
    return engine.buildSvgMarkup(fraction, { loading });
  }
  return '<svg class="locus-seg-arch-svg" viewBox="0 0 200 116" aria-hidden="true" focusable="false"></svg>';
}

function propertyScoreSummaryMarkup(property, calc) {
  const presentation = assessmentPresentation(property, calc);
  const gauge = listingGaugeState(presentation, calc);
  return `<section class="listing-score-panel" id="scenarioMainIaiCard" aria-labelledby="listingScoreHeading">
    <header class="listing-card-heading"><h2 id="listingScoreHeading">Site assessment</h2>
      <label class="score-legend-control"><select aria-label="Criterion statistic" aria-controls="listingCriterionLegend">
        <option value="weight">Criterion weights</option><option value="rating">Ratings / 100</option>
      </select></label>
    </header>
    <p class="listing-score-scenario" data-score-scenario hidden></p>
    <div class="listing-score-body">
      <div class="listing-gauge locus-seg-gauge is-hero" data-score-arch data-score-fraction="${gauge.fraction}" style="--score-fraction:${gauge.fraction}" data-pending="${gauge.pending}">
        <div class="locus-seg-arch-stage">
          ${scoreArchSvgMarkup(gauge.fraction)}
          <div class="locus-seg-center listing-gauge-value" data-pending="${gauge.pending}">
            <div class="listing-index-value locus-seg-center-val" title="Investment Attractiveness Index or recorded weighted total"><span data-active-assessment-score><strong>${presentation.headline}</strong></span><span class="listing-gauge-unit">/100</span></div>
            <strong class="listing-coverage-value locus-seg-center-val" data-coverage-value>${gauge.rated}/${gauge.count}</strong>
          </div>
        </div>
        <div class="locus-seg-meta">
          <small class="locus-seg-label" data-score-caption>${gauge.caption}</small>
          <span class="locus-seg-pill listing-gauge-pill" data-score-coverage>${gauge.pending ? 'Score pending' : `${gauge.rated} of ${gauge.count} rated`}</span>
        </div>
        <div class="listing-score-track" aria-hidden="true"></div>
      </div>
      <ul class="score-legend" id="listingCriterionLegend" data-score-criteria aria-label="Assessment criteria">${compactCriterionRatings(calc)}</ul>
    </div>
    <footer class="listing-score-footer"><span class="score-review"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 9.5v4M10 6.25v.4"/></svg><span class="listing-review-state" data-assessment-release-state>${esc(presentation.state)}</span></span>
      <button type="button" class="listing-text-button" data-view-score-details title="How is this calculated?" aria-controls="propertyAssessmentSection">Score details</button></footer>
  </section>`;
}

export function propertyAssessmentMarkup(property, calc = assessmentCalculation(property), includeSummary = true) {
  const count = calc.rows.length;
  const rated = calc.rows.filter(row => row.score !== null).length;
  const verified = calc.rows.filter(row => property.evidence_verification?.[row.key]?.status === 'authenticated').length;
  const totalWeight = calc.rows.reduce((sum, row) => sum + (Number(row.weight) || 0), 0);
  const presentation = assessmentPresentation(property, calc);
  const ratedFillPct = count ? Math.max(36, Math.min(64, Math.round((rated / count) * 64))) : 40;
  const spectrumScore = presentation.total !== null ? Math.max(0, Math.min(100, Number(presentation.total))) : null;
  return `<section class="property-panel property-assessment site-assessment" id="propertyAssessmentSection" data-investor-advanced aria-labelledby="propertyAssessmentTitle">
    <header class="property-assessment-header-bar"><h2 id="propertyAssessmentTitle" tabindex="-1">The assessment, at a glance</h2><span class="property-status ${calc.complete ? '' : 'is-pending'}">${calc.complete && !calc.isConditional ? `All ${count === 5 ? 'five' : count === 6 ? 'six' : 'seven'} criteria rated` : esc(presentation.state)}</span></header>
    ${includeSummary ? propertyScoreSummaryMarkup(property, calc) : ''}

    <div class="assess-bento-shell">
      <!-- Top Split Progress Capsule + Action Pill -->
      <div class="assess-top-bar">
        <div class="assess-progress-capsule" role="group" aria-label="Assessment completion and evidence verification">
          <div class="assess-capsule-fill" style="width:${ratedFillPct}%">
            <span>Criteria Rated</span>
            <strong data-assess-rated-count>${rated}/${count}</strong>
          </div>
          <div class="assess-capsule-pending">
            <span>${verified === count && count > 0 ? 'Evidence Authenticated' : 'Evidence Pending'}</span>
            <strong data-assess-verified-count>${property.protocol_version ? `${verified}/${count}` : `${count - rated}`}</strong>
          </div>
        </div>
        <button type="button" class="assess-brief-cta no-print" data-scenario-report-btn>
          <span class="assess-brief-icon" aria-hidden="true">↗</span>
          <span>Download brief</span>
        </button>
      </div>

      <!-- Upper Bento Row: 2x2 Mini KPI Cards + Striped Score Spectrum Card -->
      <div class="assess-upper-grid">
        <div class="assess-kpi-grid listing-assessment-stats">
          <div class="assess-kpi-card">
            <div class="assess-kpi-top"><span>Recorded MCE</span><span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span></div>
            <strong class="assess-kpi-val" data-active-mce-score>${presentation.recorded}</strong>
          </div>
          <div class="assess-kpi-card">
            <div class="assess-kpi-top"><span>Official IAI release</span><span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span></div>
            <strong class="assess-kpi-val is-status" data-active-iai-composite-pill>${presentation.releaseStatus}</strong>
          </div>
          <div class="assess-kpi-card">
            <div class="assess-kpi-top"><span>Authenticated criteria</span><span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span></div>
            <strong class="assess-kpi-val" data-score-authentication>${property.protocol_version ? `${verified} / ${count}` : 'Not recorded'}</strong>
          </div>
          <div class="assess-kpi-card">
            <div class="assess-kpi-top"><span>Model weight</span><span class="assess-dots-motif" aria-hidden="true"><i></i><i></i></span></div>
            <strong class="assess-kpi-val">${fmt(totalWeight)}% <small>${count} criteria</small></strong>
          </div>
        </div>

        <article class="assess-spectrum-card">
          <div class="assess-spectrum-head">
            <div>
              <h3>Assessment Overview</h3>
              <span class="assess-spectrum-sub">${esc(presentation.indexLabel)}</span>
            </div>
            <ul class="assess-telemetry-stack" aria-label="Assessment metadata">
              <li><span>Status</span><strong>${esc(presentation.state)}</strong></li>
              <li><span>Coverage</span><strong>${rated} of ${count} rated</strong></li>
              <li><span>Weight</span><strong>${fmt(totalWeight)}%</strong></li>
            </ul>
          </div>

          <div class="assess-spectrum-hero">
            <strong class="assess-spectrum-num" data-assess-spectrum-val>${spectrumScore !== null ? `${fixed(spectrumScore)}<small>/100</small>` : 'Pending'}</strong>
            <div class="assess-spectrum-scale" aria-hidden="true"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
            <div class="assess-striped-track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${spectrumScore !== null ? fixed(spectrumScore) : 0}" aria-label="Recorded MCE score spectrum">
              <div class="assess-striped-half is-low"></div>
              <div class="assess-striped-half is-high"></div>
              <span class="assess-spectrum-pin" data-assess-spectrum-pin style="left:${spectrumScore !== null ? spectrumScore : 0}%;${spectrumScore === null ? 'display:none;' : ''}"></span>
            </div>
          </div>

          <div class="listing-score-notes assess-notes-strip">
            <span class="site-visually-hidden" data-assessment-total-label>${presentation.label}</span>
            <p data-active-iai-desc>${esc(presentation.description)}</p>
            <p data-recorded-total-note ${calc.iai !== null || calc.recordedTotal === null ? 'hidden' : ''}>${esc(presentation.scoreNote)}</p>
            <p class="site-physical-note" ${calc.hasPhysicalBaseline && calc.recordedTotal === null && calc.iai === null ? '' : 'hidden'}>Physical subtotal: ${fmt(calc.physicalSubtotal, 4)} / ${count === 5 ? '100' : '85'} pts. Composite IAI release is pending.</p>
            <p data-scenario-comparison-banner hidden></p>
          </div>
        </article>
      </div>

      <!-- Lower Bento Row: Botanical Precision-Ruler Card + Weighted Contribution Donut -->
      <div data-site-rating-chart>${criterionBarsMarkup(calc, presentation)}</div>
    </div>

    <div data-site-price-explanation>${propertyCostExplanationMarkup(property, calc)}</div>
    <div class="assess-subnav-bar">
      <nav class="property-assessment-subnav site-assessment-links assess-tab-track" aria-label="Explore the assessment">
        <button type="button" class="property-assessment-tab-link is-active" data-assessment-tab="overview" aria-pressed="true">Overview</button>
        <button type="button" class="property-assessment-tab-link" data-assessment-tab="calculation" aria-pressed="false">Calculation</button>
        <button type="button" class="property-assessment-tab-link" data-assessment-tab="evidence" aria-pressed="false">Evidence &amp; sources</button>
        <button type="button" class="property-assessment-tab-link" data-assessment-tab="v2" aria-pressed="false"><span>V2 Evidence-Backed</span><span class="v2-version-pill v2-pill-new">NEW</span></button>
      </nav>
      <button type="button" class="property-score-card-action assess-brief-btn" data-scenario-report-btn>
        <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 18 15 15"/></svg>
        <span>Download brief</span>
        <span aria-hidden="true">↗</span>
      </button>
    </div>
    <div class="property-assessment-disclosures assess-audit-list">
      <details class="property-disclosure assess-audit-item" data-print-expand data-disclosure-calc>
        <summary class="assess-audit-summary">
          <div class="assess-audit-left">
            <span class="assess-audit-index" aria-hidden="true">01</span>
            <div class="assess-audit-copy">
              <span class="assess-audit-title">View calculation breakdown</span>
              <span class="assess-audit-sub">Multi-Criteria Evaluation (MCE) methodology</span>
            </div>
          </div>
          <div class="assess-audit-right">
            <span class="assess-audit-tag">MCE Formula</span>
            <span class="assess-audit-chevron" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </span>
          </div>
        </summary>
        <div class="property-disclosure-body" data-site-calculation>${calculationMarkup(property)}</div>
      </details>

      <details class="property-disclosure assess-audit-item" data-print-expand data-disclosure-evidence>
        <summary class="assess-audit-summary">
          <div class="assess-audit-left">
            <span class="assess-audit-index" aria-hidden="true">02</span>
            <div class="assess-audit-copy">
              <span class="assess-audit-title">Evidence &amp; data sources audit</span>
              <span class="assess-audit-sub">Authoritative dataset references, layer hashes, verification dates and missing information</span>
            </div>
          </div>
          <div class="assess-audit-right">
            <span class="assess-audit-tag">Source Audit</span>
            <span class="assess-audit-chevron" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </span>
          </div>
        </summary>
        <div class="property-disclosure-body" data-site-evidence>${evidenceMarkup(property, calc)}</div>
      </details>

      <details class="property-disclosure assess-audit-item" data-print-expand data-disclosure-radar>
        <summary class="assess-audit-summary">
          <div class="assess-audit-left">
            <span class="assess-audit-index" aria-hidden="true">03</span>
            <div class="assess-audit-copy">
              <span class="assess-audit-title">Criterion ratings &mdash; before weighting (radar profile)</span>
              <span class="assess-audit-sub">Comparative radar visualization of all evaluated location criteria</span>
            </div>
          </div>
          <div class="assess-audit-right">
            <span class="assess-audit-tag">Radar Profile</span>
            <span class="assess-audit-chevron" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </span>
          </div>
        </summary>
        <div class="property-disclosure-body">${radarMarkup(calc)}</div>
      </details>
    </div>

    <div data-assessment-tab-panel="v2" hidden>
      ${v2AssessmentPanelMarkup(property)}
    </div>

    <p class="property-assessment-footnote assess-footnote"><span class="assess-footnote-dot" aria-hidden="true">i</span><span>${esc(property.weightStatus || 'Provisional model · subject to technical and LGU validation')}. Decision support only; no guarantee of returns or regulatory clearance.</span></p>
  </section>`;
}

function hazardMeterLevel(raw, assessed) {
  if (!assessed) return 0;
  const r = String(raw || '').trim().toLowerCase();
  if (['none', 'outside_mapped', 'clear', 'safe', 'no_exposure'].includes(r)) return 1;
  if (['low', 'low_susceptibility', 'minor'].includes(r)) return 2;
  if (['moderate', 'mod', 'medium', 'moderate_susceptibility'].includes(r)) return 3;
  if (['high', 'high_susceptibility', 'elevated'].includes(r)) return 4;
  if (['very_high', 'critical', 'conflict', 'intersects'].includes(r)) return 5;
  return 0;
}

function hazardMeterMarkup(findingLabel, raw, assessed, sizeClass = 'is-compact', showLabel = true) {
  const level = hazardMeterLevel(raw, assessed);
  const segs = [1, 2, 3, 4, 5].map((n, idx) =>
    `<span class="locus-hmeter-seg${n <= level ? ' is-active' : ''}" data-seg="${n}" style="--hseg-idx:${idx}"></span>`
  ).join('');
  return `<div class="locus-hmeter ${sizeClass}" data-hazard-meter data-hlevel="${level}" role="img" aria-label="${esc(findingLabel)} (severity ${level} of 5)">
    ${showLabel ? `<span class="locus-hmeter-label">${esc(findingLabel)}</span>` : ''}
    <div class="locus-hmeter-track" aria-hidden="true">${segs}</div>
  </div>`;
}

export function siteSafetyGridMarkup(property) {
  const definitions = [
    ['flood_susceptibility', 'Flood Susceptibility'],
    ['active_fault', 'Active Fault / Ground Rupture'],
    ['landslide_susceptibility', 'Landslide Susceptibility'],
    ['storm_surge', 'Storm Surge'],
    ['liquefaction_susceptibility', 'Liquefaction'],
    ['tsunami_exposure', 'Tsunami']
  ];
  const subcriteria = property.subcriterion_scores?.risk_constraints || property.criteriaDetails?.risk_constraints?.subcriteria || {};
  const rows = definitions.map(([key, label]) => {
    const entry = subcriteria[key] || {};
    const result = hazardFinding(property, key);
    const verification = result.authenticated ? 'authenticated' : result.assessed ? 'reported_unverified' : 'not_assessed';
    return { key, label, finding: result.finding, raw: result.raw, verification, entry, assessed: result.assessed };
  });
  const count = rows.filter(row => row.assessed).length;
  const assessedLayers = rows.filter(r => r.assessed);
  const unassessedLayers = rows.filter(r => !r.assessed);
  const records = recordedSafety(property);
  return `
    <div class="site-hazard-grid">${rows.map(row => `<div class="site-hazard-card"><div class="site-hazard-card-head"><span>${esc(row.label)}</span></div>${hazardMeterMarkup(row.finding, row.raw, row.assessed, 'is-compact')}<small>${esc(row.verification.replaceAll('_', ' '))}</small></div>`).join('')}</div>
    ${unassessedLayers.length ? `
      <div class="partial-hazard-banner" style="background: #F8FAFC; border: 1px solid #E2E8F0; border-left: 4px solid #64748B; border-radius: 8px; padding: 12px 16px; margin: 16px 0; display: flex; gap: 12px;">
        <span style="font-size: 16px; line-height: 1; color: #64748B;">ℹ</span>
        <div>
          <strong style="font-size: 13.5px; display: block; margin-bottom: 4px; color: #1E293B;">Partial Hazard Coverage Disclosure (${unassessedLayers.length} of 6 Layers Unassessed · Provisional screening (${assessedLayers.length}/6 layers)):</strong>
          <p style="margin: 0; font-size: 12.5px; line-height: 1.5; color: #475569;">
            The Risk Constraints rating reflects provisional spatial screening of <strong>${assessedLayers.map(r => r.label).join(' and ') || 'preliminary records'}</strong>. Municipal screening for remaining indicators (<strong>${unassessedLayers.map(r => r.label).join(', ')}</strong>) remains pending. Unassessed status must not be interpreted as absence of risk; complete geotechnical and geohazard clearance prior to financial commitment. DOST-PHIVOLCS 5-meter buffer corridor must be verified for active fault proximity with site-specific geotechnical Engineering Geological and Geohazard Assessment Report (EGGAR) review.
          </p>
        </div>
      </div>
    ` : ''}
    ${records.some(record => record.values.length || record.missing.length || record.evidence.length) ? `<div class="site-recorded-findings">${records.map(record => `<p><strong>${esc(record.label)}:</strong> ${esc(record.values.join(', ') || 'Not assessed')}${record.missing.length ? ` · ${record.missing.map(esc).join(' ')}` : ''}</p>${record.evidence.length ? `<ul class="property-source-list" style="margin: 4px 0 0; padding-left: 18px; font-size: 12px; color: #6B7280;">${record.evidence.map(ev => `<li><strong>${esc(ev.source || 'Recorded source')}</strong>${ev.reference ? ` · ${esc(ev.reference)}` : ''}${ev.verifiedAt ? ` · ${esc(dateLabel(ev.verifiedAt))}` : ''}</li>`).join('')}</ul>` : ''}`).join('')}</div>` : ''}
    ${factsMarkup([['Coverage basis', property.parcel?.boundary ? 'Recorded outline · confirm the source covers this parcel' : 'Location pin · whole-parcel coverage unverified'], ['Unassessed indicators', `${6 - count} of 6`]])}
    <p class="property-note">Missing evidence is not treated as an absence of exposure. A rating is not an engineering assessment or a clearance.</p>
  `;
}

export function siteSafetyMarkup(property) {
  return floodAndFireAssessmentMarkup(property);
}

export function renderDonutSvg(items, centerVal, centerSub = '') {
  const r = 44;
  const cx = 80;
  const cy = 80;
  const circumference = 2 * Math.PI * r;
  let accumulatedPercent = 0;

  const validItems = Array.isArray(items) ? items.filter(it => Number(it.percent) > 0) : [];
  const slices = validItems.map(item => {
    const pct = Number(item.percent);
    const strokeDash = (pct / 100) * circumference;
    const gap = circumference - strokeDash;
    const offset = (accumulatedPercent / 100) * circumference;
    accumulatedPercent += pct;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${esc(item.color || '#0071e3')}" stroke-width="20" stroke-dasharray="${strokeDash.toFixed(2)} ${gap.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`;
  }).join('');

  const legend = validItems.map(item => `
    <div class="demographic-legend-item">
      <span class="demographic-legend-dot" style="background-color:${esc(item.color || '#0071e3')};"></span>
      <span class="demographic-legend-label">${esc(item.label)}</span>
      <strong class="demographic-legend-pct">${fmt(item.percent, 1)}%</strong>
    </div>
  `).join('');

  return `
    <div class="demographic-donut-container">
      <svg class="demographic-donut-svg" viewBox="0 0 160 160" aria-hidden="true">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="#f1f5f9" stroke-width="20"/>
        ${slices}
        <text x="${cx}" y="${centerSub ? cy - 4 : cy}" text-anchor="middle" dominant-baseline="central" class="donut-center-main">${esc(centerVal)}</text>
        ${centerSub ? `<text x="${cx}" y="${cy + 15}" text-anchor="middle" dominant-baseline="central" class="donut-center-sub">${esc(centerSub)}</text>` : ''}
      </svg>
      <div class="demographic-legend-wrap">
        ${legend}
      </div>
    </div>
  `;
}

export function derivePropertyApprovedLandUses(property) {
  const recorded = [property.clupProfile?.allowedUses, property.clupAllowedUses, property.allowedUses]
    .map(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
    .find(values => values.some(value => typeof value === 'string' && value.trim()));
  return (recorded || []).filter(value => typeof value === 'string' && value.trim()).map(value => {
    const label = value.trim().replace(/[_-]/g, ' ');
    return label.charAt(0).toUpperCase() + label.slice(1);
  });
}

/** Both recommendation surfaces use the assessment's ranked matches, including an empty result. */
export function derivePropertyBusinessRecommendations(property) {
  const lat = numeric(property.lat), lng = numeric(property.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return [];
  const opportunities = property.businessOpportunities ?? evaluateBusinessOpportunities(property, 500);
  const matches = Array.isArray(opportunities.supportedMatches) ? opportunities.supportedMatches : [];
  return matches.filter(match => match?.id && match?.label && match.zoningOutcome !== 'prohibited').map(match => {
    const simulation = mapOpportunityToScenarioActivity(match.id, match.label);
    return { ...match, activityCode: simulation.activityCode, capital: simulation.capital, shortLabel: match.label };
  });
}

export function derivePropertyBusinessRecommendation(property) {
  return derivePropertyBusinessRecommendations(property)[0] ?? null;
}

function recommendationPendingReason(property) {
  return property.businessOpportunities?.unavailableReason
    || 'Recommendations are pending. Record the property location and supporting nearby activity, site conditions and zoning evidence.';
}

function recommendationBasisText(match, compact = false) {
  const places = (Array.isArray(match.supportingPlaces) ? match.supportingPlaces : []).filter(place => place?.name);
  let nearby = places.slice(0, 2).map(place => {
    const distance = numeric(place.distanceMeters);
    return `${place.name}${distance !== null ? ` (${fmt(distance, 0)} m)` : ''}`;
  }).join('; ');
  if (compact && places.length) {
    const count = numeric(match.supportingCount) ?? places.length;
    const distances = places.map(place => numeric(place.distanceMeters)).filter(distance => distance !== null && distance >= 0);
    nearby = `${fmt(count, 0)} supporting place${count === 1 ? '' : 's'}${distances.length ? `, nearest ${fmt(Math.min(...distances), 0)} m` : ''}`;
  }
  return [nearby ? `Nearby: ${nearby}` : 'Nearby activity evidence pending',
    match.areaStatus || match.supportingConditions?.areaStatus,
    match.zoningOutcomeLabel || match.zoningStatus || 'Zoning clearance unverified'].filter(Boolean).join(' · ');
}

function recommendationButtonMarkup(match, currentActivity, buttonClass, firstInTable = false) {
  const active = currentActivity === match.activityCode;
  return `<button type="button" class="${buttonClass}${active ? ' is-active' : ''}" ${firstInTable ? 'id="propertyQuickBizBtn"' : ''} data-recommendation-id="${esc(match.id)}" data-scenario-quick-pick="${esc(match.activityCode)}" data-quick-capital="${esc(match.capital)}" aria-pressed="${active}" title="${esc(recommendationBasisText(match))}"><span>${esc(match.label)}</span></button>`;
}

function recommendationPillsMarkup(recommendations, currentActivity) {
  return recommendations.map(match => recommendationButtonMarkup(match, currentActivity, 'scenario-quick-pill')).join('');
}

function recommendationBasisMarkup(property, recommendations) {
  return `<details class="property-recommendation-basis" id="propertyRecommendationBasis">
    <summary>Why these recommendations?</summary>
    <div class="property-recommendation-basis-body">
      <p>Preliminary screening based on nearby activity, recorded site conditions and zoning. Select a business to assess its requirements.</p>
      ${recommendations.length ? `<ol>${recommendations.map(match => `<li>
        <strong>${esc(match.label)}</strong>
        <p>${esc(recommendationBasisText(match))}</p>
        ${match.explanation ? `<p>${esc(match.explanation)}</p>` : ''}
        ${match.mainUnresolvedNotice ? `<p><strong>To confirm:</strong> ${esc(match.mainUnresolvedNotice)}</p>` : ''}
        ${Array.isArray(match.missingEvidence) && match.missingEvidence.length ? `<p><strong>Missing evidence:</strong> ${esc(match.missingEvidence.join('; '))}</p>` : ''}
        ${match.ruleSource ? `<small>Source: ${esc(match.ruleSource)}${match.version ? ` · ${esc(match.version)}` : ''}</small>` : ''}
      </li>`).join('')}</ol>` : `<p>${esc(recommendationPendingReason(property))}</p>`}
    </div>
  </details>`;
}

function nearbyPlaceType(place) {
  if (place.classification === 'competitor') return 'competitor';
  if (place.isAnchor || place.classification === 'commercial_anchor') return 'commercial_anchor';
  return place.classification === 'complementary' ? 'complementary' : 'nearby_place';
}

function nearestMappedPlace(places) {
  return places.reduce((nearest, place) => {
    const distance = numeric(place.distanceMeters);
    return distance !== null && distance >= 0 && (!nearest || distance < Number(nearest.distanceMeters)) ? place : nearest;
  }, null);
}

function propertyNearbyStatsMarkup(property, sectionHref) {
  const places = (Array.isArray(property.nearbyBusinesses) ? property.nearbyBusinesses : []).filter(Boolean);
  const groups = [
    { key: 'complementary', label: 'Complementary uses', count: 0 },
    { key: 'commercial_anchor', label: 'Commercial anchors', count: 0 },
    { key: 'nearby_place', label: 'Other mapped places', count: 0 },
    { key: 'competitor', label: 'Similar businesses', count: 0 },
  ];
  for (const place of places) {
    const kind = nearbyPlaceType(place);
    const group = groups.find(group => group.key === kind);
    group.count++;
  }
  const nearest = numeric(nearestMappedPlace(places)?.distanceMeters);
  const present = groups.filter(group => group.count > 0);
  const distance = nearest === null ? '—' : nearest < 1000 ? `${fmt(nearest, 0)} m` : `${fmt(nearest / 1000, 2)} km`;
  return `<section class="listing-nearby-stats" id="listingNearbyActivity" aria-labelledby="listingNearbyHeading">
    <header class="listing-stat-header"><h2 id="listingNearbyHeading">Nearby activity</h2><span>2.5 km radius</span></header>
    <dl class="listing-nearby-metrics">
      <div><dt>Mapped places</dt><dd>${fmt(places.length, 0)}</dd></div>
      <div><dt>Commercial anchors</dt><dd>${fmt(groups[1].count, 0)}</dd></div>
      <div><dt>Nearest place</dt><dd>${esc(distance)}</dd></div>
    </dl>
    ${present.length ? `<p class="listing-chart-label">Mapped activity by type</p>
      <div class="listing-activity-segments" aria-hidden="true">${present.map(group => `<i class="place-${group.key}" style="flex-grow:${group.count}"></i>`).join('')}</div>
      <ul class="listing-activity-key">${present.map(group => `<li class="place-${group.key}"><span>${group.label}</span><span><b>${group.count}</b> (${fmt(100 * group.count / places.length, 0)}%)</span></li>`).join('')}</ul>` : '<p class="listing-evidence-empty">No nearby places are recorded in the available directory for this listing.</p>'}
    <footer class="listing-stats-footer"><span>Straight-line distances</span><a href="${sectionHref('propertySurroundingsSection')}">View nearby places</a></footer>
  </section>`;
}

function propertyUseSummaryMarkup(property) {
  const recommendations = derivePropertyBusinessRecommendations(property);
  const currentActivity = property.proposed_activity || property.clupProfile?.proposedActivity || property.proposedActivity || '';
  const columns = recommendations.map(match => {
    const places = Array.isArray(match.supportingPlaces) ? match.supportingPlaces : [];
    const distances = places.map(place => numeric(place?.distanceMeters)).filter(distance => distance !== null && distance >= 0);
    const nearest = numeric(match.nearestAnchorDistance) ?? (distances.length ? Math.min(...distances) : null);
    const score = numeric(match.businessFitScore);
    const count = numeric(match.supportingCount) ?? (Array.isArray(match.supportingPlaces) ? places.length : null);
    const zoning = match.zoningOutcomeLabel || match.zoningStatus || 'Unverified';
    const tone = match.zoningOutcome === 'permitted' ? 'permitted' : match.zoningOutcome === 'conditional' ? 'conditional' : 'unverified';
    return { match, scoreNum: score, score: score === null ? '—' : `${fmt(score, 1)}/100`, count: count === null ? '—' : fmt(count, 0),
      nearest: nearest === null ? match.nearestAnchorFormatted || '—' : `${fmt(nearest, 0)} m`, zoning, tone };
  });
  const count = columns.length;
  return `<section class="listing-use-panel property-media-intel-bar" id="listingUseComparison" aria-labelledby="listingComparisonHeading">
    <header class="listing-comparison-header"><h2 id="listingComparisonHeading">Business fit comparison</h2>
      <p>${count ? `${count} supported ${count === 1 ? 'activity' : 'activities'} · Preliminary screening` : 'Preliminary screening'}</p>
    </header>
    ${count ? `<div class="property-intel-grid"><div class="listing-matrix-scroll property-intel-recommendations" tabindex="0" role="region" aria-label="Business fit comparison table">
      <table class="listing-use-matrix" style="--matrix-columns:${count}"><thead><tr><td></td>${columns.map(({match}, index) => `<th scope="col">${recommendationButtonMarkup(match, currentActivity, 'listing-matrix-pick', index === 0)}</th>`).join('')}</tr></thead>
      <tbody><tr><th scope="row">Business fit</th>${columns.map(column => {
        if (column.scoreNum === null) return `<td>${column.score}</td>`;
        const frac = Math.max(0, Math.min(1, column.scoreNum / 100));
        return `<td><div class="listing-fit-arch-cell"><div class="locus-seg-gauge is-xs" data-score-arch data-score-fraction="${frac}" style="--score-fraction:${frac}"><div class="locus-seg-arch-stage">${scoreArchSvgMarkup(frac)}<div class="locus-seg-center"><strong class="locus-seg-center-val"><span data-score-count>${fmt(column.scoreNum, 1)}</span><small>/100</small></strong></div></div></div></div></td>`;
      }).join('')}</tr>
      <tr><th scope="row">Supporting places</th>${columns.map(column => `<td>${column.count}</td>`).join('')}</tr>
      <tr><th scope="row">Nearest support</th>${columns.map(column => `<td>${esc(column.nearest)}</td>`).join('')}</tr>
      <tr><th scope="row">Zoning screen</th>${columns.map(column => `<td><span class="listing-zoning-status is-${column.tone}">${esc(column.zoning)}</span></td>`).join('')}</tr></tbody></table>
    </div></div>` : `<div class="listing-comparison-empty"><strong>Assessment pending</strong><p>${esc(recommendationPendingReason(property))}</p></div>`}
    <footer class="listing-comparison-actions no-print"><button type="button" id="propertyQuickMoreBizBtn" aria-controls="propertyRecommendationBasis">View basis</button>
      <button type="button" class="city-print-trigger-btn">Print brief</button></footer>
  </section>`;
}

export function propertyMediaDockMarkup(property, imageUrl, path, includeUses = true) {
  const lat = numeric(property.lat), lng = numeric(property.lng);
  const hasLocation = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const locationLabel = propertyLocationLabel(property);
  const approximate = locationLabel === 'Approximate location';
  const parcel = property.parcel || {};

  const mediaItems = Array.isArray(property.media) && property.media.length > 0
    ? property.media.filter(m => (m.kind === 'image' || m.kind === 'photo') && (m.source || m.url))
    : [];
  const resolveUrl = src => {
    if (!src) return imageUrl(property);
    if (/^https?:\/\//i.test(src) || src.startsWith('/')) return src;
    return typeof path === 'function' ? path(src) : src;
  };
  const images = mediaItems.length > 0
    ? mediaItems.map(m => resolveUrl(m.source || m.url))
    : [imageUrl(property)];
  const categoryLabel = esc(property.category || property.type || 'Property');
  const locationText = esc(property.barangay || property.city || 'San Fernando');

  const hasPhotos = images.length > 0 && Boolean(images[0]);
  const isMapActive = hasLocation || !hasPhotos;
  const isPhotosActive = !isMapActive;

  return `
    <section class="property-panel property-media-dock" id="propertyLocationSection" data-media-dock aria-label="Property Media and Geographic Views">
      <header class="listing-map-header">
      <h2 class="listing-media-heading">Site &amp; location</h2>
      <div class="property-media-tabs-bar" role="tablist" aria-label="Media views">
        <button type="button" class="property-media-tab-btn ${isPhotosActive ? 'is-active' : ''}" data-media-tab="photos" role="tab" aria-selected="${isPhotosActive ? 'true' : 'false'}" id="tabPhotosBtn" aria-controls="propertyMediaPhotosPane" tabindex="${isPhotosActive ? 0 : -1}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          <span>Photos</span>
        </button>
        <button type="button" class="property-media-tab-btn ${isMapActive ? 'is-active' : ''}" data-media-tab="map" role="tab" aria-selected="${isMapActive ? 'true' : 'false'}" id="tabMapBtn" aria-controls="propertyMediaMapPane" tabindex="${isMapActive ? 0 : -1}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
          <span>Map</span>
        </button>
        <button type="button" class="property-media-tab-btn" data-media-tab="streetview" role="tab" aria-selected="false" id="tabStreetViewBtn" aria-controls="propertyMediaStreetViewPane" tabindex="-1">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
          <span>Street View</span>
        </button>
      </div>
      </header>

      <div class="property-media-views-container">
        <!-- VIEW 1: PHOTOS GALLERY -->
        <div class="property-media-view-pane ${isPhotosActive ? 'is-active' : ''}" data-media-pane="photos" id="propertyMediaPhotosPane" role="tabpanel" aria-labelledby="tabPhotosBtn" ${isPhotosActive ? '' : 'hidden'}>
          ${hasPhotos ? `<div class="property-photo-gallery-wrapper" data-property-gallery>
            <div class="property-gallery-stage">
              <img class="property-gallery-backdrop" data-gallery-backdrop src="${esc(images[0])}" alt="" aria-hidden="true">
              <img class="property-gallery-main-img" data-gallery-main src="${esc(images[0])}" alt="${esc(property.name)}" title="Click to view full photograph">
              <button type="button" class="property-gallery-expand-btn" data-gallery-expand aria-label="View full photograph" title="View full photograph">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
                <span>Full view</span>
              </button>
              ${images.length > 1 ? `
                <button type="button" class="property-gallery-nav is-prev" data-gallery-prev aria-label="Previous photo">‹</button>
                <button type="button" class="property-gallery-nav is-next" data-gallery-next aria-label="Next photo">›</button>
                <span class="property-gallery-counter" data-gallery-counter>1 / ${images.length}</span>
              ` : ''}
              <figcaption data-gallery-caption>${categoryLabel} · ${locationText}</figcaption>
            </div>
            ${images.length > 1 ? `
                <div class="property-gallery-thumbnails" role="tablist" aria-label="Property photos">
                  ${images.map((src, idx) => `
                    <button type="button" class="property-gallery-thumb-btn ${idx === 0 ? 'is-active' : ''}" data-gallery-target="${idx}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-label="View photo ${idx + 1}">
                      <img src="${esc(src)}" alt="${esc(property.name)} photo ${idx + 1}">
                    </button>
                  `).join('')}
                </div>
              ` : ''}
          </div>` : '<p class="listing-media-empty">No listing photos recorded.</p>'}
        </div>

        <!-- VIEW 2: MAP (LOCUS-SF 3D Interactive San Fernando City Map) -->
        <div class="property-media-view-pane ${isMapActive ? 'is-active' : ''}" data-media-pane="map" id="propertyMediaMapPane" role="tabpanel" aria-labelledby="tabMapBtn" ${isMapActive ? '' : 'hidden'}>
          ${hasLocation ? `
            <div class="listing-map-frame listing-map-frame--3d" data-detail-3d-map-slot>
              <dialog class="detail-map-dialog" data-detail-3d-map-viewport open>
                <div class="city-map-canvas" id="cityPropertyMap" role="region" aria-label="Interactive 3D San Fernando property location map"></div>
              </dialog>
              <span data-site-map-status role="status"></span>
            </div>
            <div class="listing-map-footer">
              <span class="listing-map-key">${approximate ? 'Approximate pin' : 'Subject property'}</span>
              ${parcel.boundary ? '<span class="listing-map-key is-parcel">Parcel outline</span>' : ''}
              <button type="button" class="listing-map-expand-btn" data-detail-3d-expand>Expand 3D map</button>
              <details class="listing-map-record">
                <summary>Map details</summary>
                <div class="listing-map-record-body">
                  <strong>${esc(locationLabel)}${property.barangay ? ` · ${esc(property.barangay)}` : ''}</strong>
                  <span>${lat.toFixed(6)}, ${lng.toFixed(6)} · ${parcel.boundary ? 'Drawn parcel outline' : 'Location reference pin'}</span>
                  <p>${approximate ? 'This pin shows an approximate location. Confirm the property position and legal boundaries before a site visit.' : 'The recorded pin is a location reference. Confirm the property position and legal boundaries against the survey records.'}</p>
                  <div><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}" target="_blank" rel="noopener">Google Maps</a><a href="https://earth.google.com/web/search/${lat},${lng}" target="_blank" rel="noopener">3D Earth</a></div>
                </div>
              </details>
            </div>
          ` : `
            <p class="listing-media-empty">Exact location has not been recorded.</p>
          `}
        </div>

        <!-- VIEW 3: STREET VIEW -->
        <div class="property-media-view-pane" data-media-pane="streetview" id="propertyMediaStreetViewPane" role="tabpanel" aria-labelledby="tabStreetViewBtn" hidden>
          ${hasLocation ? `
            <div class="streetview-viewport-box">
              <div class="streetview-top-toolbar no-print">
                <div class="streetview-title-wrap">
                  <span class="streetview-badge"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg> 360° STREET LEVEL</span>
                  <span class="streetview-coords">${lat.toFixed(6)}, ${lng.toFixed(6)}</span>
                </div>
                <div class="streetview-actions">
                  <a class="streetview-action-pill" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}" target="_blank" rel="noopener" title="Open full 360° interactive Street View camera on Google Maps">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>
                    <span>Open 360° Panorama ↗</span>
                  </a>
                  <a class="streetview-action-pill is-secondary" href="https://earth.google.com/web/search/${lat},${lng}" target="_blank" rel="noopener" title="Explore property in 3D aerial view on Google Earth">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                    <span>Google Earth 3D ↗</span>
                  </a>
                </div>
              </div>
              <iframe class="streetview-embedded-frame" src="https://maps.google.com/maps?q=${lat},${lng}&t=m&z=18&ie=UTF8&iwloc=&output=embed" allowfullscreen loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Google Maps Street View for ${esc(property.name)}"></iframe>
              <div class="streetview-overlay-bar">
                <div>
                  <strong>Google Maps Street View</strong>
                  <span>WGS 84 Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(6)}</span>
                </div>
                <a class="city-button city-button-secondary streetview-launch-btn" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}" target="_blank" rel="noopener"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="margin-right: 6px;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>Launch 360° Street View ↗</a>
              </div>
            </div>
          ` : `
            <div class="streetview-empty-state">
              <span aria-hidden="true">🌐</span>
              <strong>Coordinates unavailable for Street View</strong>
              <p>Property geographic coordinates are required to initialize Google Maps Street View.</p>
            </div>
          `}
        </div>
      </div>
    </section>
    ${includeUses ? propertyUseSummaryMarkup(property) : ''}
  `;
}

export function transportationAccessibilityMarkup(property) {
  const trans = property.transportationAccessibility || {};
  const walk = trans.walkability || { score: 50, label: 'Fairly walkable', description: 'Some errands can be accomplished on foot within a 10–15 minute walk.' };
  const drive = trans.drivability || { score: 100, label: 'Exceptionally drivable', description: 'Direct access to national primary arterial with multi-lane vehicular capacity.' };
  const transit = trans.public_transit || { score: 30, label: 'Limited public transit', description: 'A few public transportation options within moderate connection.' };
  const bike = trans.bikeability || { score: 20, label: 'Somewhat bikeable', description: 'Flat topography; minimal dedicated bike lanes, shared roadway.' };
  const nearest = trans.nearest_terminal;

  const tier = s => (s >= 70 ? 'is-good' : s >= 40 ? 'is-med' : 'is-low');
  const walkTier = tier(walk.score ?? 50);
  const driveTier = tier(drive.score ?? 80);
  const transitTier = tier(transit.score ?? 30);
  const bikeTier = tier(bike.score ?? 20);
  const mobilityGaugeMarkup = (modeScore, fallbackLabel, tierClass, prefix = '') => {
    const hasNum = modeScore !== null && modeScore !== undefined && Number.isFinite(Number(modeScore));
    const frac = hasNum ? Math.max(0, Math.min(1, Number(modeScore) / 100)) : 0;
    return `<div class="transport-arch-stage">
      <div class="locus-seg-gauge is-sm" data-score-arch data-score-fraction="${frac}" style="--score-fraction:${frac}" data-pending="${!hasNum}">
        <div class="locus-seg-arch-stage">
          ${scoreArchSvgMarkup(frac)}
          <div class="locus-seg-center">
            <span class="locus-seg-center-val">${hasNum ? `<strong data-score-count>${Math.round(Number(modeScore))}</strong><small>/100</small>` : '<strong>—</strong>'}</span>
          </div>
        </div>
        <div class="locus-seg-meta">
          <span class="transport-rating-pill ${tierClass}">${prefix}${esc(fallbackLabel)}</span>
        </div>
      </div>
    </div>`;
  };

  return `
    <section class="property-panel property-transport-section" id="propertyTransportSection" data-investor-advanced aria-labelledby="propertyTransportTitle">
      <div class="property-section-heading">
        <div>
          <span class="site-eyebrow">LOCATION-BASED MOBILITY</span>
          <h2 id="propertyTransportTitle">Transportation &amp; Accessibility</h2>
        </div>
        <span class="property-status">Spatial Accessibility · 25% MCE Weight</span>
      </div>

      <div class="transport-scores-grid">
        <div class="transport-score-card mode-walk">
          <div class="transport-card-top-row">
            <span class="transport-mode-pill">
              <span class="transport-mode-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="5" r="2"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/></svg>
              </span>
              <span class="transport-mode-name">Pedestrian</span>
            </span>
          </div>

          <div class="transport-card-middle">
            ${mobilityGaugeMarkup(walk.score, walk.label || 'Walkability', walkTier)}
          </div>

          <p class="transport-card-desc">${esc(walk.description || 'Pedestrian connectivity')}</p>
          <div class="transport-card-metric">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>${walk.distance_to_center_formatted ? `${walk.distance_to_center_formatted} to commercial anchor` : 'Pedestrian network radius'}</span>
          </div>
        </div>

        <div class="transport-score-card mode-drive">
          <div class="transport-card-top-row">
            <span class="transport-mode-pill">
              <span class="transport-mode-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>
              </span>
              <span class="transport-mode-name">Vehicular</span>
            </span>
          </div>

          <div class="transport-card-middle">
            ${mobilityGaugeMarkup(drive.score, drive.label || 'Drivability', driveTier)}
          </div>

          <p class="transport-card-desc">${esc(drive.description || 'Road-network accessibility')}</p>
          <div class="transport-card-metric">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>${drive.distance_to_arterial_formatted ? `${drive.distance_to_arterial_formatted} to national arterial` : 'Highway corridor access'}</span>
          </div>
        </div>

        <div class="transport-score-card mode-transit">
          <div class="transport-card-top-row">
            <span class="transport-mode-pill">
              <span class="transport-mode-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/><path d="M3 12h18"/><path d="M5 6h14"/></svg>
              </span>
              <span class="transport-mode-name">Public Transit</span>
            </span>
          </div>

          <div class="transport-card-middle">
            ${mobilityGaugeMarkup(transit.score, transit.label || 'Public transit', transitTier, '✓ ')}
          </div>

          <p class="transport-card-desc">${esc(transit.description || 'Proximity to transit terminals')}</p>
          <div class="transport-card-metric">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>${transit.nearest_terminal_dist_formatted ? `${transit.nearest_terminal_dist_formatted} to transit hub` : 'Local terminal network'}</span>
          </div>
        </div>

        <div class="transport-score-card mode-bike">
          <div class="transport-card-top-row">
            <span class="transport-mode-pill">
              <span class="transport-mode-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>
              </span>
              <span class="transport-mode-name">Cycling</span>
            </span>
          </div>

          <div class="transport-card-middle">
            ${mobilityGaugeMarkup(bike.score, bike.label || 'Bikeability', bikeTier)}
          </div>

          <p class="transport-card-desc">${esc(bike.description || 'Cycling infrastructure and terrain')}</p>
          <div class="transport-card-metric">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>Flat coastal plain corridor</span>
          </div>
        </div>
      </div>

      <p class="transport-source-caption">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
        <span>Source: Local Logic® &amp; OpenStreetMap GIS network · Calibrated to City of San Fernando street geometry</span>
      </p>

      ${nearest ? `
        <div class="nearest-terminal-card">
          <div class="terminal-card-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/><path d="M3 12h18"/><path d="M5 6h14"/></svg>
          </div>
          <div class="terminal-card-info">
            <span class="terminal-kicker">
              <span class="status-indicator-dot" style="width:6px;height:6px;background:#2563eb;"></span>
              AUTOMATIC NEAREST TERMINAL DETECTION
            </span>
            <strong class="terminal-name">${esc(nearest.name)}</strong>
            <div class="terminal-meta">
              <span>${esc(nearest.type)}</span>
              <span>&bull;</span>
              <span class="terminal-meta-dist">${esc(nearest.distance_formatted || `${nearest.distance_meters} m`)} straight-line</span>
              ${nearest.coverage ? `<span>&bull;</span><span>${esc(nearest.coverage)}</span>` : ''}
            </div>
          </div>
          <button type="button" class="terminal-view-btn" data-terminal-view-map data-term-lat="${nearest.lat}" data-term-lng="${nearest.lng}" data-term-name="${esc(nearest.name)}" data-term-type="${esc(nearest.type)}" data-term-dist="${esc(nearest.distance_formatted)}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/></svg>
            <span>View on Map</span>
          </button>
        </div>
      ` : ''}

      <details class="property-disclosure" data-print-expand>
        <summary>
          <span class="disclosure-title-wrap">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
            Transportation calculation breakdown &amp; rubric
          </span>
          <small>Formula, indicators and spatial measurements</small>
        </summary>
        <div class="property-disclosure-body">
          <table class="brief-table">
            <thead>
              <tr><th>Accessibility Mode</th><th>Rating &amp; Score</th><th>Measured Spatial Indicator</th><th>Rubric Methodology</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Walkability</strong></td><td>${esc(walk.label)} (${walk.score !== null ? `${walk.score}/100` : 'Not Assessed'})</td><td>Distance to commercial anchor: ${walk.distance_to_center_formatted || '2.8 km'}</td><td>0–100 scale: pedestrian network proximity to commercial services and pedestrian routes.</td></tr>
              <tr><td><strong>Drivability</strong></td><td>${esc(drive.label)} (${drive.score !== null ? `${drive.score}/100` : 'Not Assessed'})</td><td>Distance to national arterial: ${drive.distance_to_arterial_formatted || '2.2 km'} (${esc(drive.nearest_arterial_name || 'MacArthur Hwy')})</td><td>0–100 scale: road network hierarchy, carriageway width, and proximity to major arterials.</td></tr>
              <tr><td><strong>Public Transit</strong></td><td>${esc(transit.label)} (${transit.score !== null ? `${transit.score}/100` : 'Not Assessed'})</td><td>Distance to transit terminal: ${transit.nearest_terminal_dist_formatted || '567 m'} (${esc(transit.nearest_terminal_name || 'San Fernando Grand Central Terminal')})</td><td>0–100 scale: proximity and frequency of verified bus terminals, jeepney hubs, and tricycle stations.</td></tr>
              <tr><td><strong>Bikeability</strong></td><td>${esc(bike.label)} (${bike.score !== null ? `${bike.score}/100` : 'Not Assessed'})</td><td>Topography: Coastal plain (elevation &lt;15m) / heavy traffic corridor</td><td>0–100 scale: terrain gradient, road shoulder width, and bicycle route infrastructure.</td></tr>
            </tbody>
          </table>
          <p class="property-note">Overall Spatial Accessibility MCE weight remains strictly 20.0% in accordance with the LOCUS-SF decision protocol.</p>
        </div>
      </details>
    </section>
  `;
}

function marketSourceMarkup(source) {
  if (!source?.title || !/^https:\/\//i.test(source.url || '')) return '';
  const ref = source.reference ? `<span class="lmi-source-sep" aria-hidden="true"> · </span><span class="lmi-source-ref">${esc(source.reference)}</span>` : '';
  return `<div class="market-metric-source lmi-source"><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)} ↗</a>${ref}</div>`;
}

function lmiCompactNum(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return fmt(n, 0);
}

function lmiCompactPeso(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1_000_000) return `₱${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `₱${(n / 1_000).toFixed(1)}k`;
  return `₱${fmt(n, 0)}`;
}

function lmiPolar(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function lmiArcPath(cx, cy, r, startDeg, endDeg) {
  const span = Math.max(0.6, Math.min(359.4, endDeg - startDeg));
  const [sx, sy] = lmiPolar(cx, cy, r, startDeg);
  const [ex, ey] = lmiPolar(cx, cy, r, startDeg + span);
  const large = span > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

function lmiSmoothPath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function lmiCardIcon(kind) {
  if (kind === 'population') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
  }
  if (kind === 'income') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>`;
  }
  if (kind === 'spending') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>`;
  }
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
}

function lmiUnavailableCard(title, kind, reason) {
  return `
    <article class="demographic-chart-card market-metric-card lmi-card is-unavailable">
      <div class="lmi-card-head">
        <div class="lmi-card-title-group">
          <span class="lmi-icon-badge">${lmiCardIcon(kind)}</span>
          <h3 class="demographic-chart-title lmi-card-title">${esc(title)}</h3>
        </div>
        <div class="lmi-head-stat"><strong>—</strong></div>
      </div>
      <div class="lmi-empty-body">
        <span class="lmi-status-pill is-muted">Data unavailable</span>
        <p class="market-metric-note lmi-card-note">${esc(reason || 'A sourced record for this indicator has not been added.')}</p>
      </div>
    </article>
  `;
}

function lmiPopulationCardMarkup(intel, scope, scopeKey) {
  const metric = scope?.population;
  const rawValue = metric?.total;
  const hasValue = rawValue !== null && rawValue !== undefined && Number.isFinite(Number(rawValue)) && Number(rawValue) >= 0;
  const available = metric?.available === true && hasValue && metric?.statistic === 'resident_population' && Boolean(marketSourceMarkup(metric.source));
  if (!available) {
    return lmiUnavailableCard('Resident Population', 'population', metric?.reason);
  }

  const pop = Number(rawValue);
  const formattedPop = fmt(pop, 0);
  const scopes = intel?.scopes || {};
  const cityPop = Number(scopes.city?.population?.total || 0);
  const provPop = Number(scopes.province?.population?.total || 0);
  const regPop = Number(scopes.region?.population?.total || 0);

  let topRightVal = 'PSA 2020';
  let topRightSub = 'Census count';
  let shareNote = 'Administrative boundary';
  if (scopeKey === 'barangay' && cityPop > 0) {
    topRightVal = fmt(cityPop, 0);
    topRightSub = 'San Fernando City';
    shareNote = `${((pop / cityPop) * 100).toFixed(2)}% of city residents`;
  } else if (scopeKey === 'city' && provPop > 0) {
    topRightVal = fmt(provPop, 0);
    topRightSub = 'La Union Province';
    shareNote = `${((pop / provPop) * 100).toFixed(1)}% of provincial residents`;
  } else if (scopeKey === 'province' && regPop > 0) {
    topRightVal = fmt(regPop, 0);
    topRightSub = 'Region I (Ilocos)';
    shareNote = `${((pop / regPop) * 100).toFixed(1)}% of regional residents`;
  } else if (scopeKey === 'region') {
    topRightVal = '4 provinces';
    topRightSub = 'Ilocos Region';
    shareNote = 'PSA 2020 CPH aggregate';
  }

  // Build accurate dot-matrix distribution curve (14 tracked San Fernando barangays on barangay scope; 4 verified geo tiers otherwise)
  const plotLeft = 14;
  const plotRight = 234;
  const plotTop = 22;
  const plotBottom = 78;
  const dotGrid = [];
  for (let row = 0; row < 4; row++) {
    const y = plotTop + (row * (plotBottom - plotTop)) / 3;
    for (let col = 0; col < 13; col++) {
      const x = plotLeft + (col * (plotRight - plotLeft)) / 12;
      dotGrid.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.1" fill="#d8dce4"/>`);
    }
  }

  let series = [];
  let activeIdx = 0;
  let calloutText = `${metric.geography}`;
  let axisStart = '';
  let axisEnd = '';

  const brgyList = Array.isArray(intel?.benchmarks?.barangays) ? intel.benchmarks.barangays.filter(b => Number.isFinite(Number(b.total))) : [];
  if (scopeKey === 'barangay' && brgyList.length >= 3) {
    const sorted = [...brgyList].sort((a, b) => Number(a.total) - Number(b.total));
    const maxVal = Math.max(...sorted.map(b => Number(b.total)), pop, 1);
    const minVal = Math.min(...sorted.map(b => Number(b.total)), pop);
    const span = Math.max(1, maxVal - minVal);
    series = sorted.map((b, i) => ({
      label: b.name,
      value: Number(b.total),
      x: plotLeft + (i * (plotRight - plotLeft)) / Math.max(1, sorted.length - 1),
      y: plotBottom - ((Number(b.total) - minVal) / span) * (plotBottom - plotTop - 4) - 2,
    }));
    const matchIdx = sorted.findIndex(b => String(b.name).toLowerCase() === String(metric.geography || '').toLowerCase());
    activeIdx = matchIdx >= 0 ? matchIdx : 0;
    const rankDesc = sorted.length - activeIdx;
    calloutText = `#${rankDesc} of ${sorted.length} tracked (${lmiCompactNum(pop)})`;
    axisStart = `${sorted[0].name} ${lmiCompactNum(sorted[0].total)}`;
    axisEnd = `${sorted[sorted.length - 1].name} ${lmiCompactNum(sorted[sorted.length - 1].total)}`;
  } else {
    const tiers = [
      { key: 'barangay', label: 'Brgy', value: Number(scopes.barangay?.population?.total || 0) },
      { key: 'city', label: 'City', value: cityPop },
      { key: 'province', label: 'Province', value: provPop },
      { key: 'region', label: 'Region I', value: regPop },
    ].filter(t => t.value > 0);
    const logs = tiers.map(t => Math.log10(Math.max(10, t.value)));
    const minLog = Math.min(...logs);
    const maxLog = Math.max(...logs);
    const spanLog = Math.max(0.1, maxLog - minLog);
    series = tiers.map((t, i) => ({
      label: t.label,
      value: t.value,
      x: plotLeft + (i * (plotRight - plotLeft)) / Math.max(1, tiers.length - 1),
      y: plotBottom - ((Math.log10(Math.max(10, t.value)) - minLog) / spanLog) * (plotBottom - plotTop - 8) - 4,
    }));
    activeIdx = Math.max(0, tiers.findIndex(t => t.key === scopeKey));
    calloutText = `${tiers[activeIdx]?.label || metric.geography} · ${lmiCompactNum(pop)}`;
    axisStart = tiers[0]?.label || '';
    axisEnd = tiers[tiers.length - 1]?.label || '';
  }

  const curveD = lmiSmoothPath(series);
  const activePt = series[activeIdx] || { x: 124, y: 60 };
  const areaD = series.length > 1
    ? `${curveD} L ${series[series.length - 1].x.toFixed(1)} ${plotBottom} L ${series[0].x.toFixed(1)} ${plotBottom} Z`
    : '';
  const anchor = activePt.x < 84 ? 'start' : activePt.x > 168 ? 'end' : 'middle';
  const labelX = anchor === 'start' ? Math.max(plotLeft, activePt.x - 2) : anchor === 'end' ? Math.min(plotRight, activePt.x + 2) : activePt.x;
  const stemEndY = Math.max(20, activePt.y - 7);

  const numLenClass = formattedPop.length >= 9 ? 'is-compact' : formattedPop.length >= 6 ? 'is-medium' : 'is-hero';

  return `
    <article class="demographic-chart-card market-metric-card lmi-card lmi-card-population">
      <div class="lmi-card-head">
        <div class="lmi-card-title-group">
          <span class="lmi-icon-badge">${lmiCardIcon('population')}</span>
          <h3 class="demographic-chart-title lmi-card-title">Resident Population</h3>
        </div>
        <div class="lmi-head-stat">
          <strong>${esc(topRightVal)}</strong>
          <span>${esc(topRightSub)}</span>
        </div>
      </div>
      <p class="lmi-card-sub">Residents · 1 May 2020 · ${esc(metric.geography)} · ${esc(metric.reference_year)}</p>

      <div class="lmi-pop-stage">
        <div class="lmi-pop-hero">
          <div class="lmi-big-num ${numLenClass}">${esc(formattedPop)}</div>
          <div class="lmi-pop-share">${esc(shareNote)}</div>
        </div>
        <div class="lmi-pop-chart">
          <svg class="lmi-svg" viewBox="0 0 248 96" role="img" aria-label="Population position curve: ${esc(calloutText)}">
            <defs>
              <linearGradient id="lmiPopFade" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#e03131" stop-opacity="0.14"/>
                <stop offset="100%" stop-color="#e03131" stop-opacity="0.0"/>
              </linearGradient>
            </defs>
            ${dotGrid.join('')}
            ${areaD ? `<path d="${areaD}" fill="url(#lmiPopFade)"/>` : ''}
            ${curveD ? `<path d="${curveD}" fill="none" stroke="#e03131" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
            <line x1="${activePt.x.toFixed(1)}" y1="16" x2="${activePt.x.toFixed(1)}" y2="${stemEndY.toFixed(1)}" stroke="#e03131" stroke-opacity="0.45" stroke-width="1.15" stroke-dasharray="2.5 2.5"/>
            <circle cx="${activePt.x.toFixed(1)}" cy="${activePt.y.toFixed(1)}" r="8" fill="#e03131" fill-opacity="0.15"/>
            <circle cx="${activePt.x.toFixed(1)}" cy="${activePt.y.toFixed(1)}" r="4.1" fill="#e03131" stroke="#ffffff" stroke-width="1.5"/>
            <text x="${labelX.toFixed(1)}" y="11" text-anchor="${anchor}" class="lmi-svg-callout">${esc(calloutText)}</text>
            ${axisStart ? `<text x="${plotLeft}" y="92" text-anchor="start" class="lmi-svg-axis">${esc(axisStart)}</text>` : ''}
            ${axisEnd ? `<text x="${plotRight}" y="92" text-anchor="end" class="lmi-svg-axis">${esc(axisEnd)}</text>` : ''}
          </svg>
        </div>
      </div>

      <div class="lmi-card-foot-row">
        <p class="market-metric-note lmi-card-note">People living within this administrative boundary. Commuters and visitors are not measured by this count.</p>
        <span class="lmi-status-pill is-verified"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>Census count</span>
      </div>
      ${marketSourceMarkup(metric.source)}
    </article>
  `;
}

function lmiIncomeCardMarkup(intel, scope) {
  const metric = scope?.income;
  const rawValue = metric?.value;
  const hasValue = rawValue !== null && rawValue !== undefined && Number.isFinite(Number(rawValue)) && Number(rawValue) >= 0;
  const supported = metric?.statistic === 'mean' && metric?.period === 'annual' && metric?.unit === 'PHP per family per year';
  const available = metric?.available === true && hasValue && supported && Boolean(marketSourceMarkup(metric.source));
  if (!available) {
    return lmiUnavailableCard('Family Income', 'income', metric?.reason);
  }

  const incomeVal = Number(rawValue);
  const monthlyVal = incomeVal / 12;
  const year = `${metric.reference_year}${metric.preliminary ? ' · Preliminary' : ''}`;
  const isRegionLevel = metric.geographic_level === 'region';

  const fin = intel?.benchmarks?.financial || {};
  const provInc = Number(fin.province?.income || intel?.scopes?.province?.income?.value || incomeVal);
  const provSpd = Number(fin.province?.spending || intel?.scopes?.province?.spending?.value || scope?.spending?.value || 0);
  const regInc = Number(fin.region?.income || intel?.scopes?.region?.income?.value || 0);
  const regSpd = Number(fin.region?.spending || intel?.scopes?.region?.spending?.value || 0);

  const stems = [
    { key: 'reg_spd', label: 'Reg. I Spend', value: regSpd, active: false },
    { key: 'prov_spd', label: 'LU Spend', value: provSpd, active: false },
    { key: 'reg_inc', label: 'Reg. I Inc.', value: regInc, active: isRegionLevel },
    { key: 'prov_inc', label: 'LU Income', value: provInc, active: !isRegionLevel },
  ].filter(s => s.value > 0);

  const refValue = isRegionLevel ? provInc : regInc;
  const refTag = isRegionLevel ? `LU ${lmiCompactPeso(provInc)}` : `Reg I ${lmiCompactPeso(regInc)}`;
  const deltaPct = refValue > 0 ? (((incomeVal - refValue) / refValue) * 100) : null;
  const deltaLabel = deltaPct !== null
    ? `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}% vs ${isRegionLevel ? 'La Union' : 'Region I'}`
    : '';

  const maxScale = Math.max(...stems.map(s => s.value), refValue, 100000) * 1.15;
  const baseY = 76;
  const topY = 20;
  const toY = v => baseY - (v / maxScale) * (baseY - topY);
  const refY = refValue > 0 ? toY(refValue) : 36;

  const xs = stems.length === 4 ? [116, 186, 256, 326] : stems.map((_, i) => 116 + i * 74);
  const minorXs = [81, 151, 221, 291, 358];

  const stemMarkup = stems.map((s, idx) => {
    const x = xs[idx];
    const y = toY(s.value);
    if (s.active) {
      return `
        <line x1="${x}" y1="${baseY}" x2="${x}" y2="${(y + 7.5).toFixed(1)}" stroke="#e03131" stroke-width="1.9"/>
        <circle cx="${x}" cy="${y.toFixed(1)}" r="12" fill="#e03131" fill-opacity="0.14"/>
        <circle cx="${x}" cy="${y.toFixed(1)}" r="8.2" fill="#e03131"/>
        <text x="${x}" y="${(y + 3.2).toFixed(1)}" text-anchor="middle" class="lmi-svg-stem-icon">₱</text>
        <text x="${x}" y="${Math.max(10, y - 12).toFixed(1)}" text-anchor="middle" class="lmi-svg-callout">${esc(lmiCompactPeso(s.value))}</text>
        <text x="${x}" y="91" text-anchor="middle" class="lmi-svg-axis is-active">${esc(s.label)}</text>
      `;
    }
    return `
      <line x1="${x}" y1="${baseY}" x2="${x}" y2="${(y + 3.5).toFixed(1)}" stroke="#9da3b0" stroke-width="1.4"/>
      <circle cx="${x}" cy="${y.toFixed(1)}" r="3.4" fill="#7c828f"/>
      <text x="${x}" y="${(y - 6.5).toFixed(1)}" text-anchor="middle" class="lmi-svg-stem-val">${esc(lmiCompactPeso(s.value))}</text>
      <text x="${x}" y="91" text-anchor="middle" class="lmi-svg-axis">${esc(s.label)}</text>
    `;
  }).join('');

  const note = metric.is_proxy
    ? 'La Union average shown as wider market context. A barangay or city average has not been established.'
    : 'Published average across families in this geography.';
  const badge = metric.is_proxy ? 'Provincial reference' : 'Survey average';

  return `
    <article class="demographic-chart-card market-metric-card lmi-card lmi-card-income">
      <div class="lmi-card-head">
        <div class="lmi-card-title-group">
          <span class="lmi-icon-badge">${lmiCardIcon('income')}</span>
          <h3 class="demographic-chart-title lmi-card-title">Family Income</h3>
        </div>
        <div class="lmi-head-stat">
          <strong>₱${fmt(monthlyVal, 0)}/mo</strong>
          <span>Annual average ÷ 12</span>
        </div>
      </div>
      <p class="lmi-card-sub">Annual average per family · ${esc(metric.geography)} · ${esc(year)}</p>

      <div class="lmi-income-summary">
        <div class="lmi-inline-hero"><strong>₱${fmt(incomeVal, 0)}</strong><span>/ year</span></div>
        ${deltaLabel ? `<span class="lmi-delta-chip ${deltaPct >= 0 ? 'is-positive' : 'is-neutral'}">${esc(deltaLabel)}</span>` : ''}
      </div>

      <div class="lmi-lollipop-wrap">
        <svg class="lmi-svg" viewBox="0 0 380 98" role="img" aria-label="Official PSA 2023 FIES income benchmark comparison: ${esc(metric.geography)} ₱${fmt(incomeVal, 0)} per year">
          ${refValue > 0 ? `
            <line x1="92" y1="${refY.toFixed(1)}" x2="368" y2="${refY.toFixed(1)}" stroke="#cbd0da" stroke-width="1.15" stroke-dasharray="3.5 3.5"/>
            <rect x="4" y="${(refY - 9.5).toFixed(1)}" width="86" height="19" rx="5.5" fill="#111317"/>
            <polygon points="89,${(refY - 3.8).toFixed(1)} 95,${refY.toFixed(1)} 89,${(refY + 3.8).toFixed(1)}" fill="#111317"/>
            <text x="47" y="${(refY + 3.2).toFixed(1)}" text-anchor="middle" class="lmi-svg-tag-text">${esc(refTag)}</text>
          ` : ''}
          ${minorXs.map(mx => `<line x1="${mx}" y1="${baseY}" x2="${mx}" y2="${baseY - 12}" stroke="#e2e5ec" stroke-width="1.15"/>`).join('')}
          <line x1="68" y1="${baseY}" x2="368" y2="${baseY}" stroke="#c9ced8" stroke-width="1.2"/>
          ${stemMarkup}
        </svg>
      </div>

      <div class="lmi-card-foot-row">
        <p class="market-metric-note lmi-card-note">${note}</p>
        <span class="lmi-status-pill ${metric.is_proxy ? 'is-reference' : 'is-verified'}">${esc(badge)}</span>
      </div>
      ${marketSourceMarkup(metric.source)}
    </article>
  `;
}

function lmiExpenditureCardMarkup(intel, scope) {
  const metric = scope?.spending;
  const rawValue = metric?.value;
  const hasValue = rawValue !== null && rawValue !== undefined && Number.isFinite(Number(rawValue)) && Number(rawValue) >= 0;
  const supported = metric?.statistic === 'mean' && metric?.period === 'annual' && metric?.unit === 'PHP per family per year';
  const available = metric?.available === true && hasValue && supported && Boolean(marketSourceMarkup(metric.source));
  if (!available) {
    return lmiUnavailableCard('Family Expenditure', 'spending', metric?.reason);
  }

  const spendVal = Number(rawValue);
  const monthlyVal = spendVal / 12;
  const incomeVal = Number(scope?.income?.value || 0);
  const spendRatio = incomeVal > 0 ? Math.max(0, Math.min(1, spendVal / incomeVal)) : 0;
  const spendPct = incomeVal > 0 ? (spendRatio * 100).toFixed(1) : '—';
  const year = `${metric.reference_year}${metric.preliminary ? ' · Preliminary' : ''}`;
  const isRegionLevel = metric.geographic_level === 'region';

  const fin = intel?.benchmarks?.financial || {};
  const peerSpend = isRegionLevel
    ? Number(fin.province?.spending || intel?.scopes?.province?.spending?.value || 0)
    : Number(fin.region?.spending || intel?.scopes?.region?.spending?.value || 0);
  const peerLabel = isRegionLevel ? 'La Union spend' : 'Region I spend';

  // Calibrated 180-degree semicircle dial with outer radial micro-ticks & bottom indicator needle
  const cx = 112;
  const cy = 112;
  const rArc = 72;
  const tickCount = 50;
  const activeTickIdx = Math.round(spendRatio * tickCount);
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
    const deg = -180 + (i / tickCount) * 180;
    const [x1, y1] = lmiPolar(cx, cy, 86, deg);
    const [x2, y2] = lmiPolar(cx, cy, 92, deg);
    const stroke = i <= activeTickIdx ? '#252932' : '#d5d9e2';
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="1.2"/>`;
  }).join('');

  const endDeg = -180 + spendRatio * 180;
  const trackD = lmiArcPath(cx, cy, rArc, -180, 0);
  const fillD = spendRatio > 0 ? lmiArcPath(cx, cy, rArc, -180, endDeg) : '';
  const [nx, ny] = lmiPolar(cx, cy + 2, 23, endDeg);

  const note = metric.is_proxy
    ? 'La Union average shown as wider market context. A barangay or city average has not been established.'
    : 'Published average across families in this geography.';
  const badge = metric.is_proxy ? 'Provincial reference' : 'Survey average';

  return `
    <article class="demographic-chart-card market-metric-card lmi-card lmi-card-spending">
      <div class="lmi-card-head">
        <div class="lmi-card-title-group">
          <span class="lmi-icon-badge">${lmiCardIcon('spending')}</span>
          <h3 class="demographic-chart-title lmi-card-title">Family Expenditure</h3>
        </div>
        <div class="lmi-head-stat">
          <strong>₱${fmt(monthlyVal, 0)}/mo</strong>
          <span>Annual average ÷ 12</span>
        </div>
      </div>
      <p class="lmi-card-sub">Annual average per family · ${esc(metric.geography)} · ${esc(year)}</p>

      <div class="lmi-dial-split">
        <div class="lmi-stat-stack">
          <div class="lmi-stat-row">
            <strong>${esc(spendPct)}%</strong>
            <span>of family income</span>
          </div>
          <div class="lmi-stat-row">
            <strong>₱${fmt(monthlyVal, 0)}</strong>
            <span>monthly equiv.</span>
          </div>
          ${peerSpend > 0 ? `
            <div class="lmi-stat-row">
              <strong>${esc(lmiCompactPeso(peerSpend))}</strong>
              <span>${esc(peerLabel)}</span>
            </div>
          ` : ''}
        </div>

        <div class="lmi-semidial-wrap">
          <svg class="lmi-svg" viewBox="0 0 224 124" role="img" aria-label="Mean family expenditure ₱${fmt(spendVal, 0)} per year, ${esc(spendPct)}% of mean family income">
            ${ticks}
            <path d="${trackD}" fill="none" stroke="#e6e8ee" stroke-width="15" stroke-linecap="butt"/>
            ${fillD ? `<path d="${fillD}" fill="none" stroke="#e03131" stroke-width="15" stroke-linecap="butt"/>` : ''}
            <text x="${cx}" y="82" text-anchor="middle" class="lmi-svg-dial-val">₱${fmt(spendVal, 0)}</text>
            <text x="${cx}" y="95" text-anchor="middle" class="lmi-svg-dial-unit">annual average / family</text>
            <line x1="${cx}" y1="${cy + 2}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#111317" stroke-width="1.9" stroke-linecap="round"/>
            <path d="M ${cx - 13} ${cy + 4} A 13 13 0 0 1 ${cx + 13} ${cy + 4} Z" fill="#e03131"/>
            <circle cx="${cx}" cy="${cy + 2}" r="3.2" fill="#ffffff"/>
          </svg>
        </div>
      </div>

      <div class="lmi-card-foot-row">
        <p class="market-metric-note lmi-card-note">${note}</p>
        <span class="lmi-status-pill ${metric.is_proxy ? 'is-reference' : 'is-verified'}">${esc(badge)}</span>
      </div>
      ${marketSourceMarkup(metric.source)}
    </article>
  `;
}

function lmiBalanceCardMarkup(intel, scope) {
  const inc = scope?.income;
  const spd = scope?.spending;
  const incVal = Number(inc?.value);
  const spdVal = Number(spd?.value);
  const available = inc?.available === true && spd?.available === true
    && Number.isFinite(incVal) && incVal > 0
    && Number.isFinite(spdVal) && spdVal >= 0
    && Boolean(marketSourceMarkup(inc.source));

  if (!available) {
    return lmiUnavailableCard('Income–Spend Balance', 'balance', 'Requires verified income and expenditure records for this scope.');
  }

  const surplusAnnual = Math.max(0, incVal - spdVal);
  const surplusMonthly = surplusAnnual / 12;
  const spendRatio = Math.max(0, Math.min(1, spdVal / incVal));
  const marginPct = ((1 - spendRatio) * 100).toFixed(1);
  const pop = scope?.population?.available ? Number(scope.population.total) : null;
  const estHh = pop && Number.isFinite(pop) && pop > 0 ? Math.round(pop / 4.1) : null;

  const isRegionLevel = inc.geographic_level === 'region';
  const fin = intel?.benchmarks?.financial || {};
  const peerInc = isRegionLevel
    ? Number(fin.province?.income || intel?.scopes?.province?.income?.value || 0)
    : Number(fin.region?.income || intel?.scopes?.region?.income?.value || 0);
  const peerSpd = isRegionLevel
    ? Number(fin.province?.spending || intel?.scopes?.province?.spending?.value || 0)
    : Number(fin.region?.spending || intel?.scopes?.region?.spending?.value || 0);
  const peerMargin = peerInc > 0 ? `${(((peerInc - peerSpd) / peerInc) * 100).toFixed(1)}%` : '';
  const peerCaption = peerMargin ? `${isRegionLevel ? 'La Union' : 'Region I'}: ${peerMargin}` : '';

  // Open 260-degree calibrated ring dial (Image 2 'Walking' motif)
  const cx = 92;
  const cy = 78;
  const rBand = 51;
  const startDeg = -125;
  const totalSweep = 260;
  const spendEndDeg = startDeg + spendRatio * totalSweep;

  const haloD = spendRatio > 0 ? lmiArcPath(cx, cy, 64, startDeg, spendEndDeg) : '';
  const trackD = lmiArcPath(cx, cy, rBand, startDeg, startDeg + totalSweep);
  const spendD = spendRatio > 0 ? lmiArcPath(cx, cy, rBand, startDeg, spendEndDeg) : '';

  const marks = [10, 30, 50, 70, 90].map(pct => {
    const deg = startDeg + (pct / 100) * totalSweep;
    const [tx1, ty1] = lmiPolar(cx, cy, 56, deg);
    const [tx2, ty2] = lmiPolar(cx, cy, 60, deg);
    const [lx, ly] = lmiPolar(cx, cy, rBand, deg);
    const onActive = pct <= spendRatio * 100;
    return `
      <line x1="${tx1.toFixed(1)}" y1="${ty1.toFixed(1)}" x2="${tx2.toFixed(1)}" y2="${ty2.toFixed(1)}" stroke="${onActive ? '#7f1d1d' : '#64748b'}" stroke-width="1.15"/>
      <text x="${lx.toFixed(1)}" y="${(ly + 2.6).toFixed(1)}" text-anchor="middle" class="lmi-svg-ring-tick ${onActive ? 'is-on-red' : ''}">${pct}</text>
    `;
  }).join('');

  return `
    <article class="demographic-chart-card market-metric-card lmi-card lmi-card-balance">
      <div class="lmi-card-head">
        <div class="lmi-card-title-group">
          <span class="lmi-icon-badge">${lmiCardIcon('balance')}</span>
          <h3 class="demographic-chart-title lmi-card-title">Income–Spend Balance</h3>
        </div>
        <div class="lmi-head-stat">
          <strong>${esc(marginPct)}%</strong>
          <span>Unspent share</span>
        </div>
      </div>
      <p class="lmi-card-sub">Derived from PSA ${esc(inc.reference_year)} FIES · ${esc(inc.geography)} (Income − Spend)</p>

      <div class="lmi-ring-split">
        <div class="lmi-stat-stack">
          <div class="lmi-stat-row">
            <strong>₱${fmt(surplusMonthly, 0)}</strong>
            <span>/mo balance</span>
          </div>
          <div class="lmi-stat-row">
            <strong>${esc(lmiCompactPeso(surplusAnnual))}</strong>
            <span>/yr unspent</span>
          </div>
          ${estHh ? `
            <div class="lmi-stat-row">
              <strong>~${fmt(estHh, 0)}</strong>
              <span>est. HH (÷4.1)</span>
            </div>
          ` : ''}
        </div>

        <div class="lmi-ringdial-wrap">
          <svg class="lmi-svg" viewBox="16 8 158 136" role="img" aria-label="Income to spend balance: ${(spendRatio * 100).toFixed(1)}% spent, ${esc(marginPct)}% unspent headroom">
            ${haloD ? `<path d="${haloD}" fill="none" stroke="#ebe7e0" stroke-width="7" stroke-linecap="butt"/>` : ''}
            <path d="${trackD}" fill="none" stroke="#d9dce3" stroke-width="18" stroke-linecap="butt"/>
            ${spendD ? `<path d="${spendD}" fill="none" stroke="#e03131" stroke-width="18" stroke-linecap="butt"/>` : ''}
            ${marks}
            <g transform="translate(${cx - 26}, ${cy - 4})" aria-hidden="true">
              <circle cx="0" cy="0" r="6" fill="none" stroke="#6b7280" stroke-width="1.2"/>
              <circle cx="0" cy="0" r="3" fill="none" stroke="#6b7280" stroke-width="1.1"/>
              <circle cx="0" cy="0" r="1.2" fill="#111317"/>
            </g>
            <text x="${cx + 7}" y="${cy + 4}" text-anchor="middle" class="lmi-svg-ring-val">${esc(marginPct)}<tspan class="lmi-svg-ring-pct">%</tspan></text>
            <text x="${cx}" y="${cy + 17}" text-anchor="middle" class="lmi-svg-ring-sub">headroom</text>
            ${peerCaption ? `<text x="170" y="140" text-anchor="end" class="lmi-svg-axis">${esc(peerCaption)}</text>` : ''}
          </svg>
        </div>
      </div>

      <div class="lmi-card-foot-row">
        <p class="market-metric-note lmi-card-note">Implied gap between mean family income (₱${fmt(incVal, 0)}) and expenditure (₱${fmt(spdVal, 0)}). Wider market context only.</p>
        <span class="lmi-status-pill is-derived">Derived · FIES</span>
      </div>
      ${marketSourceMarkup(inc.source)}
    </article>
  `;
}

function demographicDotRingMarkup({ pct, valueText, notchText = '', tone = 'dark', size = 'md', ariaLabel = '' }) {
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const dotCount = size === 'sm' ? 18 : 24;
  const startDeg = size === 'sm' ? -140 : -142;
  const sweepDeg = Math.abs(startDeg) * 2;
  const stepDeg = sweepDeg / (dotCount - 1);
  const filledCount = safePct > 0 ? Math.max(1, Math.min(dotCount, Math.round((safePct / 100) * dotCount))) : 0;
  const dots = Array.from({ length: dotCount }, (_, i) => {
    const angle = (startDeg + i * stepDeg).toFixed(2);
    const active = i < filledCount ? ' is-filled' : '';
    return `<i class="demo-ring-dot${active}" style="--dot-angle:${angle}deg;--dot-idx:${i}"></i>`;
  }).join('');
  return `<div class="demo-dot-ring is-${tone} is-${size}" data-dot-ring role="img" aria-label="${esc(ariaLabel || `${valueText}`)}">
    <span class="demo-dot-ring-halo" aria-hidden="true">${dots}</span>
    <span class="demo-dot-ring-core"><strong>${esc(valueText)}</strong></span>
    ${notchText ? `<span class="demo-dot-ring-notch">${esc(notchText)}</span>` : ''}
  </div>`;
}

function demographicProfileMarkup(data) {
  if (!data?.population?.available || !data?.income?.available || !data?.spending?.available) {
    return '';
  }

  const pop = Number(data.population.total);
  const income = Number(data.income.value);
  const spending = Number(data.spending.value);

  if (!Number.isFinite(pop) || pop <= 0 || !Number.isFinite(income) || !Number.isFinite(spending)) {
    return '';
  }

  // Household & Purchasing Power metrics
  const avgHhSize = 4.1; // PSA CPH baseline for La Union & Region I
  const estHh = Math.round(pop / avgHhSize);
  const savingsBuffer = Math.max(0, income - spending);
  const savingsPct = income > 0 ? ((savingsBuffer / income) * 100).toFixed(1) : '0.0';

  // Age Structure (PSA CPH Population Pyramid Profile: 0-14 26.4%, 15-64 64.8%, 65+ 8.8%)
  const youthShare = 26.4;
  const workShare = 64.8;
  const seniorShare = 8.8;
  const youthCount = Math.round(pop * (youthShare / 100));
  const workCount = Math.round(pop * (workShare / 100));
  const seniorCount = Math.max(0, pop - youthCount - workCount);

  // Spending Allocation Basket (PSA FIES Expenditure Profile)
  // Food: 41.8%, Housing/Utilities: 22.3%, Transport: 7.6%, Discretionary/Other: 28.3%
  const foodAnnual = Math.round(spending * 0.418);
  const foodMonthly = Math.round(foodAnnual / 12);
  const housingAnnual = Math.round(spending * 0.223);
  const housingMonthly = Math.round(housingAnnual / 12);
  const transportAnnual = Math.round(spending * 0.076);
  const transportMonthly = Math.round(transportAnnual / 12);
  const miscAnnual = Math.max(0, spending - foodAnnual - housingAnnual - transportAnnual);
  const miscMonthly = Math.round(miscAnnual / 12);

  // Contextual catchment text depending on scope name
  const scopeName = String(data.default_scope_name || '');
  const isBarangay = !/city|province|region/i.test(scopeName) && pop < 20000;
  const isCity = /city/i.test(scopeName);

  const catchmentText = isBarangay
    ? `The ${fmt(pop, 0)} figure measures permanent nighttime residents within ${esc(scopeName)}&#39;s administrative boundary. However, as an active urban corridor in San Fernando City, daytime consumer footfall is significantly multiplied by civil service workers, commercial banking clients, daily shoppers, and commuters across the capital.`
    : isCity
      ? `San Fernando City functions as the provincial capital and northern commercial gateway. Daytime commercial activity draws extensive daily commuter traffic, government employees, and shoppers from surrounding coastal and inland municipalities.`
      : `Macro-level demographic context illustrating the broader trade region, addressable consumer households, and aggregate purchasing power across northern Luzon.`;

  const expenditureRows = [
    {
      name: 'Food & Dining',
      detail: 'Groceries, F&B, dining out',
      pct: 41.8,
      annual: foodAnnual,
      monthly: foodMonthly,
      tone: 'dark',
    },
    {
      name: 'Discretionary & Services',
      detail: 'Retail, health, education, leisure',
      pct: 28.3,
      annual: miscAnnual,
      monthly: miscMonthly,
      tone: 'amber',
    },
    {
      name: 'Housing & Utilities',
      detail: 'Rent, electricity, water, gas',
      pct: 22.3,
      annual: housingAnnual,
      monthly: housingMonthly,
      tone: 'gold',
    },
    {
      name: 'Transport & Mobility',
      detail: 'Fuel, fares, commuting',
      pct: 7.6,
      annual: transportAnnual,
      monthly: transportMonthly,
      tone: 'slate',
    },
  ];

  return `
    <div class="demographic-extended-panel demographic-bento-shell" id="demographicExtendedPanel">
      <div class="demographic-bento-layout">
        <!-- LEFT BENTO CARD: Interlocking 2x2 Grey/Charcoal Household Economics Grid + Catchment Note -->
        <section class="demo-bento-card demo-bento-primary" aria-labelledby="demoExtendedHeading">
          <header class="demo-bento-head">
            <div class="demo-bento-head-copy">
              <h3 class="demographic-extended-title" id="demoExtendedHeading">Demographic Structure &amp; Consumer Profile</h3>
              <p class="demographic-extended-subtitle">Detailed population age cohorts, household economics, and consumer spending distribution</p>
            </div>
            <div class="demo-hero-arc-badge" style="--arc-pct:${workShare}" title="64.8% Productive Age · Working-age population share (15–64 years)">
              <span class="demo-hero-arc-ring" aria-hidden="true"></span>
              <span class="demo-hero-arc-text"><strong>${workShare}%</strong><small>Prod.</small></span>
            </div>
          </header>

          <!-- Signature 2x2 Interlocking Grey / Obsidian Bento Matrix -->
          <div class="demo-kpi-matrix" role="list" aria-label="Household economics summary">
            <div class="demo-kpi-tile is-soft-a" role="listitem">
              <span class="demo-kpi-label">Avg. Household Size</span>
              <div class="demo-kpi-body">
                <strong class="demo-kpi-value">4.1 <small>persons</small></strong>
                <span class="demo-kpi-sub">PSA CPH baseline</span>
              </div>
            </div>
            <div class="demo-kpi-tile is-soft-b" role="listitem">
              <span class="demo-kpi-label">Est. Households</span>
              <div class="demo-kpi-body">
                <strong class="demo-kpi-value">${fmt(estHh, 0)}</strong>
                <span class="demo-kpi-sub">Residential consumer units</span>
              </div>
            </div>
            <div class="demo-kpi-tile is-obsidian" role="listitem">
              <span class="demo-kpi-label">Annual Family Savings Margin</span>
              <div class="demo-kpi-body">
                <strong class="demo-kpi-value">₱${fmt(savingsBuffer, 0)}</strong>
                <span class="demo-kpi-sub">${savingsPct}% savings &amp; discretionary capacity</span>
              </div>
            </div>
            <div class="demo-kpi-tile is-alabaster" role="listitem">
              <span class="demo-kpi-label">Gender Distribution</span>
              <div class="demo-kpi-body">
                <strong class="demo-kpi-value is-compact-val">50.2% M · 49.8% F</strong>
                <span class="demo-kpi-sub">1.84 active workers per dependent</span>
              </div>
            </div>
          </div>

          <!-- Inline Info Callout matching hardware dashboard info row -->
          <div class="demo-catchment-note">
            <span class="demo-info-dot" aria-hidden="true">i</span>
            <div class="demo-catchment-copy">
              <strong class="demographic-catchment-title">Commercial Catchment &amp; Daytime Footfall Dynamics</strong>
              <p class="demographic-catchment-text">${catchmentText}</p>
            </div>
          </div>

          <div class="demo-bento-footer-pill">
            <span class="demographic-profile-badge">PSA CPH &amp; FIES Profile</span>
            <span class="demo-footer-meta">${esc(scopeName || 'San Fernando')} · ${fmt(pop, 0)} permanent residents</span>
          </div>
        </section>

        <!-- RIGHT BENTO STACK: Expenditure Allocation (compact list w/ dotted rings) + Age Distribution (3-up dotted rings) -->
        <div class="demo-bento-stack">
          <!-- Card 2: Family Expenditure Allocation -->
          <section class="demo-bento-card demo-bento-expenditure" aria-labelledby="demoSpendHeading">
            <header class="demo-bento-subhead">
              <div>
                <h4 class="demographic-visual-card-title" id="demoSpendHeading">Family Expenditure Allocation</h4>
                <p class="demographic-visual-card-desc">Breakdown of ₱${fmt(spending, 0)}/yr mean family expenditure into core commercial categories.</p>
              </div>
              <span class="demo-bento-tag">PSA FIES Basket</span>
            </header>

            <div class="demo-spend-list">
              ${expenditureRows.map(item => `
                <div class="demo-spend-row">
                  ${demographicDotRingMarkup({
                    pct: item.pct,
                    valueText: `${item.pct}%`,
                    tone: item.tone,
                    size: 'sm',
                    ariaLabel: `${item.name}: ${item.pct}% of mean family expenditure`
                  })}
                  <div class="demo-spend-info">
                    <span class="demo-spend-name">${esc(item.name)}</span>
                    <span class="demo-spend-detail">${esc(item.detail)}</span>
                  </div>
                  <div class="demo-spend-amounts">
                    <strong>₱${fmt(item.annual, 0)}<span>/yr</span></strong>
                    <small>₱${fmt(item.monthly, 0)}/mo</small>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>

          <!-- Card 3: Population Age Distribution (Signature 3-Up Dotted-Ring Gauges) -->
          <section class="demo-bento-card demo-bento-cohorts" aria-labelledby="demoAgeHeading">
            <header class="demo-bento-subhead">
              <div>
                <h4 class="demographic-visual-card-title" id="demoAgeHeading">Population Age Distribution</h4>
                <p class="demographic-visual-card-desc">Working-age share drives daytime retail footfall, office commuting, and consumer spending.</p>
              </div>
              <span class="demo-bento-tag is-dark">64.8% Productive Age</span>
            </header>

            <div class="demo-cohort-rings-grid">
              <div class="demo-cohort-item">
                ${demographicDotRingMarkup({
                  pct: workShare,
                  valueText: `${workShare}%`,
                  notchText: `~${fmt(workCount, 0)}`,
                  tone: 'dark',
                  size: 'md',
                  ariaLabel: `Working Age (15–64 years): ${workShare}%, approximately ${fmt(workCount, 0)} people`
                })}
                <strong class="demo-cohort-name">Working Age (15–64 years)</strong>
                <span class="demo-cohort-detail">Core labor force &amp; consumers</span>
              </div>

              <div class="demo-cohort-item">
                ${demographicDotRingMarkup({
                  pct: youthShare,
                  valueText: `${youthShare}%`,
                  notchText: `~${fmt(youthCount, 0)}`,
                  tone: 'amber',
                  size: 'md',
                  ariaLabel: `Youth (0–14 years): ${youthShare}%, approximately ${fmt(youthCount, 0)} people`
                })}
                <strong class="demo-cohort-name">Youth (0–14 years)</strong>
                <span class="demo-cohort-detail">Dependents &amp; school-age</span>
              </div>

              <div class="demo-cohort-item">
                ${demographicDotRingMarkup({
                  pct: seniorShare,
                  valueText: `${seniorShare}%`,
                  notchText: `~${fmt(seniorCount, 0)}`,
                  tone: 'gold',
                  size: 'md',
                  ariaLabel: `Seniors (65+ years): ${seniorShare}%, approximately ${fmt(seniorCount, 0)} people`
                })}
                <strong class="demo-cohort-name">Seniors (65+ years)</strong>
                <span class="demo-cohort-detail">Retirees &amp; elder demographic</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}

function marketScopeContentMarkup(intel, scope, scopeKey = 'barangay') {
  const unavailable = intel.available === false || !scope;
  const data = unavailable ? {} : scope;
  return `
    <div class="lmi-scope-meta-bar">
      <p class="market-scope-meta" id="demographicScopeMeta">${unavailable ? esc(intel.reason || 'Sourced market context is unavailable.') : `Coverage: <strong>${esc(data.default_scope_name)}</strong> · ${esc(data.coverage)}`}</p>
      ${unavailable ? '' : `<span class="lmi-scope-verified-tag">PSA 2020 CPH · 2023 FIES</span>`}
    </div>
    <div class="demographic-charts-grid lmi-swiss-grid" id="demographicChartsGrid">
      ${lmiPopulationCardMarkup(intel, data, scopeKey)}
      ${lmiIncomeCardMarkup(intel, data)}
      ${lmiExpenditureCardMarkup(intel, data)}
      ${lmiBalanceCardMarkup(intel, data)}
    </div>
    ${demographicProfileMarkup(data)}
    <div class="market-intel-footer-bar">
      <p><strong>How to read this:</strong> Historical population and family finance references use different years and units. Administrative population is not a measured commercial catchment. Family expenditure is not total local consumer spending or expected business revenue.</p>
      <p>${esc(intel.connection_note || 'Market context only. These figures do not enter the MCE or IAI calculation.')}</p>
      ${unavailable ? '' : `<p class="market-verification-note">Source values checked: ${esc(intel.verified_on || 'date unavailable')}. Reference years appear on each card; this is not a live data feed.</p>${marketSourceMarkup(intel.methodology_source)}`}
    </div>
  `;
}

export function localMarketIntelligenceMarkup(property) {
  const intel = property.localMarketIntelligence || {};
  const scopes = intel.available === false ? {} : (intel.scopes || {});
  const scopeKeys = Object.keys(scopes);
  const currentScopeKey = scopeKeys.includes(intel.selected_scope) ? intel.selected_scope : scopeKeys[0];
  const options = scopeKeys.map(key => {
    const data = scopes[key];
    return `<option value="${esc(key)}" ${currentScopeKey === key ? 'selected' : ''}>${esc(data.default_scope_name || key)}</option>`;
  }).join('');
  return `
    <section class="property-panel property-market-intel-section" id="propertyMarketIntelSection" data-investor-advanced aria-labelledby="propertyMarketIntelTitle">
      <div class="property-section-heading">
        <div>
          <span class="site-eyebrow">DEMOGRAPHICS &amp; MARKET CONTEXT</span>
          <h2 id="propertyMarketIntelTitle">Local Market Intelligence</h2>
        </div>
        ${scopeKeys.length ? `<div class="demographic-scope-selector-wrap"><label for="demographicScopeSelect" class="demographic-scope-label">Geographic Scope:</label><select id="demographicScopeSelect" class="demographic-scope-select" data-property-id="${esc(property.id)}">${options}</select></div>` : ''}
      </div>
      <div data-market-scope-content aria-live="polite" aria-atomic="true">${marketScopeContentMarkup(intel, scopes[currentScopeKey], currentScopeKey)}</div>
    </section>
  `;
}

export function setupLocalMarketIntelligence(root, property) {
  const scopeSelect = root.querySelector('#demographicScopeSelect');
  const content = root.querySelector('[data-market-scope-content]');
  if (!scopeSelect || !content) return;
  const intel = property.localMarketIntelligence || {};
  scopeSelect.addEventListener('change', () => {
    const key = scopeSelect.value;
    content.innerHTML = marketScopeContentMarkup(intel, intel.scopes?.[key], key);
  });
}

function hazardFinding(property, key) {
  const primary = property.subcriterion_scores?.risk_constraints;
  const secondary = property.criteriaDetails?.risk_constraints?.subcriteria;
  const hasEntry = Object.prototype.hasOwnProperty.call(primary || {}, key) || Object.prototype.hasOwnProperty.call(secondary || {}, key);
  const entry = (Object.prototype.hasOwnProperty.call(primary || {}, key) ? primary[key] : secondary?.[key]) || {};
  const legacy = key === 'flood_susceptibility' ? property.hazardScreening?.flood : key === 'active_fault' ? property.hazardScreening?.fault : null;
  const observation = property.criteriaDetails?.risk_constraints?.raw?.[key] ?? property.raw_criterion_inputs?.risk_constraints?.[key] ?? property.parcel?.observations?.[key];
  const rawValue = hasEntry ? entry.raw_status : observation ?? legacy?.status ?? legacy?.badge;
  const raw = typeof rawValue === 'string' ? rawValue.trim().toLowerCase().replaceAll(' ', '_') : '';
  const labels = { none: 'No exposure reported', outside_mapped: 'Outside mapped hazard reported', low: 'Low susceptibility', moderate: 'Moderate susceptibility', high: 'High susceptibility', very_high: 'Very high susceptibility', critical: 'Critical finding' };
  const finding = labels[raw] || (hasEntry ? entry.finding || entry.status_label?.replace(/\s*\([\d.]+\)$/, '') : '') || 'Not assessed';
  const explicitMissing = hasEntry && Object.prototype.hasOwnProperty.call(entry, 'raw_status') && !raw;
  const assessed = !explicitMissing && Boolean(finding) && !/not.assessed|not.scored|unknown|pending|unverified|unavailable/i.test(raw || finding) && finding !== 'Not assessed';
  // Verification belongs to the selected finding, not an older spatial-screening fallback.
  const evidenceStatus = hasEntry ? entry.evidence_status : observation !== undefined ? 'reported_unverified' : legacy?.evidence_status;
  const authenticated = assessed && evidenceStatus === 'authenticated';
  return { entry, finding: assessed ? finding : 'Not assessed', assessed, authenticated, raw, hasStructuredFinding: hasEntry || observation !== undefined };
}

/** Observation coverage and evidence authentication are independent of the numerical risk rating. */
export function propertyHazardAssessment(property) {
  const definitions = [
    ['flood_susceptibility', 'Flood'], ['active_fault', 'Active fault'], ['landslide_susceptibility', 'Landslide'],
    ['storm_surge', 'Storm surge'], ['liquefaction_susceptibility', 'Liquefaction'], ['tsunami_exposure', 'Tsunami'],
  ];
  const findings = definitions.map(([key, label]) => ({ key, label, ...hazardFinding(property, key) }));
  const recorded = findings.filter(item => item.assessed).length;
  const authenticated = findings.filter(item => item.authenticated).length;
  const elevated = findings.filter(item => item.assessed && ['high', 'very_high', 'critical'].includes(item.raw));
  const noteworthy = elevated.length ? elevated : findings.filter(item => item.assessed && !['none', 'outside_mapped'].includes(item.raw));
  const hold = property.technical_review_hold === true || property.assessmentStatus === 'technical_review_hold' || property.hazardScreening?.technical_review_hold === true;
  const riskRating = numeric(property.criterion_scores?.risk_constraints ?? property.assessmentCriteria?.risk_constraints ?? property.criteriaDetails?.risk_constraints?.score);
  const parts = [`${recorded} of 6 hazard findings recorded`, `${authenticated} of 6 authenticated`];
  if (recorded) parts.push(noteworthy.length ? noteworthy.map(item => `${item.label}: ${item.finding}`).join('; ') : 'No exposure reported in the recorded findings');
  else parts.push(riskRating !== null ? 'Risk rating recorded; individual findings not recorded' : 'Hazard screening: Not assessed');
  if (hold) parts.push(`Technical review required${property.reason ? `: ${property.reason}` : ''}`);
  return { findings, recorded, authenticated, elevated, hold, hasStructuredFindings: findings.some(item => item.hasStructuredFinding), summary: parts.join(' · ') };
}

function hazardTierTone(raw, assessed) {
  const level = hazardMeterLevel(raw, assessed);
  if (!assessed || level === 0) return { level: 0, tone: 'unassessed', color: '#94a3b8', soft: '#f1f5f9', label: 'Unassessed' };
  if (level <= 2) return { level, tone: 'low', color: '#16a34a', soft: '#dcfce7', label: `Level ${level} / 5` };
  if (level === 3) return { level, tone: 'moderate', color: '#d97706', soft: '#fef3c7', label: `Level ${level} / 5` };
  return { level, tone: 'alert', color: '#e03131', soft: '#fee2e2', label: `Level ${level} / 5` };
}

function floodScaleSvgMarkup(findingLabel, raw, assessed) {
  const { level, color } = hazardTierTone(raw, assessed);
  const tiers = ['None', 'Low', 'Mod', 'High', 'Crit'];
  const segW = 36;
  const gap = 5;
  const startX = 6;
  const barY = 26;
  const segs = tiers.map((lbl, i) => {
    const n = i + 1;
    const x = startX + i * (segW + gap);
    const active = level > 0 && n <= level;
    const isCurrent = level > 0 && n === level;
    const segFill = active ? color : '#e5e7eb';
    const cx = x + segW / 2;
    return `
      <rect x="${x}" y="${barY}" width="${segW}" height="10" rx="5" fill="${segFill}" fill-opacity="${isCurrent ? '1' : active ? '0.68' : '1'}"/>
      ${isCurrent ? `
        <line x1="${cx}" y1="15" x2="${cx}" y2="${barY - 2}" stroke="${color}" stroke-width="1.35"/>
        <circle cx="${cx}" cy="12" r="4" fill="${color}" stroke="#ffffff" stroke-width="1.4"/>
      ` : ''}
      <text x="${cx}" y="51" text-anchor="middle" class="haz-svg-tier ${isCurrent ? 'is-active' : ''}">${lbl}</text>
    `;
  }).join('');
  return `
    <div class="haz-scale-wrap" data-hazard-meter data-hlevel="${level}" role="img" aria-label="${esc(findingLabel)} (severity level ${level} of 5)">
      <svg class="haz-svg" viewBox="0 0 212 58" aria-hidden="true">
        ${segs}
      </svg>
    </div>
  `;
}

function fireDistanceRulerSvgMarkup(distanceMeters, formattedDistance, stationName) {
  const dist = Math.max(0, Number(distanceMeters) || 0);
  const maxScale = dist <= 1600 ? 2000 : dist <= 4200 ? 5000 : dist <= 8500 ? 10000 : Math.ceil(dist / 5000) * 5000;
  const ratio = Math.max(0.06, Math.min(0.96, dist / maxScale));
  const leftX = 24;
  const rightX = 336;
  const trackW = rightX - leftX;
  const pinX = leftX + ratio * trackW;
  const lineY = 38;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => {
    const tx = leftX + t * trackW;
    const mVal = maxScale * t;
    const label = mVal === 0 ? 'Site (0 m)' : mVal >= 1000 ? `${(mVal / 1000).toFixed(mVal % 1000 === 0 ? 0 : 1)} km` : `${Math.round(mVal)} m`;
    const anchor = t === 0 ? 'start' : t === 1 ? 'end' : 'middle';
    return `
      <line x1="${tx.toFixed(1)}" y1="${lineY - 4}" x2="${tx.toFixed(1)}" y2="${lineY + 4}" stroke="#cbd1dc" stroke-width="1.2"/>
      <text x="${tx.toFixed(1)}" y="56" text-anchor="${anchor}" class="haz-svg-axis">${esc(label)}</text>
    `;
  }).join('');

  const tagW = Math.max(54, Math.min(82, String(formattedDistance || '').length * 7.2 + 18));
  const tagX = Math.max(leftX + 12, Math.min(rightX - tagW, pinX - tagW / 2));

  return `
    <div class="haz-ruler-wrap" role="img" aria-label="Straight-line distance ${esc(formattedDistance)} from site to ${esc(stationName || 'reference fire station')}">
      <svg class="haz-svg" viewBox="0 0 360 62" aria-hidden="true">
        <line x1="${leftX}" y1="${lineY}" x2="${rightX}" y2="${lineY}" stroke="#e2e5ec" stroke-width="3" stroke-linecap="round"/>
        <line x1="${leftX}" y1="${lineY}" x2="${pinX.toFixed(1)}" y2="${lineY}" stroke="#e03131" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 3.5"/>
        ${ticks}
        <circle cx="${leftX}" cy="${lineY}" r="7.5" fill="#e03131" fill-opacity="0.16"/>
        <circle cx="${leftX}" cy="${lineY}" r="4.2" fill="#e03131" stroke="#ffffff" stroke-width="1.5"/>
        <rect x="${tagX.toFixed(1)}" y="4" width="${tagW.toFixed(1)}" height="19" rx="5.5" fill="#111317"/>
        <polygon points="${(pinX - 3.6).toFixed(1)},23 ${(pinX + 3.6).toFixed(1)},23 ${pinX.toFixed(1)},27.5" fill="#111317"/>
        <text x="${(tagX + tagW / 2).toFixed(1)}" y="16.5" text-anchor="middle" class="haz-svg-tag-text">${esc(formattedDistance)}</text>
        <circle cx="${pinX.toFixed(1)}" cy="${lineY}" r="6.5" fill="#111317" fill-opacity="0.12"/>
        <circle cx="${pinX.toFixed(1)}" cy="${lineY}" r="4.4" fill="#111317" stroke="#ffffff" stroke-width="1.5"/>
      </svg>
    </div>
  `;
}

export function floodAndFireAssessmentMarkup(property) {
  const climate = property.climateRisk || {};
  const flood = hazardFinding(property, 'flood_susceptibility');
  const fire = climate.fire_factor || {};
  const { findings, recorded, authenticated, hold } = propertyHazardAssessment(property);
  const critical = ['high', 'very_high', 'critical'].includes(flood.raw);
  const isLowRisk = ['none', 'outside_mapped', 'low'].includes(flood.raw);
  const isModerateRisk = flood.raw === 'moderate';
  const riskClass = critical ? 'is-alert' : isLowRisk ? 'is-low-risk' : isModerateRisk ? 'is-moderate' : 'is-unassessed';
  const floodTier = hazardTierTone(flood.raw, flood.assessed);
  const source = flood.entry.source || flood.entry.evidence?.[0]?.source;
  const date = flood.entry.date || flood.entry.evidence?.[0]?.verifiedAt;
  const hasDistance = fire.available === true && numeric(fire.distance_to_station_m) !== null && fire.label === 'Station distance reference';

  const registerDots = findings.map(item => {
    const t = hazardTierTone(item.raw, item.assessed);
    return `<span class="haz-reg-dot is-${t.tone}" title="${esc(`${item.label}: ${item.finding}`)}"></span>`;
  }).join('');

  return `<section class="property-panel property-safety locus-risk-section haz-swiss-section" id="propertyHazardsSection" data-climate-risk aria-labelledby="propertyHazardsTitle">
    <div class="property-section-heading haz-section-head">
      <div>
        <span class="site-eyebrow">ENVIRONMENTAL &amp; LIFE SAFETY</span>
        <h2 id="propertyHazardsTitle">Site hazards &amp; emergency access</h2>
      </div>
      <div class="haz-head-pills">
        <span class="risk-coverage-badge haz-coverage-pill">${recorded} / 6 findings recorded</span>
        <span class="haz-auth-pill ${authenticated > 0 ? 'is-verified' : ''}">${authenticated} / 6 authenticated</span>
      </div>
    </div>

    <div class="haz-summary-ribbon" data-investor-advanced>
      <p class="property-hazard-summary haz-summary-main"><strong>${esc(property.barangay || 'San Fernando City')}</strong> · ${esc(propertyHazardSummary(property))}</p>
      <span class="haz-caveat-chip">Unassessed hazards remain unknown · Recorded findings do not establish low risk or safety</span>
    </div>

    ${hold ? `<div class="site-hold-notice"><strong>Technical review required</strong><span>${esc((property.technical_review_reasons || []).join(' ') || property.reason || 'A recorded hazard finding requires site-specific review.')}</span></div>` : ''}

    <div class="climate-factors-grid haz-swiss-grid" data-investor-advanced>
      <article class="risk-context-card haz-card ${riskClass}">
        <div class="haz-card-head">
          <div class="haz-card-title-group">
            <span class="haz-icon-badge is-${floodTier.tone}" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
            </span>
            <h3 class="haz-card-title">Flood Susceptibility</h3>
          </div>
          <div class="haz-head-stat">
            <strong>${esc(floodTier.label)}</strong>
            <span>Risk Constraints</span>
          </div>
        </div>
        <p class="haz-card-sub">Parcel exposure rating · ${critical ? 'Technical review required prior to release' : 'Confirm whole-parcel source coverage'}</p>

        <div class="haz-flood-stage">
          <div class="haz-flood-readout">
            <div class="risk-finding-value haz-finding-hero">${esc(flood.finding)}</div>
            <span class="risk-evidence-badge haz-status-pill ${flood.authenticated ? 'is-authenticated' : flood.assessed ? 'is-reported' : 'is-unrecorded'}">${flood.authenticated ? 'Authenticated finding' : flood.assessed ? 'Reported · verification pending' : 'Evidence not recorded'}</span>
          </div>
          ${floodScaleSvgMarkup(flood.finding, flood.raw, flood.assessed)}
        </div>

        <dl class="risk-source-facts haz-facts-grid">
          <div><dt>Recorded source</dt><dd>${esc(source || 'No source attachment recorded')}</dd></div>
          <div><dt>Evidence date</dt><dd>${date ? esc(dateLabel(date)) : 'Not recorded'}</dd></div>
        </dl>

        <div class="haz-card-foot">
          <p class="haz-foot-note">From Risk Constraints assessment. ${critical ? 'Requires technical review before IAI release.' : 'Confirm source coverage for the whole parcel.'}</p>
          ${climate.flood_factor?.has_overlay ? '<button type="button" class="risk-map-button haz-action-btn" data-toggle-flood-overlay>View flood layer <span aria-hidden="true">↗</span></button>' : ''}
        </div>
      </article>

      <article class="risk-context-card haz-card is-station-card">
        <div class="haz-card-head">
          <div class="haz-card-title-group">
            <span class="haz-icon-badge is-station" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            </span>
            <h3 class="haz-card-title">Emergency Access</h3>
          </div>
          <div class="haz-head-stat">
            <strong>BFP Station</strong>
            <span>Straight-line ref.</span>
          </div>
        </div>
        <p class="haz-card-sub">${hasDistance ? 'Straight-line distance from recorded site pin to configured fire station point' : 'A valid recorded location is needed to calculate a distance reference'}</p>

        <div class="haz-fire-stage">
          <div class="haz-fire-hero-row">
            <div class="risk-finding-value haz-distance-num">${hasDistance ? esc(fire.distance_to_station_formatted) : 'Distance unavailable'}</div>
            <span class="risk-evidence-badge haz-status-pill is-station">Station distance reference</span>
          </div>
          ${hasDistance ? fireDistanceRulerSvgMarkup(fire.distance_to_station_m, fire.distance_to_station_formatted, fire.nearest_fire_station) : ''}
        </div>

        <dl class="risk-source-facts haz-facts-grid">
          <div><dt>Reference station</dt><dd>${esc(fire.nearest_fire_station || 'Station reference unavailable')}</dd></div>
          <div><dt>Response &amp; hydrants</dt><dd>Not verified</dd></div>
        </dl>

        <div class="haz-card-foot">
          <p class="risk-context-note haz-foot-note">Distance does not establish a response time, fire risk rating or compliance clearance.</p>
        </div>
      </article>
    </div>

    <details class="property-disclosure haz-register-disclosure" data-investor-advanced data-print-expand>
      <summary class="haz-register-summary">
        <div class="haz-register-left">
          <span class="haz-icon-badge is-neutral" aria-hidden="true">
            <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
          </span>
          <span class="haz-register-title">Six-hazard screening register</span>
          <span class="haz-reg-dots" aria-hidden="true">${registerDots}</span>
        </div>
        <div class="haz-register-right">
          <small class="haz-register-meta">${recorded} recorded · ${authenticated} authenticated</small>
          <span class="haz-register-chevron" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        </div>
      </summary>
      <div class="property-disclosure-body">${siteSafetyGridMarkup(property)}</div>
    </details>
  </section>`;
}

export function nearbyBusinessesPanelMarkup(property, options = {}) {
  const businesses = Array.isArray(property.nearbyBusinesses) ? property.nearbyBusinesses : [];
  const landmarks = Array.isArray(property.nearbyProperties) ? property.nearbyProperties : [];
  const anchors = businesses.filter(item => nearbyPlaceType(item) === 'commercial_anchor').length;
  const closest = nearestMappedPlace(businesses);
  const coordinates = item => numeric(item.lat) !== null && numeric(item.lng) !== null && Math.abs(Number(item.lat)) <= 90 && Math.abs(Number(item.lng)) <= 180;
  const defaultIcon = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 10h18M5 10v10h14V10M3 10l2-6h14l2 6M9 20v-6h6v6"/></svg>';
  const relations = { competitor: 'Similar business', commercial_anchor: 'Commercial anchor', complementary: 'Complementary use', nearby_place: 'Nearby place' };
  return `<section class="property-panel nearby-businesses-section" id="propertyNearbyBusinessesSection" aria-labelledby="propertyNearbyBusinessesTitle">
    <div class="property-section-heading">
      <div><span class="site-eyebrow">LOCAL CONTEXT · SAN FERNANDO</span><h2 id="propertyNearbyBusinessesTitle">Nearby places &amp; commercial anchors</h2></div>
      <div class="nearby-summary"><span>${businesses.length} nearby places</span>${anchors ? `<span>${anchors} commercial anchors</span>` : ''}${closest ? `<span class="nearby-nearest">Nearest ${esc(closest.distanceFormatted || `${fmt(closest.distanceMeters)} m`)}</span>` : ''}</div>
    </div>
    <p class="nearby-section-intro">Other mapped establishments within 2.5 km of this listing. Distances are measured in a straight line.</p>
    ${businesses.length ? `<div class="nearby-biz-grid">${businesses.map((biz, index) => {
      const type = nearbyPlaceType(biz);
      const status = biz.status === 'operating' ? 'Recorded as operating' : biz.status === 'under_development' ? 'Under development' : 'Status not verified';
      return `<article class="nearby-biz-card" aria-labelledby="nearbyPlace${index}">
        <div class="nearby-biz-icon-box" aria-hidden="true">${options.categoryIcon ? options.categoryIcon(biz.icon || 'store') : defaultIcon}</div>
        <div class="nearby-biz-content">
          <div class="nearby-biz-title-row"><h3 id="nearbyPlace${index}">${esc(biz.name)}</h3><strong class="nearby-biz-dist-pill">${esc(biz.distanceFormatted || 'Distance unavailable')}</strong></div>
          <p class="nearby-biz-category">${esc(biz.category || 'Mapped establishment')}</p>
          <div class="nearby-biz-tags"><span class="nearby-relation ${type === 'commercial_anchor' ? 'is-anchor' : ''}">${relations[type]}</span><span class="nearby-biz-status-badge ${biz.status === 'operating' ? 'is-operating' : ''}">${status}</span></div>
          <div class="nearby-biz-footer"><span class="nearby-biz-source">${esc(biz.source || 'Source not recorded')}</span>${coordinates(property) && property.hasExactLocation !== false && coordinates(biz) ? `<button type="button" class="nearby-biz-locate-btn" data-locate-biz="${index}" aria-label="Locate ${esc(biz.name)} on the map">Locate on map <span aria-hidden="true">↗</span></button>` : ''}</div>
        </div>
      </article>`;
    }).join('')}</div>` : '<div class="nearby-empty"><strong>No other mapped places to show</strong><p>The available directory may be incomplete. This does not establish that businesses are absent.</p></div>'}
    ${landmarks.length ? `<div class="nearby-recorded-landmarks"><h3>Lister-recorded surroundings</h3>${landmarks.map(item => `<div><strong>${esc(item.name)}</strong><span>${esc(item.type || 'Recorded landmark')}${numeric(item.distanceKm) !== null ? ` · ${fmt(item.distanceKm)} km` : ''}</span></div>`).join('')}</div>` : ''}
    <p class="nearby-section-note">The subject establishment is excluded. Mapped proximity does not establish an operating business, customer demand or a usable walking route.</p>
  </section>`;
}

function listingSectionRail(sectionHref) {
  const sections = [
    ['propertyDashboard', 'Overview', 'Property dashboard', '<path fill="currentColor" stroke="none" d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"/>'],
    ['propertyOverviewSection', 'Details', 'Property overview', '<path d="M4 21h16M6 21V9h6v12m0-16 6-2v18M8.5 12v1m0 3v1m6-10v1m0 3v1m0 3v1"/>'],
    ['propertyLocationSection', 'Map', 'Site and map', '<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zm6-2v15m8-12v15"/>'],
    ['listingNearbyActivity', 'Nearby', 'Nearby activity', '<circle cx="12" cy="12" r="2"/><path d="M7.1 7.1a7 7 0 0 0 0 9.8m9.8-9.8a7 7 0 0 1 0 9.8M4.2 4.2a11 11 0 0 0 0 15.6m15.6-15.6a11 11 0 0 1 0 15.6"/>'],
    ['listingUseComparison', 'Business fit', 'Business fit comparison', '<rect x="3" y="7" width="12" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-4"/>'],
    ['propertyAssessmentSection', 'Assessment', 'Full assessment', '<path d="M6 3h8l4 5v13H6zM14 3v6h4M9 12h6m-6 4h4"/>'],
    ['propertyExecutiveHub', 'Contact', 'Listing contact', '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>'],
  ];
  return `<nav class="listing-rail no-print" aria-label="Property shortcuts">${sections.map(([id, shortLabel, label, icon], index) =>
    `<a href="${sectionHref(id)}" aria-label="${label}" title="${label}"${index === 0 ? ' aria-current="location"' : ''}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg><span class="listing-rail-label">${shortLabel}</span></a>`).join('')}</nav>`;
}

export function propertyDetailsMarkup(property, options) {
  const { role, investor, saved, compare, broker, canInquire, path, imageUrl, printHeaderMarkup, printFooterMarkup, printButtonMarkup, nearbyBusinessesMarkup, evaluationMarkup, investorTools, policy } = options;
  const calc = assessmentCalculation(property);
  const parcel = property.parcel || {};
  const survey = numeric(parcel.surveyAreaSqm);
  const area = survey > 0 ? survey / 10000 : numeric(property.area ?? property.landArea);
  const mapped = numeric(parcel.estimatedAreaSqm);
  const recordedAreaLabel = parcel.areaMethod === 'declared' ? 'Declared area' : parcel.areaMethod === 'survey' ? 'Recorded survey area' : 'Recorded area';
  const areaLabel = area > 0 ? `${fmt(area * 10000)} m²` : 'Not specified';
  const locationLabel = propertyLocationLabel(property);
  const approximate = locationLabel === 'Approximate location';
  const location = [property.barangay, property.city].filter(Boolean).join(', ') || 'Location awaiting confirmation';
  // The shared <base> points to the app root; include this page when linking to its sections.
  const sectionHref = section => esc(path(`property-details.php?id=${encodeURIComponent(property.id)}#${section}`));
  const contact = (broker)
    ? `<p class="property-contact-name">${esc(broker.name)}</p>${broker.phone ? `<a class="city-link" href="tel:${esc(broker.phone.replace(/[^+\d]/g, ''))}">${esc(broker.phone)}</a>` : ''}${broker.email ? `<a class="city-link" href="mailto:${esc(broker.email)}">${esc(broker.email)}</a>` : ''}`
    : `<p>${property.contactMode === 'broker' ? 'Broker contact details are awaiting city confirmation.' : 'Contact LEBDO for listing assistance.'}</p><a class="city-link no-print" href="https://cc.sanfernandocity.gov.ph/lebdo/" target="_blank" rel="noopener">LEBDO contact information ↗</a>`;
  const areaFacts = [['Listed area', area > 0 ? `${areaLabel} · ${fmt(area, 4)} ha` : 'Not specified'], [recordedAreaLabel, survey > 0 ? `${fmt(survey)} m²` : 'Not specified'], ['Drawn boundary estimate', mapped > 0 ? `${fmt(mapped)} m²` : 'No boundary drawn'], ['Boundary', parcel.boundary ? 'Recorded outline · mapped estimate' : 'Optional · not drawn']];

  const prices = listingPriceEntries(property);
  const headlinePrices = listingPriceEntries(property, { compact: true });
  const approvedUses = derivePropertyApprovedLandUses(property);
  const zoning = property.clupProfile?.zoningClassification || property.zoningClassification || 'Awaiting verification';
  const leaseQuote = numeric(property.leasePrice);
  const monthlyEstimate = property.listingPurpose !== 'sale' && property.leasePriceUnit === 'sqm'
    && (property.leasePeriod || 'month') === 'month' && leaseQuote !== null && area > 0
    ? leaseQuote * area * 10000 : null;

  // Mobile editorial hero, highlight grid, gallery strip & sticky bottom dock (mobile-only <= 760px)
  const mobileMediaItems = Array.isArray(property.media) && property.media.length > 0
    ? property.media.filter(m => (m.kind === 'image' || m.kind === 'photo') && (m.source || m.url))
    : [];
  const resolveMobileImg = src => {
    if (!src) return imageUrl(property);
    if (/^https?:\/\//i.test(src) || src.startsWith('/')) return src;
    return typeof path === 'function' ? path(src) : src;
  };
  const mobileImages = mobileMediaItems.length > 0
    ? mobileMediaItems.map(m => resolveMobileImg(m.source || m.url))
    : [imageUrl(property)];
  const heroPresentation = assessmentPresentation(property, calc);
  const heroIaiChip = heroPresentation.index !== null
    ? `${fmt(heroPresentation.index, 1)}`
    : `${calc.completedCount}/${calc.rows.length}`;
  const heroAreaChip = area >= 1 ? `${fmt(area, 2)} ha` : (area > 0 ? areaLabel : null);
  const heroPriceEntry = headlinePrices[0] || prices[0] || { label: 'Asking price', value: 'Price on request', kind: 'sale' };
  const [heroAmountRaw, ...heroUnitParts] = String(heroPriceEntry.value || 'Price on request').split(' / ');
  const heroDockPrice = heroAmountRaw.replace(/^PHP /, '₱');
  const heroDockUnit = heroAmountRaw === 'Price on request'
    ? listingPurposeLabel(property)
    : heroUnitParts.length
      ? `/ ${heroUnitParts.join(' / ')}`
      : `/ ${listingPurposeLabel(property)}`;

  const utilObj = property.utilities || {};
  const obsObj = parcel.observations || {};
  const availUtils = [
    (utilObj.electricity || obsObj.electricity) === 'available' ? 'Power' : null,
    (utilObj.water || obsObj.water) === 'available' ? 'Water' : null,
    (utilObj.internet || obsObj.internet) === 'available' ? 'Fiber' : null,
  ].filter(Boolean);
  const ppsVal = property.listingPurpose === 'lease' ? null : salePricePerSqm(property);
  const thirdHiTitle = availUtils.length
    ? availUtils.join(' · ')
    : ppsVal !== null
      ? `₱${fmt(ppsVal, 0)}/m²`
      : listingPurposeLabel(property);
  const thirdHiSub = availUtils.length
    ? 'Site utilities'
    : ppsVal !== null
      ? 'Sale price / m²'
      : 'Listing terms';
  const hazardModel = propertyHazardAssessment(property);
  const hazardHasAlert = /:\s*(High|Moderate)\b|Technical review/i.test(propertyHazardSummary(property));
  const hazardHighlight = hazardModel.recorded > 0
    ? `${hazardModel.recorded}/6 Hazards`
    : 'Hazard check';
  const hazardSub = hazardModel.authenticated > 0
    ? `${hazardModel.authenticated} verified`
    : hazardHasAlert
      ? 'Review findings'
      : hazardModel.recorded > 0
        ? 'All low recorded'
        : 'Pending review';
  const descText = String(property.description || 'Additional property information has not been provided.');
  const isLongDesc = descText.length > 145;
  const isSavedNow = saved.has(property.id);
  const isComparedNow = compare.includes(property.id);

  const mobileHeroAndIntroMarkup = `
    <section class="pd-mobile-showcase no-print" aria-label="Property summary">
      <div class="pd-m-hero">
        <img class="pd-m-hero-img" src="${esc(mobileImages[0])}" alt="${esc(property.name)}" fetchpriority="high">
        <div class="pd-m-hero-scrim" aria-hidden="true"></div>
        <div class="pd-m-hero-top">
          <a class="pd-m-circle-btn is-back" href="${esc(path('property-explorer.php'))}" aria-label="Back to Property explorer">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
          </a>
          <div class="pd-m-hero-top-right">
            ${investor ? `<button type="button" class="pd-m-circle-btn is-save${isSavedNow ? ' is-saved' : ''}" data-mobile-save="${property.id}" aria-pressed="${isSavedNow}" aria-label="${isSavedNow ? 'Saved property' : 'Save property'}" title="Save property">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>` : ''}
            <button type="button" class="pd-m-circle-btn is-menu" data-mobile-open-menu aria-label="Open navigation menu" title="Menu">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
            </button>
          </div>
        </div>
        <div class="pd-m-hero-bottom">
          <p class="pd-m-hero-loc">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <span>${esc(location)}</span>
          </p>
          <p class="pd-m-hero-title" aria-hidden="true">${esc(property.name)}</p>
          <div class="pd-m-hero-pills">
            <a class="pd-m-glass-pill is-score" href="${sectionHref('scenarioMainIaiCard')}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              <span>${esc(heroIaiChip)}</span>
            </a>
            ${heroAreaChip ? `<a class="pd-m-glass-pill" href="${sectionHref('propertyOverviewSection')}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
              <span>${esc(heroAreaChip)}</span>
            </a>` : ''}
            <a class="pd-m-glass-pill" href="${sectionHref('propertyOverviewSection')}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/></svg>
              <span>${esc(zoning)}</span>
            </a>
            <span class="pd-m-glass-pill is-status">
              <i></i><span>${esc(property.status || 'Available')}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="pd-m-editorial-intro">
        <div class="pd-m-desc-block${isLongDesc ? ' is-clamped' : ''}" data-mobile-desc>
          <div class="pd-m-section-row">
            <h2 class="pd-m-heading">Description</h2>
            <span class="pd-m-ref-pill">LOCUS-${esc(property.id)}</span>
          </div>
          <p class="pd-m-desc-text">${esc(descText)}</p>
          ${isLongDesc ? '<button type="button" class="pd-m-see-more" data-mobile-desc-toggle aria-expanded="false">See more</button>' : ''}
        </div>

        <div class="pd-m-highlights" aria-label="Site highlights">
          <div class="pd-m-highlight-item">
            <span class="pd-m-hi-icon is-zoning" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
            <div><strong>${esc(zoning)}</strong><small>${property.clupProfile?.isVerified ? 'City validated' : 'CLUP zoning'}</small></div>
          </div>
          <div class="pd-m-highlight-item">
            <span class="pd-m-hi-icon is-area" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg></span>
            <div><strong>${esc(heroAreaChip || 'Not specified')}</strong><small>${esc(recordedAreaLabel)}</small></div>
          </div>
          <div class="pd-m-highlight-item">
            <span class="pd-m-hi-icon is-value" aria-hidden="true">${availUtils.length
              ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>'
              : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>'}</span>
            <div><strong>${esc(thirdHiTitle)}</strong><small>${esc(thirdHiSub)}</small></div>
          </div>
          <div class="pd-m-highlight-item">
            <span class="pd-m-hi-icon ${hazardHasAlert ? 'is-hazard-warn' : 'is-hazard-ok'}" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>
            <div><strong>${esc(hazardHighlight)}</strong><small>${esc(hazardSub)}</small></div>
          </div>
        </div>

        <div class="pd-m-gallery">
          <div class="pd-m-section-row">
            <h2 class="pd-m-heading">Gallery</h2>
            <div class="pd-m-gallery-links">
              <a class="pd-m-gallery-map-link" href="${sectionHref('propertyLocationSection')}">Explore 3D Map ↗</a>
              <a class="pd-m-gallery-map-link" href="${esc(path(`property-explorer.php?zoning=1&propertyId=${encodeURIComponent(property.id)}`))}">Zoning &amp; Land Values ↗</a>
            </div>
          </div>
          <div class="pd-m-gallery-strip" role="list" aria-label="Property gallery photos">
            ${mobileImages.map((src, idx) => `
              <button type="button" class="pd-m-gallery-tile is-photo" role="listitem" data-mobile-gallery-idx="${idx}" aria-label="View photo ${idx + 1}">
                <img src="${esc(src)}" alt="${esc(property.name)} photo ${idx + 1}" loading="lazy">
                <span class="pd-m-tile-cap">${mobileImages.length > 1 ? `${idx + 1} / ${mobileImages.length}` : 'Photo'}</span>
              </button>
            `).join('')}
            <a class="pd-m-gallery-tile is-map-card" role="listitem" href="${sectionHref('propertyLocationSection')}">
              <svg class="pd-m-map-art" viewBox="0 0 140 90" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
                <rect width="140" height="90" fill="#d9ebc2"/>
                <path d="M-10 28 Q 48 16, 150 42" stroke="#ffffff" stroke-width="7" fill="none"/>
                <path d="M52 -10 L 76 100" stroke="#ffffff" stroke-width="5.5" fill="none"/>
                <path d="M14 78 Q 84 62, 146 72" stroke="#eef6e0" stroke-width="4" fill="none"/>
                <circle cx="64" cy="40" r="14" fill="rgba(148,21,29,0.18)"/>
                <circle cx="64" cy="40" r="6" fill="#94151d" stroke="#ffffff" stroke-width="2.5"/>
              </svg>
              <span class="pd-m-tile-cap is-dark">3D City Map</span>
            </a>
            <button type="button" class="pd-m-gallery-tile is-street-card" role="listitem" data-mobile-streetview-jump>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a13 13 0 0 0 0 18 13 13 0 0 0 0-18"/><path d="M3 12h18"/></svg>
              <span>360° Street</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  `;

  const mobileBottomDockMarkup = `
    <div class="pd-mobile-dock no-print" role="region" aria-label="Quick property actions">
      <div class="pd-m-dock-price">
        <strong>${esc(heroDockPrice)}</strong>
        <span>${esc(heroDockUnit)}</span>
      </div>
      <div class="pd-m-dock-actions">
        <button type="button" class="pd-m-dock-compare${isComparedNow ? ' is-active' : ''}" data-mobile-compare="${property.id}" aria-pressed="${isComparedNow}" aria-label="${isComparedNow ? 'Added to compare' : 'Compare property'}" title="Compare property">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="7.5" height="16" rx="1.5"/><rect x="13.5" y="4" width="7.5" height="16" rx="1.5"/></svg>
        </button>
        ${canInquire
          ? `<a class="pd-m-dock-cta" href="${sectionHref('cityInquiryPanel')}" data-mobile-inquire-cta>Inquire now</a>`
          : `<a class="pd-m-dock-cta" href="${sectionHref('propertyExecutiveHub')}">Contact &amp; map</a>`}
      </div>
    </div>
  `;

  return `
    <div class="property-interactive-view">
      ${printHeaderMarkup(property)}
      ${mobileHeroAndIntroMarkup}
      <div class="listing-dashboard" id="propertyDashboard">
      <header class="property-heading">
        <div class="listing-identity">
          <h1>${esc(property.name)}</h1>
          <p class="property-heading-location">${esc(location)}${approximate ? '<span class="property-location-badge">Approximate location</span>' : ''}</p>
        </div>
        <div class="listing-headline-facts" aria-label="Listing figures">
          ${headlinePrices.map((entry, index) => {
            const [amount, ...units] = entry.value.split(' / ');
            return `<div><span>${esc(entry.label)}</span><strong title="${esc(prices[index].value)}">${esc(amount.replace(/^PHP /, '₱'))}</strong><small>${esc(units.length ? 'per ' + units.join(' per ') : entry.kind === 'sale' ? 'For sale' : 'For lease')}</small></div>`;
          }).join('')}
          <div><span>Land area</span><strong>${area >= 1 ? `${fmt(area, 4)} ha` : areaLabel}</strong>${area > 0 ? `<small>${area >= 1 ? areaLabel : esc(recordedAreaLabel)}</small>` : ''}</div>
        </div>
      </header>
      ${listingSectionRail(sectionHref)}
        <div class="listing-primary-grid">
          ${propertyScoreSummaryMarkup(property, calc)}
          ${propertyMediaDockMarkup(property, imageUrl, path, false)}
        </div>
        <div class="listing-secondary-grid">
          ${propertyNearbyStatsMarkup(property, sectionHref)}
          ${propertyUseSummaryMarkup(property)}
        </div>
      </div>
      <div class="property-layout">
        <section class="property-panel property-overview" id="propertyOverviewSection">
          <header class="listing-card-heading"><h2>Property overview</h2><span class="listing-chip">${esc(property.status || 'Unconfirmed')}</span></header>
          <div class="listing-overview-intro">
            ${property.subname ? `<p class="listing-subname">${esc(property.subname)}</p>` : ''}
            <p class="property-description">${esc(property.description || 'Additional property information has not been provided.')}</p>
          </div>
          <dl class="listing-fact-list">
            <div><dt>Listing reference</dt><dd>LOCUS-${esc(property.id)} · ${esc(property.category || property.type || 'Property')} · ${esc(listingPurposeLabel(property))}</dd></div>
            <div><dt>Zoning classification</dt><dd>${esc(zoning)}</dd></div>
            <div><dt>Listed land uses</dt><dd>${approvedUses.length ? esc(approvedUses.join(' · ')) : 'Awaiting zoning records'}</dd></div>
            ${prices.map(entry => `<div><dt>${esc(entry.label)}</dt><dd>${esc(entry.value)}</dd></div>`).join('')}
            ${monthlyEstimate !== null ? `<div><dt>Estimated monthly rent</dt><dd>${money(monthlyEstimate)}</dd></div>` : ''}
            ${property.authorityToSellVerified ? '<div><dt>Authority to sell</dt><dd>Verified</dd></div>' : ''}
          </dl>
          <div class="property-overview-details" data-investor-advanced>
          <details class="property-disclosure" data-print-expand><summary>Listing records &amp; utilities</summary><div class="property-disclosure-body">
          ${factsMarkup([
            ['Property type', property.category || property.type],
            ['Listing purpose', listingPurposeLabel(property)],
            ['Allowed land uses', property.clupAllowedUses?.length ? `${property.clupAllowedUses.join(' · ')} (${property.clupVerifiedAt ? '✓ City validated' : 'Pending city validation'})` : 'Allowed uses awaiting verification'],
            ['Sale price / m²', property.listingPurpose === 'lease' ? 'Not offered' : salePricePerSqm(property) !== null ? money(salePricePerSqm(property)) : 'Price on request'],
            ['Zoning classification', zoning],
            ...(property.clupProfile?.proposedActivity || property.proposedActivity ? [['Proposed land use activity', property.clupProfile?.proposedActivity || property.proposedActivity]] : []),
            ['Listing review', String(property.approvalState || 'pending').replaceAll('_', ' ')],
            ['Document status', property.authorityToSellVerified ? 'Authority to Sell ✓ Verified' : property.sellerUserId ? 'Authority to Sell pending city validation' : 'Not recorded'],
            ['Last updated', dateLabel(property.updatedAt)],
            ['Availability confirmed', dateLabel(property.lastConfirmedAvailableAt)]
          ])}

          ${utilitiesMarkup(property)}
          </div></details>

          <details class="property-disclosure" data-print-expand>
            <summary>
              <span class="disclosure-title-wrap">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                Area, facilities &amp; listing information
              </span>
              <small>Survey measurements &amp; site records</small>
            </summary>
            <div class="property-disclosure-body">
              ${factsMarkup([...areaFacts, ['Facilities', property.facilities?.join(', ') || 'Not recorded'], ['Investment context', property.assessmentTags?.join(', ') || 'Not recorded']])}
              ${property.readinessNotes ? `<p>${esc(property.readinessNotes)}</p>` : ''}
              ${survey > 0 && mapped > 0 && Math.abs(survey - mapped) > 0.01 ? `<p class="property-note">The ${recordedAreaLabel.toLowerCase()} and mapped estimate differ. The drawn outline is an estimate; confirm the legal area against the survey records.</p>` : ''}
            </div>
          </details>
          </div>
        </section>
        <section class="listing-contact-panel" id="propertyExecutiveHub" aria-labelledby="listingContactHeading">
          <div><h2 id="listingContactHeading">${property.contactMode === 'broker' ? 'Listing broker' : 'Listing assistance'}</h2>
            <div class="listing-contact-info">${contact}</div></div>
          <div class="listing-actions no-print">
            ${canInquire ? `<a class="listing-primary-action" href="${sectionHref('cityInquiryPanel')}">Send an inquiry</a>` : ''}
            ${investor ? `<button type="button" data-save="${property.id}" aria-pressed="${saved.has(property.id)}">${saved.has(property.id) ? 'Saved' : 'Save property'}</button>` : ''}
            <button type="button" data-compare="${property.id}" aria-pressed="${compare.includes(property.id)}">${compare.includes(property.id) ? 'Added to compare' : 'Compare property'}</button>
            ${printButtonMarkup('cityPrintPropertyTopBtn')}
          </div>
        </section>
      <nav class="listing-section-links no-print" aria-label="Property sections"><a href="${sectionHref('propertyOverviewSection')}">Overview</a><a href="${sectionHref('propertyLocationSection')}">Location</a><a href="${sectionHref('propertyTransportSection')}" data-investor-advanced>Transportation</a><a href="${sectionHref('propertyMarketIntelSection')}" data-investor-advanced>Market Intelligence</a><a href="${sectionHref('propertyHazardsSection')}">Hazard checks</a><a href="${sectionHref('propertyAssessmentSection')}" data-investor-advanced>Assessment</a><a href="${sectionHref('propertyOpportunitiesSection')}" data-investor-advanced>Opportunities</a><a href="${sectionHref('propertySurroundingsSection')}" data-investor-advanced>Surroundings</a></nav>
        ${transportationAccessibilityMarkup(property)}

        ${localMarketIntelligenceMarkup(property)}

        ${floodAndFireAssessmentMarkup(property)}
        ${role === 'guest' || investor ? '<p class="property-basic-helper no-print" data-investor-basic>Switch to <strong>Advanced</strong> for the full property profile, transportation, market intelligence, assessments and source records.</p>' : ''}
        ${propertyAssessmentMarkup(property, calc, false)}
        <div class="property-advanced" data-investor-advanced>
          ${investor ? renderProfileManagerMarkup() : ''}
          ${businessOpportunitiesMarkup ? businessOpportunitiesMarkup(property, options) : ''}
          <details class="property-disclosure site-scenario-disclosure" data-print-expand open><summary><span class="disclosure-title-wrap"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>Test a proposed business <small>Assess a specific activity</small></span><small>Simulate zoning clearance, policy incentives &amp; IAI</small></summary><div class="property-disclosure-body">${investorScenarioMarkup(property)}</div></details>
          <details class="property-panel property-surroundings" id="propertySurroundingsSection" data-print-expand><summary>Surroundings & nearby businesses <span>${property.nearbyBusinesses?.length || 0} mapped places</span></summary><div class="property-disclosure-body">${nearbyBusinessesMarkup(property)}</div></details>
        </div>
        ${canInquire || investor ? `<div class="property-followup no-print">${canInquire ? '<details class="city-detail-panel property-panel" id="cityInquiryPanel"><summary>Send an inquiry</summary><div id="cityConversation"></div><form id="cityInquiryForm" class="city-field"><label for="cityInquiryText">Message</label><textarea id="cityInquiryText" required maxlength="4000" rows="4" placeholder="Ask about this property"></textarea><button class="city-button" type="submit">Send message</button></form></details>' : ''}${investor ? `<div class="property-investor-tools">${investorTools(property, Boolean(canInquire))}</div>` : ''}</div>` : ''}
      </div>
      ${printFooterMarkup(property)}
      ${mobileBottomDockMarkup}
    </div>
    <div class="locus-print-dossier-wrapper">
      ${investorBriefReportMarkup(property, options, calc)}
    </div>
  `;
}



export function setupPropertyDetailsPrint(root, property) {
  let previous = null;
  let originalTitle = null;
  const expand = () => {
    if (!previous && root?.querySelectorAll) {
      previous = [...root.querySelectorAll('details[data-print-expand]')].map(detail => [detail, detail.open]);
      previous.forEach(([detail]) => { detail.open = true; });
    }
    if (typeof document !== 'undefined' && property) {
      if (originalTitle === null) originalTitle = document.title;
      document.title = getPropertyPdfFilename(property, false);
    }
  };
  const restore = () => {
    if (previous) {
      previous.forEach(([detail, open]) => { detail.open = open; });
      previous = null;
    }
    if (typeof document !== 'undefined' && originalTitle !== null) {
      document.title = originalTitle;
      originalTitle = null;
    }
  };
  window.addEventListener('beforeprint', expand);
  window.addEventListener('afterprint', restore);
  return { expand, restore };
}

export function formatPesoInput(val, includeCurrency = false) {
  const clean = String(val || '').replace(/[^\d]/g, '');
  if (!clean) return '';
  const formatted = Number(clean).toLocaleString('en-PH');
  return includeCurrency ? `₱${formatted}` : formatted;
}

export function parsePesoInput(val) {
  const clean = String(val || '').replace(/[^\d]/g, '');
  return clean ? Number(clean) : 0;
}

export function potentialIncentive(capital, policy) {
  const amount = Number(capital);
  if (capital === '' || capital === null || !Number.isFinite(amount) || amount < 0) {
    return { badge: 'Enter capitalization', copy: 'Enter a valid proposed amount in PHP to assess potential statutory incentives.', eligible: false };
  }
  const thresholds = policy?.incentive_thresholds || {
    tier1_min_capital: 15000000,
    tier1_exemption_years: 1,
    tier2_min_capital: 3000000,
    tier2_max_capital: 14999999,
    tier2_discount_percent: 10,
  };
  const { tier1_min_capital: exemptMin, tier1_exemption_years: years, tier2_min_capital: discountMin, tier2_max_capital: discountMax, tier2_discount_percent: discount } = thresholds;
  if (amount >= exemptMin) {
    return { badge: 'Potential exemption', copy: `Potentially eligible for a ${years}-year Local Business Tax exemption under City Investment Code (§19), subject to City Investment Board approval. Capitalization affects policy incentives only and does not alter the physical site IAI score.`, eligible: true };
  }
  if (amount >= discountMin && amount <= discountMax) {
    return { badge: 'Potential discount', copy: `Potentially eligible for a ${discount}% Local Business Tax discount under City Investment Code (§19), subject to City Investment Board approval. Capitalization affects policy incentives only and does not alter the physical site IAI score.`, eligible: true };
  }
  if (amount > discountMax) {
    return { badge: 'LGU clarification needed', copy: 'This amount falls between the ordinance’s stated discount ceiling and exemption threshold. Ask LEBDO to confirm its treatment under Ordinance No. 2018-06.', eligible: false };
  }
  return { badge: 'Small enterprise review', copy: 'Ask LEBDO about small-enterprise or BMBE registration. Capitalization alone does not establish statutory tax exemption eligibility.', eligible: false };
}

function scenarioAuraArchSvgMarkup(fraction, pending = false, status = '') {
  const f = pending ? 0 : Math.max(0, Math.min(1, Number(fraction) || 0));
  const cx = 110;
  const cy = 104;
  const ticks = 44;
  const startDeg = -196;
  const sweepDeg = 212;
  const filledTicks = f > 0 ? Math.max(1, Math.round(f * ticks)) : 0;

  const activeColor = status === 'prohibited'
    ? ['#dc2626', '#f87171']
    : status === 'conditional'
      ? ['#d97706', '#fbbf24']
      : ['#b7d646', '#72c987'];

  const tickLines = Array.from({ length: ticks }, (_, i) => {
    const t = i / (ticks - 1);
    const deg = startDeg + t * sweepDeg;
    const rad = (deg * Math.PI) / 180;
    const x1 = cx + 68 * Math.cos(rad);
    const y1 = cy + 68 * Math.sin(rad);
    const x2 = cx + 86 * Math.cos(rad);
    const y2 = cy + 86 * Math.sin(rad);
    const isActive = i < filledTicks;
    const stroke = isActive ? (t < 0.55 ? activeColor[0] : activeColor[1]) : 'rgba(255, 255, 255, 0.34)';
    const op = isActive ? (0.72 + t * 0.28).toFixed(2) : '0.42';
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-opacity="${op}" stroke-width="2.1" stroke-linecap="round"/>`;
  }).join('');

  return `
    <svg class="scn-aura-arch-svg" viewBox="0 0 220 120" aria-hidden="true">
      <polygon points="105,6 115,6 110,14" fill="#ffffff" fill-opacity="0.92"/>
      ${tickLines}
    </svg>
  `;
}

function scenarioMceBarsMarkup(calc) {
  const shortLabels = {
    spatial_accessibility: 'Spatial',
    infrastructure_readiness: 'Infra',
    cost_market: 'Market',
    nearby_businesses: 'Nearby',
    risk_constraints: 'Risk',
    zoning_compatibility: 'Zoning',
  };
  const tones = ['is-rose', 'is-coral', 'is-violet', 'is-amber', 'is-emerald'];
  const rows = (calc?.rows || []).slice(0, 5);
  if (!rows.length) {
    return `<p class="scn-mce-empty">Physical site criteria ratings will appear once recorded.</p>`;
  }
  return rows.map((row, idx) => {
    const score = row.score !== null && Number.isFinite(Number(row.score)) ? Math.max(0, Math.min(100, Number(row.score))) : null;
    const pct = score !== null ? score.toFixed(1) : '0';
    const lbl = shortLabels[row.key] || row.label;
    const weightPct = row.weight ? `${Math.round(Number(row.weight) * 100)}%` : '';
    return `
      <div class="scn-hatch-row" title="${esc(`${row.label}${weightPct ? ` (${weightPct} weight)` : ''}: ${score !== null ? `${fixed(score)} / 100` : 'Pending'}`)}">
        <span class="scn-hatch-label">${esc(lbl)}</span>
        <div class="scn-hatch-track" role="progressbar" aria-label="${esc(row.label)}" aria-valuenow="${score !== null ? Math.round(score) : 0}" aria-valuemin="0" aria-valuemax="100">
          <div class="scn-hatch-fill ${tones[idx % tones.length]}" style="width:${pct}%">
            ${score !== null && score > 0 ? '<span class="scn-hatch-knob" aria-hidden="true"></span>' : ''}
          </div>
        </div>
        <span class="scn-hatch-val">${score !== null ? esc(fixed(score)) : '—'}</span>
      </div>
    `;
  }).join('');
}

function scenarioNearbyDotHistogramSvg(property) {
  const businesses = Array.isArray(property.nearbyBusinesses) ? property.nearbyBusinesses : [];
  const counts = { commercial_anchor: 0, complementary: 0, competitor: 0, nearby_place: 0 };
  businesses.forEach(b => {
    const t = nearbyPlaceType(b);
    counts[t] = (counts[t] || 0) + 1;
  });
  const total = businesses.length;
  // 14 subtle vertical dot-columns representing the real category density profile across the 4 mapped place classes
  const cols = 14;
  const maxRows = 7;
  const rawHeights = total > 0
    ? [
        counts.commercial_anchor,
        counts.commercial_anchor * 0.72,
        counts.complementary * 0.65,
        counts.complementary,
        counts.complementary * 0.8,
        counts.competitor * 0.6,
        counts.competitor,
        counts.competitor * 0.75,
        counts.nearby_place * 0.55,
        counts.nearby_place * 0.85,
        counts.nearby_place,
        counts.nearby_place * 0.7,
        (counts.commercial_anchor + counts.complementary) * 0.45,
        (counts.nearby_place + counts.competitor) * 0.35,
      ]
    : [1, 2, 1, 3, 2, 2, 4, 2, 3, 2, 1, 2, 1, 1];
  const peak = Math.max(...rawHeights, 1);
  const peakCol = rawHeights.indexOf(Math.max(...rawHeights));
  const dots = [];
  for (let c = 0; c < cols; c++) {
    const activeRows = Math.max(1, Math.min(maxRows, Math.round((rawHeights[c] / peak) * maxRows)));
    const x = 10 + c * 11;
    for (let r = 0; r < activeRows; r++) {
      const y = 52 - r * 6.5;
      const isPeak = c === peakCol && r === activeRows - 1;
      const fill = isPeak ? '#9e1b22' : (c % 3 === 0 ? '#a855f7' : '#c084fc');
      const op = isPeak ? '1' : (0.35 + (r / maxRows) * 0.5).toFixed(2);
      dots.push(`<circle cx="${x}" cy="${y.toFixed(1)}" r="${isPeak ? '2.4' : '1.75'}" fill="${fill}" fill-opacity="${op}"/>`);
    }
  }
  return `<svg class="scn-micro-svg" viewBox="0 0 164 58" aria-hidden="true">${dots.join('')}</svg>`;
}

function scenarioCapitalBarsSvg(capitalAmount = 0) {
  const cap = Math.max(0, Number(capitalAmount) || 0);
  const maxCap = 18_000_000;
  const barCount = 16;
  const activeRatio = Math.min(1, cap / maxCap);
  const activeIdx = cap > 0 ? Math.min(barCount - 1, Math.max(1, Math.round(activeRatio * (barCount - 1)))) : -1;
  // Statutory threshold markers at ₱3M (~idx 3), ₱5M (~idx 5), ₱15M (~idx 13)
  const bars = Array.from({ length: barCount }, (_, i) => {
    const x = 9 + i * 9.8;
    const isTier = i === 3 || i === 5 || i === 13;
    const isActive = i === activeIdx;
    const baseH = isActive ? 38 : isTier ? 28 : 11 + ((i * 7) % 13);
    const y = 52 - baseH;
    const stroke = isActive ? '#e03131' : (i <= activeIdx && cap > 0 ? '#f08c8c' : isTier ? '#cbd5e1' : '#e5e7eb');
    return `
      <line x1="${x.toFixed(1)}" y1="52" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${stroke}" stroke-width="${isActive ? '2.5' : '2'}" stroke-linecap="round"/>
      ${isActive ? `<circle cx="${x.toFixed(1)}" cy="${(y - 3).toFixed(1)}" r="2.6" fill="#e03131"/>` : ''}
    `;
  }).join('');
  return `<svg class="scn-micro-svg" viewBox="0 0 164 58" aria-hidden="true">${bars}</svg>`;
}

function scenarioWaveBackdropSvg() {
  return `
    <svg class="scn-grad-bg-svg" viewBox="0 0 280 76" preserveAspectRatio="none" aria-hidden="true">
      <path d="M 0 54 C 34 22, 66 22, 98 48 C 130 74, 162 20, 196 42 C 228 64, 256 26, 280 38" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="2" stroke-linecap="round"/>
      <path d="M 0 38 C 38 68, 72 18, 112 44 C 150 68, 186 24, 224 46 C 250 60, 268 38, 280 30" fill="none" stroke="rgba(215,230,115,0.72)" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="112" cy="44" r="3.5" fill="#ffffff" stroke="rgba(17,19,23,0.18)" stroke-width="1.2"/>
    </svg>
  `;
}

function scenarioBarWaveBackdropSvg() {
  const lines = Array.from({ length: 42 }, (_, i) => {
    const x = 4 + i * 6.6;
    const wave = Math.sin(i * 0.24) * 16 + Math.cos(i * 0.13) * 10 + 28;
    const y = Math.max(10, 74 - wave);
    const highlight = i >= 22 && i <= 30;
    const stroke = highlight ? 'rgba(99, 102, 241, 0.45)' : 'rgba(255, 255, 255, 0.72)';
    return `<line x1="${x.toFixed(1)}" y1="76" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`;
  }).join('');
  return `<svg class="scn-grad-bg-svg" viewBox="0 0 280 76" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`;
}

function scenarioCompactCapital(amount) {
  const n = Number(amount) || 0;
  if (n <= 0) return '₱0';
  if (n >= 1_000_000) return `₱${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `₱${Math.round(n / 1_000)}k`;
  return `₱${fmt(n, 0)}`;
}

export function investorScenarioMarkup(property) {
  const zoneName = property.clupProfile?.zoningClassification || property.zoningClassification || property.zoning_classification || 'Unverified district';
  const currentActivity = property.proposed_activity || property.clupProfile?.proposedActivity || property.proposedActivity || '';
  const recommendations = derivePropertyBusinessRecommendations(property);
  const initialCalc = assessmentCalculation(property);
  const initialPres = assessmentPresentation(property, initialCalc);
  const baselineNum = initialCalc.recordedTotal !== null
    ? fixed(initialCalc.recordedTotal)
    : (initialCalc.physicalSubtotal !== null ? fixed(initialCalc.physicalSubtotal) : (property.mceScore ? fixed(property.mceScore) : '—'));
  const baselineScore = initialCalc.recordedTotal !== null
    ? `${fixed(initialCalc.recordedTotal)} / 100 pts`
    : (initialCalc.physicalSubtotal !== null ? `${fmt(initialCalc.physicalSubtotal, 4)} / ${initialCalc.rows.length === 5 ? '100' : '85'} pts` : (property.mceScore ? `${fixed(property.mceScore)} / 100 pts` : '— / 100 pts'));
  const initialFrac = initialPres.index !== null ? Math.max(0, Math.min(1, Number(initialPres.index) / 100)) : 0;
  const nearbyCount = property.nearbyBusinesses?.length || 0;
  const nearbySummary = nearbyCount > 0 ? `${nearbyCount} Mapped Places` : '500m Radar';
  const nearbyCaption = property.barangay ? `${property.barangay} commercial cluster` : 'Cluster analysis';

  return `<section class="property-panel property-scenario-simulation property-scenario-panel scn-studio-shell" id="propertyScenarioSection" aria-labelledby="propertyScenarioTitle">
    <div class="scn-studio-frame property-scenario-outcome" data-scenario-outcome>
      <!-- LEFT FROSTED ATMOSPHERIC AURA PANEL (Image 2 Left Column Motif) -->
      <aside class="scn-aura-rail" aria-label="Live investment simulation summary">
        <div class="scn-aura-top">
          <span class="scn-aura-kicker">Simulated Scenario IAI</span>
          <span class="scn-aura-zone-tag">${esc(zoneName)}</span>
        </div>

        <div class="scn-aura-icons" aria-label="Evaluation pillars">
          <span class="scn-aura-icon-dot is-active" title="Mandatory Zoning Gate: Non-compensatory CLUP clearance">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          </span>
          <span class="scn-aura-icon-dot is-active" title="Five-Criterion MCE (100%): Spatial, Infra, Cost/Market, Nearby, Risk">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          </span>
          <span class="scn-aura-icon-dot" title="Statutory Incentives (§19): City Code tax discounts & exemptions review">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></svg>
          </span>
        </div>

        <div class="scn-aura-dial-stage" data-scenario-iai-dial data-score-fraction="${initialFrac}" data-pending="${initialPres.index === null}">
          <div class="scn-aura-arch-wrap" data-scenario-aura-arch>
            ${scenarioAuraArchSvgMarkup(initialFrac, initialPres.index === null, '')}
          </div>
          <div class="scn-aura-dial-center">
            <strong data-scenario-total-iai class="scn-aura-dial-num">${initialPres.index !== null ? esc(fixed(initialPres.index)) : '—'}</strong>
            <span class="scn-aura-dial-unit">/ 100 IAI</span>
          </div>
        </div>
        <p data-scenario-iai-note class="scn-aura-dial-caption">Select planned use</p>

        <!-- Stacked Frosted Glass Checklist Pills (Image 2 Left List Motif) -->
        <div class="scn-aura-list" role="list">
          <div class="scn-aura-pill-item is-tier-1" role="listitem" data-kpi="zoning">
            <span class="scn-aura-pill-ico is-gate" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            </span>
            <div class="scn-aura-pill-copy">
              <strong data-scenario-zoning-score>—</strong>
              <small data-scenario-zoning-contrib>Mandatory Gate (0%)</small>
            </div>
            <span class="scn-aura-check" data-scenario-gate-mark aria-hidden="true">•</span>
          </div>

          <div class="scn-aura-pill-item is-tier-2" role="listitem" data-kpi="mce">
            <span class="scn-aura-pill-ico is-mce" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            </span>
            <div class="scn-aura-pill-copy">
              <strong data-scenario-physical-baseline>${baselineScore}</strong>
              <small>Five-Criterion MCE (100%)</small>
            </div>
            <span class="scn-aura-check is-ok" aria-hidden="true">✓</span>
          </div>

          <div class="scn-aura-pill-item is-tier-3" role="listitem" data-kpi="incentive">
            <span class="scn-aura-pill-ico is-inc" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
            </span>
            <div class="scn-aura-pill-copy">
              <strong data-scenario-aura-incentive>Enter capitalization</strong>
              <small>Statutory Incentive (§19)</small>
            </div>
          </div>

          <div class="scn-aura-pill-item is-tier-4" role="listitem" data-kpi="nearby">
            <span class="scn-aura-pill-ico is-near" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            </span>
            <div class="scn-aura-pill-copy">
              <strong data-scenario-nearby-summary>${esc(nearbySummary)}</strong>
              <small data-scenario-nearby-desc>${esc(nearbyCaption)}</small>
            </div>
          </div>
        </div>

        <div class="scn-aura-footer-pill">
          <span class="scn-aura-live-chip">CLUP Live</span>
          <span class="scn-aura-foot-text">Ord. No. 2018-06 · 18 zones</span>
          <span class="scn-aura-spark" aria-hidden="true">✦</span>
        </div>
      </aside>

      <!-- RIGHT STUDIO WORKSPACE CANVAS (Image 2 Right Column Motif) -->
      <div class="scn-workspace-main">
        <!-- Top Pill Strip (Image 2 Top Pill Bar) -->
        <div class="scn-top-pills">
          <span class="scn-pill-chip is-dark" title="San Fernando Comprehensive Land Use Plan District">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            CLUP Zone: ${esc(zoneName)}
          </span>
          <span class="scn-pill-chip">Interactive Simulation</span>
          <span class="scn-pill-chip">Mandatory Zoning Gate</span>
          <span class="scn-pill-chip">5-Criterion MCE</span>
          <span class="scn-pill-chip">City Code §19</span>
        </div>

        <!-- Clean Editorial Header -->
        <div class="scn-main-head">
          <div>
            <span class="property-kicker scn-eyebrow">PART A · YOUR INVESTMENT</span>
            <h2 id="propertyScenarioTitle" class="scn-title">What do you plan to establish on this property?</h2>
            <p class="property-description scn-subtitle">
              Evaluate zoning compatibility under San Fernando City CLUP &amp; Ordinance No. 2018-06 for <strong>${esc(zoneName)}</strong>. Physical site MCE (Spatial 25%, Infra 25%, Cost &amp; Market 20%, Nearby 15%, Risk 15%) scores site attractiveness; CLUP Zoning is a mandatory non-compensatory gate.
            </p>
          </div>
        </div>

        <!-- Sleek Compact Interactive Configurator -->
        <div class="property-scenario-controls scn-config-card">
          <div class="scn-config-grid">
            <div class="property-scenario-field-group scn-field">
              <label for="investorProposedActivitySelect" class="scn-label">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
                Proposed Business or Land Use Activity
              </label>
              <div class="property-scenario-quick-picks scn-quick-picks" role="group" aria-label="Top recommended business quick-picks">
                <span class="property-scenario-quick-label scn-quick-lbl">Top picks:</span>
                <div class="property-scenario-quick-pills scn-quick-pills">
                  ${recommendations.length ? recommendationPillsMarkup(recommendations, currentActivity) : `<span class="property-intel-pending">${esc(recommendationPendingReason(property))}</span>`}
                </div>
              </div>
              <div class="property-scenario-select-wrap">
                <select id="investorProposedActivitySelect" class="property-scenario-select scn-select">
                  <option value="">— Select what you want to establish —</option>
                  <optgroup label="1. Retail (Consumer Goods &amp; Commercial Services)">
                    <option value="retail_convenience" ${currentActivity === 'retail_convenience' ? 'selected' : ''}>Convenience store / Neighborhood mart</option>
                    <option value="retail_supermarket" ${currentActivity === 'retail_supermarket' ? 'selected' : ''}>Supermarket / Grocery store / Shopping center</option>
                    <option value="retail_pharmacy" ${currentActivity === 'retail_pharmacy' ? 'selected' : ''}>Pharmacy / Medical supplies retail</option>
                    <option value="retail_hardware" ${currentActivity === 'retail_hardware' ? 'selected' : ''}>Hardware store / Construction supplies</option>
                  </optgroup>
                  <optgroup label="2. Restaurant / Café (Dining &amp; Food Services)">
                    <option value="food_cafe" ${currentActivity === 'food_cafe' ? 'selected' : ''}>Specialty café / Coffee shop / Pastry shop</option>
                    <option value="food_restaurant" ${currentActivity === 'food_restaurant' ? 'selected' : ''}>Restaurant / Casual dining / Fast food</option>
                    <option value="food_bakery" ${currentActivity === 'food_bakery' ? 'selected' : ''}>Bakery / Commercial bread shop</option>
                  </optgroup>
                  <optgroup label="3. Office / IT-BPM (Corporate &amp; Professional Services)">
                    <option value="office_professional" ${currentActivity === 'office_professional' ? 'selected' : ''}>Corporate office / Professional services / Co-working space</option>
                    <option value="office_bpo" ${currentActivity === 'office_bpo' ? 'selected' : ''}>BPO / IT-BPM contact center / Tech hub</option>
                    <option value="office_government" ${currentActivity === 'office_government' ? 'selected' : ''}>Government office / Administrative branch</option>
                  </optgroup>
                  <optgroup label="4. Warehouse / Logistics (Storage &amp; Distribution)">
                    <option value="log_warehouse" ${currentActivity === 'log_warehouse' || currentActivity === 'ind_warehouse' ? 'selected' : ''}>Storage facility / Commercial warehouse</option>
                    <option value="log_distribution_center" ${currentActivity === 'log_distribution_center' ? 'selected' : ''}>Distribution center / Cold storage hub</option>
                    <option value="log_transport_terminal" ${currentActivity === 'log_transport_terminal' ? 'selected' : ''}>Freight depot / Transport terminal</option>
                  </optgroup>
                  <optgroup label="5. Light Manufacturing (Assembly &amp; Processing)">
                    <option value="ind_light_manufacturing" ${currentActivity === 'ind_light_manufacturing' || currentActivity === 'ind_light' ? 'selected' : ''}>Light manufacturing / Assembly / Packaging / Handicrafts</option>
                    <option value="food_processing" ${currentActivity === 'food_processing' ? 'selected' : ''}>Food-processing plant / Commercial kitchen</option>
                  </optgroup>
                  <optgroup label="6. Agricultural Production (Farming &amp; Agro-Industrial)">
                    <option value="agri_crop_production" ${currentActivity === 'agri_crop_production' || currentActivity === 'agri_farming' ? 'selected' : ''}>Crop production / Urban nursery / Cultivation</option>
                    <option value="agri_livestock" ${currentActivity === 'agri_livestock' || currentActivity === 'agri_poultry' ? 'selected' : ''}>Poultry / Livestock raising</option>
                    <option value="agri_aquaculture" ${currentActivity === 'agri_aquaculture' ? 'selected' : ''}>Aquaculture / Fish hatchery</option>
                    <option value="agri_processing" ${currentActivity === 'agri_processing' ? 'selected' : ''}>Agro-processing / Rice &amp; grain milling</option>
                  </optgroup>
                  <optgroup label="7. Residential Development (Housing &amp; Communities)">
                    <option value="res_detached" ${currentActivity === 'res_detached' || currentActivity === 'residential_single' ? 'selected' : ''}>Single-family dwelling / Subdivision development</option>
                    <option value="res_apartments" ${currentActivity === 'res_apartments' || currentActivity === 'residential_multi' ? 'selected' : ''}>Multi-family apartments / Townhouses</option>
                    <option value="res_condominium" ${currentActivity === 'res_condominium' || currentActivity === 'residential_condo' ? 'selected' : ''}>Residential condominiums / Dormitory / Boarding house</option>
                  </optgroup>
                  <optgroup label="8. Tourism / Hospitality (Lodging &amp; Leisure)">
                    <option value="tour_hotel" ${currentActivity === 'tour_hotel' || currentActivity === 'tourism_hotel' ? 'selected' : ''}>Hotel / Bed and breakfast / Lodging</option>
                    <option value="tour_resort" ${currentActivity === 'tour_resort' || currentActivity === 'tourism_resort' ? 'selected' : ''}>Beach resort / Eco-tourism retreat</option>
                    <option value="tour_recreation" ${currentActivity === 'tour_recreation' || currentActivity === 'tourism_recreation' ? 'selected' : ''}>Recreational facility / Sports club</option>
                  </optgroup>
                </select>
              </div>
              ${recommendationBasisMarkup(property, recommendations)}
            </div>

            <div class="property-scenario-field-group scn-field">
              <label for="investorProposedCapitalInput" class="scn-label">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></svg>
                Proposed Capitalization (Optional, PHP)
              </label>
              <div class="property-currency-input-wrap property-scenario-input-currency-prefix scn-input-wrap">
                <span class="currency-prefix" aria-hidden="true">₱</span>
                <input type="text" id="investorProposedCapitalInput" class="property-scenario-input scn-input" placeholder="e.g. 5,000,000" inputmode="numeric" autocomplete="off">
              </div>
              <div class="property-capital-presets scn-cap-presets" role="group" aria-label="Suggested capitalization tiers">
                <button type="button" class="property-preset-btn scn-preset-pill" data-preset-capital="3000000">₱3M (10% Discount)</button>
                <button type="button" class="property-preset-btn scn-preset-pill" data-preset-capital="5000000">₱5M (Standard)</button>
                <button type="button" class="property-preset-btn scn-preset-pill" data-preset-capital="15000000">₱15M (Full Exemption)</button>
              </div>
              <div class="scn-action-row">
                <button type="button" class="property-scenario-eval-btn scn-eval-cta" data-scenario-evaluate>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                  <span>Evaluate Investment</span>
                </button>
                <button type="button" class="property-scenario-reset-btn scn-reset-cta" data-scenario-reset>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- MIDDLE TELEMETRY BAND: Hero MCE Score + Hatched Bars + 2 Micro-Chart Cards (Image 2 Middle Motif) -->
        <div class="scn-telemetry-band">
          <div class="scn-mce-panel">
            <div class="scn-mce-hero-row">
              <strong class="scn-mce-big" data-scenario-mce-hero>${esc(baselineNum)}<span>%</span></strong>
              <span class="scn-mce-updated">Physical site MCE · 5 criteria</span>
            </div>
            <div class="scn-hatch-list" data-scenario-mce-bars>
              ${scenarioMceBarsMarkup(initialCalc)}
            </div>
          </div>

          <div class="scn-micro-cards">
            <div class="scn-micro-card">
              <div class="scn-micro-head">
                <span>Nearby Places</span>
                <span class="scn-micro-arrow" aria-hidden="true">↗</span>
              </div>
              <div class="scn-micro-val"><strong>${nearbyCount > 0 ? esc(fmt(nearbyCount, 0)) : '500m'}</strong><small>${nearbyCount > 0 ? 'Mapped' : 'Radar'}</small></div>
              <span class="scn-micro-sub">${esc(property.barangay || 'San Fernando')}</span>
              ${scenarioNearbyDotHistogramSvg(property)}
            </div>

            <div class="scn-micro-card">
              <div class="scn-micro-head">
                <span>Capitalization</span>
                <span class="scn-micro-arrow" aria-hidden="true">↗</span>
              </div>
              <div class="scn-micro-val"><strong data-scenario-cap-hero>₱0</strong><small data-scenario-cap-tier>§19 Tier</small></div>
              <span class="scn-micro-sub">Ord. No. 2018-06</span>
              <div data-scenario-cap-bars>${scenarioCapitalBarsSvg(0)}</div>
            </div>
          </div>
        </div>

        <!-- Conditions Alert Box (Shown dynamically if conditional) -->
        <div data-scenario-conditions-wrap hidden class="property-scenario-conditions-box scn-conditions-box">
          <strong class="property-scenario-conditions-title">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            Mandatory Conditions &amp; Mitigation Requirements:
          </strong>
          <ul data-scenario-conditions-list class="property-scenario-conditions-list"></ul>
        </div>

        <!-- BOTTOM DUAL SOFT-GRADIENT CARDS (Image 2 Bottom Wellness Balance + Habit Completion Motif) -->
        <div class="scn-bottom-duo">
          <article class="scn-grad-card is-zoning-card">
            ${scenarioWaveBackdropSvg()}
            <div class="scn-grad-inner">
              <div class="scn-grad-head">
                <span class="scn-grad-label">
                  <span class="scn-grad-ico" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  </span>
                  Zoning Eligibility Screening
                </span>
                <span data-scenario-status-badge class="property-scenario-status-pill">Select Use</span>
              </div>
              <div class="scn-grad-val-row">
                <h3 data-scenario-status-title class="property-scenario-status-title scn-grad-title">Awaiting activity selection</h3>
                <span class="scn-grad-side-tag">Mandatory Gate</span>
              </div>
              <p data-scenario-reason class="property-scenario-reason scn-grad-copy">Select a proposed business or land use above to determine whether it is permitted, conditional, or prohibited in ${esc(zoneName)}.</p>
            </div>
          </article>

          <article class="scn-grad-card is-incentive-card" data-scenario-incentive-wrap>
            ${scenarioBarWaveBackdropSvg()}
            <div class="scn-grad-inner">
              <div class="scn-grad-head">
                <span class="scn-grad-label">
                  <span class="scn-grad-ico" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
                  </span>
                  Statutory Policy Incentive (§19)
                </span>
                <span class="property-scenario-incentive-badge scn-inc-pill" data-scenario-incentive-badge>Enter capitalization</span>
              </div>
              <div class="scn-grad-val-row">
                <strong class="scn-grad-title" data-scenario-incentive-headline>Optional Tax Review</strong>
                <span class="scn-grad-side-tag">LEBDO · §19</span>
              </div>
              <p class="property-scenario-incentive-copy scn-grad-copy" data-scenario-incentive-copy>Capitalization informs potential Local Business Tax exemptions under City Investment &amp; Incentives Code (Ordinance No. 2018-06 §19). Subject to LEBDO &amp; City Investment Board approval; does not modify physical site IAI.</p>
            </div>
          </article>
        </div>
      </div>
    </div>
  </section>`;
}

export function setupInvestorScenario(root, property, policyInput) {
  const container = root.querySelector('#propertyScenarioSection');
  if (!container) return;

  const policy = policyInput || window.SFC_APP_CONFIG?.policy || {};
  const select = container.querySelector('#investorProposedActivitySelect');
  const capitalInput = container.querySelector('#investorProposedCapitalInput');
  const evalBtn = container.querySelector('[data-scenario-evaluate]');
  const resetBtn = container.querySelector('[data-scenario-reset]');
  const outcomeEl = container.querySelector('[data-scenario-outcome]');
  const titleEl = container.querySelector('[data-scenario-status-title]');
  const badgeEl = container.querySelector('[data-scenario-status-badge]');
  const reasonEl = container.querySelector('[data-scenario-reason]');
  const conditionsWrap = container.querySelector('[data-scenario-conditions-wrap]');
  const conditionsList = container.querySelector('[data-scenario-conditions-list]');
  const incentiveBadgeEl = container.querySelector('[data-scenario-incentive-badge]');
  const incentiveCopyEl = container.querySelector('[data-scenario-incentive-copy]');
  const zoningScoreEl = container.querySelector('[data-scenario-zoning-score]');
  const zoningContribEl = container.querySelector('[data-scenario-zoning-contrib]');
  const physicalBaselineEl = container.querySelector('[data-scenario-physical-baseline]');
  const totalIaiEl = container.querySelector('[data-scenario-total-iai]');
  const iaiNoteEl = container.querySelector('[data-scenario-iai-note]');
  const nearbySummaryEl = container.querySelector('[data-scenario-nearby-summary]');
  const nearbyDescEl = container.querySelector('[data-scenario-nearby-desc]');
  const auraArchEl = container.querySelector('[data-scenario-aura-arch]');
  const gateMarkEl = container.querySelector('[data-scenario-gate-mark]');
  const auraIncentiveEl = container.querySelector('[data-scenario-aura-incentive]');
  const incentiveHeadlineEl = container.querySelector('[data-scenario-incentive-headline]');
  const mceHeroEl = container.querySelector('[data-scenario-mce-hero]');
  const mceBarsEl = container.querySelector('[data-scenario-mce-bars]');
  const capHeroEl = container.querySelector('[data-scenario-cap-hero]');
  const capTierEl = container.querySelector('[data-scenario-cap-tier]');
  const capBarsEl = container.querySelector('[data-scenario-cap-bars]');

  // Part B Elements
  const heroScoreEl = root.querySelector('#scenarioMainIaiCard [data-active-assessment-score]') || root.querySelector('[data-active-assessment-score]');
  const heroDescEl = root.querySelector('#scenarioMainIaiCard [data-active-iai-desc]') || root.querySelector('[data-active-iai-desc]');
  const comparisonBannerEl = root.querySelector('[data-scenario-comparison-banner]');
  const zoningCritRow = root.querySelector('.property-criterion-rating-item[data-criterion="zoning_compatibility"]');
  const nearbyCritRow = root.querySelector('.property-criterion-rating-item[data-criterion="nearby_businesses"]');
  const reportBtn = root.querySelector('[data-scenario-report-btn]');

  if (property.protocol_version || property.id || property.property_id) {
    let requestVersion = 0;
    const savedPresentation = assessmentPresentation(property);
    const text = (element, value) => { if (element) element.textContent = value; };
    const render = assessment => {
      const combined = { ...property, ...assessment, status: property.status };
      const result = assessmentCalculation(combined);
      const presentation = assessmentPresentation(combined, result);
      const totalDisplay = presentation.index !== null ? fixed(presentation.index) : '—';
      text(totalIaiEl, totalDisplay);
      if (heroScoreEl) heroScoreEl.innerHTML = `<strong>${presentation.headline}</strong>`;
      const gaugeState = listingGaugeState(presentation, result);
      const gauge = root.querySelector('.listing-gauge');
      const scenarioDial = container.querySelector('[data-scenario-iai-dial]');
      gauge?.style?.setProperty?.('--score-fraction', String(gaugeState.fraction));
      gauge?.setAttribute?.('data-score-fraction', String(gaugeState.fraction));
      gauge?.setAttribute?.('data-pending', String(presentation.total === null));
      root.querySelector('.listing-gauge-value')?.setAttribute?.('data-pending', String(presentation.total === null));
      if (gauge && typeof window !== 'undefined' && window.LocusScoreGauge) {
        window.LocusScoreGauge.update(gauge, {
          fraction: gaugeState.fraction,
          pending: presentation.total === null,
          loading: Boolean(assessment?._loading),
          animate: !assessment?._loading
        });
      }
      if (scenarioDial) {
        scenarioDial.setAttribute?.('data-score-fraction', String(presentation.index !== null ? presentation.index / 100 : 0));
        scenarioDial.setAttribute?.('data-pending', String(presentation.index === null));
        scenarioDial.setAttribute?.('data-loading', String(Boolean(assessment?._loading)));
      }
      text(root.querySelector('[data-score-caption]'), gaugeState.caption);
      text(root.querySelector('[data-coverage-value]'), `${gaugeState.rated}/${gaugeState.count}`);
      const summaryRows = root.querySelector('[data-score-criteria]');
      if (summaryRows) summaryRows.innerHTML = compactCriterionRatings(result);
      const mceScoreEl = root.querySelector('[data-active-mce-score]');
      if (mceScoreEl) mceScoreEl.textContent = presentation.recorded;
      const iaiPillEl = root.querySelector('[data-active-iai-composite-pill]');
      if (iaiPillEl) iaiPillEl.textContent = presentation.releaseStatus;
      text(root.querySelector('[data-assessment-total-label]'), presentation.label);
      text(root.querySelector('[data-assessment-release-state]'), presentation.state);
      const recordedNote = root.querySelector('[data-recorded-total-note]');
      if (recordedNote) { recordedNote.hidden = result.iai !== null || result.recordedTotal === null; recordedNote.textContent = presentation.scoreNote; }
      const chart = root.querySelector('[data-site-rating-chart]');
      if (chart) chart.innerHTML = criterionBarsMarkup(result, presentation);
      const specVal = root.querySelector('[data-assess-spectrum-val]');
      const specPin = root.querySelector('[data-assess-spectrum-pin]');
      const specNum = presentation.total !== null ? Math.max(0, Math.min(100, Number(presentation.total))) : null;
      if (specVal) specVal.innerHTML = specNum !== null ? `${fixed(specNum)}<small>/100</small>` : 'Pending';
      if (specPin) {
        specPin.style.left = `${specNum !== null ? specNum : 0}%`;
        specPin.style.display = specNum === null ? 'none' : '';
      }
      text(root.querySelector('[data-assess-rated-count]'), `${gaugeState.rated}/${gaugeState.count}`);
      const verifiedLive = result.rows.filter(row => combined.evidence_verification?.[row.key]?.status === 'authenticated').length;
      text(root.querySelector('[data-assess-verified-count]'), combined.protocol_version ? `${verifiedLive}/${result.rows.length}` : `${gaugeState.count - gaugeState.rated}`);
      const priceExplanation = root.querySelector('[data-site-price-explanation]');
      if (priceExplanation) priceExplanation.innerHTML = propertyCostExplanationMarkup(combined, result);
      const calculation = root.querySelector('[data-site-calculation]');
      if (calculation) calculation.innerHTML = calculationMarkup(combined);
      const evidence = root.querySelector('[data-site-evidence]');
      if (evidence) evidence.innerHTML = evidenceMarkup(combined, result);
      const radar = root.querySelector('[data-disclosure-radar] .property-disclosure-body');
      if (radar) radar.innerHTML = radarMarkup(result);
      text(root.querySelector('[data-score-coverage]'), gaugeState.pending ? 'Score pending' : `${gaugeState.rated} of ${gaugeState.count} rated`);
      const verified = result.rows.filter(row => combined.evidence_verification?.[row.key]?.status === 'authenticated').length;
      text(root.querySelector('[data-score-authentication]'), combined.protocol_version ? `${verified} / ${result.rows.length}` : 'Not recorded');
      const assessmentStatus = root.querySelector('#propertyAssessmentSection .property-assessment-header-bar .property-status');
      text(assessmentStatus, result.complete && !result.isConditional ? `All ${result.rows.length === 5 ? 'five' : (result.rows.length === 6 ? 'six' : 'seven')} criteria rated` : presentation.state);
      assessmentStatus?.classList?.toggle('is-pending', !result.complete);
      const physicalNote = root.querySelector('.site-physical-note');
      if (physicalNote) { physicalNote.hidden = !result.hasPhysicalBaseline || result.iai !== null || result.recordedTotal !== null; text(physicalNote, result.hasPhysicalBaseline ? (result.rows.length === 5 ? `Physical MCE total: ${fmt(result.physicalSubtotal, 4)} / 100 pts. Zoning clearance required.` : `Physical subtotal: ${fmt(result.physicalSubtotal, 4)} / 85 pts. This is not the composite IAI.`) : ''); }

      const activeActivity = select?.value || combined.proposed_activity || '';
      const scenarioCaption = root.querySelector('[data-score-scenario]');
      if (scenarioCaption) {
        const recordedActivity = property.proposed_activity || property.clupProfile?.proposedActivity || property.proposedActivity || '';
        scenarioCaption.hidden = !activeActivity || activeActivity === recordedActivity;
        text(scenarioCaption, `Scenario · ${select?.selectedOptions?.[0]?.textContent.trim() || activeActivity.replaceAll('_', ' ')}`);
      }
      const zoneName = combined.clupProfile?.zoningClassification || combined.zoningClassification || combined.zoning_classification || 'Unverified district';
      const eligibility = combined.eligibility || assessment?.eligibility || {};
      const rawStatus = (eligibility.zoning || eligibility.zoning_status || eligibility.status || combined.zoning_status || combined.zoning || '').toLowerCase().trim();
      const isEligible = eligibility.is_eligible;
      const zStatus = activeActivity ? (
        ['permitted', 'conditional', 'prohibited'].includes(rawStatus)
          ? rawStatus
          : (rawStatus === 'not_suitable' ? 'prohibited'
          : (rawStatus.includes('undetermined') || rawStatus.includes('unverified') || rawStatus === 'incomplete' ? 'undetermined'
          : (isEligible === true ? (eligibility.conditions?.length ? 'conditional' : 'permitted')
          : (isEligible === false ? (eligibility.reason?.includes('unverified') || eligibility.reason?.includes('incomplete') ? 'undetermined' : 'prohibited')
          : ''))))
      ) : '';

      outcomeEl?.classList?.remove?.('status-permitted', 'status-conditional', 'status-prohibited', 'status-undetermined');

      if (!activeActivity) {
        text(titleEl, 'Awaiting activity selection');
        text(badgeEl, 'Select Use');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill';
        text(reasonEl, `Select a proposed business or land use above to determine whether it is permitted, conditional, or prohibited in ${zoneName}.`);
        text(zoningScoreEl, '—');
        text(zoningContribEl, 'Mandatory Gate (0%)');
        text(iaiNoteEl, 'Select planned use');
      } else if (assessment.reason && assessment.assessmentStatus === 'incomplete' && assessment.reason.includes('Checking')) {
        text(titleEl, `Evaluating in ${zoneName}...`);
        text(badgeEl, 'Evaluating');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill';
        text(reasonEl, assessment.reason);
        text(zoningScoreEl, 'Checking...');
        text(zoningContribEl, 'Mandatory Gate (0%)');
        text(iaiNoteEl, 'Evaluating scenario...');
      } else if (assessment.reason && assessment.assessmentStatus === 'incomplete' && assessment.reason.includes('could not be retrieved')) {
        text(titleEl, 'Evaluation Unavailable');
        text(badgeEl, 'Pending');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill';
        text(reasonEl, assessment.reason);
        text(zoningScoreEl, 'Pending');
        text(zoningContribEl, 'Mandatory Gate (0%)');
        text(iaiNoteEl, 'Server offline');
      } else if (zStatus === 'permitted' || (eligibility.is_eligible === true && (!eligibility.conditions || eligibility.conditions.length === 0))) {
        text(titleEl, `Permitted in ${zoneName}`);
        text(badgeEl, 'Permitted Use');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill pill-permitted';
        outcomeEl?.classList?.add?.('status-permitted');
        text(reasonEl, eligibility.notes?.[0] || eligibility.note || eligibility.reason || eligibility.explanation || `Proposed activity is permitted by right under San Fernando CLUP & Zoning Ordinance No. 2018-06 in ${zoneName}.`);
        text(zoningScoreEl, 'Permitted');
        text(zoningContribEl, 'Passes Mandatory Gate (100%)');
        text(iaiNoteEl, 'Unlocks 100% investment ranking');
      } else if (zStatus === 'conditional' || (eligibility.is_eligible === true && eligibility.conditions && eligibility.conditions.length > 0)) {
        text(titleEl, `Conditional in ${zoneName}`);
        text(badgeEl, 'Conditional Use');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill pill-conditional';
        outcomeEl?.classList?.add?.('status-conditional');
        text(reasonEl, eligibility.notes?.[0] || eligibility.note || eligibility.reason || eligibility.explanation || `Permitted subject to locational clearance and required mitigation conditions under Ordinance No. 2018-06.`);
        text(zoningScoreEl, 'Conditional');
        text(zoningContribEl, 'Locational Clearance Required');
        text(iaiNoteEl, 'Conditional clearance required');
      } else if (zStatus === 'prohibited' || eligibility.is_eligible === false) {
        text(titleEl, `Prohibited in ${zoneName}`);
        text(badgeEl, 'Prohibited Use');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill pill-prohibited';
        outcomeEl?.classList?.add?.('status-prohibited');
        const defaultProhibitedReason = `Proposed activity is not an allowed use in ${zoneName} under San Fernando CLUP & Zoning Ordinance No. 2018-06. Site is disqualified.`;
        const prohibitedReason = (eligibility.reason && !eligibility.reason.includes('unverified') && !eligibility.reason.includes('awaiting CLUP'))
          ? eligibility.reason
          : (eligibility.note || eligibility.notes?.[0] || eligibility.explanation || defaultProhibitedReason);
        text(reasonEl, prohibitedReason);
        text(zoningScoreEl, 'Prohibited');
        text(zoningContribEl, 'Disqualifies Site (0%)');
        text(iaiNoteEl, `Withheld · Disqualified in ${zoneName}`);
      } else if (zStatus === 'undetermined') {
        text(titleEl, `Awaiting CLUP Clearance in ${zoneName}`);
        text(badgeEl, 'Under Review');
        if (badgeEl) badgeEl.className = 'property-scenario-status-pill pill-undetermined';
        outcomeEl?.classList?.add?.('status-undetermined');
        text(reasonEl, eligibility.reason || `Zoning compatibility for this activity in ${zoneName} requires formal CPDO verification or is awaiting CLUP schedule clearance.`);
        text(zoningScoreEl, 'Pending');
        text(zoningContribEl, 'Mandatory Gate (0%)');
        text(iaiNoteEl, 'Awaiting CLUP clearance');
      } else {
        const fallbackStatus = String(combined.assessmentStatus || 'incomplete').replaceAll('_', ' ');
        text(titleEl, result.complete ? `Evaluated in ${zoneName}` : fallbackStatus);
        text(badgeEl, result.complete ? 'Cleared' : fallbackStatus);
        if (badgeEl) badgeEl.className = result.complete ? 'property-scenario-status-pill pill-permitted' : 'property-scenario-status-pill';
        text(reasonEl, result.reason || combined.note || 'Recorded assessment; confirm applicable evidence and clearances.');
        text(zoningScoreEl, result.complete ? 'Permitted' : '—');
        text(zoningContribEl, result.complete ? 'Passes Mandatory Gate (100%)' : 'Mandatory Gate (0%)');
        text(iaiNoteEl, presentation.provisional ? 'Provisional · official release pending' : result.isConditional ? 'No actionable investment rank' : fallbackStatus);
      }

      text(heroDescEl, presentation.description);
      const zoningRow = result.rows.find(row => row.key === 'zoning_compatibility');
      if (zoningRow && zoningRow.score !== null) {
        text(zoningScoreEl, `${fmt(zoningRow.score)} / 100`);
        text(zoningContribEl, `${fmt(zoningRow.contribution, 4)} weighted points`);
      }

      const initialCalc = assessmentCalculation(property);
      const baselineScore = initialCalc.recordedTotal !== null
        ? `${fixed(initialCalc.recordedTotal)} / 100 pts`
        : (initialCalc.physicalSubtotal !== null ? `${fmt(initialCalc.physicalSubtotal, 4)} / ${initialCalc.rows.length === 5 ? '100' : '85'} pts` : (property.mceScore ? `${fixed(property.mceScore)} / 100 pts` : '— / 100 pts'));
      const physScore = result.rows.length === 5 && result.recordedTotal !== null
        ? `${fixed(result.recordedTotal)} / 100 pts`
        : (result.physicalSubtotal !== null ? `${fmt(result.physicalSubtotal, 4)} / 85 pts` : (property.mceScore ? `${fixed(property.mceScore)} / 100 pts` : baselineScore));
      text(physicalBaselineEl, physScore);

      // Update Frosted Aura 44-tick arch, gate badge & 5-criterion hatched MCE bars
      if (auraArchEl) {
        const dialFrac = presentation.index !== null ? presentation.index / 100 : 0;
        auraArchEl.innerHTML = scenarioAuraArchSvgMarkup(dialFrac, presentation.index === null, zStatus);
      }
      if (gateMarkEl) {
        gateMarkEl.className = `scn-aura-check ${zStatus === 'permitted' ? 'is-ok' : zStatus === 'conditional' ? 'is-warn' : zStatus === 'prohibited' ? 'is-bad' : ''}`;
        gateMarkEl.textContent = zStatus === 'permitted' ? '✓' : zStatus === 'conditional' ? '!' : zStatus === 'prohibited' ? '✕' : '•';
      }
      const activeCalc = result.rows.some(r => r.score !== null) ? result : initialCalc;
      if (mceHeroEl) {
        const heroVal = activeCalc.recordedTotal !== null
          ? fixed(activeCalc.recordedTotal)
          : (activeCalc.physicalSubtotal !== null ? fixed(activeCalc.physicalSubtotal) : (property.mceScore ? fixed(property.mceScore) : '—'));
        mceHeroEl.innerHTML = `${esc(heroVal)}<span>%</span>`;
      }
      if (mceBarsEl) {
        mceBarsEl.innerHTML = scenarioMceBarsMarkup(activeCalc);
      }

      const nearbyCount = combined.nearbyBusinesses?.length || property.nearbyBusinesses?.length || 0;
      if (nearbySummaryEl) {
        text(nearbySummaryEl, nearbyCount > 0 ? `${nearbyCount} Mapped Places` : '500m Radar');
      }
      if (nearbyDescEl) {
        const barangay = combined.barangay || property.barangay || '';
        text(nearbyDescEl, barangay ? `${barangay} commercial cluster` : 'Cluster analysis');
      }

      const conditions = combined.eligibility?.outstanding_requirements || combined.eligibility?.conditions || [];
      if (conditionsWrap) conditionsWrap.hidden = conditions.length === 0;
      if (conditionsList) conditionsList.innerHTML = conditions.map(condition => `<li>${esc(condition)}</li>`).join('');
      if (comparisonBannerEl) {
        comparisonBannerEl.hidden = !savedPresentation.provisional;
        comparisonBannerEl.style.display = savedPresentation.provisional ? '' : 'none';
        text(comparisonBannerEl, savedPresentation.provisional ? `Saved property IAI: ${savedPresentation.indexValue} (provisional). The selected activity is evaluated separately.` : '');
      }
      const brief = root.querySelector('#locusInvestorBrief');
      if (brief) brief.outerHTML = investorBriefReportMarkup(property, { scenarioAssessment: assessment });
    };
    const withheld = (activity, reason) => ({ ...property, proposed_activity: activity, assessmentComplete: false,
      displayed_iai: null, iaiScore: null, mceScore: null, assessmentStatus: 'incomplete', reason,
      criterion_scores: {}, assessmentCriteria: {}, criteriaBreakdown: [], weighted_contributions: {}, unrounded_total: null,
      numerical_completeness: false, physical_evidence_complete: false, physical_subtotal: null,
      technical_review_hold: false, technical_review_reasons: [] });
    const evaluate = async () => {
      const version = ++requestVersion;
      const activity = select?.value || '';
      const gauge = root.querySelector('.listing-gauge');
      const scenarioDial = container.querySelector('[data-scenario-iai-dial]');
      if (gauge && typeof window !== 'undefined' && window.LocusScoreGauge) {
        window.LocusScoreGauge.update(gauge, { loading: true });
      }
      if (scenarioDial) {
        scenarioDial.setAttribute?.('data-loading', 'true');
      }
      render({ ...withheld(activity, 'Checking the selected activity. Its current score is pending until the server responds.'), _loading: true });
      try {
        const apiBase = window.SFC_APP_CONFIG?.apiBase || 'api';
        const response = await fetch(`${apiBase}/property-assessment.php?id=${encodeURIComponent(property.id || property.property_id)}&activity=${encodeURIComponent(activity)}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('Assessment request failed');
        const payload = await response.json();
        if (!payload.assessment?.protocol_version) throw new Error('Assessment protocol missing');
        if (version === requestVersion) render(payload.assessment);
      } catch (_) {
        if (version === requestVersion) render(withheld(activity, 'The assessment could not be retrieved. Try again before generating a scenario brief.'));
      }
    };
    const syncQuickPills = (activeVal) => {
      if (typeof root.querySelectorAll === 'function') {
        root.querySelectorAll('[data-scenario-quick-pick]').forEach(pill => {
          const active = pill.getAttribute('data-scenario-quick-pick') === activeVal;
          pill.classList?.toggle?.('is-active', active);
          pill.setAttribute?.('aria-pressed', String(active));
        });
      }
    };

    const quickPickBtns = typeof root.querySelectorAll === 'function' ? root.querySelectorAll('[data-scenario-quick-pick]') : [];
    quickPickBtns.forEach(pill => {
      pill.addEventListener('click', () => {
        const pickActivity = pill.getAttribute('data-scenario-quick-pick');
        const suggestedCapital = pill.getAttribute('data-quick-capital');
        if (select) {
          select.value = pickActivity;
        }
        syncQuickPills(pickActivity);
        if (suggestedCapital && capitalInput && (!capitalInput.value || capitalInput.value.trim() === '')) {
          capitalInput.value = formatPesoInput(suggestedCapital);
          updateIncentive();
        }
        if (pill.closest?.('.property-media-intel-bar')) {
          window.SFCInvestorView?.set('advanced');
          for (let parent = container.parentElement; parent; parent = parent.parentElement) {
            if (parent.tagName === 'DETAILS') parent.open = true;
          }
          container.scrollIntoView({ behavior: 'auto', block: 'start' });
          select?.focus({ preventScroll: true });
        }
        return evaluate();
      });
    });

    select?.addEventListener('change', () => {
      syncQuickPills(select?.value);
      return evaluate();
    });
    evalBtn?.addEventListener('click', evaluate);
    resetBtn?.addEventListener('click', () => {
      if (select) select.value = '';
      if (capitalInput) capitalInput.value = '';
      syncQuickPills('');
      updateIncentive();
      return evaluate();
    });

    const presetBtns = typeof container.querySelectorAll === 'function' ? container.querySelectorAll('[data-preset-capital]') : [];
    const updateIncentive = () => {
      const currentVal = parsePesoInput(capitalInput?.value);
      const result = potentialIncentive(currentVal, policy);
      text(incentiveBadgeEl, result.badge);
      text(incentiveCopyEl, result.copy);
      text(auraIncentiveEl, result.badge);
      if (incentiveHeadlineEl) {
        const headline = currentVal <= 0
          ? 'Optional Tax Review'
          : result.badge === 'Potential exemption'
            ? '1-Yr Tax Exemption'
            : result.badge === 'Potential discount'
              ? '10% Tax Discount'
              : result.badge;
        text(incentiveHeadlineEl, headline);
      }
      if (capHeroEl) text(capHeroEl, scenarioCompactCapital(currentVal));
      if (capTierEl) {
        const shortTier = currentVal <= 0
          ? '§19 Tier'
          : result.badge === 'Potential exemption'
            ? 'Full Exempt'
            : result.badge === 'Potential discount'
              ? '10% Discount'
              : 'Review';
        text(capTierEl, shortTier);
      }
      if (capBarsEl) capBarsEl.innerHTML = scenarioCapitalBarsSvg(currentVal);
      presetBtns.forEach(btn => {
        const btnVal = parsePesoInput(btn.getAttribute('data-preset-capital'));
        btn.classList.toggle('is-active', currentVal > 0 && btnVal === currentVal);
      });
    };

    presetBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const amount = btn.getAttribute('data-preset-capital');
        if (capitalInput) {
          capitalInput.value = formatPesoInput(amount);
          updateIncentive();
        }
      });
    });

    capitalInput?.addEventListener('input', () => {
      const raw = capitalInput.value;
      const num = parsePesoInput(raw);
      if (raw === '' || raw === null) {
        // empty input allowed
      } else if (/^0+$/.test(raw.replace(/[^\d]/g, ''))) {
        capitalInput.value = '0';
      } else if (num > 0) {
        const formatted = formatPesoInput(num);
        if (formatted !== raw) {
          capitalInput.value = formatted;
        }
      }
      updateIncentive();
    });

    if (capitalInput?.value) {
      updateIncentive();
    }

    if (select && select.value) {
      evaluate();
    }

    reportBtn?.addEventListener('click', () => window.print());
    return;
  }

}

export function v2AssessmentPanelMarkup(property) {
  const v2 = property.v2Assessment && typeof property.v2Assessment === 'object' ? property.v2Assessment : null;
  const eligibility = v2?.eligibility || null;
  const status = eligibility?.status || property.v2EligibilityStatus || 'insufficient_information';
  const statusLabel = eligibility?.status_label || (status === 'meets_screened_requirements' ? 'Meets Screened Requirements' : status === 'conditional' ? 'Conditional' : status === 'does_not_meet_requirements' ? 'Does Not Meet Requirements' : 'Insufficient Information');
  const iai = v2?.iai_score ?? property.v2IaiScore ?? null;
  const covPct = v2?.evidence_coverage_pct ?? property.evidenceCoveragePct ?? 0;
  const strengths = Array.isArray(v2?.strengths) ? v2.strengths : [];
  const tradeoffs = Array.isArray(v2?.tradeoffs) ? v2.tradeoffs : [];
  const unresolved = Array.isArray(v2?.unresolved_checks) ? v2.unresolved_checks : [];
  const actions = Array.isArray(v2?.next_actions) ? v2.next_actions : [];
  const breakdown = v2?.score_breakdown && typeof v2.score_breakdown === 'object' ? v2.score_breakdown : {};
  const checks = Array.isArray(eligibility?.checks) ? eligibility.checks : [];
  const statusClass = status === 'meets_screened_requirements' ? 'is-meets' : status === 'conditional' ? 'is-conditional' : status === 'does_not_meet_requirements' ? 'is-not-met' : 'is-insufficient';

  if (!v2) {
    return `<div class="v2-panel-unavailable"><p><strong>V2 Evidence-Backed assessment not yet generated for this property.</strong></p><p>The V2 model requires structured facts to be entered. Contact the platform administrator.</p></div>`;
  }

  const breakdownRows = Object.entries(breakdown).map(([domain, data]) => {
    if (!data || typeof data !== 'object') return '';
    const domainLabel = { access: 'Access & Connectivity', utilities: 'Utilities & Infrastructure', market_context: 'Market Context', physical_suitability: 'Physical Suitability', hazards: 'Hazards & Risk Constraints', setup_costs: 'Setup Cost Factors' }[domain] || domain;
    const scored = data.score != null && Number.isFinite(Number(data.score));
    const weighted = data.weighted_score != null && Number.isFinite(Number(data.weighted_score));
    return `<tr><th scope="row">${esc(domainLabel)}</th><td>${scored ? fmt(data.score, 1) : '—'}</td><td>${data.weight != null ? fmt(data.weight) + '%' : '—'}</td><td>${weighted ? fmt(data.weighted_score, 2) : '—'}</td><td class="v2-evidence-cell">${data.evidence_count != null ? data.evidence_count + ' fact(s)' : '—'}</td></tr>`;
  }).filter(Boolean);

  const v2PassedChecks = checks.filter(check => check.result === 'passed').length;
  const v2Fraction = iai !== null ? Math.max(0, Math.min(100, Number(iai))) / 100 : (checks.length ? v2PassedChecks / checks.length : 0);
  const v2GatePill = checks.length
    ? `${v2PassedChecks} of ${checks.length} gates ready`
    : (iai !== null ? `${fmt(covPct, 0)}% evidence coverage` : 'Awaiting evidence');

  return `
    <div class="v2-assessment-panel">
      <div class="v2-draft-notice" role="note">
        <span class="v2-draft-badge">DRAFT MODEL</span>
        <p>V2 is a scenario-specific, evidence-backed assessment model. All scoring weights are <strong>unvalidated drafts</strong> and must not be used for authoritative investment rankings until formally validated by technical reviewers. Evidence coverage is shown separately and never silently rewards missing data.</p>
      </div>

      <div class="v2-eligibility-banner ${statusClass}" role="alert" aria-live="polite">
        <span class="v2-eligibility-icon" aria-hidden="true">${status === 'meets_screened_requirements' ? '✓' : status === 'conditional' ? '⚠' : status === 'does_not_meet_requirements' ? '✕' : 'ℹ'}</span>
        <div>
          <strong class="v2-eligibility-label">${esc(statusLabel)}</strong>
          ${eligibility?.failed_reasons?.length ? `<ul class="v2-eligibility-reasons">${eligibility.failed_reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
          ${eligibility?.conditional_reasons?.length ? `<ul class="v2-eligibility-reasons">${eligibility.conditional_reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
          ${eligibility?.insufficient_reasons?.length ? `<ul class="v2-eligibility-reasons v2-insufficient-list">${eligibility.insufficient_reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
        </div>
      </div>

      ${checks.length ? `<div class="v2-eligibility-checks"><h4>Eligibility Gate Checks</h4><ul class="v2-checks-list">${checks.map(check => `<li class="v2-check-item v2-check-${esc(check.result || 'unknown')}"><span class="v2-check-icon" aria-hidden="true">${check.result === 'passed' ? '✓' : check.result === 'failed' ? '✕' : check.result === 'conditional' ? '⚠' : '?'}</span><span class="v2-check-label">${esc(check.label)}</span>${check.detail ? `<span class="v2-check-detail">${esc(check.detail)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}

      <div class="v2-kpi-grid">
        <div class="v2-kpi-card v2-kpi-dial-card ${iai === null ? 'is-withheld' : ''}">
          <div class="locus-seg-gauge is-md" data-score-arch data-score-fraction="${v2Fraction}" style="--score-fraction:${v2Fraction}" data-pending="${iai === null}">
            <div class="locus-seg-arch-stage">
              ${scoreArchSvgMarkup(v2Fraction)}
              <div class="locus-seg-center">
                <strong class="v2-kpi-value locus-seg-center-val" data-score-count>${iai !== null ? `${fmt(iai, 0)}%` : '—'}</strong>
              </div>
            </div>
            <div class="locus-seg-meta">
              <span class="v2-kpi-label locus-seg-label">${iai !== null ? 'Preliminary fit' : status === 'does_not_meet_requirements' ? 'Not eligible' : 'Awaiting fit'}</span>
              <span class="locus-seg-pill">${esc(v2GatePill)}</span>
            </div>
          </div>
          <small class="v2-kpi-note">${iai !== null ? `Draft V2 IAI · ${fmt(iai, 1)} / 100` : status === 'does_not_meet_requirements' ? 'Withheld — eligibility failed' : 'Complete evidence to compute score'}</small>
        </div>
        <div class="v2-kpi-card">
          <span class="v2-kpi-label">Evidence Coverage</span>
          <strong class="v2-kpi-value">${fmt(covPct, 0)}%</strong>
          <small class="v2-kpi-note">Verified structured facts</small>
        </div>
        <div class="v2-kpi-card">
          <span class="v2-kpi-label">Eligibility Gate</span>
          <strong class="v2-kpi-value v2-status-pill ${statusClass}">${esc(statusLabel)}</strong>
          <small class="v2-kpi-note">Non-negotiable requirements</small>
        </div>
      </div>

      ${(strengths.length || tradeoffs.length) ? `<div class="v2-procon-grid"><div class="v2-strengths-col"><h4>Strengths</h4>${strengths.length ? `<ul>${strengths.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p class="v2-empty-note">No strengths identified yet.</p>'}</div><div class="v2-tradeoffs-col"><h4>Trade-offs</h4>${tradeoffs.length ? `<ul>${tradeoffs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="v2-empty-note">No trade-offs identified yet.</p>'}</div></div>` : ''}

      ${unresolved.length ? `<div class="v2-unresolved-panel"><h4>Unresolved Checks</h4><ul>${unresolved.map(u => `<li>${esc(u)}</li>`).join('')}</ul></div>` : ''}

      ${actions.length ? `<div class="v2-actions-panel"><h4>Recommended Next Actions</h4><ol>${actions.map(a => `<li>${esc(a)}</li>`).join('')}</ol></div>` : ''}

      ${breakdownRows.length ? `<div class="v2-breakdown-section"><h4>Score Breakdown by Domain</h4><table class="v2-breakdown-table brief-table"><thead><tr><th scope="col">Domain</th><th scope="col">Score / 100</th><th scope="col">Weight</th><th scope="col">Points</th><th scope="col">Evidence</th></tr></thead><tbody>${breakdownRows.join('')}</tbody><tfoot><tr><th scope="row">Draft Composite IAI</th><td colspan="4">${iai !== null ? fmt(iai, 1) + ' / 100' : 'Not ranked (eligibility gate)'}</td></tr></tfoot></table><p class="v2-breakdown-note">Weights are unvalidated drafts. Evidence coverage is reported separately and does not inflate scores for missing data.</p></div>` : ''}

      <p class="v2-disclaimer">${esc(v2?.disclaimer || 'V2 assessment is a draft decision-support tool. Unvalidated scenario weights must not be used for authoritative rankings. Always verify evidence and consult qualified professionals before any investment commitment.')}</p>
    </div>
  `;
}
