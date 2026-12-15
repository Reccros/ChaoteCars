// Chatfenster unten links: Nachrichten der Mitspieler und ein Log, wer auf der Karte etwas zerstört hat.
// Enter öffnet das Eingabefeld, Enter schickt ab, Esc schließt es wieder.

const MAX_LINES = 40;
/** so lange bleibt eine Zeile voll sichtbar, wenn der Chat geschlossen ist */
const SHOW_SEC = 12;

export type ChatKind = 'chat' | 'log' | 'info';

export class Chat {
  private box = document.createElement('div');
  private list = document.createElement('div');
  private input = document.createElement('input');
  /** wird beim Abschicken aufgerufen */
  onSend: (text: string) => void = () => {};

  constructor(parent: HTMLElement) {
    this.box.id = 'chat';
    this.list.className = 'lines';
    this.input.maxLength = 120;
    this.input.placeholder = 'Nachricht … (Enter senden, Esc schließen)';
    this.input.autocomplete = 'off';
    this.box.append(this.list, this.input);
    parent.insertBefore(this.box, parent.querySelector('#overlay')); // Menüs liegen darüber
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // beim Tippen nicht fahren oder schießen
      if (e.key === 'Enter') {
        const t = this.input.value.trim();
        if (t) this.onSend(t);
        this.close();
      } else if (e.key === 'Escape') this.close();
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    this.input.addEventListener('blur', () => this.close());
  }

  get isOpen() { return this.box.classList.contains('open'); }

  open() {
    this.box.classList.add('open');
    this.input.value = '';
    this.input.focus();
    this.list.scrollTop = this.list.scrollHeight;
  }

  close() {
    if (!this.isOpen) return;
    this.box.classList.remove('open');
    this.input.blur();
    this.list.scrollTop = this.list.scrollHeight;
  }

  /** Zeile anfügen. Namen und Text immer als reiner Text, nie als HTML. */
  add(kind: ChatKind, text: string, name?: string) {
    const line = document.createElement('div');
    line.className = `line ${kind}`;
    if (kind === 'log') line.append(this.span('icon', '💥 '));
    if (name) line.append(this.span('name', kind === 'chat' ? `${name}: ` : `${name} `));
    line.append(document.createTextNode(text));
    this.list.append(line);
    while (this.list.childElementCount > MAX_LINES) this.list.firstElementChild!.remove();
    this.list.scrollTop = this.list.scrollHeight;
    setTimeout(() => line.classList.add('old'), SHOW_SEC * 1000);
  }

  log(name: string, text: string) { this.add('log', text, name); }

  private span(cls: string, text: string) {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  }
}
