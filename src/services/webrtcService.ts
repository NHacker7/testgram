export type WsEventHandler = (event: Record<string, unknown>) => void;

export class CoupleRealtimeClient {
  private ws: WebSocket | null = null;
  private coupleId: string | null = null;
  private uid: string | null = null;
  private displayName = 'Partner';
  private inRoom = false;
  private currentMode = 'idle';
  private listeners = new Set<WsEventHandler>();
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private statusListeners = new Set<(connected: boolean) => void>();

  public connect(
    coupleId: string,
    uid: string,
    displayName: string,
    inRoom = false,
    currentMode = 'idle',
  ) {
    this.inRoom = inRoom;
    this.currentMode = currentMode;
    if (
      this.ws &&
      this.coupleId === coupleId &&
      this.uid === uid &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.coupleId = coupleId;
    this.uid = uid;
    this.displayName = displayName;
    this.intentionalClose = false;
    this.openSocket();
  }

  public setRoomStatus(inRoom: boolean, currentMode: string) {
    this.inRoom = inRoom;
    this.currentMode = currentMode;
    this.send({
      type: inRoom ? 'room:enter' : 'room:leave',
      currentMode,
    });
  }

  private openSocket() {
    if (!this.coupleId || !this.uid) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.notifyStatus(true);
      ws.send(
        JSON.stringify({
          type: 'join',
          coupleId: this.coupleId,
          uid: this.uid,
          displayName: this.displayName,
          inRoom: this.inRoom,
          currentMode: this.currentMode,
        }),
      );
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        this.listeners.forEach((cb) => cb(parsed));
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      this.notifyStatus(false);
      if (!this.intentionalClose && this.coupleId && this.uid) {
        this.reconnectTimer = window.setTimeout(() => {
          this.openSocket();
        }, 2200);
      }
    };

    ws.onerror = () => {
      this.notifyStatus(false);
    };
  }

  public send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  public subscribe(cb: WsEventHandler): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public onStatus(cb: (connected: boolean) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.ws?.readyState === WebSocket.OPEN);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private notifyStatus(connected: boolean) {
    this.statusListeners.forEach((cb) => cb(connected));
  }

  public disconnect() {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.coupleId = null;
    this.uid = null;
    this.inRoom = false;
    this.currentMode = 'idle';
    this.notifyStatus(false);
  }
}

export const realtimeClient = new CoupleRealtimeClient();

export const RTC_ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.stunprotocol.org:3478' },
    { urls: 'stun:stun.services.mozilla.com' },
  ],
};

export async function fetchIceConfiguration(): Promise<{
  config: RTCConfiguration;
  turnConfigured: boolean;
}> {
  try {
    const res = await fetch('/api/webrtc/ice-config');
    if (res.ok) {
      const json = (await res.json()) as {
        iceServers?: RTCIceServer[];
        turnConfigured?: boolean;
      };
      if (Array.isArray(json.iceServers) && json.iceServers.length > 0) {
        return {
          config: { iceServers: json.iceServers },
          turnConfigured: Boolean(json.turnConfigured),
        };
      }
    }
  } catch {
    // Fall back to public STUN servers
  }
  return { config: RTC_ICE_SERVERS, turnConfigured: false };
}
