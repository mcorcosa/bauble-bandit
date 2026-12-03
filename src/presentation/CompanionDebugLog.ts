/** Opt-in local diagnostics. This module never changes dialogue or session clocks. */
type CompanionTransition = {
  sessionMs: number;
  previous: string | null;
  text: string;
  acceptedMoves: number;
  source: string;
  moveReply: false | 'routine' | 'combo' | 'break';
  reactionMs: number;
  combo: number;
  hintAttention: boolean;
  hintVisible: boolean;
  hintMessage: string;
  promotion: boolean;
  terminal: boolean;
};
type Entry = CompanionTransition & { timestamp: string; pageId: string; sequence: number };
declare global {
  interface Window { __companionLog?: Entry[] }
}
const enabled = import.meta.env.DEV && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('companionLog') === '1';
const pageId = enabled ? new Date().toISOString() : '';
let sequence = 0;

export function logCompanionTransition(transition: CompanionTransition): void {
  if (!enabled) return;
  try {
    const entry: Entry = { timestamp: new Date().toISOString(), pageId, sequence: ++sequence, ...transition };
    const entries = window.__companionLog ??= [];
    entries.push(entry);
    if (entries.length > 1000) entries.shift();
    console.info('[companion]', entry);
    // Fire and forget; network availability cannot affect dialogue or input.
    void fetch('/__debug/companion-log', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry), keepalive: true,
    }).catch(() => undefined);
  } catch { /* Diagnostics must never interrupt gameplay. */ }
}
