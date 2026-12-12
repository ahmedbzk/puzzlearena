import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { closedReason } from '../live/live-config';
import { Body, Controller, ForbiddenException, DefaultValuePipe, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { FlipCardDto, PreviewDto, SaveReplayDto, StartMatchDto, SubmitMatchDto } from './matches.dto';
import { MatchesService } from './matches.service';

@Controller('matches')
@UseGuards(AuthGuard)
export class MatchesController {
  constructor(private matches: MatchesService) {}

  /** A bot match starts: energy is spent now (leaving early still costs it). */
  @Throttle(LIMIT.spend)
  @Post('start')
  start(@CurrentUser() user: AuthUser, @Body() dto: StartMatchDto) {
    const why = closedReason(dto.gameType, 'bots');
    if (why) throw new ForbiddenException(why);
    return this.matches.start(user.id, dto.gameType, dto.mode, dto.bots);
  }

  /** Memory: a card turned up; its face comes from the server only now. */
  @Throttle(LIMIT.flip)
  @Post('flip')
  flip(@CurrentUser() user: AuthUser, @Body() dto: FlipCardDto) {
    return this.matches.flip(user.id, dto.ticketId, dto.card, dto.t);
  }

  /** Memory: every face, once, before the first flip (the 2 s look before the countdown). */
  @Throttle(LIMIT.spend)
  @Post('preview')
  preview(@CurrentUser() user: AuthUser, @Body() dto: PreviewDto) {
    return this.matches.preview(user.id, dto.ticketId);
  }

  @Throttle(LIMIT.spend)
  @Post()
  submit(@CurrentUser() user: AuthUser, @Body() dto: SubmitMatchDto) {
    const why = closedReason(dto.gameType, 'bots');
    if (why) throw new ForbiddenException(why);
    return this.matches.submit(user.id, dto);
  }

  @Get('mine')
  history(
    @CurrentUser() user: AuthUser,
    @Query('limit', new DefaultValuePipe(15), ParseIntPipe) limit: number,
    @Query('game') game?: string,
  ) {
    return this.matches.history(user.id, limit, game || undefined);
  }

  @Get('stats')
  stats(@CurrentUser() user: AuthUser, @Query('game') game?: string) {
    return this.matches.stats(user.id, game || undefined);
  }

  @Post(':id/replay')
  saveReplay(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveReplayDto) {
    return this.matches.saveReplay(user.id, id, dto.durationMs, dto.data);
  }

  @Get(':id/replay/:userId')
  replay(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) ownerId: number,
  ) {
    return this.matches.replay(user.id, id, ownerId);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.matches.detail(id, user.id);
  }
}
