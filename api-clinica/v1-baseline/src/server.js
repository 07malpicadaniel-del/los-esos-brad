'use strict';

const { createApp } = require('./app');

const port = Number(process.env.PORT || 3001);
const { app, db } = createApp();

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`[v1-baseline] escuchando en http://127.0.0.1:${port} (DB_MODE=${db.mode})`);
});

process.on('SIGINT', async () => {
  await db.close();
  server.close(() => process.exit(0));
});
