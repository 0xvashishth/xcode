import { config } from './config.js';
import { createApp } from './app.js';

const app = createApp({ config });

const server = app.listen(config.port, async () => {
  app.locals.attachCollab(server, { log: (line) => console.log(line) });
  console.log(`xcode API listening on http://localhost:${config.port}  [${config.env}]`);
  console.log(`database: ${config.dbPath}`);
  await app.locals.services.runner.probeAll();
  const runtimes = app.locals.services.runner
    .listLanguages()
    .map((l) => `${l.label}${l.available ? '' : ' (missing)'}`)
    .join(', ');
  console.log(`runtimes: ${runtimes}`);
});

const shutdown = () => {
  app.locals.services.collab?.close();
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
