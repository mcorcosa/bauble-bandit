import { DEFAULT_COLORS, type Board, type ResolutionEvent } from '../domain';
import { campaignAudioIds, campaignGains, campaignMusicGain, type CampaignCue } from './campaignAudio';
import type { CatIdle } from './CampaignCatGestures';
const SOUND_KEY = 'rowshift.sound.v1';
const AUDIO_IDS: readonly string[] = [...DEFAULT_COLORS, 'lock-freeze', 'level-up-penguin', 'ice-break-penguin', 'blocked-nuh-uh', 'star-collect'];
const replaceableVoices = new Set<string>([...DEFAULT_COLORS, 'glass', 'landing-bell', 'landing-key', 'landing-lantern']);
const idleSounds = { pocket: 'idle-chirp', bulb: 'idle-meow', doze: 'idle-purr' } as const;
const campaignVersions: Readonly<Partial<Record<CampaignCue, string>>> = {
  win: '300b72e7', retry: 'be767c43',
  bell: 'ef6d6200', key: 'f77758bb', lantern: 'cb30202c',
  'landing-bell': 'cdc3d15d', 'landing-key': '2d218d16', 'landing-lantern': 'd1b0b6ab',
};
export type PreferenceStorage = () => Pick<Storage, 'getItem' | 'setItem'> | undefined;
/** Approved recording derivatives; audio failure never gates gameplay. */
export class GameSound {
  enabled = true;
  private context?: AudioContext;
  private gain?: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<void>>();
  private resuming?: Promise<void>;
  private music?: { element: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode; duckFactor: number };
  private song: 6 | 7 = 6;
  private interrupted = false;
  private hostMuted = false;
  private readonly abort = new AbortController();
  private destroyed = false;
  private epoch = 0;
  private readonly voices = new Map<AudioBufferSourceNode, GainNode>();
  private readonly weights = new Map<AudioBufferSourceNode, number>();
  private readonly voiceIds = new Map<AudioBufferSourceNode, string>();
  private readonly fadingIdles = new WeakSet<AudioBufferSourceNode>();
  constructor(private readonly preferenceStorage: PreferenceStorage = () => globalThis.localStorage,
    private campaign = false) {
    this.reloadPreference();
  }
  reloadPreference(): void {
    try { this.enabled = this.preferenceStorage()?.getItem(SOUND_KEY) !== 'off'; } catch { /* Optional preference. */ }
    if (!this.enabled) this.stop();
  }
  useCampaign(): void {
    if (this.campaign) return;
    this.stopEffects();
    this.campaign = true;
    // A gesture on the loading screen may already have unlocked this context.
    if (this.context) this.unlock();
  }
  unlock(): void {
    if (this.destroyed || this.interrupted || this.hostMuted || !this.enabled || typeof AudioContext === 'undefined') return;
    try {
      if (!this.context) {
        this.context = new AudioContext(); this.gain = this.context.createGain();
        this.gain.gain.value = 0.65; this.gain.connect(this.context.destination);
        this.context.onstatechange = () => {
          if (!this.campaign) return;
          if (this.context?.state === 'running') this.playMusic();
          else this.stop();
        };
      }
      if (this.context.state !== 'running' && !this.resuming) {
        this.resuming = this.context.resume().catch(() => {}).finally(() => {
          this.resuming = undefined;
          if (this.context?.state === 'running') this.playMusic();
        });
      }
      const ids = this.campaign ? campaignAudioIds : AUDIO_IDS;
      for (const id of ids) {
        if (this.buffers.has(id) || this.loading.has(id)) continue;
        this.loading.set(id, this.loadAsset(id, this.context).finally(() => this.loading.delete(id)));
      }
      this.playMusic();
    } catch { /* Retry unavailable audio on the next gesture. */ }
  }
  private async loadAsset(id: string, ctx: AudioContext): Promise<void> {
    try {
      const asset = Object.hasOwn(campaignGains, id) ? `christmas-cat/${id}.wav?v=${campaignVersions[id as CampaignCue] ?? '4333ddbc'}`
        : id === 'lock-freeze' ? 'lock-freeze-v1/lock-freeze.m4a'
        : id === 'level-up-penguin' ? 'level-up-penguin-icy-v1/level-up-penguin-icy.m4a'
        : id === 'ice-break-penguin' ? 'ice-break-penguin-v1/ice-break-penguin.m4a'
        : id === 'blocked-nuh-uh' ? 'blocked-nuh-uh-v1/blocked-nuh-uh.m4a'
        : id.startsWith('star-') ? `star-cues-v1/${id}.m4a` : `color-pops-v3/pop-${id}.m4a`;
      const response = await fetch(`${import.meta.env.BASE_URL}assets/audio/${asset}`, { signal: this.abort.signal });
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (this.destroyed) return;
      const buffer = await ctx.decodeAudioData(bytes);
      if (this.destroyed) return;
      this.buffers.set(id, buffer);
    } catch { /* Retry missing assets on the next ordinary gesture. */ }
  }
  private playMusic(): void {
    if (!this.campaign || !this.context || !this.gain || this.destroyed || !this.enabled || this.interrupted || this.hostMuted) return;
    if (!this.music) {
      const element = new Audio();
      const source = this.context.createMediaElementSource(element), gain = this.context.createGain();
      gain.gain.value = campaignMusicGain;
      source.connect(gain); gain.connect(this.gain);
      this.music = { element, source, gain, duckFactor: 1 };
      element.onended = () => {
        if (element.ended && this.context?.state === 'running') this.playMusic();
      };
      this.balance();
    }
    const { element } = this.music;
    if (!element.src || element.ended) {
      if (element.ended) this.song = this.song === 6 ? 7 : 6;
      element.src = `${import.meta.env.BASE_URL}assets/audio/christmas-cat/stock-${this.song}.m4a?v=full-1`;
    } else if (element.error) element.load();
    // Call play in the unlocking gesture, even when Web Audio is still resuming.
    if (element.paused) void element.play().catch(() => {});
  }
  setInterrupted(interrupted: boolean): void {
    if (this.interrupted === interrupted) return;
    this.interrupted = interrupted;
    if (interrupted) this.stop();
    else if (this.campaign && this.context) this.unlock();
  }
  setHostMuted(muted: boolean): void {
    if (this.hostMuted === muted) return;
    this.hostMuted = muted;
    if (muted) this.stop();
    else if (this.context) this.unlock();
  }
  toggle(): void {
    this.enabled = !this.enabled;
    try { this.preferenceStorage()?.setItem(SOUND_KEY, this.enabled ? 'on' : 'off'); } catch { /* Optional preference. */ }
    if (!this.enabled) this.stop(); else this.unlock();
  }
  /** A delayed visual beat belongs to the same uninterrupted audio session. */
  duringCurrentPlayback(play: () => void): () => void {
    const epoch = this.epoch;
    const audible = this.enabled && !this.interrupted && !this.hostMuted;
    return () => {
      if (audible && this.epoch === epoch) play();
    };
  }
  clear(event: ResolutionEvent, current: () => boolean = () => true, includeIce = true): void {
    if (event.type !== 'clear') return;
    if (this.campaign) {
      const pitch = 2 ** (Math.max(0, Math.min(2, event.cascade - 1)) * 2 / 12);
      const ice = includeIce && event.removed.some(piece => piece.locked);
      void this.play(ice ? ['glass', 'ice'] : ['glass'], current, pitch);
      return;
    }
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
  blocked(current: () => boolean): void { void this.play([this.campaign ? 'blocked' : 'blocked-nuh-uh'], current); }
  campaignCue(cue: CampaignCue, current?: () => boolean): void { void this.play([cue], current); }
  campaignAccent(cue: 'landing-key' | 'landing-lantern', current: () => boolean): void {
    void this.play([cue], () => current() && ![...this.voiceIds.values()].includes(cue));
  }
  campaignWin(current: () => boolean): void { void this.play(['win'], current); }
  campaignIdle(take: CatIdle): () => void {
    const id = idleSounds[take];
    // A missed pose never queues up behind decoding or an audio interruption.
    if (!this.buffers.has(id) || this.loading.has(id) || this.context?.state !== 'running' || this.resuming) return () => {};
    for (const [source, name] of this.voiceIds) {
      if (name.startsWith('idle-') && !this.fadingIdles.has(source)) return () => {};
    }
    void this.play([id]);
    const voice = [...this.voiceIds].find(([source, name]) => name === id && !this.fadingIdles.has(source))?.[0];
    return () => { if (voice) this.fadeIdle(voice); };
  }
  private fadeIdle(source: AudioBufferSourceNode): void {
    const voice = this.voices.get(source);
    if (!voice || this.fadingIdles.has(source)) return;
    this.fadingIdles.add(source);
    const now = source.context.currentTime;
    voice.gain.setValueAtTime(voice.gain.value, now);
    voice.gain.linearRampToValueAtTime(0, now + .045);
    source.stop(now + .045);
  }
  starCollect(current: () => boolean): void { void this.play(['star-collect'], current); }
  private async play(colors: readonly string[], current: () => boolean = () => true, glassPitch = 1): Promise<void> {
    const epoch = this.epoch, ctx = this.context;
    if (!this.enabled || this.destroyed || this.interrupted || this.hostMuted || !ctx) return;
    if (colors.some(id => this.loading.has(id))) await Promise.all(colors.map(id => this.loading.get(id)));
    if (this.resuming) await this.resuming;
    if (!this.enabled || this.destroyed || this.interrupted || this.hostMuted || epoch !== this.epoch || !current() || ctx.state !== 'running' || !this.gain) return;
    const prepared: AudioBufferSourceNode[] = [];
    for (const color of colors) {
      if (this.campaign && !Object.hasOwn(campaignGains, color)) continue;
      const buffer = this.buffers.get(color); if (!buffer) continue;
      const star = color.startsWith('star-');
      // Cluster dense arrivals into at most two shine layers, without dropping group pops.
      if (star && [...this.voiceIds.values()].filter(id => id.startsWith('star-')).length >= 2) continue;
      if (this.voices.size >= 16) {
        // Dense pop waves may steal only ordinary pops, never collection or essential cues.
        const oldest = [...this.voices.keys()].find(source => replaceableVoices.has(this.voiceIds.get(source)!));
        if (!oldest) continue;
        if (!prepared.includes(oldest)) oldest.stop();
        this.release(oldest);
      }
      try {
        const source = ctx.createBufferSource(), voice = ctx.createGain(); source.buffer = buffer;
        if (color === 'glass') source.playbackRate.value = glassPitch;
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
    if (this.campaign) {
      let incidental = 0, landingCount = 0, specialWeight = 0;
      let resultPlaying = false;
      for (const id of this.voiceIds.values()) {
        if (id === 'win' || id === 'retry') resultPlaying = true;
        if (id.startsWith('landing-')) landingCount++;
        else if (id === 'glass') incidental++;
        else specialWeight += campaignGains[id as CampaignCue];
      }
      for (const [source, gain] of this.voices) {
        if (this.fadingIdles.has(source)) continue;
        const id = this.voiceIds.get(source)!;
        const weight = campaignGains[id as CampaignCue];
        if (id.startsWith('landing-')) gain.gain.value = weight / landingCount;
        else gain.gain.value = id === 'glass'
          ? weight * (specialWeight ? .60 : 1) / Math.max(1, incidental)
          : weight / Math.max(1, specialWeight / 1.4);
      }
      const factor = resultPlaying ? .25 : specialWeight > 0 ? .8 : 1;
      if (this.music && this.music.duckFactor !== factor) {
        const attack = factor < this.music.duckFactor;
        this.music.gain.gain.setTargetAtTime(campaignMusicGain * factor, this.context!.currentTime, attack ? .025 : .16);
        this.music.duckFactor = factor;
      }
      return;
    }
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
  stopEffects(immediate = false): void {
    this.epoch++;
    for (const [source, id] of this.voiceIds) {
      // Let the settled loss finish if Retry rebuilds the board mid-phrase.
      if (!immediate && id === 'retry') continue;
      if (!immediate && id.startsWith('idle-')) this.fadeIdle(source);
      else { source.stop(); this.release(source); }
    }
  }
  stop(): void {
    this.stopEffects(true);
    this.music?.element.pause();
  }
  destroy(): void {
    this.destroyed = true; this.abort.abort(); this.stop(); this.buffers.clear();
    if (this.music) {
      const { element, gain, source } = this.music;
      element.onended = null; element.removeAttribute('src'); element.load();
      source.disconnect(); gain.disconnect(); this.music = undefined;
    }
    if (this.context) void this.context.close().catch(() => {});
  }
}
