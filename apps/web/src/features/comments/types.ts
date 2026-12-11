import type { Member } from '@stemroom/shared';

export type BandMember = Pick<Member, 'id' | 'name' | 'shortName' | 'color' | 'isActive'>;
