// Diagnostic tracing for the MUC voice-request flow.
//
// Enabled by the `muc_tools_debug` query parameter, e.g. `/?muc_tools_debug=1`.
// Every trace line is prefixed with `[muc-tools]` so it can be filtered in the
// browser console. Nothing is logged unless debugging is explicitly turned on,
// and no credential or message content is ever traced.

const PREFIX = '[muc-tools]';

export function debugEnabled() {
  try {
    const params = new URLSearchParams(window.location.search);
    const value = params.get('muc_tools_debug');
    return value !== null && value !== '0' && value !== 'false';
  } catch {
    return false;
  }
}

// `details` may be a function, in which case it is only evaluated when tracing
// is enabled. That keeps expensive or failure-prone lookups off the hot path.
function resolve(details) {
  return typeof details === 'function' ? details() : details;
}

export function trace(label, details) {
  try {
    if (!debugEnabled()) return;
    if (details === undefined) {
      console.log(`${PREFIX} ${label}`);
      return;
    }
    console.log(`${PREFIX} ${label}`, resolve(details));
  } catch {
    // Tracing must never break the application.
  }
}

export function traceWarn(label, details) {
  try {
    if (!debugEnabled()) return;
    if (details === undefined) {
      console.warn(`${PREFIX} ${label}`);
      return;
    }
    console.warn(`${PREFIX} ${label}`, resolve(details));
  } catch {
    // Tracing must never break the application.
  }
}
