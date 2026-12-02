import { Global, Module } from '@nestjs/common';
import { MatchRecorder } from './match-recorder.service';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';

@Global()
@Module({
  controllers: [MatchesController],
  providers: [MatchesService, MatchRecorder],
  exports: [MatchRecorder],
})
export class MatchesModule {}
