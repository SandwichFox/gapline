import { describe, expect, it, vi } from 'vitest';
import { DiskCache } from '../cache/disk-cache';
import { silentLogger } from '../log';
import {
  archiveSessionMeta,
  F1Archive,
  parseJsonStream,
  streamBase,
  type ArchiveMeeting,
} from './f1-archive';

const AUSTIN: ArchiveMeeting = {
  Key: 1300,
  Name: 'United States Grand Prix',
  OfficialName: 'FORMULA 1 UNITED STATES GRAND PRIX 2026',
  Location: 'Austin',
  Country: { Code: 'USA', Name: 'United States' },
  Circuit: { Key: 9, ShortName: 'Austin' },
  Sessions: [
    {
      Key: 11396,
      Type: 'Race',
      Name: 'Race',
      StartDate: '2026-10-25T15:00:00',
      EndDate: '2026-10-25T17:00:00',
      GmtOffset: '-05:00:00',
      Path: '2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/',
    },
  ],
};

describe('F1 archive streams', () => {
  it('parses offsets, payloads and the BOM', () => {
    const text =
      '﻿00:00:01.250{"Utc":"2026-10-25T20:00:01.250Z","_kf":true}\r\n00:01:00.000{"Status":"4"}\n\nbad line\n01:00:00.001"base64z"';
    const lines = parseJsonStream(text);
    expect(lines.map((l) => l.offset)).toEqual([1250, 60000, 3600001]);
    expect(lines[1]!.data).toEqual({ Status: '4' });
    expect(lines[2]!.data).toBe('base64z');
    expect(streamBase(lines.slice(0, 1))).toBe(Date.UTC(2026, 9, 25, 20));
  });
});

describe('F1 archive index', () => {
  it('builds session metadata with UTC times', () => {
    expect(archiveSessionMeta(AUSTIN, AUSTIN.Sessions[0]!, 2026)).toMatchObject({
      id: '11396',
      year: 2026,
      kind: 'race',
      meetingName: 'United States Grand Prix',
      circuitKey: 9,
      start: '2026-10-25T20:00:00.000Z',
      end: '2026-10-25T22:00:00.000Z',
      path: AUSTIN.Sessions[0]!.Path,
    });
  });

  it('finds a session in the yearly indexes, newest first', async () => {
    const archive = new F1Archive(new DiskCache('/nonexistent'), () => undefined, silentLogger);
    const meetings = vi.spyOn(archive, 'meetings').mockImplementation(async (year) => {
      if (year === 2025) throw new Error('index down');
      return year === 2024 ? [AUSTIN] : [];
    });
    const found = await archive.findSession(11396, 2026);
    expect(found).toMatchObject({ id: '11396', year: 2024 });
    expect(meetings.mock.calls.map((c) => c[0])).toEqual([2026, 2025, 2024]);
    expect(await archive.findSession(1, 2019)).toBeUndefined();
    expect(meetings.mock.calls.slice(3).map((c) => c[0])).toEqual([2019, 2018]);
  });
});
