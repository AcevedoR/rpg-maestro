import { forwardRef, Module } from '@nestjs/common';
import { TrackService } from './TrackService';
import { TrackCreationFromYoutubeJobsWatcherModule } from '../track-creation-from-youtube-jobs-watcher/track-creation-from-youtube-jobs-watcher.module';
import { DatabaseModule } from '../infrastructure/database.module';
import { OnboardingService } from './onboarding.service';
import { UsersService } from '../users-management/users.service';
import { TrackCollectionModule } from '../track-collection/track-collection.module';
import { SessionModule } from '../sessions/sessions.module';
import { UserEventsModule } from '../user-events/user-events.module';

@Module({
  imports: [
    forwardRef(() => TrackCreationFromYoutubeJobsWatcherModule),
    DatabaseModule,
    forwardRef(() => TrackCollectionModule),
    forwardRef(() => SessionModule),
    UserEventsModule,
  ],
  providers: [TrackService, OnboardingService, UsersService],
  exports: [TrackService, OnboardingService, UsersService],
})
export class MaestroApiModule {}
