import { Graphics } from 'pixi.js';
import type { Language } from '../localization/GameLocale';

const WIDTH = 26;
const HEIGHT = 17;
const WHITE = 0xffffff;

/** Small flag badges drawn directly in Pixi so all browsers render the same artwork. */
export function languageFlag(language: Language): Graphics {
  const flag = new Graphics();
  switch (language) {
    case 'en':
      flag.rect(0, 0, WIDTH, HEIGHT).fill(0x18336c)
        .poly([0, 0, 4.5, 0, 26, 14, 26, 17, 21.5, 17, 0, 3]).fill(WHITE)
        .poly([21.5, 0, 26, 0, 26, 3, 4.5, 17, 0, 17, 0, 14]).fill(WHITE)
        .poly([0, 0, 24.7, 17, 26, 17, 26, 16, 1.3, 0]).fill(0xc8102e)
        .poly([24.7, 0, 26, 0, 26, 1.3, 1.3, 17, 0, 17, 0, 15.7]).fill(0xc8102e)
        .rect(9.7, 0, 6.6, HEIGHT).fill(WHITE).rect(0, 5.2, WIDTH, 6.6).fill(WHITE)
        .rect(11, 0, 4, HEIGHT).fill(0xc8102e).rect(0, 6.5, WIDTH, 4).fill(0xc8102e);
      break;
    case 'es':
      flag.rect(0, 0, WIDTH, HEIGHT).fill(0xaa151b)
        .rect(0, 4.25, WIDTH, 8.5).fill(0xf1bf00)
        .roundRect(6.5, 6.8, 4, 4.4, 1).fill(0xaa151b)
        .rect(7.25, 7.6, 2.5, 1.1).fill(WHITE);
      break;
    case 'fr':
      flag.rect(0, 0, WIDTH, HEIGHT).fill(WHITE)
        .rect(0, 0, WIDTH / 3, HEIGHT).fill(0x0055a4)
        .rect(WIDTH * 2 / 3, 0, WIDTH / 3, HEIGHT).fill(0xef4135);
      break;
    case 'pt':
      flag.rect(0, 0, WIDTH / 2, HEIGHT).fill(0xda291c)
        .rect(0, 0, 5.3, HEIGHT).fill(0x046a38)
        .circle(5.3, 8.5, 3.1).fill(0xffcb29)
        .roundRect(3.7, 6.5, 3.2, 4, .8).fill(WHITE).stroke({ color: 0xda291c, width: .7 })
        .rect(4.7, 7.4, 1.2, 2.2).fill(0x234d9a)
        .rect(WIDTH / 2, 0, WIDTH / 2, HEIGHT).fill(0x009739)
        .poly([14, 8.5, 19.5, 3.6, 25, 8.5, 19.5, 13.4]).fill(0xfedd00)
        .circle(19.5, 8.5, 2.7).fill(0x012169)
        .moveTo(17.1, 7.9).quadraticCurveTo(19.7, 7.8, 21.8, 9.4).stroke({ color: WHITE, width: .8 });
      break;
    case 'hi':
      flag.rect(0, 0, WIDTH, HEIGHT).fill(WHITE)
        .rect(0, 0, WIDTH, HEIGHT / 3).fill(0xff9933)
        .rect(0, HEIGHT * 2 / 3, WIDTH, HEIGHT / 3).fill(0x138808)
        .circle(13, 8.5, 1.9).stroke({ color: 0x000080, width: .65 })
        .moveTo(11.2, 8.5).lineTo(14.8, 8.5).moveTo(13, 6.7).lineTo(13, 10.3)
        .moveTo(11.7, 7.2).lineTo(14.3, 9.8).moveTo(14.3, 7.2).lineTo(11.7, 9.8)
        .stroke({ color: 0x000080, width: .4 });
      break;
    case 'ar':
      flag.rect(0, 0, WIDTH, HEIGHT).fill(WHITE)
        .rect(0, 0, WIDTH, HEIGHT / 3).fill(0xce1126)
        .rect(0, HEIGHT * 2 / 3, WIDTH, HEIGHT / 3).fill(0x111111)
        .poly([11, 6.8, 12.5, 7.4, 13, 6.5, 13.8, 6.8, 13.8, 7.4, 15, 6.8, 15, 9.5, 13, 10.3, 11, 9.5])
        .fill(0xc69532).rect(11.6, 10.3, 2.8, .5).fill(0xc69532);
      break;
  }
  flag.rect(.35, .35, WIDTH - .7, HEIGHT - .7).stroke({ color: 0x263347, alpha: .3, width: .7 });
  flag.label = `language-flag:${language}`;
  flag.eventMode = 'none';
  return flag;
}
