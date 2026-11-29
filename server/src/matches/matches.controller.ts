import { Body, Controller, DefaultValuePipe, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { SubmitMatchDto } from './matches.dto';
import { MatchesService } from './matches.service';

@Controller('matches')
@UseGuards(AuthGuard)
export class MatchesController {
  constructor(private matches: MatchesService) {}

  @Post()
  submit(@CurrentUser() user: AuthUser, @Body() dto: SubmitMatchDto) {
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

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.matches.detail(id, user.id);
  }
}
