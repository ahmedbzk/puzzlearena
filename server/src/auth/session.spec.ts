import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from './session.service';

/** Just the user rows the session service reads and writes. */
function fakePrisma(start: string | null = null) {
  const rows = new Map<number, string | null>([[1, start]]);
  return {
    rows,
    user: {
      update: async ({ where, data }: { where: { id: number }; data: { sessionId: string } }) => rows.set(where.id, data.sessionId),
      findUnique: async ({ where }: { where: { id: number } }) => (rows.has(where.id) ? { sessionId: rows.get(where.id) } : null),
    },
  };
}

describe('one signed-in device per account', () => {
  const jwt = new JwtService({ secret: 'test-secret' });

  it('a new sign-in ends the older one', async () => {
    const sessions = new SessionService(jwt, fakePrisma() as unknown as PrismaService);
    const kicked: string[] = [];
    sessions.replaced.subscribe(({ sid }) => kicked.push(sid));
    const chrome = await sessions.start(1, 'ahmet');
    assert.equal(typeof (await sessions.verify(chrome)), 'object');
    const phone = await sessions.start(1, 'ahmet');
    assert.equal(kicked.length, 2);
    assert.equal(await sessions.verify(chrome), 'replaced');
    assert.equal(((await sessions.verify(phone)) as { sub: number }).sub, 1);
  });

  it('keeps tokens from before single sessions until the next sign-in', async () => {
    const legacy = await jwt.signAsync({ sub: 1, username: 'ahmet' });
    const fresh = new SessionService(jwt, fakePrisma(null) as unknown as PrismaService);
    assert.equal(((await fresh.verify(legacy)) as { sub: number }).sub, 1);
    const signedInSince = new SessionService(jwt, fakePrisma('some-sid') as unknown as PrismaService);
    assert.equal(await signedInSince.verify(legacy), 'replaced');
  });

  it('refuses a broken token', async () => {
    const sessions = new SessionService(jwt, fakePrisma() as unknown as PrismaService);
    assert.equal(await sessions.verify('nope'), null);
  });
});
