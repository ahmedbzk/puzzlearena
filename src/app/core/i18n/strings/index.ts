import { Bundle } from './bundle';
import { ACCOUNT } from './account';
import { ARENA } from './arena';
import { CORE } from './core';
import { ERRORS } from './errors';
import { GUIDE } from './guide';
import { HUB } from './hub';
import { MARKET } from './market';
import { MATCH } from './match';
import { PLAY } from './play';
import { REPLAY } from './replay';
import { SHARED } from './shared';
import { SOCIAL } from './social';
import { LIVE } from './live';
import { COMMUNITY } from './community';
import { AUTH } from './auth';
import { PROGRESS } from './progress';

export type { Bundle } from './bundle';

export const BUNDLES: Bundle[] = [CORE, ACCOUNT, ARENA, GUIDE, HUB, MATCH, PLAY, REPLAY, SHARED, MARKET, SOCIAL, ERRORS, LIVE, COMMUNITY, AUTH, PROGRESS];
