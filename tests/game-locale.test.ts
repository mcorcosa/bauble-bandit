import { afterEach, expect, test, vi } from 'vitest';
import { GameLocale, LANGUAGE_KEY, personalLanguageStorage, ARABIC_FONT, HINDI_FONT } from '../src/localization/GameLocale';
import { messages, messageConflicts } from '../src/localization/messages';
import { applyHostLocale, scopedLanguageStorage } from '../src/localization/localeStartup';
import { preloadLocaleFont, LOCALE_FONT_TIMEOUT_MS } from '../src/presentation/LocaleText';
import { DOMAdapter } from 'pixi.js';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();delete messages['Greeting {name}'];});
test('browser priority, base tags, invalid and unsupported language fallback',()=>{
 expect(new GameLocale(['xx','fr-CA','es']).language).toBe('fr');
 expect(new GameLocale(['pt_BR']).language).toBe('pt');
 expect(new GameLocale(['invalid!!','de-DE']).language).toBe('en');
 expect(new GameLocale(['hi-IN']).fonts()).toContain(HINDI_FONT);
 expect(new GameLocale(['en']).fonts()).toContain('Rowshift Fredoka');
});
test('manual preference persists in personal namespace and automatic restores browser selection',()=>{
 const records=new Map<string,string>(),storage={getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>{records.set(key,value);}};
 const locale=new GameLocale(['fr'],storage);locale.select('es');expect(records.get(LANGUAGE_KEY)).toBe('es');
 const reloaded=new GameLocale(['ar'],storage);expect(reloaded.language).toBe('es');reloaded.select('automatic');
 expect(reloaded.language).toBe('ar');expect(records.get(LANGUAGE_KEY)).toBe('automatic');
 expect(new GameLocale(['pt'],storage).language).toBe('pt');
});
test('denied preference reads and writes preserve automatic/current visit behavior',()=>{
 const locale=new GameLocale(['hi'],{getItem:()=>{throw Error('Denied');},setItem:()=>{throw Error('Denied');}});
 expect(locale.language).toBe('hi');expect(()=>locale.select('ar')).not.toThrow();expect(locale.rtl).toBe(true);
});
test('CG locale is authoritative in automatic mode, missing/unsupported CG uses English, FB can use browser',async()=>{
 const locale=new GameLocale(['hi']);await applyHostLocale('crazygames','es-MX',locale);expect(locale.language).toBe('es');
 await applyHostLocale('crazygames',undefined,locale);expect(locale.language).toBe('en');
 await applyHostLocale('crazygames','de-DE',locale);expect(locale.language).toBe('en');
 await applyHostLocale('facebook',undefined,locale);expect(locale.language).toBe('hi');
 await applyHostLocale('facebook','pt_BR',locale);expect(locale.language).toBe('pt');
 locale.select('fr');await applyHostLocale('crazygames','ar',locale);expect(locale.language).toBe('fr');
});
test('translation interpolation uses literal replacements, Arabic direction isolation and digit formatting',()=>{
 messages['Greeting {name}']=['Hola {name}','Salut {name}','Olá {name}','नमस्ते {name}','مرحبا {name}'];
 const locale=new GameLocale(['es']);expect(locale.text('Greeting {name}',{name:'$&'})).toBe('Hola $&');
 expect(locale.text('Unknown {amount}',{amount:'7'})).toBe('Unknown 7');
 locale.select('ar');expect(locale.text('Greeting {name}',{name:'28'})).toBe('\u200fمرحبا \u206828\u2069\u200f');
 expect(locale.fonts()[0]).toBe(ARABIC_FONT);expect(locale.digits(28)).toBe(new Intl.NumberFormat('ar',{useGrouping:false}).format(28));
 locale.select('pt');expect(locale.number(1234.5)).toBe(new Intl.NumberFormat('pt-BR').format(1234.5));
});
test('disposable review preferences never access ordinary local storage',()=>{
 const reads=vi.fn(()=>{throw Error('ordinary storage accessed');}),writes=vi.fn();
 const host={location:{pathname:'/__dev/level-picker',search:'?review=ui'},get localStorage(){return{getItem:reads,setItem:writes};}} as unknown as Window;
 const storage=personalLanguageStorage(host),locale=new GameLocale(['en'],storage);locale.select('ar');expect(storage.getItem(LANGUAGE_KEY)).toBe('ar');expect(reads).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test('merged message owners agree on every repeated English source',()=>expect(messageConflicts).toEqual([]));
test('Facebook players rebind language without unscoped reads/writes or inheriting prior manual override',()=>{
 const records=new Map<string,string>([['A:'+LANGUAGE_KEY,'ar'],[LANGUAGE_KEY,'es']]),writes=vi.fn((key:string,value:string)=>{records.set(key,value);});
 const storage=()=>({getItem:(key:string)=>records.get(key)??null,setItem:writes});
 const a={key:'A',verify:()=>{}},b={key:'B',verify:()=>{}};
 const locale=new GameLocale(['fr']);locale.usePreferenceStorage(scopedLanguageStorage(a,storage));expect(locale.language).toBe('ar');
 locale.usePreferenceStorage(scopedLanguageStorage(b,storage));expect(locale.language).toBe('fr');expect(writes).not.toHaveBeenCalled();
 locale.select('pt');expect(records.get('B:'+LANGUAGE_KEY)).toBe('pt');expect(records.get(LANGUAGE_KEY)).toBe('es');
 locale.usePreferenceStorage(scopedLanguageStorage(a,storage));expect(locale.language).toBe('ar');
 const changed=scopedLanguageStorage({key:'A',verify:()=>{throw Error('account changed');}},storage);
 expect(()=>changed.setItem(LANGUAGE_KEY,'hi')).toThrow('account changed');
});
test('a never-settling script font cannot hang startup',async()=>{
 vi.useFakeTimers();vi.stubGlobal('FontFace',class {load(){return new Promise(()=>{});}});
 const loading=preloadLocaleFont('ar');await vi.advanceTimersByTimeAsync(LOCALE_FONT_TIMEOUT_MS);await expect(loading).resolves.toBeUndefined();
});
test('self-hosted script font load failure can retry and successful font is registered once',async()=>{
 const add=vi.fn();vi.spyOn(DOMAdapter.get(),'getFontFaceSet').mockReturnValue({add} as unknown as FontFaceSet);
 let attempts=0;const urls:string[]=[];
 vi.stubGlobal('FontFace',class {constructor(_name:string,url:string){urls.push(url);}async load(){if(++attempts===1)throw Error('offline');return this;}});
 await preloadLocaleFont('hi');await preloadLocaleFont('hi');await preloadLocaleFont('hi');
 expect(attempts).toBe(2);expect(add).toHaveBeenCalledOnce();expect(urls[0]).toContain('assets/fonts/NotoSansDevanagari.woff2');
});
