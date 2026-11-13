import { describe, expect, it } from 'vitest';
import { QUIET_MS, isLocalHost, udpPort, type GameStatus } from './game';

const listening: GameStatus = { enabled: true, port: 20777, listening: true, relays: 0, listeningSince: 1 };

describe('isLocalHost', () => {
  it('counts this machine, the local network and VPN addresses as local', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      '192.168.1.20',
      '10.0.0.5',
      '172.20.0.2',
      '100.101.102.103',
      'nas',
      'gapline.local',
      'server.lan',
      'nas.fritz.box',
      'pc.tail1234.ts.net',
      '[::1]',
      'fd12::1',
    ])
      expect(isLocalHost(host), host).toBe(true);
  });

  it('counts public names and addresses as remote', () => {
    for (const host of ['gapline.example.com', '203.0.113.8', '172.32.0.1', '100.128.0.1', '2001:db8::1'])
      expect(isLocalHost(host), host).toBe(false);
  });
});

describe('udpPort', () => {
  it('is off without game telemetry', () => {
    expect(udpPort(undefined, 'localhost', 0)).toBe('off');
    expect(udpPort({ enabled: false, port: 20777 }, 'localhost', 0)).toBe('off');
  });

  it('says when the UDP port is switched off and only relays send', () => {
    expect(udpPort({ ...listening, udp: false, listening: false }, 'localhost', 0)).toBe('disabled');
  });

  it('is closed when the server could not open the port', () => {
    expect(
      udpPort({ ...listening, listening: false, error: 'Error: bind EADDRINUSE' }, 'localhost', 0),
    ).toBe('closed');
  });

  it('is open once packets came in over UDP, wherever the page is', () => {
    expect(udpPort({ ...listening, lastUdpAt: 5 }, 'gapline.example.com', QUIET_MS * 10)).toBe('open');
  });

  it('says when a relay sends instead', () => {
    expect(udpPort({ ...listening, relays: 1 }, 'gapline.example.com', 0)).toBe('relay');
  });

  it('expects the port to be out of reach for a page from the internet', () => {
    expect(udpPort(listening, 'gapline.example.com', 0)).toBe('remote');
  });

  it('waits a while on the local network before calling the port quiet', () => {
    expect(udpPort(listening, '192.168.1.20', QUIET_MS - 1)).toBe('waiting');
    expect(udpPort(listening, '192.168.1.20', QUIET_MS)).toBe('quiet');
  });
});
