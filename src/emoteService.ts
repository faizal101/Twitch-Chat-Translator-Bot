import {
  DEFAULT_EMOTE_PROVIDER_CONFIG,
  normalizeEmoteProviderConfig,
  type EmoteProviderConfig
} from './channelConfig.js';

interface ProviderResult {
  emotes: string[];
  error?: string;
}

export interface EmoteChannelRegistration {
  channel: string;
  broadcasterId: string;
  config?: EmoteProviderConfig | null;
}

const EMPTY_EMOTES = new Set<string>();
const MIN_REFRESH_MINUTES = 5;

export class EmoteService {
  private readonly broadcasterIdByChannel = new Map<string, string>();
  private readonly emotesByChannel = new Map<string, Set<string>>();
  private readonly lastRefreshAtByChannel = new Map<string, number>();
  private readonly providerConfigByChannel = new Map<string, EmoteProviderConfig>();
  private refreshTimer: NodeJS.Timeout | null = null;

  async start(channels: EmoteChannelRegistration[]): Promise<void> {
    for (const { channel, broadcasterId, config } of channels) {
      const normalizedChannel = channel.toLowerCase();
      this.broadcasterIdByChannel.set(normalizedChannel, broadcasterId);
      this.providerConfigByChannel.set(normalizedChannel, normalizeEmoteProviderConfig(config ?? undefined));
    }

    await Promise.all(channels.map(({ channel }) => this.refreshChannel(channel.toLowerCase())));
    this.startRefreshTimer();
  }

  stop(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  getChannelEmotes(channel: string): ReadonlySet<string> {
    return this.emotesByChannel.get(channel.toLowerCase()) ?? EMPTY_EMOTES;
  }

  private startRefreshTimer(): void {
    this.stop();

    const configs = Array.from(this.providerConfigByChannel.values());
    if (configs.length === 0) return;

    const refreshMinutes = Math.max(
      MIN_REFRESH_MINUTES,
      Math.min(
        ...configs.map(
          (config) => config.refreshIntervalMinutes ?? DEFAULT_EMOTE_PROVIDER_CONFIG.refreshIntervalMinutes
        )
      )
    );

    this.refreshTimer = setInterval(() => {
      void this.refreshDueChannels();
    }, refreshMinutes * 60 * 1000);
    this.refreshTimer.unref?.();
  }

  private async refreshDueChannels(): Promise<void> {
    const now = Date.now();
    const dueChannels: string[] = [];

    for (const [channel, config] of this.providerConfigByChannel.entries()) {
      const lastRefresh = this.lastRefreshAtByChannel.get(channel) ?? 0;
      const intervalMs =
        Math.max(
          MIN_REFRESH_MINUTES,
          config.refreshIntervalMinutes ?? DEFAULT_EMOTE_PROVIDER_CONFIG.refreshIntervalMinutes
        ) *
        60 *
        1000;

      if (now - lastRefresh >= intervalMs) {
        dueChannels.push(channel);
      }
    }

    await Promise.all(dueChannels.map((channel) => this.refreshChannel(channel)));
  }

  private async refreshChannel(channel: string): Promise<void> {
    const config = this.providerConfigByChannel.get(channel) ?? DEFAULT_EMOTE_PROVIDER_CONFIG;
    const broadcasterId = this.broadcasterIdByChannel.get(channel) ?? null;
    const merged = new Set<string>();

    // Native Twitch emotes (global, subscriber, follower, cheermotes) are already identified
    // on each EventSub chat event via message fragments, so only external providers need polling.
    const providerResults = await Promise.all([
      config.sevenTv ? this.fetchSevenTvEmotes(channel, broadcasterId) : Promise.resolve<ProviderResult>({ emotes: [] }),
      config.bttv ? this.fetchBttvEmotes(channel, broadcasterId) : Promise.resolve<ProviderResult>({ emotes: [] }),
      config.ffz ? this.fetchFfzEmotes(channel) : Promise.resolve<ProviderResult>({ emotes: [] })
    ]);

    for (const result of providerResults) {
      if (result.error) {
        console.warn(`Emote provider refresh warning for ${channel}: ${result.error}`);
      }
      for (const emote of result.emotes) {
        merged.add(emote);
      }
    }

    if (merged.size > 0 || !this.emotesByChannel.has(channel)) {
      this.emotesByChannel.set(channel, merged);
    }

    this.lastRefreshAtByChannel.set(channel, Date.now());
  }

  private async fetchSevenTvEmotes(channel: string, broadcasterId: string | null): Promise<ProviderResult> {
    if (!broadcasterId) {
      return { emotes: [], error: `7TV provider unavailable for ${channel} (missing broadcaster id)` };
    }

    try {
      const response = await fetch(`https://7tv.io/v3/users/twitch/${encodeURIComponent(broadcasterId)}`);
      if (response.status === 404) {
        return { emotes: [] };
      }
      if (!response.ok) {
        const bodyText = await response.text();
        throw new Error(`${response.status} ${response.statusText} ${bodyText}`);
      }

      const data = (await response.json()) as { emote_set?: { emotes?: unknown } };
      const emotes = collectNamedItems(data?.emote_set?.emotes, 'name');
      return { emotes };
    } catch (err) {
      return { emotes: [], error: `7TV provider failed for ${channel}: ${stringifyError(err)}` };
    }
  }

  private async fetchBttvEmotes(channel: string, broadcasterId: string | null): Promise<ProviderResult> {
    if (!broadcasterId) {
      return { emotes: [], error: `BTTV provider unavailable for ${channel} (missing broadcaster id)` };
    }

    try {
      const response = await fetch(
        `https://api.betterttv.net/3/cached/users/twitch/${encodeURIComponent(broadcasterId)}`
      );
      if (response.status === 404) {
        return { emotes: [] };
      }
      if (!response.ok) {
        const bodyText = await response.text();
        throw new Error(`${response.status} ${response.statusText} ${bodyText}`);
      }

      const data = (await response.json()) as { channelEmotes?: unknown; sharedEmotes?: unknown };
      const channelEmotes = collectNamedItems(data?.channelEmotes, 'code');
      const sharedEmotes = collectNamedItems(data?.sharedEmotes, 'code');
      return { emotes: [...channelEmotes, ...sharedEmotes] };
    } catch (err) {
      return { emotes: [], error: `BTTV provider failed for ${channel}: ${stringifyError(err)}` };
    }
  }

  private async fetchFfzEmotes(channel: string): Promise<ProviderResult> {
    try {
      const response = await fetch(`https://api.frankerfacez.com/v1/room/${encodeURIComponent(channel)}`);
      if (response.status === 404) {
        return { emotes: [] };
      }
      if (!response.ok) {
        const bodyText = await response.text();
        throw new Error(`${response.status} ${response.statusText} ${bodyText}`);
      }

      const data = (await response.json()) as { sets?: Record<string, { emoticons?: unknown }> };
      const emotes: string[] = [];
      const sets = data?.sets;

      if (sets && typeof sets === 'object') {
        for (const setData of Object.values(sets) as Array<{ emoticons?: unknown }>) {
          emotes.push(...collectNamedItems(setData?.emoticons, 'name'));
        }
      }

      return { emotes };
    } catch (err) {
      return { emotes: [], error: `FFZ provider failed for ${channel}: ${stringifyError(err)}` };
    }
  }
}

function collectNamedItems(items: unknown, key: string): string[] {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const value = (item as Record<string, unknown>)[key];
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .filter((value): value is string => Boolean(value));
}

function stringifyError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
