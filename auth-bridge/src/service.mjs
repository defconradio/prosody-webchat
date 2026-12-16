import {
  generateXmppPassword,
  normalizeAndValidateEmail,
  normalizeAndValidateHandle,
  sha256Hex,
} from './validation.mjs';
import { acquireCooldown, releaseCooldown } from './rate-limit.mjs';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.extra = extra;
  }
}

const GENERIC_RESET_MESSAGE =
  'If an account exists for that email, a password reset link has been sent.';

export function createAuthBridgeService({
  auth,
  db,
  prosody,
  mailer,
  turnstile,
  ipLimiter,
  config,
  passwordGenerator = generateXmppPassword,
  nowFn = () => Date.now(),
}) {
  const {
    xmppDomain,
    appBaseUrl,
    verificationCooldownSeconds = 60,
    resetCooldownSeconds = 120,
  } = config;
  const continueUrl = `${appBaseUrl.replace(/\/+$/, '')}/account/`;

  function assertIpLimit(scope, remoteIp) {
    const result = ipLimiter.check(`${scope}:${remoteIp || 'unknown'}`);
    if (!result.allowed) {
      throw new HttpError(429, 'Too many requests. Please wait before trying again.', {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }

  async function requireVerifiedIdToken(idToken) {
    if (!idToken) {
      throw new HttpError(401, 'Missing Firebase ID token.');
    }
    try {
      // checkRevoked = true ensures disabled or revoked Firebase sessions are rejected immediately.
      return await auth.verifyIdToken(idToken, true);
    } catch {
      throw new HttpError(401, 'Invalid or revoked Firebase ID token.');
    }
  }

  function requireRecentAuthentication(decoded) {
    const authTime = Number(decoded?.auth_time);
    const ageSeconds = Math.floor((nowFn() / 1000) - authTime);
    if (!Number.isFinite(authTime) || ageSeconds < -60 || ageSeconds > 300) {
      throw new HttpError(
        401,
        'For security, sign out and sign in again before deleting your account.'
      );
    }
  }

  async function assertTurnstile(turnstileToken, remoteIp) {
    if (!turnstile?.enabled) {
      return;
    }
    const ok = await turnstile.verify(turnstileToken, remoteIp);
    if (!ok) {
      throw new HttpError(400, 'Bot verification failed. Please retry the challenge.');
    }
  }

  return {
    async sendVerification({ idToken, turnstileToken, remoteIp }) {
      assertIpLimit('verify', remoteIp);
      const decoded = await requireVerifiedIdToken(idToken);
      if (decoded.email_verified === true) {
        return { status: 200, body: { ok: true, alreadyVerified: true } };
      }
      const emailCheck = normalizeAndValidateEmail(decoded.email);
      if (!emailCheck.ok) {
        throw new HttpError(400, 'Authenticated account does not have a valid email address.');
      }
      await assertTurnstile(turnstileToken, remoteIp);

      const cooldownKey = `verify_${decoded.uid}`;
      const cooldown = await acquireCooldown(db, cooldownKey, verificationCooldownSeconds, nowFn);
      if (!cooldown.allowed) {
        throw new HttpError(
          429,
          `Please wait ${cooldown.retryAfterSeconds}s before requesting another verification email.`,
          { retryAfterSeconds: cooldown.retryAfterSeconds }
        );
      }

      try {
        const link = await auth.generateEmailVerificationLink(emailCheck.email, {
          url: continueUrl,
        });
        await mailer.sendVerification(emailCheck.email, link);
      } catch {
        await releaseCooldown(db, cooldownKey);
        throw new HttpError(502, 'Unable to send verification email right now. Please try again.');
      }

      return {
        status: 200,
        body: { ok: true, message: 'Verification email sent.' },
      };
    },

    async sendReset({ email, turnstileToken, remoteIp }) {
      assertIpLimit('reset', remoteIp);
      const emailCheck = normalizeAndValidateEmail(email);
      if (!emailCheck.ok) {
        throw new HttpError(400, emailCheck.error);
      }
      await assertTurnstile(turnstileToken, remoteIp);

      const cooldownKey = `reset_${sha256Hex(emailCheck.email)}`;
      const cooldown = await acquireCooldown(db, cooldownKey, resetCooldownSeconds, nowFn);
      if (!cooldown.allowed) {
        // Return generic 200 to avoid leaking whether an address recently requested a reset.
        return { status: 200, body: { ok: true, message: GENERIC_RESET_MESSAGE } };
      }

      try {
        const link = await auth.generatePasswordResetLink(emailCheck.email, {
          url: continueUrl,
        });
        await mailer.sendReset(emailCheck.email, link);
      } catch (err) {
        const code = err?.code || err?.errorInfo?.code;
        if (code === 'auth/user-not-found') {
          return { status: 200, body: { ok: true, message: GENERIC_RESET_MESSAGE } };
        }
        await releaseCooldown(db, cooldownKey);
        throw new HttpError(502, 'Unable to process password reset right now. Please try again.');
      }

      return { status: 200, body: { ok: true, message: GENERIC_RESET_MESSAGE } };
    },

    async claimHandle({ idToken, handle: rawHandle, remoteIp }) {
      assertIpLimit('claim', remoteIp);
      const decoded = await requireVerifiedIdToken(idToken);
      if (decoded.email_verified !== true) {
        throw new HttpError(403, 'Please verify your email address before claiming a handle.');
      }

      const handleCheck = normalizeAndValidateHandle(rawHandle);
      if (!handleCheck.ok) {
        throw new HttpError(400, handleCheck.error);
      }
      const localpart = handleCheck.handle;
      const jid = `${localpart}@${xmppDomain}`;
      const nowIso = new Date(nowFn()).toISOString();
      const uidHash = sha256Hex(decoded.uid);

      // Reserve uid <-> localpart transactionally BEFORE provisioning Prosody.
      await db.runTransaction(async (tx) => {
        const erasureJob = await tx.get('erasure_jobs', uidHash);
        if (erasureJob) {
          throw new HttpError(409, 'This account is being permanently deleted.');
        }
        const existingUser = await tx.get('users', decoded.uid);
        if (existingUser) {
          if (existingUser.status === 'revoked') {
            throw new HttpError(403, 'Your chat account has been permanently revoked.');
          }
          if (existingUser.status === 'pending') {
            throw new HttpError(409, 'A handle claim is already pending for this account.');
          }
          throw new HttpError(409, `You have already claimed ${existingUser.jid}.`);
        }

        const existingHandle = await tx.get('handles', localpart);
        if (existingHandle) {
          if (existingHandle.status === 'revoked') {
            throw new HttpError(409, 'That handle is unavailable.');
          }
          throw new HttpError(409, 'That handle is already taken.');
        }

        tx.set('users', decoded.uid, {
          uid: decoded.uid,
          localpart,
          jid,
          status: 'pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        tx.set('handles', localpart, {
          localpart,
          jid,
          uid: decoded.uid,
          status: 'pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });

      const xmppPassword = passwordGenerator();

      try {
        const mayProvision = await db.runTransaction(async (tx) => {
          const erasureJob = await tx.get('erasure_jobs', uidHash);
          const pendingUser = await tx.get('users', decoded.uid);
          return (
            !erasureJob &&
            pendingUser?.status === 'pending' &&
            pendingUser.localpart === localpart
          );
        });
        if (!mayProvision) {
          throw new HttpError(409, 'This account was changed during handle claiming.');
        }
        await prosody.createUser(localpart, xmppPassword);
      } catch (err) {
        // Roll back reservation only if it is still pending and owned by this uid.
        try {
          await db.runTransaction(async (tx) => {
            const u = await tx.get('users', decoded.uid);
            if (u && u.status === 'pending' && u.localpart === localpart) {
              tx.delete('users', decoded.uid);
            }
            const h = await tx.get('handles', localpart);
            if (h && h.status === 'pending' && h.uid === decoded.uid) {
              tx.delete('handles', localpart);
            }
          });
        } catch {
          // Leave marked 'pending' rather than silently overwriting so an admin can reconcile safely.
        }

        if (err?.status === 409) {
          throw new HttpError(409, 'That handle is already taken.');
        }
        throw new HttpError(502, 'Could not provision XMPP account. Please try again.');
      }

      const activeIso = new Date(nowFn()).toISOString();
      const activated = await db.runTransaction(async (tx) => {
        const erasureJob = await tx.get('erasure_jobs', uidHash);
        const pendingUser = await tx.get('users', decoded.uid);
        const pendingHandle = await tx.get('handles', localpart);
        if (
          erasureJob ||
          pendingUser?.status !== 'pending' ||
          pendingUser.localpart !== localpart ||
          pendingHandle?.status !== 'pending' ||
          pendingHandle.uid !== decoded.uid
        ) {
          return false;
        }
        tx.update('users', decoded.uid, {
          status: 'active',
          activatedAt: activeIso,
          updatedAt: activeIso,
        });
        tx.update('handles', localpart, {
          status: 'active',
          activatedAt: activeIso,
          updatedAt: activeIso,
        });
        return true;
      });
      if (!activated) {
        await prosody.deleteUser(localpart);
        throw new HttpError(409, 'This account was changed during handle claiming.');
      }

      // Return xmppPassword once; it is never persisted in Firestore or logged.
      return { status: 201, body: { jid, xmppPassword } };
    },

    async rotatePassword({ idToken, remoteIp }) {
      assertIpLimit('rotate', remoteIp);
      const decoded = await requireVerifiedIdToken(idToken);
      if (decoded.email_verified !== true) {
        throw new HttpError(403, 'Please verify your email address before rotating your password.');
      }

      const userDoc = await db.get('users', decoded.uid);
      if (!userDoc) {
        throw new HttpError(404, 'No XMPP handle has been claimed for this account yet.');
      }
      if (userDoc.status !== 'active') {
        throw new HttpError(403, 'Only active XMPP accounts can rotate their password.');
      }

      const xmppPassword = passwordGenerator();
      try {
        await prosody.setPassword(userDoc.localpart, xmppPassword);
      } catch (err) {
        if (err?.status === 404) {
          throw new HttpError(404, 'XMPP account was not found on the chat server.');
        }
        throw new HttpError(502, 'Could not rotate XMPP password. Please try again.');
      }

      const rotatedIso = new Date(nowFn()).toISOString();
      await db.update('users', decoded.uid, {
        passwordRotatedAt: rotatedIso,
        updatedAt: rotatedIso,
      });

      return { status: 200, body: { jid: userDoc.jid, xmppPassword } };
    },

    async deleteAccount({ idToken, confirmation, confirmJid, remoteIp }) {
      assertIpLimit('erase', remoteIp);
      const decoded = await requireVerifiedIdToken(idToken);
      requireRecentAuthentication(decoded);

      if (confirmation !== 'ERASE') {
        throw new HttpError(400, 'Enter ERASE to confirm permanent account deletion.');
      }

      const nowIso = new Date(nowFn()).toISOString();
      const uidHash = sha256Hex(decoded.uid);
      const userDoc = await db.runTransaction(async (tx) => {
        const current = await tx.get('users', decoded.uid);
        const erasureJob = await tx.get('erasure_jobs', uidHash);
        if (erasureJob?.status === 'pending') {
          return current;
        }
        if (current) {
          tx.update('users', decoded.uid, {
            status: 'erasing',
            updatedAt: nowIso,
          });
        }
        tx.set('erasure_jobs', uidHash, {
          status: 'erasing',
          uid: decoded.uid,
          startedAt: nowIso,
        });
        return current ? { ...current, status: 'erasing' } : null;
      });

      if (userDoc?.localpart && confirmJid !== userDoc.jid) {
        await db.runTransaction(async (tx) => {
          const current = await tx.get('users', decoded.uid);
          if (current?.status === 'erasing') {
            tx.delete('erasure_jobs', uidHash);
            tx.update('users', decoded.uid, {
              status: userDoc.status,
              updatedAt: nowIso,
            });
          }
        });
        throw new HttpError(400, 'The chat address confirmation does not match.');
      }

      if (userDoc?.localpart) {
        await prosody.deleteUser(userDoc.localpart);
      }

      await db.runTransaction(async (tx) => {
        if (userDoc) {
          tx.delete('users', decoded.uid);
          tx.set('handles', userDoc.localpart, {
            localpart: userDoc.localpart,
            jid: userDoc.jid,
            status: 'revoked',
            revokedAt: nowIso,
            revokedReason: 'user_erased',
          });
        }
        tx.delete('rate_limits', `verify_${decoded.uid}`);
        if (decoded.email) {
          tx.delete('rate_limits', `reset_${sha256Hex(decoded.email)}`);
        }
      });

      try {
        await auth.deleteUser(decoded.uid);
      } catch {
        throw new HttpError(
          502,
          'Your chat data was removed, but identity deletion failed. Sign in again to retry.'
        );
      }
      await db.set('erasure_jobs', uidHash, {
        status: 'pending',
        requestedAt: new Date(nowFn()).toISOString(),
      });

      return {
        status: 200,
        body: {
          ok: true,
          erased: true,
          backupErasurePending: true,
        },
      };
    },

    async syncRevocations({ dryRun = false } = {}) {
      const activeUsers = await db.listActiveUsers();
      const summary = { checked: 0, active: 0, revoked: 0, errors: 0, dryRun };

      for (const userDoc of activeUsers) {
        summary.checked += 1;
        let reason = null;
        try {
          const record = await auth.getUser(userDoc.uid);
          if (record.disabled === true) {
            reason = 'firebase_disabled';
          }
        } catch (err) {
          const code = err?.code || err?.errorInfo?.code;
          if (code === 'auth/user-not-found') {
            reason = 'firebase_deleted';
          } else {
            summary.errors += 1;
            continue;
          }
        }

        if (!reason) {
          summary.active += 1;
          continue;
        }

        if (dryRun) {
          summary.revoked += 1;
          continue;
        }

        try {
          await prosody.deleteUser(userDoc.localpart);
          const revokedIso = new Date(nowFn()).toISOString();
          await db.runTransaction(async (tx) => {
            tx.update('users', userDoc.uid, {
              status: 'revoked',
              revokedAt: revokedIso,
              revokedReason: reason,
              updatedAt: revokedIso,
            });
            // Tombstone the handle permanently so deleted handles can never be reused/impersonated.
            tx.update('handles', userDoc.localpart, {
              status: 'revoked',
              revokedAt: revokedIso,
              revokedReason: reason,
              updatedAt: revokedIso,
            });
          });
          summary.revoked += 1;
        } catch {
          summary.errors += 1;
        }
      }

      return summary;
    },
  };
}
