import { createServer } from 'vite';

export async function withCampaignDomain(run) {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' });
  try {
    const domain = await server.ssrLoadModule('/src/domain/index.ts');
    const difficulty = await server.ssrLoadModule('/src/domain/campaignDifficulty.ts');
    const tuning = await server.ssrLoadModule('/src/domain/campaignTuning.ts');
    const openings = await server.ssrLoadModule('/src/domain/campaignOpenings.ts');
    const lateTuning = await server.ssrLoadModule('/src/domain/campaignLateTuning.ts');
    const lateOpenings = await server.ssrLoadModule('/src/domain/campaignLateOpenings.ts');
    const extensionTuning = await server.ssrLoadModule('/src/domain/campaignExtensionTuning.ts');
    const extensionOpenings = await server.ssrLoadModule('/src/domain/campaignExtensionOpenings.ts');
    const boosters = await server.ssrLoadModule('/src/domain/boosters.ts');
    return await run({ ...domain, ...difficulty, ...tuning, ...openings, ...lateTuning, ...lateOpenings,
      ...extensionTuning, ...extensionOpenings, ...boosters });
  } finally {
    await server.close();
  }
}

export function randomSource(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
}

export const oneCellShifts = ['row', 'column'].flatMap(axis => Array.from({ length: 6 }, (_, index) =>
  [-1, 1].map(offset => ({ axis, index, offset }))).flat());
