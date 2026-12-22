/** Entry point: `node tests/e2e-supabase/launcher-cli.mjs build | start`. */
import { buildApp, startApp } from './launcher.mjs';

const command = process.argv[2];

(async () => {
  if (command === 'build') {
    await buildApp();
  } else if (command === 'start') {
    const app = await startApp();
    console.log(`[app] ${app.url} (stub build, loopback only)`);
    const stop = () => app.stop().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } else {
    throw new Error('Usage: launcher-cli.mjs build | start');
  }
})().catch((error) => {
  console.error(`[launcher] ${error.message}`);
  process.exit(1);
});
