'use strict';

const STALE_MS = 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

const statusTbody = document.querySelector('#status-table tbody');
const oldStatusDetails = document.getElementById('old-status');
const oldStatusSummary = document.getElementById('old-status-summary');
const oldStatusTbody = document.querySelector('#old-status-table tbody');
const statusMeta = document.getElementById('status-meta');
const statusError = document.getElementById('status-error');
const refreshBtn = document.getElementById('refresh-status');
const deviceSelect = document.getElementById('device-select');
const includeOldDevices = document.getElementById('include-old-devices');
const historyMeta = document.getElementById('history-meta');
const historyError = document.getElementById('history-error');
const historyEmpty = document.getElementById('history-empty');
const rangeButtons = document.querySelectorAll('.range-btn');

let selectedRange = '7d';
/** @type {{ device: string, timestamp: string }[]} */
let allDevices = [];
/** @type {Record<string, Chart | null>} */
const charts = {
  temperature: null,
  humidity: null,
  pressure: null,
};

const CHART_SPECS = [
  {
    key: 'temperature',
    canvasId: 'temp-chart',
    panelId: 'temp-panel',
    label: 'Temperature °C',
    borderColor: '#1f6b5a',
    backgroundColor: 'rgba(31, 107, 90, 0.12)',
  },
  {
    key: 'humidity',
    canvasId: 'humidity-chart',
    panelId: 'humidity-panel',
    label: 'Humidity %',
    borderColor: '#2f5f8a',
    backgroundColor: 'rgba(47, 95, 138, 0.08)',
  },
  {
    key: 'pressure',
    canvasId: 'pressure-chart',
    panelId: 'pressure-panel',
    label: 'Pressure hPa',
    borderColor: '#8a4b1f',
    backgroundColor: 'rgba(138, 75, 31, 0.08)',
  },
];

