import { PUBLIC_TITLE } from '../branding';

import type { BrandArt } from './BrandArt';

import { WarmCompanionCopy } from './WarmCompanionCopy';

import { ScoreHud } from './ScoreHud';

import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';

import type { PlaySession, PlaybackObserver } from '../application/PlaySession';

import { type Board, type ResolutionEvent } from '../domain';

import type { PolarArt } from './PolarArt';

import type { GameSound } from './GameSound';

import { WARM_LAYOUT } from './WarmLayout';

import { LEVEL_COLORS } from './ProgressionHud';

import { LEVEL_UP_MS } from '../application/ProgressionPlayback';

import { CompanionPuppet } from './CompanionPuppet';

import { companionDance, companionJoy, COMPANION_DANCE_MS } from './CompanionMotion';

import { logCompanionTransition } from './CompanionDebugLog';



type MoveReply = false | 'routine' | 'combo' | 'break';

const companionStates = new WeakMap<PlaySession, { copy: WarmCompanionCopy; age: number; reaction: number; mood: 'cheer' | 'nod'; celebrated: number; lastNotice: string; message: string; idleAt: number; terminal: boolean; combo: number; reactionDuration: number; acceptedMoves: number; moveReply: MoveReply; resultDone: boolean; pending: { firstScore: number; combo: number; iceBreak: boolean } | null; speechUntil: number; spokenMessage: string; motionAt: number; motionPower: number; motion: 'joy' | 'nod'; motionDance: boolean }>();



export const WARM_HINT_BLUE = 0x397bd3;

const HINT_PROMPT = 'Press for a hint!';

const HINT_PROMPT_CYCLE_MS = 1200;



const IDLE_STAR_OFFSETS = [[-49,-13],[-32,-48],[36,-43],[49,13],[27,46],[-34,43]] as const;

const INK = 0x604e47, FONT = ['Rowshift Fredoka', 'Arial', 'sans-serif'];

export const WARM_CONTROLS = { menu: { x: 7, y: 14, width: 46, height: 46 }, sound: { x: 329, y: 14, width: 46, height: 46 }, hint: { x: 104, y: 123, width: 46, height: 46 } } as const;



export function warmBackground(): Graphics {

  const g = new Graphics(); g.label = 'warm-morning-background'; g.eventMode = 'none';

  const h=WARM_LAYOUT.screen.height;

  g.rect(0,0,390,h).fill(0xfff4ec);

  g.moveTo(0,h-66).bezierCurveTo(58,h-103,100,h-29,195,h-34).bezierCurveTo(269,h-39,335,h-85,390,h-56)

    .lineTo(390,h).lineTo(0,h).closePath().fill({ color: 0xf8cbb5, alpha: 0.3 });

  g.moveTo(0,h-26).bezierCurveTo(98,h-10,182,h+3,274,h-15).bezierCurveTo(321,h-30,355,h-33,390,h-25)

    .lineTo(390,h).lineTo(0,h).closePath().fill({ color: 0xf4bda3, alpha: 0.2 });

  return g;

}

/** Session-clock-driven companion/HUD. No gameplay state, separate timers or per-frame display objects. */

export class WarmMorningHud implements PlaybackObserver {

  readonly root = new Container();

  private readonly companion: Container;

  private readonly puppet?: CompanionPuppet;

  private readonly companionScaleX: number;

  private readonly companionScaleY: number;

  private readonly celebrationGlints: Graphics[]=[];

  private readonly idleGlints: Graphics[]=[];

  private readonly bubble: Text;

  private readonly balloon: Graphics;

  private bubbleStyleKey = '';

  private loggedBubbleText: string | null = null;

  private readonly totalScore: ScoreHud;

  private readonly glints = new Graphics();



  private soundIcon!: Graphics;

  private readonly soundControl = new Container();

  private readonly hintControl = new Container();
  private readonly hintAdBadge = new Container();

  private readonly hintCaption: Text;

  private readonly hintHalo = new Graphics().circle(23,23,25).fill({color:0xffd448,alpha:.22}).circle(23,23,25).stroke({color:0xffcf45,width:2});

  private readonly hintGlow = new Graphics().circle(23,21,11).fill({color:0xfff4a2,alpha:.4});

