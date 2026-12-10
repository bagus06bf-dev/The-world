// Intercept only the server's OAuth exchanges in Chromium tests. The server
// still creates and verifies state, nonce, allowlist, and session cookies.
const issuer = 'https://accounts.google.com';
const clientId = 'tw-offline-browser-fixture';
globalThis.fetch = async (url, options = {}) => {
  if (url === 'https://oauth2.googleapis.com/token' && options.method === 'POST') {
    const nonce = new URLSearchParams(options.body).get('code');
    const account = nonce?.startsWith('denied:') ? 'denied' : 'reviewer';
    const claims = { iss: issuer, aud: clientId, nonce: nonce?.replace(/^denied:/, ''), sub: account,
      email: account + '@example.test', email_verified: true, exp: Math.floor(Date.now() / 1000) + 300 };
    return Response.json({ access_token: account, id_token: 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.fixture' });
  }
  if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
    const account = options.headers?.Authorization?.split(' ').at(-1);
    if (['reviewer', 'denied'].includes(account)) return Response.json({
      sub: account, email: account + '@example.test', email_verified: true, name: 'Simulated Benchmark Reviewer'
    });
  }
  throw new Error('External fetch disabled in local benchmark browser tests');
};
