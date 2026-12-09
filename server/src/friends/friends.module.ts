import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ArenaModule } from '../arena/arena.module';
import { ArenaService } from '../arena/arena.service';
import { levelInfo } from '../users/progression';
import { markActive } from '../users/activity';
import { blockedBetween, unreadMailCount } from '../community/social-rules';

/** Online = the app pinged within this window. */
const ONLINE_MS = 2 * 60 * 1000;
/** Lobby invites live this long (in memory; a server restart clears them). */
const INVITE_MS = 10 * 60 * 1000;
const MAX_FRIENDS = 100;

export class FriendRequestDto {
  @IsString({ message: 'Kullanıcı adı 3-20 karakter olmalı.' }) @Length(3, 24, { message: 'Kullanıcı adı 3-20 karakter olmalı.' }) username!: string;
}
export class InviteDto {
  @IsString() @Matches(/^[A-Z0-9]{4,8}$/) code!: string;
}

export interface LobbyInvite {
  fromId: number;
  fromName: string;
  fromAvatar: string;
  code: string;
  at: number;
}

/**
 * Friends: requests by username, accept / decline / remove, who is online (the app
 * pings every ~45 s) and lobby invites ("come to my room <code>").
 */
@Injectable()
export class FriendsService {
  /** userId → invites waiting for them. */
  private invites = new Map<number, LobbyInvite[]>();

  constructor(
    private prisma: PrismaService,
    private arena: ArenaService,
  ) {}

