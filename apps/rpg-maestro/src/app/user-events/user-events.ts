import { UserID } from '@rpg-maestro/rpg-maestro-api-contract';

/**
 * Where a request came from, as far as the edge proxy tells us. Deliberately no IP address and no
 * identity data: only what is needed to know roughly who is signing up.
 */
export interface RequestOrigin {
  /** ISO 3166-1 alpha-2 country code from the edge proxy (Cloudflare `cf-ipcountry`), null when unknown */
  country: string | null;
  userAgent: string | null;
}

export interface UserCreatedEvent {
  type: 'user.created';
  userId: UserID;
  origin: RequestOrigin;
}

/** Something that reacts to user lifecycle events. Failures are logged by the publisher, never rethrown. */
export interface UserEventsConsumer {
  readonly name: string;
  onUserCreated(event: UserCreatedEvent): Promise<void>;
}

export const USER_EVENTS_CONSUMERS = Symbol('USER_EVENTS_CONSUMERS');
export const USER_EVENTS_CONFIG = Symbol('USER_EVENTS_CONFIG');

export interface UserEventsConfig {
  /** feature gate: nothing is pushed unless this is true */
  enabled: boolean;
  /** where NotifyAdmin POSTs; empty means NotifyAdmin cannot send anything */
  notifyAdminUrl: string;
}

export function userEventsConfigFromEnv(env: NodeJS.ProcessEnv = process.env): UserEventsConfig {
  return {
    enabled: (env.FEATURE_USER_EVENTS_ENABLED ?? '').trim().toLowerCase() === 'true',
    notifyAdminUrl: (env.NOTIFY_ADMIN_WEBHOOK_URL ?? '').trim(),
  };
}

const COUNTRY_HEADER = 'cf-ipcountry';
const MAX_USER_AGENT_LENGTH = 512;

export function requestOriginFromHeaders(headers: Record<string, string | string[] | undefined>): RequestOrigin {
  const first = (value: string | string[] | undefined): string | null => {
    const raw = Array.isArray(value) ? value[0] : value;
    const trimmed = raw?.trim();
    return trimmed ? trimmed : null;
  };
  // Cloudflare sends XX for unknown and T1 for Tor: keep them, they are still informative
  const country = first(headers[COUNTRY_HEADER])?.toUpperCase() ?? null;
  const userAgent = first(headers['user-agent'])?.slice(0, MAX_USER_AGENT_LENGTH) ?? null;
  return { country, userAgent };
}
