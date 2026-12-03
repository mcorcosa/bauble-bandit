import { expect, it } from 'vitest';
import { lockPose } from '../src/presentation/lockFeedback';
it('gathers, sharply overshoots, rebounds and settles the ice inside400ms',()=>{
  expect(lockPose(0)).toMatchObject({scale:.88,alpha:.12,flecks:0});
  expect(lockPose(.25)).toMatchObject({scale:1.38,alpha:1,flash:1});
  expect(lockPose(.25).flecks).toBeGreaterThan(0);
  expect(lockPose(.55).scale).toBeCloseTo(.96);
  expect(lockPose(.7).scale).toBeCloseTo(1.03);
  expect(lockPose(1)).toEqual({scale:1,alpha:1,flash:0,flecks:0,spread:0});
  for(let i=0;i<=400;i++) {
    const pose=lockPose(i/400);
    expect(pose.scale).toBeLessThanOrEqual(1.38);expect(pose.scale).toBeGreaterThanOrEqual(.88);
    expect(pose.spread).toBeLessThanOrEqual(39);
  }
});
it('uses an immediate static marker with quiet edgefade under reduced motion and no ice burst for Bubbles',()=>{
  for(const progress of [0,.15,.25,.5,.75,1]) {
    expect(lockPose(progress,true)).toMatchObject({alpha:1,scale:1,flecks:0});
    expect(lockPose(progress,false,true)).toMatchObject({flash:0,flecks:0});
    expect(lockPose(progress,true,true)).toMatchObject({alpha:1,scale:1,flash:0,flecks:0});
  }
  expect(lockPose(.3,false,true)).toMatchObject({alpha:.5,scale:1.075,flash:0,flecks:0});
  expect(lockPose(.6,false,true)).toMatchObject({alpha:1,scale:1,flash:0,flecks:0});
  expect(lockPose(0,true).flash).toBeGreaterThan(lockPose(.5,true).flash);
});
