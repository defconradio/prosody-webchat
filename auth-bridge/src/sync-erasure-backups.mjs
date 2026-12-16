import { loadConfig } from './config.mjs';
import { initFirebase } from './firebase.mjs';

const mode = process.argv.find((arg) => arg === '--count' || arg === '--complete');
const cutoff = process.argv.find((arg, index) => process.argv[index - 1] === '--cutoff');
if (!mode) {
  console.error('Usage: node src/sync-erasure-backups.mjs --count|--complete --cutoff <ISO>');
  process.exitCode = 2;
} else if (!cutoff || Number.isNaN(Date.parse(cutoff))) {
  console.error('A valid --cutoff ISO timestamp is required.');
  process.exitCode = 2;
} else {
  const config = loadConfig({ requireMailer: false });
  const { auth, db } = initFirebase(config.firebaseSaJson);
  for (const job of await db.listErasingJobs()) {
    try {
      await auth.getUser(job.uid);
    } catch (err) {
      const code = err?.code || err?.errorInfo?.code;
      if (code === 'auth/user-not-found') {
        await db.set('erasure_jobs', job.id, {
          status: 'pending',
          requestedAt: new Date().toISOString(),
        });
      }
    }
  }
  if (mode === '--count') {
    const jobs = await db.listPendingErasureJobs(cutoff);
    console.log(String(jobs.length));
  } else {
    const completed = await db.completeErasureJobs(cutoff);
    console.log(String(completed));
  }
}
