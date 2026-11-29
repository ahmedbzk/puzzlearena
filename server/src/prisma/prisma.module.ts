import { Global, Module } from '@nestjs/common';
import { DatabaseSetupService } from './database-setup.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({ providers: [PrismaService, DatabaseSetupService], exports: [PrismaService] })
export class PrismaModule {}
