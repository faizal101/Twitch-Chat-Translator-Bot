import {
  RefreshingAuthProvider,
  StaticAuthProvider,
  getTokenInfo,
  type AuthProvider
} from '@twurple/auth';
import { getOAuthTokenViaFlow } from '../authFlow.js';
import { requireEnv } from '../env.js';
import {
  REQUIRED_TWITCH_SCOPES,
  hasRequiredScopes,
  loadStoredToken,
  saveToken,
  toBearerAccessToken
} from '../tokenManager.js';

export interface InitializedTwitchAuth {
  authProvider: AuthProvider;
  tokenUserId: string;
  clientId: string;
}

export async function initializeTwitchAuth(): Promise<InitializedTwitchAuth> {
  const clientId = requireEnv('TWITCH_CLIENT_ID');
  const useOAuthFlow = ['1', 'true', 'yes'].includes((process.env.TWITCH_OAUTH_FLOW || '').toLowerCase());

  if (useOAuthFlow) {
    const clientSecret = requireEnv('TWITCH_CLIENT_SECRET');
    const authProvider = new RefreshingAuthProvider({
      clientId,
      clientSecret
    });

    authProvider.onRefresh((_userId, newTokenData) => {
      saveToken(newTokenData);
      console.log('Twitch OAuth token auto-refreshed successfully.');
    });

    authProvider.onRefreshFailure((userId, error) => {
      console.error(
        `Twitch OAuth token refresh failed for user ${userId}. If the refresh token was revoked, re-authorize the bot:`,
        error
      );
    });

    const storedToken = loadStoredToken();
    if (storedToken) {
      if (storedToken.scope.length > 0 && !hasRequiredScopes(storedToken.scope)) {
        console.warn(
          `Stored OAuth token scopes [${storedToken.scope.join(', ')}] do not include required scopes [${REQUIRED_TWITCH_SCOPES.join(', ')}]. Requesting new authorization...`
        );
      } else if (!storedToken.refreshToken) {
        console.warn('Stored OAuth token has no refresh token. Requesting new authorization...');
      } else {
        try {
          const userId = await authProvider.addUserForToken(storedToken, ['chat']);
          const activeScopes = authProvider.getCurrentScopesForUser(userId);
          if (!hasRequiredScopes(activeScopes)) {
            authProvider.removeUser(userId);
            console.warn(
              `Stored OAuth token only grants [${activeScopes.join(', ')}], missing required scopes [${REQUIRED_TWITCH_SCOPES.join(', ')}]. Requesting new authorization...`
            );
          } else {
            const validated = await authProvider.getAccessTokenForUser(userId);
            if (validated) {
              saveToken(validated);
            }
            console.log('Using stored OAuth token with automatic refresh enabled.');
            return { authProvider, tokenUserId: userId, clientId };
          }
        } catch (err) {
          console.warn('Failed to validate or refresh stored OAuth token, requesting new authorization...', err);
        }
      }
    }

    const freshToken = await getOAuthTokenViaFlow();
    saveToken(freshToken);
    const userId = await authProvider.addUserForToken(freshToken, ['chat']);
    const activeScopes = authProvider.getCurrentScopesForUser(userId);
    if (!hasRequiredScopes(activeScopes)) {
      throw new Error(
        `Authorized token is missing required scopes [${REQUIRED_TWITCH_SCOPES.join(', ')}] (got [${activeScopes.join(', ')}]).`
      );
    }
    return { authProvider, tokenUserId: userId, clientId };
  }

  const envOAuth = process.env.TWITCH_OAUTH;
  if (!envOAuth) {
    throw new Error(
      'Twitch auth is required. Set TWITCH_OAUTH_FLOW=true (with TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET) or set TWITCH_OAUTH and TWITCH_CLIENT_ID.'
    );
  }

  const rawToken = toBearerAccessToken(envOAuth);
  const tokenInfo = await getTokenInfo(rawToken, clientId);
  if (!tokenInfo.userId) {
    throw new Error('TWITCH_OAUTH must be a User Access Token representing the bot account, not an App Access Token.');
  }
  if (!hasRequiredScopes(tokenInfo.scopes)) {
    throw new Error(
      `TWITCH_OAUTH is missing required scopes [${REQUIRED_TWITCH_SCOPES.join(', ')}] (token has [${tokenInfo.scopes.join(', ')}]). Re-generate a user token with those scopes or enable TWITCH_OAUTH_FLOW=true.`
    );
  }

  console.warn(
    'Using static TWITCH_OAUTH token. Static user tokens cannot auto-refresh when they expire; enable TWITCH_OAUTH_FLOW=true for unattended long-running deployments.'
  );

  const authProvider = new StaticAuthProvider(clientId, rawToken, tokenInfo.scopes);
  return { authProvider, tokenUserId: tokenInfo.userId, clientId };
}