  private readonly unobserve: () => void;

  private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  private readonly state;

  constructor(private readonly session: PlaySession, art: PolarArt, private readonly sound: GameSound, menu: () => void, brand?: BrandArt) {

    this.state = companionStates.get(session) ?? { copy: new WarmCompanionCopy(), age: 0, reaction: 0, mood: 'cheer' as const, celebrated: -1, lastNotice: '', message: "Let's play!", idleAt: 20000, terminal: false, combo: 0, reactionDuration: 5000, acceptedMoves: session.state.director.acceptedMoves, moveReply: false as MoveReply, resultDone: false, pending: null as { firstScore: number; combo: number; iceBreak: boolean } | null, speechUntil: 1800, spokenMessage: "Let's play!", motionAt: -10000, motionPower: 1, motion: 'joy' as const, motionDance: false };

    companionStates.set(session, this.state);

    this.root.label = 'warm-morning-hud'; this.root.eventMode = 'passive';

    if (brand) this.root.addChild(brand.logo('horizontal',195,35,260,42));

    else { const title = this.text(PUBLIC_TITLE, 195, 20, 22); title.label = 'public-title'; title.style.letterSpacing = 0; }

    this.iconControl(new Container(), 'Menu', WARM_CONTROLS.menu, menu, icon => {

      for (const y of [15, 22, 29]) icon.moveTo(13, y).lineTo(31, y).stroke({ color: INK, width: 2.8, cap: 'round' });

    });

    this.iconControl(this.soundControl, 'Sound', WARM_CONTROLS.sound, () => { sound.toggle(); this.drawSound(); }, icon => {

      this.soundIcon = icon;

    });

    this.drawSound();

    const texture = art.manifest.assets.some(spec => spec.id === 'companion_warm') ? art.texture('companion_warm') : art.penguin('blue');

    const hasPuppet = art.manifest.assets.some(spec => spec.id === 'companion_warm');

    if (hasPuppet) {

      this.puppet = new CompanionPuppet(art, this.reduced); this.companion = this.puppet;

      this.companion.scale.set(WARM_LAYOUT.companion.size / 256);

    } else {

      const sprite = new Sprite(texture); sprite.anchor.set(.5);

      sprite.width = sprite.height = WARM_LAYOUT.companion.size; this.companion = sprite;

    }

    this.companion.label = 'companion'; this.companion.position.set(WARM_LAYOUT.companion.x, WARM_LAYOUT.companion.y); this.companion.eventMode = 'none';

    this.companionScaleX=this.companion.scale.x;this.companionScaleY=this.companion.scale.y;

    this.root.addChild(this.companion);

    for(let i=0;i<6;i++){

      const star=new Graphics().star(0,0,4,i%2?4:5.5,1.6).fill(i%2?0xffdd6c:0xffbd28).stroke({color:0xffd870,width:.65});

      star.label='companion-idle-star';star.eventMode='none';star.visible=false;this.idleGlints.push(star);this.root.addChild(star);

    }

    for(let i=0;i<10;i++){

      const glint=new Graphics().star(0,0,4,i%2?6:9,2).fill(i%2?0xfff2ad:0xffbe2e).stroke({color:0xfff9db,width:1});

      glint.label='companion-level-glint';glint.visible=false;glint.eventMode='none';this.celebrationGlints.push(glint);this.root.addChild(glint);

    }

    this.hintHalo.label = 'hint-control-halo'; this.hintHalo.eventMode = 'none';

    this.hintHalo.pivot.set(23,23); this.hintHalo.position.set(23,23);

    this.hintControl.addChild(this.hintHalo);

    this.paintHintControl();

    this.hintCaption = this.text('Hint', 127, 170, 12); this.hintCaption.label = 'hint-control-caption';

    this.hintCaption.style.fill = 0x28558c;

    const b=WARM_LAYOUT.bubble;

    const balloon = new Graphics().moveTo(b.x+36,b.y)

      .bezierCurveTo(b.x+8,b.y,b.x,b.y+10,b.x,b.y+28)

      .bezierCurveTo(b.x,b.y+43,b.x+7,b.y+51,b.x+19,b.y+54)

      .lineTo(b.x+14,b.y+64).lineTo(b.x+34,b.y+57).lineTo(b.x+110,b.y+57)

      .bezierCurveTo(b.x+134,b.y+57,b.x+145,b.y+45,b.x+145,b.y+28)

      .bezierCurveTo(b.x+145,b.y+8,b.x+132,b.y,b.x+110,b.y).closePath()

      .fill(0xfffcf7).stroke({color:0xe6d7cc,width:1.2});

    this.balloon = balloon; balloon.label = 'companion-balloon';

    balloon.eventMode = 'none'; this.root.addChild(balloon);

    this.bubble = this.text(this.state.message,164,b.y+17,16); this.bubble.label = 'companion-feedback';

    this.bubble.anchor.set(.5);this.bubble.position.set(b.x+72.5,b.y+28.5);

    this.bubble.style.wordWrap=true;this.bubble.style.wordWrapWidth=130;this.bubble.style.lineHeight=18;

    this.glints.moveTo(242,78).lineTo(245,70).stroke({color:0xffc62d,width:3,cap:'round'})

      .moveTo(249,83).lineTo(256,77).stroke({color:0xffc62d,width:4,cap:'round'})

      .moveTo(249,92).lineTo(257,93).stroke({color:0xffc62d,width:2.5,cap:'round'});

    this.glints.y=b.y-75;this.glints.eventMode='none';this.glints.visible=false;this.root.addChild(this.glints);

    this.totalScore = new ScoreHud(session, true); this.root.addChild(this.totalScore.root);

    this.unobserve = session.observePlayback(this); this.update();

  }

