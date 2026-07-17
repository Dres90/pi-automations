'use strict';

const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');

const PORT = Number(process.env.PORT) || 3080;
const DB_PATH = process.env.TEMPERATURE_DB
  ? path.resolve(process.env.TEMPERATURE_DB)
  : path.resolve(__dirname, '../../temperature.db');

const RANGES = {
  '24h': { ms: 24 * 60 * 60 * 1000, bucket: '5min' },
  '7d': { ms: 7 * 24 * 60 * 60 * 1000, bucket: '1h' },
  '30d': { ms: 30 * 24 * 60 * 60 * 1000, bucket: '6h' },
  '1y': { ms: 365 * 24 * 60 * 60 * 1000, bucket: '1d' },
  all: { ms: null, bucket: '1d' },
};

/** @type {import('better-sqlite3').Database | null} */
let db = null;

function ensureIndexes(dbPath) {
  let writeDb;
  try {
    writeDb = new Database(dbPath);
    writeDb.exec(`
      CREATE INDEX IF NOT EXISTS idx_temp_device_ts ON temperature_log(device, timestamp);
    `);
  } catch (err) {
    console.warn('Could not create indexes (DB may be read-only):', err.message);
  } finally {
    if (writeDb) writeDb.close();
  }
}

function getDb() {
  if (!db) {
    db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  }
  return db;
}

function bucketExpr(bucket) {
  switch (bucket) {
    case '5min':
      return `strftime('%Y-%m-%d %H:', timestamp) || printf('%02d', (CAST(strftime('%M', timestamp) AS INTEGER) / 5) * 5)`;
    case '1h':
      return `strftime('%Y-%m-%d %H:00', timestamp)`;
    case '6h':
      return `strftime('%Y-%m-%d ', timestamp) || printf('%02d:00', (CAST(strftime('%H', timestamp) AS INTEGER) / 6) * 6)`;
    case '1d':
    default:
      return `strftime('%Y-%m-%d', timestamp)`;
  }
}

function sinceIso(ms) {
  if (ms == null) return null;
  return new Date(Date.now() - ms).toISOString();
}

function roundOrNull(value, digits) {
  if (value == null || Number.isNaN(Number(value))) return null;
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/status', (_req, res) => {
  try {
    const rows = getDb()
      .prepare(
        `SELECT device, temperature, humidity, pressure, battery, linkquality, voltage, timestamp
         FROM temperature_log
         WHERE rowid IN (
           SELECT MAX(rowid) FROM temperature_log GROUP BY device
         )
         ORDER BY device`
      )
      .all();
    res.json({ devices: rows, fetchedAt: new Date().toISOString() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/history', (req, res) => {
  const device = String(req.query.device || '').trim();
  const rangeKey = String(req.query.range || '7d');
  const range = RANGES[rangeKey];

  if (!device) {
    return res.status(400).json({ error: 'device query param is required' });
  }
  if (!range) {
    return res.status(400).json({ error: `range must be one of: ${Object.keys(RANGES).join(', ')}` });
  }

  try {
    const bucket = bucketExpr(range.bucket);
    const since = sinceIso(range.ms);
    const sql = since
      ? `SELECT ${bucket} AS t,
                AVG(temperature) AS temperature,
                AVG(humidity) AS humidity,
                AVG(pressure) AS pressure
         FROM temperature_log
         WHERE device = ? AND timestamp >= ?
         GROUP BY t
         ORDER BY t`
      : `SELECT ${bucket} AS t,
                AVG(temperature) AS temperature,
                AVG(humidity) AS humidity,
                AVG(pressure) AS pressure
         FROM temperature_log
         WHERE device = ?
         GROUP BY t
         ORDER BY t`;

    const rows = since
      ? getDb().prepare(sql).all(device, since)
      : getDb().prepare(sql).all(device);

    res.json({
      device,
      range: rangeKey,
      points: rows.map((r) => ({
        t: r.t,
        temperature: roundOrNull(r.temperature, 2),
        humidity: roundOrNull(r.humidity, 2),
        pressure: roundOrNull(r.pressure, 2),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/devices', (_req, res) => {
  try {
    const rows = getDb()
      .prepare('SELECT DISTINCT device FROM temperature_log ORDER BY device')
      .all();
    res.json({ devices: rows.map((r) => r.device) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

ensureIndexes(DB_PATH);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Weather dashboard listening on http://0.0.0.0:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
});

function shutdown() {
  if (db) {
    db.close();
    db = null;
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
