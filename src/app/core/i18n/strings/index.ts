import { Bundle } from './bundle';
import { ACCOUNT } from './account';
import { ARENA } from './arena';
import { CORE } from './core';
import { GUIDE } from './guide';
import { HUB } from './hub';
import { MATCH } from './match';
import { PLAY } from './play';
import { REPLAY } from './replay';
import { SHARED } from './shared';

export type { Bundle } from './bundle';

export const BUNDLES: Bundle[] = [CORE, ACCOUNT, ARENA, GUIDE, HUB, MATCH, PLAY, REPLAY, SHARED];
