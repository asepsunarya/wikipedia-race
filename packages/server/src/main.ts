import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { loadPools } from './pools/pools.js';
import { loadThemes } from './themes/themes.js';
import { TICK_MS } from './transport/socket.js';

const SWEEP_MS = 60_000;

const config = loadConfig(process.env);
const app = await buildApp({
  config,
  pools: loadPools(config.poolsFile),
  themes: loadThemes(config.themesFile),
  logger: true,
});
const timers = [setInterval(app.tick, TICK_MS), setInterval(app.sweep, SWEEP_MS)];

async function shutdown(): Promise<void> {
  for (const timer of timers) clearInterval(timer);
  try {
    await app.close();
  } catch (error) {
    app.fastify.log.error(error, 'shutdown failed');
    process.exitCode = 1;
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void shutdown());

await app.listen();
