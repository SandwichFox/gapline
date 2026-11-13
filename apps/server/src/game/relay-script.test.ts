import { describe, expect, it } from 'vitest';
import { RELAYED_PACKETS, relayScript } from './relay-script';

describe('the relay script', () => {
  const script = relayScript({ url: 'wss://dash.example.com/ws/game', key: "k'ey\u2019x" });

  it('is made for the server and its key, quoted for PowerShell', () => {
    expect(script).toContain("$Server = 'wss://dash.example.com/ws/game'");
    expect(script).toContain("$Key = 'k''ey\u2019\u2019x'");
    expect(script).toContain(`$PacketIds = @(${RELAYED_PACKETS.join(', ')})`);
  });

  it('runs on Windows PowerShell 5.1: ASCII apart from the key, CRLF, no PowerShell 7 syntax', () => {
    const plain = relayScript({ url: 'ws://192.168.1.10:3000/ws/game', key: 'abc' });
    expect([...plain].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    expect(plain).not.toMatch(/[^\r]\n/);
    // Null-coalescing, ternaries and pipeline chains came with PowerShell 7.
    expect(plain).not.toMatch(/\?\?|\s\?\s.*\s:\s|&&|\|\|/);
  });

  it('never spells one variable two ways (PowerShell ignores the case of names)', () => {
    const spellings = new Map<string, Set<string>>();
    for (const [, name] of script.matchAll(/\$([A-Za-z_]\w*)/g)) {
      const key = name!.toLowerCase();
      spellings.set(key, (spellings.get(key) ?? new Set()).add(name!));
    }
    const twice = [...spellings.values()].filter((s) => s.size > 1).map((s) => [...s].join('/'));
    expect(twice).toEqual([]);
  });

  it('hears the game wherever it sends on this PC, and only this PC without -Lan', () => {
    expect(script).toContain('[System.Net.IPAddress]::Any, $Port');
    expect(script).toContain('if (-not $Lan -and -not $mine.Contains($from.Address.ToString()))');
  });

  it('says what arrives from the game and what to check when nothing does', () => {
    expect(script).toContain('packets/s from F1 25, {2} packets/s to Gapline');
    expect(script).toContain('UDP Broadcast Mode: Off');
    expect(script).toContain('Set UDP Format to 2025');
  });

  it('only sends the packets Gapline reads', () => {
    expect(RELAYED_PACKETS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11]);
  });
});
