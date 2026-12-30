import http from 'http';
import https from 'https';
import fs from 'fs';
import crypto from 'crypto';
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

function statesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
  const state = crypto.randomBytes(32).toString('hex');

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

    const respond = (res: http.ServerResponse, status: number, body: string, contentType = 'text/plain') => {
      if (res.headersSent) return;
      res.writeHead(status, { 'Content-Type': contentType });
      res.end(body);
    };

    const handleRequest = async (req: http.IncomingMessage, res: http.ServerResponse) => {
      // Only the path and query matter here; parsing against a fixed base keeps
      // client-controlled Host / X-Forwarded-* headers out of URL parsing.
      let url: URL;
      try {
        url = new URL(req.url ?? '/', 'http://localhost');
      } catch {
        respond(res, 400, 'Bad request.');
        return;
      }

      if (url.pathname !== '/auth/callback') {
        respond(res, 404, 'Not found');
        return;
      }

      const code = url.searchParams.get('code');
      const returnedState = url.searchParams.get('state');
      if (!code || !returnedState || !statesMatch(returnedState, state)) {
        respond(res, 400, 'Invalid state or missing code.');
        return;
      }

      try {
        const tokenData = await exchangeCode(clientId, clientSecret, code, redirectUri);
        respond(
          res,
          200,
          '<h1>Authorization complete</h1><p>You may close this window and return to your terminal.</p>',
          'text/html'
        );
        finish(() => resolve(tokenData));
      } catch (err) {
        respond(res, 500, 'Failed to exchange code for token.');
        finish(() => reject(err));
      }
    };

    const requestHandler = (req: http.IncomingMessage, res: http.ServerResponse) => {
      handleRequest(req, res).catch((err) => {
        console.warn('OAuth callback request failed:', err);
        respond(res, 500, 'Internal error.');
      });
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

    server.on('error', (err) => {
      finish(() => reject(new Error(`OAuth callback server failed on port 3000: ${err.message}`)));
    });

    server.listen(3000, '0.0.0.0', () => {
      console.log(`Waiting for Twitch auth callback at ${redirectUri} ...`);
    });

    const timeoutId = setTimeout(() => {
      finish(() => reject(new Error('OAuth authorization timed out after 5 minutes.')));
    }, AUTH_TIMEOUT_MS);
  });
}
