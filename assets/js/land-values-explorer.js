const { apiBase = 'api', basePath = '' } = window.SFC_APP_CONFIG || {};
const endpoint = `${apiBase}/zoning-land-values.php`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmtNum = val => new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 }).format(Number(val || 0));

function classTone(code) {
  const norm = String(code || '').trim().replace(/^\*+/, '').toUpperCase();
  if (norm === 'CR' || norm === 'CC') return 'is-commercial';
  if (norm === 'I') return 'is-industrial';
  if (norm === 'RR' || norm === 'RC') return 'is-residential';
  if (norm.startsWith('A') && norm !== 'APD') return 'is-agricultural';
  return 'is-institutional';
}

function initScheduleBrowser() {
  const root = document.getElementById('rxScheduleBrowser');
  if (!root) return;

  const tbody = document.getElementById('rxScheduleTbody');
  const summaryEl = document.getElementById('rxScheduleSummary');
  const totalPill = document.getElementById('rxScheduleTotalPill');
  const searchInput = document.getElementById('rxScheduleSearch');
  const barangaySelect = document.getElementById('rxScheduleBarangay');
  const sortSelect = document.getElementById('rxScheduleSort');
  const resetBtn = document.getElementById('rxScheduleReset');
  const pagination = document.getElementById('rxSchedulePagination');
  const pageInfo = document.getElementById('rxSchedulePageInfo');
  const prevBtn = document.getElementById('rxSchedulePrev');
  const nextBtn = document.getElementById('rxScheduleNext');

  let activeZone = document.querySelector('#rxScheduleZonePills .rx-sz-pill.is-active')?.dataset.rxScheduleZone || 'all';
  let currentPage = Number(pagination?.dataset.page || 1);
  let totalPages = Number(pagination?.dataset.totalPages || 1);
  let activeController = null;
  let searchTimer = null;

  function syncZoneUi() {
    document.querySelectorAll('[data-rx-schedule-zone]').forEach(btn => {
      const match = btn.dataset.rxScheduleZone === activeZone;
      btn.classList.toggle('is-active', match);
      if (btn.hasAttribute('aria-pressed')) btn.setAttribute('aria-pressed', String(match));
    });
  }

  async function fetchSchedule(page = 1) {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    const params = new URLSearchParams({
      view: 'schedule',
      zone: activeZone,
      barangay: barangaySelect?.value || '',
      q: searchInput?.value.trim() || '',
      sort: sortSelect?.value || 'row_asc',
      page: String(page),
      perPage: '30',
    });

    if (summaryEl) summaryEl.textContent = 'Loading official BIR DO 045-2019 records…';

    try {
      const resp = await fetch(`${endpoint}?${params}`, { credentials: 'same-origin', signal: controller.signal });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load official BIR records.');
      const sched = data.schedule || {};
      const rows = sched.rows || [];
      currentPage = Number(sched.page || 1);
      totalPages = Number(sched.totalPages || 1);
      const total = Number(sched.total || 0);
      const effDate = sched.source?.effectiveDate || '2019-08-02';

      if (summaryEl) {
        summaryEl.textContent = `Showing ${rows.length} of ${fmtNum(total)} matching official rows · Effective ${effDate}`;
      }
      if (totalPill) {
        totalPill.textContent = `${fmtNum(total)} ${total === 1 ? 'row' : 'rows'} matched`;
      }
      if (pageInfo) {
        pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
      }
      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="rx-empty-cell">No official BIR DO 045-2019 records matched your search. Try another street, barangay, or zone filter.</td></tr>';
        return;
      }

      const mapPrefix = `${basePath || ''}/property-explorer.php?zoning=1`;
      tbody.innerHTML = rows.map(row => {
        const mapHref = `${mapPrefix}&barangay=${encodeURIComponent(row.barangay)}&zone=${encodeURIComponent(row.zone)}`;
        const tone = classTone(row.classCode);
        const label = row.classLabel ? `${row.classCode} — ${row.classLabel}` : row.classCode;
        return `<tr>
          <td class="is-nowrap is-muted">${esc(row.worksheet)}</td>
          <td class="is-nowrap is-muted">${esc(row.row)}</td>
          <td class="is-strong">${esc(row.barangay)}</td>
          <td>${row.street ? esc(row.street) : '—'}</td>
          <td>${row.vicinity ? esc(row.vicinity) : '—'}</td>
          <td class="is-nowrap"><span class="rx-bir-class-pill ${tone}" title="${esc(label)}">${esc(row.classCode)}</span></td>
          <td class="is-num is-rate">₱${fmtNum(row.rate)}</td>
          <td class="is-nowrap"><a class="rx-row-map-link" href="${esc(mapHref)}">Map &nearr;</a></td>
        </tr>`;
      }).join('');
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (summaryEl) summaryEl.textContent = error.message || 'Could not load official BIR records.';
    }
  }

  document.querySelectorAll('[data-rx-schedule-zone]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextZone = btn.dataset.rxScheduleZone || 'all';
      activeZone = (activeZone === nextZone && nextZone !== 'all' && !btn.closest('#rxScheduleZonePills')) ? 'all' : nextZone;
      syncZoneUi();
      fetchSchedule(1);
      if (!btn.closest('#rxScheduleBrowser')) {
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  searchInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => fetchSchedule(1), 220);
  });
  barangaySelect?.addEventListener('change', () => fetchSchedule(1));
  sortSelect?.addEventListener('change', () => fetchSchedule(1));
  resetBtn?.addEventListener('click', () => {
    activeZone = 'all';
    if (searchInput) searchInput.value = '';
    if (barangaySelect) barangaySelect.value = '';
    if (sortSelect) sortSelect.value = 'row_asc';
    syncZoneUi();
    fetchSchedule(1);
  });
  prevBtn?.addEventListener('click', () => { if (currentPage > 1) fetchSchedule(currentPage - 1); });
  nextBtn?.addEventListener('click', () => { if (currentPage < totalPages) fetchSchedule(currentPage + 1); });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initScheduleBrowser);
} else {
  initScheduleBrowser();
}
