import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/throttle';
import { ConfigModule } from '@nestjs/config';
import { ArenaModule } from './arena/arena.module';
import { AuthModule } from './auth/auth.module';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { MatchesModule } from './matches/matches.module';
import { PrismaModule } from './prisma/prisma.module';
import { RewardsModule } from './rewards/rewards.module';
import { SeasonsModule } from './seasons/seasons.module';
import { TournamentModule } from './tournament/tournament.module';
import { SettingsModule } from './settings/settings.module';
import { ShopModule } from './shop/shop.module';
import { UsersModule } from './users/users.module';
import { EnergyModule } from './users/energy.module';
import { FriendsModule } from './friends/friends.module';
import { LiveModule } from './live/live.module';
import { AdminModule } from './admin/admin.module';
import { DailyChallengeModule } from './daily-challenge/daily-challenge.module';
import { CommunityModule } from './community/community.module';
import { ClansModule } from './clans/clans.module';
import { ChatModule } from './chat/chat.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SupportModule } from './support/support.module';
import { ClientErrorsModule } from './client-errors/client-errors.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Generous global limit; tighter ones on spending routes (common/throttle.ts).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    PrismaModule,
    LiveModule,
    UsersModule,
    AuthModule,
    MatchesModule,
    LeaderboardModule,
    ShopModule,
    RewardsModule,
    SeasonsModule,
    TournamentModule,
    SettingsModule,
    ArenaModule,
    EnergyModule,
    FriendsModule,
    DailyChallengeModule,
    AdminModule,
    CommunityModule,
    ClansModule,
    ChatModule,
    NotificationsModule,
    SupportModule,
    ClientErrorsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class AppModule {}
