import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { returnLink } from './mobile-auth.mjs';

export function mobileReturn(client, code = null) {
  const link = returnLink(client, code);
  const nonce = crypto.randomBytes(16).toString('base64');
  const title = code ? 'Return to Hisaab' : 'Sign-in wasn’t completed';
  // The intent is built only from an allowlisted app ID and a base64url code.
  // The button also works when Chrome blocks an automatic external-app launch.
  return new NextResponse(`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><style nonce="${nonce}">
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#111115;color:#ececf1;font:16px/1.5 system-ui;text-align:center}
main{padding:24px;max-width:420px}a{display:inline-block;background:#5865f2;color:white;text-decoration:none;padding:12px 24px;border-radius:12px}p{color:#9a9aa8}
</style></head><body><main><h1>${title}</h1>
<p>${code ? 'Open the app to finish signing in. This link expires in two minutes.' : 'Return to the app to try again.'}</p>
<a href="${link}">Open Hisaab</a></main>
<script nonce="${nonce}">window.location.replace(${JSON.stringify(link)});</script>
</body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    },
  });
}