  private text(value: string, x: number, y: number, size: number): Text {

    const t = new Text({ text: value, style: { fontFamily: FONT, fontWeight: '500', fontSize: size, fill: INK, align: 'center' } });

    t.anchor.set(0.5, 0); t.position.set(x, y); t.eventMode = 'none'; this.root.addChild(t); return t;

  }

  private iconControl(control: Container, label: string, bounds: { x: number; y: number; width: number; height: number }, action: () => void, paint: (icon: Graphics) => void): void {

    control.position.set(bounds.x, bounds.y); control.label = `control:${label}`;

    const circle = new Graphics().circle(23,23,21).fill({color:0xfffcf6,alpha:.65}).stroke({color:0x907c70,width:1.1});

    const glyph = new Graphics(); paint(glyph); control.addChild(circle, glyph);

    control.eventMode = 'static'; control.hitArea = new Rectangle(0, 0, bounds.width, bounds.height); control.cursor = 'pointer';

    control.on('pointertap', action); control.on('pointerover', () => { circle.tint = 0xf6d8c8; });

    control.on('pointerout', () => { circle.tint = 0xffffff; }); this.root.addChild(control);

  }

  /** Approved B palette, corrected to a circle; all paint is allocated once per HUD. */

  private paintHintControl(): void {

    const face = new Graphics().circle(23,24,22).fill({color:0x866a52,alpha:.2})

      .circle(23,23,22).fill(0xfff4da).stroke({color:0xd8c5a7,width:.7})

      .circle(23,22.5,20).fill(0x285eae)

      .ellipse(23,20.5,19,18).fill(WARM_HINT_BLUE)

      .ellipse(23,17.5,17,14).fill({color:0x6fa6ee,alpha:.32})

      .arc(23,22.5,18.5,-2.8,-.4).stroke({color:0xc4e2ff,alpha:.5,width:1.2,cap:'round'});

    face.label = 'hint-control-blue-face';

    this.hintGlow.label = 'hint-bulb-glow'; this.hintGlow.eventMode = 'none';

    const bulb = new Graphics().moveTo(18.5,29).bezierCurveTo(18.5,26,14.5,25.5,14.5,20)

      .bezierCurveTo(14.5,9,31.5,9,31.5,20).bezierCurveTo(31.5,25.5,27.5,26,27.5,29)

      .closePath().fill(0xffd52b).stroke({color:0xfff5d8,width:1.6})

      .ellipse(21,17,2.5,3.5).fill({color:0xfffceb,alpha:.95})

      .roundRect(18.5,29,9,4,2).fill(0x94d8ff).stroke({color:0xfff5d8,width:1.3})

      .roundRect(19.5,33,7,3,1.5).fill(0x66b7ec).stroke({color:0xfff5d8,width:1.2});

    bulb.label = 'hint-lightbulb';

    const rays = new Graphics(); rays.label = 'hint-bulb-rays';

    for (const [x,y,dx,dy] of [[23,5.5,0,3],[10,11,2.5,2.5],[36,11,-2.5,2.5]]) {

      rays.moveTo(x,y).lineTo(x+dx,y+dy).stroke({color:0xfff5d8,width:4,cap:'round'})

        .moveTo(x,y).lineTo(x+dx,y+dy).stroke({color:0xffd52b,width:2.2,cap:'round'});

    }

    this.hintControl.addChild(face,this.hintGlow,bulb,rays);
    this.hintAdBadge.label = 'hint-ad-badge'; this.hintAdBadge.eventMode = 'none';
    this.hintAdBadge.position.set(24, 33);
    const badge = new Graphics().roundRect(0, 0, 25, 14, 4).fill(0xfff4da).stroke({ color: 0x285eae, width: 1 });
    const triangle = new Graphics().moveTo(18, 4).lineTo(22, 7).lineTo(18, 10).closePath().fill(0x285eae);
    triangle.label = 'hint-ad-play';
    const ad = new Text({ text: 'AD', style: { fontFamily: FONT, fontSize: 9, fontWeight: '600', fill: 0x285eae } });
    ad.position.set(3, 1); this.hintAdBadge.addChild(badge, triangle, ad); this.hintControl.addChild(this.hintAdBadge);

    this.hintControl.eventMode = 'static'; this.hintControl.hitArea = new Rectangle(0,0,46,46); this.hintControl.cursor = 'pointer';

    this.hintControl.on('pointertap', () => { void this.session.requestHint(); });

    this.hintControl.on('pointerover', () => { face.tint = 0xe4f2ff; });

    this.hintControl.on('pointerout', () => { face.tint = 0xffffff; });

    this.root.addChild(this.hintControl);

  }

