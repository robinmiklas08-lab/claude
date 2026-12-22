/** Entry point: `node tests/e2e-supabase/stub-main.mjs`. Starts the stub on 127.0.0.1 and stops cleanly on SIGINT/SIGTERM. */
import { STUB_PORT } from './config.mjs';
import { startStubServer } from './stub-server.mjs';

startStubServer()
  .then((stub) => {
    console.log(`[stub] listening on ${stub.url} (loopback only, fake credentials)`);
    const stop = () => {
      stub.close().then(() => {
        console.log('[stub] stopped');
        process.exit(0);
      });
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  })
  .catch((error) => {
    console.error(`[stub] could not start: ${error.code === 'EADDRINUSE' ? `port ${STUB_PORT} is already in use` : error.message}`);
    process.exit(1);
  });
