/** Compact, presentation-only companion copy. Rotation never consumes gameplay RNG. */
export const WARM_COPY = {
  idle: ['You’ve got this!', 'Take your time.', 'One more little slide?', 'I’m cheering for you!', 'Let’s find a match!'],
  match: ['Nice match!', 'Lovely slide!', 'Sweet little match!', 'That’s the spot!', 'Nicely done!'],
  strong: ['Brilliant!', 'What a match!', 'Now that’s a slide!', 'You’re on a roll!', 'Beautiful move!'],
  combo: ['Nice combo!', 'Look at them go!', 'Keep it rolling!', 'A flurry of matches!', 'What a chain!'],
  blocked: ['Ice blocks that line!', 'That line is frozen.', 'Try another line!', 'A chilly roadblock!'],
  lock: ['A frosty surprise!', 'A little ice ahead!', 'Here comes the frost!', 'A new icy puzzle!'],
  break: ['ICE BREAK!\nAmazing!', 'ICE BREAK!\nBrilliant!', 'ICE BREAK!\nNicely done!', 'ICE BREAK!\nWhat a smash!'],
  level: ['Amazing!', 'Wonderful!', 'You’re flying!', 'Shine on!'],
  max: ['What a run!', 'Incredible!', 'You’re a star!'],
  terminal: ['What a run!', 'Thanks for playing!', 'That was lovely!', 'A fine little flurry!'],
} as const;
export type WarmCopyKind = keyof typeof WARM_COPY;
export class WarmCompanionCopy {
  private readonly counters: Partial<Record<WarmCopyKind, number>> = {};
  private previous = '';
  next(kind: WarmCopyKind): string {
    const pool = WARM_COPY[kind];
    let index = this.counters[kind] ?? 0;
    if (pool[index % pool.length] === this.previous) index++;
    this.counters[kind] = index + 1;
    return this.previous = pool[index % pool.length];
  }
}