  private drawSound(): void {

    const g = this.soundIcon; g.clear();

    g.moveTo(12, 19).lineTo(17, 19).lineTo(23, 14).lineTo(23, 30).lineTo(17, 25).lineTo(12, 25).closePath().fill(INK);

    if (this.sound.enabled) {

      g.moveTo(26.9, 17).arc(22, 22, 7, -0.8, 0.8).stroke({ color: INK, width: 2, cap: 'round' });

      g.moveTo(31, 13).arc(22, 22, 12, -0.8, 0.8).stroke({ color: INK, width: 2, cap: 'round' });

    } else g.moveTo(28, 18).lineTo(34, 26).moveTo(34, 18).lineTo(28, 26).stroke({ color: INK, width: 2, cap: 'round' });

    this.soundControl.label = `control:Sound: ${this.sound.enabled ? 'On' : 'Off'}`;

  }

  private react(message: string, mood: 'cheer' | 'nod' = 'cheer', combo = 0, moveReply: MoveReply = false, dance = false): void {

    this.state.motionAt = this.state.age; this.state.motionPower = 1 + Math.min(4, Math.max(0, combo - 1)) * .1;

    this.state.motion = mood === 'cheer' ? 'joy' : 'nod';

    this.state.motionDance = mood === 'cheer' && (dance || combo > 1);

    this.state.moveReply = moveReply;

    this.state.message = message; this.state.combo = combo;

    this.state.reactionDuration = combo > 1 ? 5000 + Math.min(combo - 2, 4) * 400 : 5000;

    this.state.idleAt = this.state.age + 20000;

    this.state.reaction = this.state.reactionDuration; this.state.mood = mood;

    this.paintBubble();

  }

  /** Retire only move-local cheers; critical/achievement dialogue keeps its own hold. */

  private retireMoveReply(): void {

    if (!this.state.moveReply) return;

    this.state.message = '';

    this.state.moveReply = false;

    this.state.combo = 0;

    this.state.reaction = 0;

    this.glints.visible = false;

    this.paintCompanionPose();

  }

