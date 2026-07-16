# pi-automations

A Raspberry Pi automation hub that runs scheduled Node and Python jobs via PM2.

## Jobs

| Job | Description | Port | Docs |
| --- | --- | --- | --- |
| `weather-dashboard` | House sensor status and historic temp / humidity / pressure | `3080` | [apps/weather-dashboard/README.md](apps/weather-dashboard/README.md) |

## Quickstart (Raspberry Pi)

### 1) Clone
```bash
git clone https://github.com/Dres90/pi-automations.git
cd pi-automations
```

### 2) Install and configure apps
Follow each app’s README under `apps/` (install deps, set env paths, etc.).

### 3) Start with PM2
```bash
pm2 start ecosystem.config.cjs
pm2 save
```
