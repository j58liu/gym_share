const PRIVATE = /^(localhost|[\w-]+\.local|(10|127)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/;

// Friends paste one link; it holds both the server address and the invite code.
// Returns { server, code }, or null when it is not a usable address.
export function parseInvite(text) {
  const link = text.trim();
  if (!link || /\s/.test(link)) return null;
  const local = PRIVATE.test(link.split(/[:/?]/)[0]);
  let url;
  try { url = new URL(/^https?:\/\//i.test(link) ? link : `${local ? 'http' : 'https'}://${link}`); } catch { return null; }
  // Passwords travel over this connection, so plain http is only for a server on your own network.
  if (url.protocol === 'http:' && !PRIVATE.test(url.hostname)) return null;
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
  return { server: `${url.protocol}//${url.host}`, code: url.searchParams.get('code') || '' };
}
