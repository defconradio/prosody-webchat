export function createTurnstileVerifier({
  secretKey,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8_000,
}) {
  const enabled = typeof secretKey === 'string' && secretKey.trim().length > 0;

  return {
    enabled,
    async verify(token, remoteIp) {
      if (!enabled) {
        return true;
      }
      if (typeof token !== 'string' || !token.trim() || token.length > 4096) {
        return false;
      }
      const body = new URLSearchParams();
      body.set('secret', secretKey.trim());
      body.set('response', token.trim());
      if (remoteIp) {
        body.set('remoteip', remoteIp);
      }

      try {
        const response = await fetchImpl(
          'https://challenges.cloudflare.com/turnstile/v0/siteverify',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );
        if (!response.ok) {
          return false;
        }
        const data = await response.json();
        return data?.success === true;
      } catch {
        return false;
      }
    },
  };
}
