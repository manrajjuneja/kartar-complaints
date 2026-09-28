// PM2 process definition for the Kartar Complaints API.
//
//   pm2 start deploy/ecosystem.config.js
//   pm2 save
//   pm2 startup        # once, so it survives a reboot
//
// Only one instance: the notification dispatcher and the cron scheduler must
// not run twice, or people receive duplicate WhatsApp messages.
module.exports = {
  apps: [
    {
      name: 'kartar-complaints-api',
      cwd: '/var/www/kartar-complaints/server',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '20s',
      max_memory_restart: '400M',
      env: {
        NODE_ENV: 'production',
      },
      time: true,
      merge_logs: true,
      out_file: '/var/log/kartar-complaints/api-out.log',
      error_file: '/var/log/kartar-complaints/api-error.log',
    },
  ],
};
