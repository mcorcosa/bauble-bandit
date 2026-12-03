import { DOMAdapter, FillGradient, Texture, TextureSource } from 'pixi.js';
import { vi } from 'vitest';

// CPU-only geometry/filter construction; raster appearance is checked in browser.
vi.spyOn(DOMAdapter.get(), 'createCanvas').mockReturnValue({ getContext: () => null } as unknown as HTMLCanvasElement);
vi.spyOn(FillGradient.prototype,'buildGradient').mockImplementation(function(this:FillGradient){
  this.texture??=new Texture({source:new TextureSource({width:256,height:1})});
});
