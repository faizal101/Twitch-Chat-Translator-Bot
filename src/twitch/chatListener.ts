import type { ApiClient } from '@twurple/api';
import { EventSubWsListener } from '@twurple/eventsub-ws';
import {
  isMirroredSharedChatMessage,
  isSelfChatMessage,
  mapEventSubChatMessage,
  type ChatMessage,
  type ResolvedTwitchIdentities
} from './types.js';

const DEFAULT_WATCHDOG_TIMEOUT_MS = 3 * 60 * 1000;

export interface ChatListenerOptions {
  apiClient: ApiClient;
  identities: ResolvedTwitchIdentities;
  onMessage: (message: ChatMessage) => Promise<void> | void;
  watchdogTimeoutMs?: number;
}

export class TwitchEventSubChatListener {
  private readonly listener: EventSubWsListener;
  private readonly identities: ResolvedTwitchIdentities;
  private readonly onMessage: (message: ChatMessage) => Promise<void> | void;
  private readonly watchdogTimeoutMs: number;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private stopping = false;

  constructor(options: ChatListenerOptions) {
    this.identities = options.identities;
    this.onMessage = options.onMessage;
    const envWatchdog = Number(process.env.EVENTSUB_WATCHDOG_TIMEOUT_MS);
    this.watchdogTimeoutMs =
      options.watchdogTimeoutMs ??
      (Number.isFinite(envWatchdog) && envWatchdog > 0 ? envWatchdog : DEFAULT_WATCHDOG_TIMEOUT_MS);

    this.listener = new EventSubWsListener({
      apiClient: options.apiClient
    });

    this.registerLifecycleHandlers();
    this.registerChannelSubscriptions();
  }

  start(): void {
    this.stopping = false;
    this.armWatchdog('initial EventSub WebSocket connection');
    this.listener.start();
  }

  stop(): void {
    this.stopping = true;
    this.clearWatchdog();
    this.listener.stop();
  }

  private registerLifecycleHandlers(): void {
    this.listener.onUserSocketConnect((userId) => {
      console.log(`* Connected to Twitch EventSub WebSocket (userId=${userId})`);
      this.clearWatchdog();
    });

    this.listener.onUserSocketReady((userId, sessionId) => {
      console.log(`* EventSub WebSocket session ready (userId=${userId}, session=${sessionId})`);
      this.clearWatchdog();
    });

    this.listener.onUserSocketDisconnect((userId, error) => {
      if (this.stopping) return;
      if (error) {
        console.warn(`EventSub WebSocket disconnected for userId=${userId}:`, error);
      } else {
        console.warn(`EventSub WebSocket disconnected cleanly for userId=${userId}; awaiting reconnect...`);
      }
      this.armWatchdog('EventSub WebSocket reconnect');
    });

    this.listener.onSubscriptionCreateSuccess((subscription) => {
      console.log(`Subscribed to EventSub topic: ${subscription.id}`);
    });

    this.listener.onSubscriptionCreateFailure((subscription, error) => {
      console.error(`Failed to create EventSub subscription (${subscription.id}):`, error);
    });

    this.listener.onRevoke((subscription, status) => {
      console.error(`EventSub subscription revoked (${subscription.id}) with status '${status}'.`);
      if (!this.stopping && (status === 'authorization_revoked' || status === 'user_removed')) {
        console.error('Bot authorization was revoked on Twitch; exiting so operator/container can recover.');
        process.exit(1);
      }
    });
  }

  private registerChannelSubscriptions(): void {
    for (const broadcaster of this.identities.channelsByLogin.values()) {
      this.listener.onChannelChatMessage(broadcaster.id, this.identities.bot.id, (event) => {
        const mapped = mapEventSubChatMessage(event);
        if (isSelfChatMessage(mapped, this.identities.bot.id)) {
          return;
        }
        if (isMirroredSharedChatMessage(mapped)) {
          return;
        }
        Promise.resolve(this.onMessage(mapped)).catch((err) => {
          console.error(`Unhandled error processing message in #${mapped.channelName}:`, err);
        });
      });
    }
  }

  private armWatchdog(reason: string): void {
    if (this.stopping || this.watchdogTimer) return;
    this.watchdogTimer = setTimeout(() => {
      console.error(
        `EventSub watchdog timeout (${Math.round(this.watchdogTimeoutMs / 1000)}s) exceeded while waiting for ${reason}. Exiting for container restart.`
      );
      process.exit(1);
    }, this.watchdogTimeoutMs);
    this.watchdogTimer.unref?.();
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }
}