  private syncAcceptedMove(): void {

    const acceptedMoves = this.session.state.director.acceptedMoves;

    if (acceptedMoves === this.state.acceptedMoves) return;

    this.state.acceptedMoves = acceptedMoves;

    this.retireMoveReply();

    this.state.resultDone = false;

    this.state.pending = null;

    this.state.idleAt = this.state.age + 20000;

    // A new move silently clears old greeting/idle/praise, while critical copy keeps priority.

    if (this.state.reaction === 0) this.state.message = '';

  }

  private settleMoveReply(): void {

    const frame = this.session.frame;

    if (this.state.resultDone || !this.state.pending || frame.preview || frame.transition) return;

    const result = this.state.pending;

    // Consume once even when higher-priority dialogue suppresses it: never queue stale praise.

    this.state.pending = null;

    this.state.resultDone = true;

    if (this.session.hintMessage || this.session.state.gameOver || this.session.gameOverReady

      || this.session.progression.celebration > 0 || this.session.progression.levelUpPending

      || this.state.reaction > 0) return;

    if (result.iceBreak) this.react(this.state.copy.next('break'), 'cheer', 0, 'break', true);

    else if (result.combo > 1) this.react(`${result.combo}\u00d7 Combo!`, 'cheer', result.combo, 'combo');

    else {
      this.react(this.state.copy.next(result.firstScore >= 800 ? 'strong' : 'match'), 'cheer', 0, 'routine');
      this.state.motionPower = result.firstScore >= 800 ? .7 : .4;
    }

  }

  /** One centered anchor centers the measured multiline block, including wrapped transactional copy. */

  private paintBubble(): void {

    const promotion = this.session.progression.celebration > 0 || this.session.progression.levelUpPending;

    const combo = !promotion && !this.session.hintMessage && !this.session.gameOverReady && this.state.reaction > 0 ? this.state.combo : 0;

    const tier = Math.min(4, Math.max(0, combo - 1));

    // Transient presentation only: never store the prompt in message or restart reply clocks.

    const prompt = this.session.hintAttention && !this.session.frame.hint && !promotion

      && !this.session.hintMessage && !this.session.gameOverReady && this.state.reaction === 0;

    const message = prompt ? HINT_PROMPT : promotion ? this.state.message

      : this.session.hintMessage || this.state.message;

    if (this.loggedBubbleText !== message) {

      logCompanionTransition({

        sessionMs: this.state.age, previous: this.loggedBubbleText, text: message,

        acceptedMoves: this.session.state.director.acceptedMoves,

        source: prompt ? 'pre-hint' : promotion ? 'achievement' : this.session.hintMessage ? 'hint-transaction'

          : this.session.gameOverReady ? 'terminal' : this.state.moveReply || (this.state.reaction > 0 ? 'critical-or-achievement' : 'neutral'),

        moveReply: this.state.moveReply, reactionMs: this.state.reaction, combo: this.state.combo,

        hintAttention: this.session.hintAttention, hintVisible: !!this.session.frame.hint,

        hintMessage: this.session.hintMessage, promotion, terminal: this.session.gameOverReady,

      });

      this.loggedBubbleText = message;

    }

    this.bubble.visible = this.balloon.visible = message.length > 0;

    if (this.bubble.text !== message) this.bubble.text = message;

    if (this.state.spokenMessage !== message) {

      this.state.spokenMessage = message;

      this.state.speechUntil = message ? this.state.age + Math.min(2600, 800 + message.length * 35) : this.state.age;

    }

    const styleKey = `${promotion ? this.session.progression.level : 0}:${combo}:${prompt}`;

    if (this.bubbleStyleKey !== styleKey) {

      this.bubbleStyleKey = styleKey;

      this.bubble.style.fontSize = promotion ? 24 : combo ? 18 + tier * 2 : 16;

      this.bubble.style.lineHeight = promotion ? 23 : combo ? 20 + tier * 2 : 18;

      this.bubble.style.fontWeight = prompt ? '600' : combo >= 3 ? '700' : '500';

      this.bubble.style.fill = prompt ? WARM_HINT_BLUE : promotion ? LEVEL_COLORS[Math.min(10, this.session.progression.level) - 1] : combo >= 4 ? 0xb94721 : combo >= 3 ? 0xb47419 : combo ? 0x937329 : INK;

    }

    const pulse = prompt && !this.reduced ? .5 - .5 * Math.cos(this.state.age / HINT_PROMPT_CYCLE_MS * Math.PI * 2) : 0;

    this.bubble.scale.set(1 + .06 * pulse);

    this.bubble.rotation = this.reduced || prompt ? 0 : promotion ? -.055 : tier ? -tier * .012 : 0;

    this.bubble.position.set(WARM_LAYOUT.bubble.x + 72.5, WARM_LAYOUT.bubble.y + 28.5 - 2 * pulse);

  }

