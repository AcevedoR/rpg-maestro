import { Inject, Injectable, Logger } from '@nestjs/common';
import { USER_EVENTS_CONFIG, UserCreatedEvent, UserEventsConfig, UserEventsConsumer } from './user-events';

const REQUEST_TIMEOUT_MS = 5000;

/**
 * Body POSTed to NOTIFY_ADMIN_WEBHOOK_URL: coarse origin only. No name and no user id, not even hashed:
 * the internal user id is the user's email (see jwt-auth.guard).
 */
export interface NotifyAdminPayload {
  event: UserCreatedEvent['type'];
  country: string | null;
  userAgent: string | null;
}

/**
 * Tells the admin a new user signed up, by POSTing a minimal JSON payload to NOTIFY_ADMIN_WEBHOOK_URL.
 * With no URL configured it does nothing (there is no default destination).
 */
@Injectable()
export class NotifyAdminConsumer implements UserEventsConsumer {
  readonly name = 'NotifyAdmin';
  private readonly logger = new Logger(NotifyAdminConsumer.name);

  constructor(@Inject(USER_EVENTS_CONFIG) private readonly config: UserEventsConfig) {}

  async onUserCreated(event: UserCreatedEvent): Promise<void> {
    const url = this.config.notifyAdminUrl;
    if (!url) {
      this.logger.warn('NOTIFY_ADMIN_WEBHOOK_URL is not set, cannot notify admin of a new user');
      return;
    }
    const payload: NotifyAdminPayload = {
      event: event.type,
      country: event.origin.country,
      userAgent: event.origin.userAgent,
    };
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`POST notify-admin webhook answered ${response.status} ${response.statusText}`);
    }
  }
}
