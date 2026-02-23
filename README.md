# pi-automations

A Raspberry Pi “automation hub” that runs scheduled Node and Python jobs via PM2.

## Jobs
- **hello-node**: runs every minute, appends to `run.log`
- **hello-python**: runs daily at 03:00, appends to `run.log`

## Quickstart (Raspberry Pi)
### 1) Clone
```bash
git clone https://github.com/Dres90/pi-automations.git
cd pi-automations
