import { Inject, Injectable, Logger } from '@nestjs/common';
import { UserID } from '@rpg-maestro/rpg-maestro-api-contract';
import {
  RequestOrigin,
  USER_EVENTS_CONFIG,
  USER_EVENTS_CONSUMERS,
  UserCreatedEvent,
  UserEventsConfig,
  UserEventsConsumer,
} from './user-events';

/**
 * Pushes user lifecycle events to every registered consumer, behind the FEATURE_USER_EVENTS_ENABLED gate.
 * Delivery is fire-and-forget: a slow or failing consumer must never slow down or break the onboarding
 * request that triggered it.
 */
@Injectable()
export class UserEventsPublisher {
  private readonly logger = new Logger(UserEventsPublisher.name);

  constructor(
    @Inject(USER_EVENTS_CONFIG) private readonly config: UserEventsConfig,
    @Inject(USER_EVENTS_CONSUMERS) private readonly consumers: UserEventsConsumer[]
  ) {}

  /** @return resolves once every consumer has finished (callers should not await it on the request path) */
  async publishUserCreated(userId: UserID, origin: RequestOrigin): Promise<void> {
    if (!this.config.enabled) {
      return;
    }
    const event: UserCreatedEvent = { type: 'user.created', userId, origin };
    await Promise.all(
      this.consumers.map(async (consumer) => {
        try {
          await consumer.onUserCreated(event);
        } catch (error) {
          this.logger.warn(`consumer ${consumer.name} failed on ${event.type} for user ${userId}: ${error}`);
        }
      })
    );
  }
}