  async list(userId: number) {
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ userId }, { friendId: userId }] },
      include: {
        user: { select: { id: true, username: true, avatar: true, xp: true, lastSeenAt: true, frameItemId: true } },
        friend: { select: { id: true, username: true, avatar: true, xp: true, lastSeenAt: true, frameItemId: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    const frameIds = [...new Set(rows.flatMap((r) => [r.user.frameItemId, r.friend.frameItemId]).filter((x): x is string => !!x))];
    const frames = frameIds.length ? await this.prisma.item.findMany({ where: { id: { in: frameIds } }, select: { id: true, value: true } }) : [];
    const now = Date.now();
    const view = (u: (typeof rows)[number]['user']) => ({
      id: u.id,
      username: u.username,
      avatar: u.avatar,
      frame: frames.find((f) => f.id === u.frameItemId)?.value ?? null,
      level: levelInfo(u.xp).level,
      online: !!u.lastSeenAt && now - u.lastSeenAt.getTime() < ONLINE_MS,
      lastSeenAt: u.lastSeenAt?.getTime() ?? null,
    });
    const friends = rows
      .filter((r) => r.status === 'accepted')
      .map((r) => ({ requestId: r.id, ...view(r.userId === userId ? r.friend : r.user) }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username, 'tr'));
    const incoming = rows.filter((r) => r.status === 'pending' && r.friendId === userId).map((r) => ({ requestId: r.id, ...view(r.user) }));
    const outgoing = rows.filter((r) => r.status === 'pending' && r.userId === userId).map((r) => ({ requestId: r.id, ...view(r.friend) }));
    return { friends, incoming, outgoing, invites: this.pending(userId) };
  }

  /** Heartbeat from the open app: marks online and returns what is waiting. */
  async ping(userId: number) {
    await this.prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date() } });
    void markActive(this.prisma, userId);
    const [incoming, mail, dm] = await Promise.all([
      this.prisma.friendship.count({ where: { friendId: userId, status: 'pending' } }),
      unreadMailCount(this.prisma, userId),
      this.prisma.chatMessage.count({ where: { toId: userId, readAt: null } }),
    ]);
    return { incoming, mail, dm, invites: this.pending(userId) };
  }

  async request(userId: number, rawName: string) {
    const username = rawName.trim();
    const target = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (!target) throw new NotFoundException('Bu kullanıcı adıyla bir oyuncu yok.');
    if (target.id === userId) throw new BadRequestException('Kendini arkadaş olarak ekleyemezsin.');
    if (await blockedBetween(this.prisma, userId, target.id)) throw new BadRequestException('Bu oyuncuyla arkadaş olamazsın.');
    const count = await this.prisma.friendship.count({ where: { OR: [{ userId }, { friendId: userId }], status: 'accepted' } });
    if (count >= MAX_FRIENDS) throw new BadRequestException(`En fazla ${MAX_FRIENDS} arkadaşın olabilir.`);

    const existing = await this.prisma.friendship.findFirst({
      where: { OR: [{ userId, friendId: target.id }, { userId: target.id, friendId: userId }] },
    });
    if (existing?.status === 'accepted') throw new BadRequestException('Zaten arkadaşsınız.');
    if (existing && existing.userId === userId) throw new BadRequestException('İsteğin zaten gönderildi.');
    // They already asked you: sending one back means yes.
    if (existing) {
      await this.prisma.friendship.update({ where: { id: existing.id }, data: { status: 'accepted' } });
      return this.list(userId);
    }
    await this.prisma.friendship.create({ data: { userId, friendId: target.id } });
    return this.list(userId);
  }

  async accept(userId: number, requestId: number) {
    const r = await this.prisma.friendship.findUnique({ where: { id: requestId } });
    if (!r || r.friendId !== userId || r.status !== 'pending') throw new NotFoundException('İstek bulunamadı.');
    if (await blockedBetween(this.prisma, userId, r.userId)) throw new BadRequestException('Bu oyuncuyla arkadaş olamazsın.');
    await this.prisma.friendship.update({ where: { id: requestId }, data: { status: 'accepted' } });
    return this.list(userId);
  }

  /** Decline a request, cancel your own, or remove a friend. */
  async remove(userId: number, requestId: number) {
    const r = await this.prisma.friendship.findUnique({ where: { id: requestId } });
    if (!r || (r.userId !== userId && r.friendId !== userId)) throw new NotFoundException('Kayıt bulunamadı.');
    await this.prisma.friendship.delete({ where: { id: requestId } });
    return this.list(userId);
  }

  /** "Come to my lobby": only to accepted friends. */
  async invite(userId: number, friendId: number, code: string) {
    const ok = await this.prisma.friendship.findFirst({
      where: { status: 'accepted', OR: [{ userId, friendId }, { userId: friendId, friendId: userId }] },
    });
    if (!ok) throw new BadRequestException('Sadece arkadaşlarını davet edebilirsin.');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, avatar: true } });
    if (await blockedBetween(this.prisma, userId, friendId)) throw new BadRequestException('Sadece arkadaşlarını davet edebilirsin.');
    const list = this.pending(friendId).filter((i) => i.fromId !== userId);
    list.push({ fromId: userId, fromName: me.username, fromAvatar: me.avatar, code, at: Date.now() });
    this.invites.set(friendId, list.slice(-5));
    // An invited friend skips the room password.
    this.arena.allowInvite(code, userId, friendId);
    return { ok: true };
  }

  dismiss(userId: number, fromId: number) {
    this.invites.set(userId, this.pending(userId).filter((i) => i.fromId !== fromId));
    return { invites: this.pending(userId) };
  }

  private pending(userId: number): LobbyInvite[] {
    const now = Date.now();
    const list = (this.invites.get(userId) ?? []).filter((i) => now - i.at < INVITE_MS);
    this.invites.set(userId, list);
    return list;
  }
}

@Controller('friends')
@UseGuards(AuthGuard)
export class FriendsController {
  constructor(private friends: FriendsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.friends.list(user.id);
  }

  @Post('ping')
  ping(@CurrentUser() user: AuthUser) {
    return this.friends.ping(user.id);
  }

  @Post('request')
  request(@CurrentUser() user: AuthUser, @Body() dto: FriendRequestDto) {
    return this.friends.request(user.id, dto.username);
  }

  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.friends.accept(user.id, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.friends.remove(user.id, id);
  }

  @Post('invite/:friendId')
  invite(@CurrentUser() user: AuthUser, @Param('friendId', ParseIntPipe) friendId: number, @Body() dto: InviteDto) {
    return this.friends.invite(user.id, friendId, dto.code);
  }

  @Post('invites/:fromId/dismiss')
  dismiss(@CurrentUser() user: AuthUser, @Param('fromId', ParseIntPipe) fromId: number) {
    return this.friends.dismiss(user.id, fromId);
  }
}

@Module({ imports: [ArenaModule], controllers: [FriendsController], providers: [FriendsService] })
export class FriendsModule {}