  clear(_board: Board, event: ResolutionEvent): void {

    this.syncAcceptedMove();

    this.paintBubble();

    if (this.state.resultDone) return;

    const result = this.state.pending ??= { firstScore: event.scoreDelta, combo: 0, iceBreak: false };

    result.combo = Math.max(result.combo, event.cascade, event.score?.groups.length ?? 1);

    result.iceBreak ||= event.removed.some(piece => piece.locked);

  }



  advance(milliseconds: number): void {

    this.syncAcceptedMove();

    this.state.age += milliseconds; this.state.reaction = Math.max(0, this.state.reaction - milliseconds);

    if (this.state.reaction === 0) this.retireMoveReply();

    this.paintCompanionPose();

    this.settleMoveReply();

    const frame = this.session.frame;

    if (!frame.preview && !frame.transition && this.state.reaction === 0 && this.session.progression.celebration===0 && !this.session.progression.levelUpPending && !this.session.hintMessage && !this.session.gameOverReady && this.state.age >= this.state.idleAt) {

      this.state.combo = 0; this.state.message = this.state.copy.next('idle'); this.state.idleAt = this.state.age + 20000;

    }

    this.paintBubble();

  }

  private paintCompanionPose(): void {

    const achievement = this.session.frame.levelUp;

    if (achievement) {

      // Continue the dance after the popup's reading gate, without extending the input lock.

      this.state.motionAt = this.state.age-achievement.elapsed;

      this.state.motionDance = true; this.state.motionPower = 1.25; this.state.motion = 'joy';

    }

    const age = achievement?.elapsed ?? this.state.age - this.state.motionAt;

    const power = achievement ? 1.25 : this.state.motionPower;

    const joyful = !!achievement || this.state.motion === 'joy';

    const dancing = !!achievement || this.state.motionDance;

    const joy = !this.reduced && joyful ? dancing ? companionDance(age,power) : {x:0,...companionJoy(age,power)} : {x:0,...companionJoy(0)};

    const nod = !this.reduced && !joyful && age >= 0 && age < 550 ? Math.sin(age / 550 * Math.PI) ** 2 : 0;

    // Keep the support point at the feet through squash/stretch rather than bobbing the whole PNG.

    this.companion.position.set(WARM_LAYOUT.companion.x + joy.x, WARM_LAYOUT.companion.y + joy.y + nod * 2

      + (1 - joy.scaleY) * (214 - 128) * this.companionScaleY);

    this.companion.scale.set(this.companionScaleX * joy.scaleX, this.companionScaleY * joy.scaleY);

    this.companion.rotation = joy.rotation - nod * .025;

    this.puppet?.update({ ...this.state, speaking: this.state.age < this.state.speechUntil,

      celebration: achievement?.elapsed, joyElapsed: joyful ? age : undefined, joyPower: power, dancing });

    const idle = !achievement && !this.session.locked && !this.session.frame.preview && age >= (dancing?COMPANION_DANCE_MS:900);

    for(let i=0;i<this.idleGlints.length;i++){

      const star=this.idleGlints[i],phase=(this.state.age+i*510)%3600/3600;

      const twinkle=this.reduced?.45:phase<.42?Math.sin(phase/.42*Math.PI)**2:0;

      star.visible=idle&&(this.reduced?i%2===0:twinkle>.015);

      const [x,y]=IDLE_STAR_OFFSETS[i];

      star.position.set(this.companion.x+x,this.companion.y+y);

      star.alpha=this.reduced?.38:twinkle*.9;

      star.scale.set(this.reduced?.65:.35+twinkle*.65);star.rotation=this.reduced?0:Math.sin(this.state.age/1100+i)*.16;

    }

  }

