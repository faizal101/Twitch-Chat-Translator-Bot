import http from 'http';
import https from 'https';
import fs from 'fs';
import { exchangeCode, type AccessToken } from '@twurple/auth';
import { requireEnv } from './env.js';
import { REQUIRED_TWITCH_SCOPES } from './tokenManager.js';

const TWITCH_AUTH_URL = 'https://id.twitch.tv/oauth2/authorize';
const AUTH_TIMEOUT_MS = 5 * 60 * 1000;

export function buildAuthorizeUrl(
  clientId: string,
  redirectUri: string,
  state: string,
  scopes: readonly string[] = REQUIRED_TWITCH_SCOPES
): string {
  return `${TWITCH_AUTH_URL}?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&response_type=code&scope=${encodeURIComponent(scopes.join(' '))}&state=${encodeURIComponent(state)}`;
}

export function buildRedirectUri(useHttps: boolean): string {
  const protocol = useHttps ? 'https' : 'http';
  return process.env.TWITCH_OAUTH_REDIRECT_URI || `${protocol}://localhost:3000/auth/callback`;
}

export async function getOAuthTokenViaFlow(): Promise<AccessToken> {
  const clientId = requireEnv('TWITCH_CLIENT_ID');
  const clientSecret = requireEnv('TWITCH_CLIENT_SECRET');
  const certPath = process.env.TWITCH_OAUTH_CERT_PATH;
  const keyPath = process.env.TWITCH_OAUTH_KEY_PATH;
  const useHttps = Boolean(certPath && keyPath && fs.existsSync(certPath) && fs.existsSync(keyPath));
  const redirectUri = buildRedirectUri(useHttps);
  const state = `${Math.random().toString(36).slice(2)}_${Date.now()}`;

  console.log('Open this URL in your browser (logged into the bot account) to authorize Twitch EventSub & Helix chat:');
  console.log(buildAuthorizeUrl(clientId, redirectUri, state));

  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      server.close();
      fn();
    };

    const requestHandler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (!req.url) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const forwardedProto = (req.headers['x-forwarded-proto'] as string) || (useHttps ? 'https' : 'http');
      const forwardedHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const url = new URL(req.url, `${forwardedProto}://${forwardedHost}`);

      if (url.pathname !== '/auth/callback') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const code = url.searchParams.get('code');
      const returnedState = url.searchParams.get('state');
      if (!code || returnedState !== state) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Invalid state or missing code.');
        return;
      }

      try {
        const tokenData = await exchangeCode(clientId, clientSecret, code, redirectUri);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<h1>Authorization complete</h1><p>You may close this window and return to your terminal.</p>');
        finish(() => resolve(tokenData));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Failed to exchange code for token.');
        finish(() => reject(err));
      }
    };

    const server = useHttps
      ? https.createServer(
          {
            cert: fs.readFileSync(certPath!),
            key: fs.readFileSync(keyPath!)
          },
          requestHandler
        )
      : http.createServer(requestHandler);

    server.listen(3000, '0.0.0.0', () => {
      console.log(`Waiting for Twitch auth callback at ${redirectUri} ...`);
    });

    const timeoutId = setTimeout(() => {
      finish(() => reject(new Error('OAuth authorization timed out after 5 minutes.')));
    }, AUTH_TIMEOUT_MS);
  });
}
