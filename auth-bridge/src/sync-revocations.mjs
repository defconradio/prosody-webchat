import { loadConfig } from './config.mjs';
import { initFirebase } from './firebase.mjs';
import { createProsodyClient } from './prosody.mjs';
import { createMemoryRateLimiter } from './rate-limit.mjs';
import { createAuthBridgeService } from './service.mjs';

const dryRun = process.argv.includes('--dry-run');
const config = loadConfig({ requireMailer: false });
const { auth, db } = initFirebase(config.firebaseSaJson);
const prosody = createProsodyClient({
  baseUrl: config.prosodyAdminUrl,
  xmppDomain: config.xmppDomain,
  adminToken: config.prosodyAdminToken,
});

const service = createAuthBridgeService({
  auth,
  db,
  prosody,
  mailer: null,
  turnstile: { enabled: false },
  ipLimiter: createMemoryRateLimiter(),
  config,
});

const summary = await service.syncRevocations({ dryRun });
console.log(JSON.stringify(summary));
if (summary.errors > 0) {
  process.exitCode = 1;
}
