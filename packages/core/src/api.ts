// Shapes of the REST API shared by server and web.

import type { CatalogEntry } from './session';

export interface CatalogMeeting {
  key: string;
  year: number;
  round?: number;
  name: string;
  officialName?: string;
  country?: string;
  countryCode?: string;
  location?: string;
  circuit?: string;
  start?: string;
  sessions: CatalogEntry[];
}

export type SourceState = 'ok' | 'locked' | 'error' | 'unavailable';

export interface CatalogResponse {
  year: number;
  meetings: CatalogMeeting[];
  sources: { openf1: SourceState; jolpica: SourceState; archive: SourceState };
}

export interface PrepareStatus {
  id: string;
  state: 'ready' | 'preparing' | 'missing' | 'error';
  step?: string;
  done?: number;
  total?: number;
  error?: string;
  code?: string;
  /** Only a partial recording is stored; a full download may be possible. */
  partial?: boolean;
}
