import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { TrackService } from './maestro-api/TrackService';
import { OnboardingService } from './maestro-api/onboarding.service';
import { requestOriginFromHeaders } from './user-events/user-events';
import { ManageCurrentlyPlayingTracks } from './maestro-api/ManageCurrentlyPlayingTracks';
import {
  ChangeSessionPlayingTracksRequest,
  ClientConfig,
  CreateSession,
  InterpretTranscriptTagsRequest,
  InterpretTranscriptTagsResponse,
  parseAndValidateDto,
  SessionPlayingTracks,
  Track,
  TrackCreation,
  TrackCreationFromYoutubeDto,
  TracksFromDirectoryCreation,
  TrackUpdate,
  UploadAndCreateTracksFromYoutubeRequest,
  User,
} from '@rpg-maestro/rpg-maestro-api-contract';
import { ApiCookieAuth } from '@nestjs/swagger';
import { DatabaseWrapperConfiguration } from './DatabaseWrapperConfiguration';
import { UsersService } from './users-management/users.service';
import { AuthenticatedUser, JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';
import { Role } from './auth/role.enum';
import { SessionsService } from './sessions/sessions.service';
import { TrackCollectionService } from './track-collection/track-collection.service';
import { ServerClock } from './infrastructure/clock/server-clock';
import { VoiceTagInterpretationService } from './maestro-api/voice-tag-interpretation/voice-tag-interpretation.service';

@ApiCookieAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AuthenticatedMaestroController {
  private readonly manageCurrentlyPlayingTracks: ManageCurrentlyPlayingTracks;

  constructor(
    @Inject(DatabaseWrapperConfiguration) databaseWrapper: DatabaseWrapperConfiguration,
    @Inject(SessionsService) sessionsService: SessionsService,
    @Inject(TrackService) private trackService: TrackService,
    @Inject(OnboardingService) private onboardingService: OnboardingService,
    @Inject(UsersService) private userService: UsersService,
    @Inject(TrackCollectionService) private trackCollectionService: TrackCollectionService,
    @Inject(VoiceTagInterpretationService) private voiceTagInterpretationService: VoiceTagInterpretationService,
    @Inject(ServerClock) serverClock: ServerClock
  ) {
    this.manageCurrentlyPlayingTracks = new ManageCurrentlyPlayingTracks(
      databaseWrapper.getTracksDB(),
      sessionsService,
      serverClock
    );
  }

  @Get('/maestro')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async getMaestroInfos(@Request() req: { user: AuthenticatedUser }): Promise<User> {
    const user = await this.userService.get(req.user.id);
    if (!user) {
      throw new HttpException(`Current user ${req.user.id} not found in db`, HttpStatus.CONFLICT);
    }
    return user;
  }

  @Post('/maestro/sessions/:sessionId/tracks/from-directory')
  @Roles([Role.MAESTRO])
  async createAllTracksFromDirectory(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Body() tracksFromDirectoryCreation: TracksFromDirectoryCreation
  ): Promise<void> {
    await this.checkAccessOnSession(req.user, sessionId);
    Logger.log(`importing tracks for session ${sessionId} from: ${tracksFromDirectoryCreation}`);
    return this.trackService.createAllTracksFromDirectory(sessionId, tracksFromDirectoryCreation);
  }

  @Post('/maestro/sessions/:sessionId/tracks/from-youtube')
  @Roles([Role.MAESTRO])
  @HttpCode(HttpStatus.ACCEPTED)
  async uploadAndCreateTracksFromYoutube(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Body() uploadAndCreateTracksFromYoutubeRequest: UploadAndCreateTracksFromYoutubeRequest
  ): Promise<void> {
    await this.checkAccessOnSession(req.user, sessionId);
    return this.trackService.uploadAndCreateTrackFromYoutube(sessionId, uploadAndCreateTracksFromYoutubeRequest);
  }

  @Get('/maestro/sessions/:sessionId/tracks/from-youtube')
  @Roles([Role.MAESTRO])
  async getYoutubeTrackCreations(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string
  ): Promise<TrackCreationFromYoutubeDto[]> {
    await this.checkAccessOnSession(req.user, sessionId);
    return this.trackService.getTrackFromYoutubeCreations(sessionId);
  }

  @Post('/maestro/sessions/:sessionId/tracks')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async postTrack(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Body() trackCreation: TrackCreation
  ): Promise<Track> {
    await this.checkAccessOnSession(req.user, sessionId);
    return this.trackService.createTrack(sessionId, trackCreation);
  }

  @Put('/maestro/sessions/:sessionId/tracks/:trackId')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async updateTrack(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Param('trackId') id: string,
    @Body() trackUpdate: TrackUpdate
  ): Promise<Track> {
    await this.checkAccessOnSession(req.user, sessionId);
    return this.trackService.updateTrack(id, trackUpdate);
  }

  @Get('/maestro/sessions/:sessionId/tracks')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async getAllTracks(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string
  ): Promise<Track[]> {
    await this.checkAccessOnSession(req.user, sessionId);
    return this.trackService.getAll(sessionId);
  }

  @Get('/maestro/sessions/:sessionId/soundboard-tracks')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async getSoundboardTracks(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string
  ): Promise<Track[]> {
    await this.checkAccessOnSession(req.user, sessionId);
    const all = await this.trackService.getAll(sessionId);
    return all.filter((t) => t.tags.includes('soundboard'));
  }

  @Put('/maestro/sessions/:sessionId/playing-tracks')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async changeCurrentTrack(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Body() changeSessionPlayingTracks: ChangeSessionPlayingTracksRequest
  ): Promise<SessionPlayingTracks> {
    await this.checkAccessOnSession(req.user, sessionId);
    return await this.manageCurrentlyPlayingTracks.changeSessionPlayingTracks(sessionId, changeSessionPlayingTracks);
  }

  @Post('/maestro/sessions/:sessionId/tracks/from-collection/:collectionId')
  @Roles([Role.MAESTRO])
  async importTracksFromCollection(
    @Request() req: { user: AuthenticatedUser },
    @Param('sessionId') sessionId: string,
    @Param('collectionId') collectionId: string
  ): Promise<Track[]> {
    await this.checkAccessOnSession(req.user, sessionId);
    const collection = await this.trackCollectionService.get(collectionId);
    return this.trackService.importTracksFromTrackCollection(sessionId, collection);
  }

  @Post('/maestro/sessions')
  @Roles([Role.MAESTRO])
  async createNewSession(
    @Request() req: { user: AuthenticatedUser },
    @Body() createSession: CreateSession
  ): Promise<SessionPlayingTracks> {
    return await this.onboardingService.createSession(createSession, req.user.id);
  }

  @Post('/maestro/onboard')
  async createSession(
    @Request() req: { user: AuthenticatedUser; headers: Record<string, string | string[] | undefined> }
  ): Promise<SessionPlayingTracks> {
    return await this.onboardingService.createNewUserWithSession(
      req.user.id,
      undefined,
      requestOriginFromHeaders(req.headers)
    );
  }

  /**
   * Turns a spoken transcript into the tags to play. The AI call lives here rather than in the
   * browser so the provider credentials never leave the server.
   */
  @Post('/maestro/voice/interpret-tags')
  @HttpCode(HttpStatus.OK)
  @Roles([Role.MAESTRO, Role.MINSTREL])
  async interpretVoiceTags(
    @Body() request: InterpretTranscriptTagsRequest
  ): Promise<InterpretTranscriptTagsResponse> {
    const validated = await parseAndValidateDto(InterpretTranscriptTagsRequest, request).catch((errors) => {
      throw new BadRequestException(`invalid interpret-tags request: ${JSON.stringify(errors)}`);
    });
    return this.voiceTagInterpretationService.interpret(validated);
  }

  /**
   * What this server is configured to do, for UI that needs to say so rather than guess.
   * Authenticated: which AI provider a deployment runs, and whether it holds credentials
   * for it, is operational detail and not something to hand to anonymous callers.
   */
  @Get('/config')
  @Roles([Role.MAESTRO, Role.MINSTREL])
  getConfig(): ClientConfig {
    return { voiceInterpretation: this.voiceTagInterpretationService.getConfig() };
  }

  async checkAccessOnSession(reqUser: AuthenticatedUser, sessionId: string) {
    const user = await this.userService.get(reqUser.id);
    if (!user.sessions || !user.sessions[sessionId]) {
      throw new ForbiddenException('Forbidden. No access to this session');
    }
  }
}
