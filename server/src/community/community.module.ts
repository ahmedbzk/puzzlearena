import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../admin/admin.guard';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { LIMIT } from '../common/throttle';
import { CommunityAdminController, CommunityAdminService } from './community-admin';
import { CommunityService } from './community.service';

type Json = Record<string, unknown>;

@Controller()
@UseGuards(AuthGuard)
export class CommunityController {
  constructor(private community: CommunityService) {}

  // player card
  @Get('players/:id')
  card(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.card(user.id, id);
  }

  // block
  @Get('blocks')
  blocks(@CurrentUser() user: AuthUser) {
    return this.community.blocks(user.id);
  }

  @Post('blocks/:id')
  @HttpCode(200)
  block(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.block(user.id, id);
  }

  @Delete('blocks/:id')
  unblock(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.unblock(user.id, id);
  }

  // report
  @Throttle(LIMIT.report)
  @Post('reports')
  @HttpCode(200)
  report(@CurrentUser() user: AuthUser, @Body() body: Json) {
    return this.community.report(user.id, body);
  }

  // mail
  @Get('inbox')
  inbox(@CurrentUser() user: AuthUser) {
    return this.community.inbox(user.id);
  }

  @Post('inbox/read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: AuthUser) {
    return this.community.readAllMail(user.id);
  }

  @Post('inbox/:id/read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.readMail(user.id, id);
  }

  @Throttle(LIMIT.claim)
  @Post('inbox/:id/claim')
  @HttpCode(200)
  claimMail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.claimMail(user.id, id);
  }

  @Delete('inbox/:id')
  deleteMail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.deleteMail(user.id, id);
  }

  // invite rewards
  @Get('referral')
  referral(@CurrentUser() user: AuthUser) {
    return this.community.referral(user.id);
  }

  @Throttle(LIMIT.claim)
  @Post('referral/:id/claim')
  @HttpCode(200)
  claimReferral(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.community.claimReferral(user.id, id);
  }

  // achievements
  @Get('achievements')
  achievements(@CurrentUser() user: AuthUser) {
    return this.community.achievements(user.id);
  }

  @Post('achievements/showcase')
  @HttpCode(200)
  showcase(@CurrentUser() user: AuthUser, @Body() b: { ids?: unknown }) {
    return this.community.setShowcase(user.id, b?.ids);
  }

  @Throttle(LIMIT.claim)
  @Post('achievements/:id/:tier/claim')
  @HttpCode(200)
  claimAchievement(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('tier', ParseIntPipe) tier: number) {
    return this.community.claimAchievement(user.id, id, tier);
  }
}

@Module({
  controllers: [CommunityController, CommunityAdminController],
  providers: [CommunityService, CommunityAdminService, AdminGuard],
  exports: [CommunityService],
})
export class CommunityModule {}
