import { describe, expect, it } from 'vitest';
import { parseJsonStream, streamBase } from './f1-archive';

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
