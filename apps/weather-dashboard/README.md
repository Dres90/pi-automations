# Weather dashboard

Lightweight Node web app to view house sensor status and historic temperature / humidity / pressure from `temperature.db`.

Runs on port **3080**. Queries run only when you load the page or change history filters — nothing polls in the background.

## Install

```bash
cd apps/weather-dashboard
npm install
```

## Configure the database

Point `TEMPERATURE_DB` at the live SQLite file on the Pi (via `ecosystem.config.cjs` at the repo root, or an env var):

```bash
export TEMPERATURE_DB=/path/to/temperature.db
```

The app opens the DB **read-only** for queries. On first start it briefly opens the file writable to create an index on `(device, timestamp)` if it is missing.

## Start with PM2

From the repo root:

```bash
pm2 start ecosystem.config.cjs --only weather-dashboard
pm2 save
```

Open `http://<pi-ip>:3080` on your LAN.

## Local development

```bash
cd apps/weather-dashboard
npm install
TEMPERATURE_DB=../../temperature.db npm start
```

Then open http://localhost:3080.
