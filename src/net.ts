// Verbindung zum Mehrspieler-Server. Läuft das Spiel über den Server (V-Server),
// ist es dieselbe Adresse; im Entwicklungsmodus (Vite) Port 8787 auf demselben Rechner.
// Andere Adresse: ?server=ws://host:port an die Spieladresse hängen.

export interface NetState {
  x: number; y: number; z: number; h: number; vx: number; vz: number; vy: number;
  veh: string; wpn: string | null; hp: number; maxHp: number; alive: boolean; aim: number; ap?: number; boost: boolean; rep?: boolean;
  /** Trudeln/Überschlag: Rollen, Kippen, auf dem Dach (1/0), Seite */
  tb?: [number, number, number, number];
  /** Level und Zahlen dieser Sitzung für die Rangliste: Abschüsse, Türme, Kisten, Tode */
  lv?: number; st?: [number, number, number, number];
}
export interface Peer { id: number; name: string; s: NetState; }
type Handler = (m: any) => void;

export class Net {
  id = 0;
  max = 20;
  connected = false;
  full = false;
  peers = new Map<number, Peer>();
  onMessage: Handler = () => {};
  private ws: WebSocket | null = null;
  private retry = 0;
  /** eigener Spielername */
  name = '';

  constructor() {
    // Lebenszeichen, auch wenn der Tab im Hintergrund ist und nicht gezeichnet wird
    setInterval(() => this.send({ t: 'ping' }), 5000);
  }

  get url() {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    // Android-App: das Spiel liegt in der App, der Mehrspieler-Server läuft auf dem PC (Adresse im Startbildschirm änderbar)
    if (isApp()) return `ws://${appServer()}`;
    if (import.meta.env.DEV) return `ws://${location.hostname}:8787`;
    // Website: das Spiel liegt auf dem Webspace, der Mehrspieler-Server auf dem vServer (nginx-Pfad /chaotencars)
    if (/(^|\.)sonnenhainrpg\.de$/.test(location.hostname)) return 'wss://multiplayer.sonnenhainrpg.de/chaotencars';
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  }

  connect(name: string) {
    this.name = name;
    if (this.ws) { this.send({ t: 'hello', name }); return; }
    let ws: WebSocket;
    try { ws = new WebSocket(this.url); } catch { this.scheduleRetry(); return; }
    this.ws = ws;
    ws.onmessage = (e) => {
      let m: any;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'welcome') { this.id = m.id; this.max = m.max; this.connected = true; this.full = false; this.send({ t: 'hello', name: this.name }); }
      else if (m.t === 'full') { this.full = true; this.max = m.max; }
      else if (m.t === 'snap') {
        const seen = new Set<number>();
        for (const p of m.players as Peer[]) { if (p.id === this.id) continue; seen.add(p.id); this.peers.set(p.id, p); }
        for (const id of [...this.peers.keys()]) if (!seen.has(id)) this.peers.delete(id);
      } else if (m.t === 'leave') this.peers.delete(m.id);
      this.onMessage(m);
    };
    ws.onclose = () => {
      this.ws = null; this.connected = false; this.peers.clear();
      if (!this.full) this.scheduleRetry();
    };
    ws.onerror = () => ws.close();
  }

  private scheduleRetry() {
    clearTimeout(this.retry);
    this.retry = window.setTimeout(() => this.connect(this.name), 5000);
  }

  send(m: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
}

/** läuft das Spiel in der Android-App? */
export const isApp = () => navigator.userAgent.includes('ChaotenCarsApp');
/** Mehrspieler-Server der App (Host:Port) */
export function appServer() {
  return localStorage.getItem('blechbrand-server') || new URLSearchParams(location.search).get('appsrv') || '192.168.178.24:8787';
}
