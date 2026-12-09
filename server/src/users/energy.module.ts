import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from './coin-ledger';
import { ENERGY_OFFERS, EnergyOfferId, addEnergy, energyOffers, energyView, settleEnergy } from './energy';
import { LIVE } from '../live/live-config';
import { lockUser } from './lock';
import { ServiceUnavailableException } from '@nestjs/common';
import { applyGems } from './gem-ledger';
import { UsersService } from './users.service';

export class BuyEnergyDto {
  @IsIn(Object.keys(ENERGY_OFFERS)) offer!: EnergyOfferId;
}

/** Energy (oyun hakkı): current state and buying more with gold or gems. */
@Injectable()
export class EnergyService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  async get(userId: number) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { energy: true, energyAt: true, energyDay: true } });
    return energyView({ energy: u.energy, at: u.energyAt, day: u.energyDay }, new Date());
  }

  async buy(userId: number, offerId: EnergyOfferId) {
    if (!LIVE.flags.market) throw new ServiceUnavailableException('Market şu an kapalı.');
    const offer = energyOffers()[offerId];
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { energy: true, energyAt: true, energyDay: true } });
      const current = settleEnergy({ energy: u.energy, at: u.energyAt, day: u.energyDay }, now);
      // Energy never goes above the max: nothing to buy while it is full.
      if (current.energy >= LIVE.economy.energyMax) throw new BadRequestException('Enerjin zaten dolu.');
      // The ledgers refuse to go below zero, so this fails cleanly without enough gold/gems.
      const note = `+${offer.energy} enerji`;
      if (offer.coins) await applyCoins(tx, userId, -offer.coins, 'energy_purchase', offerId, note);
      if (offer.gems) await applyGems(tx, userId, -offer.gems, 'energy_purchase', offerId, note);
      const next = addEnergy(current, offer.energy, now);
      await tx.user.update({ where: { id: userId }, data: { energy: next.energy, energyAt: next.at, energyDay: next.day } });
    });
    return this.users.publicProfile(userId);
  }
}

@Controller('energy')
@UseGuards(AuthGuard)
export class EnergyController {
  constructor(private energy: EnergyService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.energy.get(user.id);
  }

  @Throttle(LIMIT.spend)
  @Post('buy')
  buy(@CurrentUser() user: AuthUser, @Body() dto: BuyEnergyDto) {
    return this.energy.buy(user.id, dto.offer);
  }
}

@Module({ controllers: [EnergyController], providers: [EnergyService] })
export class EnergyModule {}
