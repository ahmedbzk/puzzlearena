import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ArenaModule } from './arena/arena.module';
import { AuthModule } from './auth/auth.module';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { MatchesModule } from './matches/matches.module';
import { PrismaModule } from './prisma/prisma.module';
import { RewardsModule } from './rewards/rewards.module';
import { SeasonsModule } from './seasons/seasons.module';
import { SettingsModule } from './settings/settings.module';
import { ShopModule } from './shop/shop.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    UsersModule,
    AuthModule,
    MatchesModule,
    LeaderboardModule,
    ShopModule,
    RewardsModule,
    SeasonsModule,
    SettingsModule,
    ArenaModule,
  ],
})
export class AppModule {}