  update(): void {

    this.syncAcceptedMove();

    this.paintCompanionPose();

    const p = this.session.progression;

    const hintActive = !!this.session.frame.hint;

    const attention = this.session.hintAttention, urgency = this.session.hintUrgency;

    const pulse = this.reduced ? 1 : .5 - .5 * Math.cos(this.state.age / 700 * Math.PI * 2);

    // A sharper crest gives the bulb a buoyant pop rather than a continuous swell.

    const pop = pulse * pulse, emphasis = hintActive ? 1 : attention ? .25 + .75 * urgency : 0;

    this.hintHalo.visible = hintActive || attention;

    this.hintHalo.alpha = hintActive ? this.reduced ? 1 : .6 + .4 * pulse : this.reduced ? .18 + .82 * urgency : .12 + .48 * urgency + (.08 + .32 * urgency) * pulse;

    this.hintHalo.tint = this.reduced && attention && !hintActive ? 0xff0000 | Math.round(237 - 44 * urgency) << 8 | Math.round(187 - 102 * urgency) : 0xffffff;

    this.hintControl.pivot.set(23,23);

    this.hintControl.position.set(WARM_CONTROLS.hint.x+23,WARM_CONTROLS.hint.y+23 - (this.reduced ? 0 : 4 * emphasis * pop));

    this.hintControl.scale.set(hintActive ? this.reduced ? 1.04 : 1.02 + .16 * pop : attention && !this.reduced ? 1 + (.02 + .08 * urgency) * pop : 1);

    this.hintControl.rotation = this.reduced ? 0 : Math.sin(this.state.age / 700 * Math.PI * 2) * .055 * emphasis * pulse;

    this.hintHalo.scale.set(this.reduced ? 1 : 1 + .09 * emphasis * pop);

    this.hintGlow.alpha = hintActive ? this.reduced ? 1 : .35 + .65 * pop : attention ? .2 + urgency * (this.reduced ? .8 : .2 + .6 * pop) : .15;

    this.hintControl.alpha = this.session.hintPending ? .65 : 1;

    this.hintAdBadge.visible = this.session.state.director.level >= 3 && this.session.reentryMovesRemaining === 0;
    this.hintControl.label = this.hintAdBadge.visible ? 'control:Hint: Watch ad' : 'control:Hint';

    this.totalScore.update();

    const achievement=this.session.frame.levelUp;

    for(let i=0;i<this.celebrationGlints.length;i++){

      const glint=this.celebrationGlints[i];glint.visible=!!achievement;

      if(!achievement)continue;

      const t=achievement.elapsed*1400/LEVEL_UP_MS,angle=i*Math.PI/5,radius=49+(this.reduced?7:Math.sin(t/140+i)*9);

      glint.position.set(this.companion.x+Math.cos(angle)*radius,this.companion.y+Math.sin(angle)*radius*.8);

      glint.alpha=this.reduced?.85:.45+.55*Math.sin(t/110+i)**2;glint.scale.set(this.reduced?1:1+.3*Math.sin(t/130+i));glint.rotation=this.reduced?0:t/700;

    }

    if(p.celebration>0 || p.levelUpPending) {

      if(this.state.celebrated!==p.celebrationSerial) {

        this.state.celebrated=p.celebrationSerial;this.react(this.state.copy.next('level'),'cheer',0,false,true);

      }

    } else {

      const preferred=['blocked','lock'].map(kind=>this.session.feedback.find(f=>f.kind===kind)).find(Boolean);

      const notice=preferred?preferred.kind+':'+preferred.text:'';

      if(notice&&notice!==this.state.lastNotice)this.react(this.state.copy.next(preferred!.kind==='blocked'?'blocked':'lock'),'nod');

      this.state.lastNotice=notice;

    }

    this.glints.visible=p.celebration>0 || (!this.session.hintMessage && this.state.combo>=3 && this.state.reaction>0);

    if (!(p.celebration>0 || p.levelUpPending)) {

      if (!this.session.hintMessage && this.session.gameOverReady) {

        if (!this.state.terminal) { this.state.moveReply = false; this.state.message = this.state.copy.next('terminal'); this.state.terminal = true; }

      }

    }

    this.settleMoveReply();
    this.paintBubble();

    this.paintCompanionPose();

  }

  destroy(): void { this.totalScore.destroy(); this.unobserve(); this.root.destroy({ children: true }); }

}



