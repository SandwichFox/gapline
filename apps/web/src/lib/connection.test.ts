import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connection } from './connection';
import { useSession } from './store';

vi.mock('./settings', () => ({ overlayKey: () => 'test-channel' }));

class FakeWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  send = vi.fn();
  constructor() {
    FakeWebSocket.instances.push(this);
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
}

const latest = () => FakeWebSocket.instances.at(-1)!;

describe('connection lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost' });
    FakeWebSocket.instances = [];
    useSession.getState().reset();
  });

  afterEach(() => {
    connection.close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('cancels a pending retry when opening a new connection immediately', () => {
    connection.open({ type: 'join-live' });
    latest().open();
    latest().close();
    connection.open({ type: 'join-game' });
    latest().open();
    vi.advanceTimersByTime(20_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(useSession.getState().connection).toBe('open');
  });

  it('ignores late open and message events after closing a connection', () => {
    connection.open({ type: 'join-live' });
    const old = latest();
    connection.close();
    old.open();
    old.onmessage?.({ data: JSON.stringify({ type: 'error', message: 'old error' }) });
    expect(useSession.getState().connection).toBe('idle');
    expect(useSession.getState().error).toBeUndefined();
    expect(old.send).not.toHaveBeenCalled();
  });

  it('ignores events from a replaced connection', () => {
    connection.open({ type: 'join-live' });
    const old = latest();
    connection.close();
    connection.open({ type: 'join-game' });
    old.open();
    old.onmessage?.({ data: JSON.stringify({ type: 'error', message: 'old error' }) });
    expect(useSession.getState().connection).toBe('connecting');
    expect(useSession.getState().error).toBeUndefined();
    expect(old.send).not.toHaveBeenCalled();
    latest().open();
    expect(JSON.parse(latest().send.mock.calls[0]![0])).toEqual({ type: 'join-game' });
  });

  it('retries a dropped connection and stops retrying after close', () => {
    connection.open({ type: 'join-live' });
    latest().open();
    latest().close();
    vi.advanceTimersByTime(500);
    expect(FakeWebSocket.instances).toHaveLength(2);
    latest().open();
    expect(JSON.parse(latest().send.mock.calls[0]![0])).toEqual({ type: 'join-live' });
    latest().close();
    connection.close();
    vi.advanceTimersByTime(20_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});
