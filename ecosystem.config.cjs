const path = require('path');

module.exports = {
  apps: [
    {
      name: 'weather-dashboard',
      cwd: path.join(__dirname, 'apps/weather-dashboard'),
      script: 'server.js',
      instances: 1,
      max_memory_restart: '80M',
      env: {
        PORT: 3080,
        // Point this at the live SQLite file on the Pi
        TEMPERATURE_DB: path.join(__dirname, 'temperature.db'),
      },
    },
  ],
};
