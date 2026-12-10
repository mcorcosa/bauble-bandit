import { DEFAULT_COLORS, type Board, type ResolutionEvent } from '../domain';
const SOUND_KEY = 'rowshift.sound.v1';
const AUDIO_IDS: readonly string[] = [...DEFAULT_COLORS, 'lock-freeze', 'level-up-penguin', 'ice-break-penguin', 'blocked-nuh-uh', 'star-collect'];
export type PreferenceStorage = () => Pick<Storage, 'getItem' | 'setItem'> | undefined;
/** Approved recording derivatives; audio failure never gates gameplay. */
export class GameSound {
  enabled = true;
  private context?: AudioContext;
  private gain?: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private loading?: Promise<void>;
  private resuming?: Promise<void>;
  private readonly abort = new AbortController();
  private destroyed = false;
  private epoch = 0;
  private readonly voices = new Map<AudioBufferSourceNode, GainNode>();
  private readonly weights = new Map<AudioBufferSourceNode, number>();
  private readonly voiceIds = new Map<AudioBufferSourceNode, string>();
  constructor(private readonly preferenceStorage: PreferenceStorage = () => globalThis.localStorage) {
    try { this.enabled = this.preferenceStorage()?.getItem(SOUND_KEY) !== 'off'; } catch { /* Optional preference. */ }
  }
  unlock(): void {
    if (this.destroyed || !this.enabled || typeof AudioContext === 'undefined') return;
    try {
      if (!this.context) {
        this.context = new AudioContext(); this.gain = this.context.createGain();
        this.gain.gain.value = 0.65; this.gain.connect(this.context.destination);
      }
      if (this.context.state === 'suspended') this.resuming = this.context.resume().catch(() => {});
      if (!this.loading && this.buffers.size < AUDIO_IDS.length) {
        const ctx = this.context;
        this.loading = Promise.all(AUDIO_IDS.map(async color => {
          if (this.buffers.has(color)) return;
          try {
            const asset = color === 'lock-freeze' ? 'lock-freeze-v1/lock-freeze.m4a'
              : color === 'level-up-penguin' ? 'level-up-penguin-icy-v1/level-up-penguin-icy.m4a'
              : color === 'ice-break-penguin' ? 'ice-break-penguin-v1/ice-break-penguin.m4a'
              : color === 'blocked-nuh-uh' ? 'blocked-nuh-uh-v1/blocked-nuh-uh.m4a'
              : color.startsWith('star-') ? `star-cues-v1/${color}.m4a` : `color-pops-v3/pop-${color}.m4a`;
            const response = await fetch(`${import.meta.env.BASE_URL}assets/audio/${asset}`, { signal: this.abort.signal });
            if (!response.ok) return;
            const bytes = await response.arrayBuffer();
            if (this.destroyed) return;
            const buffer = await ctx.decodeAudioData(bytes);
            if (!this.destroyed) this.buffers.set(color, buffer);
          } catch { /* Retry missing assets on the next ordinary gesture. */ }
        })).then(() => {}).finally(() => { this.loading = undefined; });
      }
    } catch { /* Retry unavailable audio on the next gesture. */ }
  }
  toggle(): void {
    this.enabled = !this.enabled;
    try { this.preferenceStorage()?.setItem(SOUND_KEY, this.enabled ? 'on' : 'off'); } catch { /* Optional preference. */ }
    if (!this.enabled) this.stop(); else this.unlock();
  }
  clear(event: ResolutionEvent, current: () => boolean = () => true): void {
    if (event.type !== 'clear') return;
    const pieces = new Map(event.removed.map(piece => [piece.id, piece]));
    const colors = event.score?.groups.map(group => pieces.get(group.ids[0])?.color)
      ?? [...new Set(event.removed.map(piece => piece.color))];
    const ids = colors.filter((color): color is string => !!color);
    if (!ids.length && event.boosterBlasts?.length && event.removed[0]) ids.push(event.removed[0].color);
    if (event.removed.some(piece => piece.locked)) {
      // One combined escape cue per wave, not one per locked piece/group.
      void this.play(['ice-break-penguin', ...ids], current);
    } else void this.play(ids, current);
  }
  lock(board: Board, event: ResolutionEvent, current: () => boolean = () => true): void {
    if (event.type !== 'lock' || !event.added.some(piece => piece.locked && !board.pieces[piece.id]?.locked)) return;
    void this.play(['lock-freeze'], current);
  }
  levelUp(current: () => boolean): void { void this.play(['level-up-penguin'], current); }
  blocked(current: () => boolean): void { void this.play(['blocked-nuh-uh'], current); }
  starCollect(current: () => boolean): void { void this.play(['star-collect'], current); }
  private async play(colors: readonly string[], current: () => boolean = () => true): Promise<void> {
    const epoch = this.epoch, ctx = this.context;
    if (!this.enabled || this.destroyed || !ctx) return;
    if (this.loading) await this.loading;
    if (this.resuming) await this.resuming;
    if (!this.enabled || this.destroyed || epoch !== this.epoch || !current() || ctx.state !== 'running' || !this.gain) return;
    const prepared: AudioBufferSourceNode[] = [];
    for (const color of colors) {
      const buffer = this.buffers.get(color); if (!buffer) continue;
      const star = color.startsWith('star-');
      // Cluster dense arrivals into at most two shine layers, without dropping group pops.
      if (star && [...this.voiceIds.values()].filter(id => id.startsWith('star-')).length >= 2) continue;
      if (this.voices.size >= 16) {
        // Dense pop waves may steal only ordinary pops, never collection or essential cues.
        const oldest = [...this.voices.keys()].find(source => DEFAULT_COLORS.some(id => id === this.voiceIds.get(source)));
        if (!oldest) continue;
        if (!prepared.includes(oldest)) oldest.stop();
        this.release(oldest);
      }
      try {
        const source = ctx.createBufferSource(), voice = ctx.createGain(); source.buffer = buffer;
        source.connect(voice); voice.connect(this.gain); this.voices.set(source, voice); this.voiceIds.set(source, color); this.weights.set(source, color === 'ice-break-penguin' ? 3 : star ? .65 : 1);
        source.onended = () => this.release(source); prepared.push(source);
      } catch { /* Device audio can become unavailable independently of gameplay. */ }
    }
    // Prepare and balance the complete wave before sampling the clock once.
    // Later waves start independently and may overlap voices still playing.
    this.balance();
    const when = ctx.currentTime;
    for (const source of prepared) {
      if (!this.voices.has(source)) continue; // A larger batch may have evicted an earlier pop.
      try { source.start(when); } catch { this.release(source); }
    }
  }
  private balance(): void {
    let total = 0, collections = 0;
    for (const [source, weight] of this.weights) {
      if (this.voiceIds.get(source) === 'star-collect') collections++; else total += weight;
    }
    // Two collection layers max, each asset peak<=0.40 at the quieter fixed gain0.45.
    // Reserve their worst-case amplitude while leaving headroom for other effects.
    const remaining = 1 - collections * .18;
    for (const [source, gain] of this.voices) gain.gain.value = this.voiceIds.get(source) === 'star-collect'
      ? .45 : remaining * (this.weights.get(source) ?? 1) / Math.max(1, total);
  }
  private release(source: AudioBufferSourceNode): void {
    const voice = this.voices.get(source); if (!voice) return;
    source.disconnect(); voice.disconnect(); this.voices.delete(source); this.weights.delete(source); this.voiceIds.delete(source); this.balance();
  }
  stop(): void {
    this.epoch++;
    for (const source of [...this.voices.keys()]) { source.stop(); this.release(source); }
  }
  destroy(): void {
    this.destroyed = true; this.abort.abort(); this.stop(); this.buffers.clear();
    if (this.context) void this.context.close().catch(() => {});
  }
}