function fmtNum(value, digits = 1, suffix = '') {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(digits)}${suffix}`;
}

function fmtRelative(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const abs = Math.abs(Date.now() - then);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function fmtAbsolute(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ageMs(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return Infinity;
  return Date.now() - t;
}

function isStale(iso) {
  return ageMs(iso) > STALE_MS;
}

function isOlderThanMonth(iso) {
  return ageMs(iso) > MONTH_MS;
}

async function fetchJson(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createStatusRow(row) {
  const tr = document.createElement('tr');
  const stale = isStale(row.timestamp);
  tr.innerHTML = `
    <td>
      <div class="device-cell">
        <span>${escapeHtml(row.device)}</span>
        <span class="badge ${stale ? 'stale' : ''}">${stale ? 'Stale' : 'OK'}</span>
      </div>
    </td>
    <td>${fmtNum(row.temperature, 1, ' °C')}</td>
    <td>${fmtNum(row.humidity, 1, ' %')}</td>
    <td>${fmtNum(row.pressure, 1, ' hPa')}</td>
    <td>${fmtNum(row.battery, 0, ' %')}</td>
    <td>${fmtNum(row.linkquality, 0)}</td>
    <td title="${escapeHtml(row.timestamp)}">${fmtRelative(row.timestamp)}<br><small>${fmtAbsolute(row.timestamp)}</small></td>
  `;
  return tr;
}

function renderStatus(devices, fetchedAt) {
  const recent = devices.filter((d) => !isOlderThanMonth(d.timestamp));
  const older = devices.filter((d) => isOlderThanMonth(d.timestamp));

  statusTbody.replaceChildren();
  for (const row of recent) {
    statusTbody.appendChild(createStatusRow(row));
  }

  oldStatusTbody.replaceChildren();
  if (older.length) {
    oldStatusDetails.hidden = false;
    oldStatusSummary.textContent = `Older sensors (${older.length}) — last report over 1 month ago`;
    for (const row of older) {
      oldStatusTbody.appendChild(createStatusRow(row));
    }
  } else {
    oldStatusDetails.hidden = true;
    oldStatusDetails.open = false;
  }

  statusMeta.textContent = `${recent.length} active · ${older.length} older · fetched ${fmtAbsolute(fetchedAt)}`;
}

function fillDeviceSelect() {
  const current = deviceSelect.value;
  const includeOld = includeOldDevices.checked;
  const visible = includeOld
    ? allDevices
    : allDevices.filter((d) => !isOlderThanMonth(d.timestamp));
  const names = visible.map((d) => d.device);

  deviceSelect.replaceChildren();
  for (const name of names) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    deviceSelect.appendChild(opt);
  }

  if (current && names.includes(current)) {
    deviceSelect.value = current;
  } else if (names.length) {
    const active = names.find((d) => /Thermometer/i.test(d)) || names[0];
    deviceSelect.value = active;
  }
}

function seriesOrNull(points, key) {
  const values = points.map((p) => (p[key] == null ? null : p[key]));
  return values.every((v) => v == null) ? null : values;
}

function destroyCharts() {
  for (const key of Object.keys(charts)) {
    if (charts[key]) {
      charts[key].destroy();
      charts[key] = null;
    }
  }
}

function renderChart(payload) {
  const labels = payload.points.map((p) => p.t);
  destroyCharts();

  let shown = 0;
  for (const spec of CHART_SPECS) {
    const panel = document.getElementById(spec.panelId);
    const values = seriesOrNull(payload.points, spec.key);
    if (!values) {
      panel.hidden = true;
      continue;
    }

    panel.hidden = false;
    shown += 1;
    charts[spec.key] = new Chart(document.getElementById(spec.canvasId), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: spec.label,
            data: values,
            borderColor: spec.borderColor,
            backgroundColor: spec.backgroundColor,
            tension: 0.2,
            pointRadius: 0,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            ticks: {
              maxTicksLimit: 8,
              maxRotation: 0,
            },
          },
          y: {
            type: 'linear',
            title: { display: false },
          },
        },
      },
    });
  }

  if (payload.points.length === 0) {
    historyEmpty.hidden = false;
    historyEmpty.textContent = 'No chart data for this sensor and range.';
  } else if (shown === 0) {
    historyEmpty.hidden = false;
    historyEmpty.textContent = 'No temperature, humidity, or pressure values for this sensor.';
  } else {
    historyEmpty.hidden = true;
  }

  historyMeta.textContent = `${payload.points.length} points · ${payload.device} · ${payload.range}`;
}

async function loadStatus() {
  statusError.hidden = true;
  try {
    const data = await fetchJson('/api/status');
    allDevices = data.devices;
    renderStatus(data.devices, data.fetchedAt);
    fillDeviceSelect();
  } catch (err) {
    statusError.hidden = false;
    statusError.textContent = err.message;
  }
}

async function loadHistory() {
  historyError.hidden = true;
  const device = deviceSelect.value;
  if (!device) {
    destroyCharts();
    for (const spec of CHART_SPECS) {
      document.getElementById(spec.panelId).hidden = true;
    }
    historyEmpty.hidden = false;
    historyEmpty.textContent = 'No sensors available for the current filter.';
    historyMeta.textContent = '';
    return;
  }
  try {
    const data = await fetchJson(
      `/api/history?device=${encodeURIComponent(device)}&range=${encodeURIComponent(selectedRange)}`
    );
    renderChart(data);
  } catch (err) {
    historyError.hidden = false;
    historyError.textContent = err.message;
  }
}

refreshBtn.addEventListener('click', async () => {
  await loadStatus();
  await loadHistory();
});

deviceSelect.addEventListener('change', () => {
  loadHistory();
});

includeOldDevices.addEventListener('change', async () => {
  fillDeviceSelect();
  await loadHistory();
});

rangeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedRange = btn.dataset.range;
    rangeButtons.forEach((b) => b.classList.toggle('active', b === btn));
    loadHistory();
  });
});

(async function init() {
  await loadStatus();
  await loadHistory();
})();
