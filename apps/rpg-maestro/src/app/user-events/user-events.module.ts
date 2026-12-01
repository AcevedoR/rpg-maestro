import { Module } from '@nestjs/common';
import { USER_EVENTS_CONFIG, USER_EVENTS_CONSUMERS, UserEventsConsumer, userEventsConfigFromEnv } from './user-events';
import { UserEventsPublisher } from './user-events.publisher';
import { NotifyAdminConsumer } from './notify-admin.consumer';

@Module({
  providers: [
    { provide: USER_EVENTS_CONFIG, useFactory: userEventsConfigFromEnv },
    NotifyAdminConsumer,
    {
      provide: USER_EVENTS_CONSUMERS,
      useFactory: (notifyAdmin: NotifyAdminConsumer): UserEventsConsumer[] => [notifyAdmin],
      inject: [NotifyAdminConsumer],
    },
    UserEventsPublisher,
  ],
  exports: [UserEventsPublisher],
})
export class UserEventsModule {}
