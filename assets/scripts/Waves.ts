import { buildings } from './Buildings';

/** One schedule drives the wave forecast, spawning, progress and the field manual. */
export const finalWave = 1000;
export const firstAirWave = buildings.barracks.requiredWave + 1;
export const openingWaves = { through: 10, count: 20, hp: 5, damage: 1, attackInterval: 1 };
export const eventInterval = 10;
export const bosses = {
    bulwark: {
        title: '铁甲虫王', trait: '甲壳', icon: 'carapace', hint: '半血前减伤 35%，集中火力破甲',
        health: 6.5, speed: 20,
    },
    reaper: {
        title: '狂刃猎手', trait: '狂暴', icon: 'frenzy', hint: '半血后移速翻倍，用减速和击退拦截',
        health: 5.5, speed: 25,
    },
    brood: {
        title: '裂巢母皇', trait: '分裂', icon: 'hatch', hint: '死亡时分裂出 4 只幼虫，准备范围攻击',
        health: 6, speed: 21,
    },
} as const;
export type BossKind = keyof typeof bosses;
const rotation: BossKind[] = ['bulwark', 'reaper', 'brood'];
export const shellReduction = 0.35;
export const broodSize = 4;
export const formations = {
    standard: { name: '常规进攻', hint: '敌人从四面八方攻向基地' },
    swarm: { name: '密集虫潮', hint: '敌人成群进攻，范围伤害更有效' },
    sprint: { name: '急速突袭', hint: '迅捷虫增多，在基地周围补充火力' },
    armor: { name: '重甲推进', hint: '重型敌人增多，集中火力攻击' },
    air: { name: '空中突袭', hint: '飞行怪增多，提前部署对空部队' },
    commander: { name: '首领来袭', hint: '优先处理首领' },
} as const;
type Formation = keyof typeof formations;
export type WavePlan = {
    wave: number; formation: Formation; count: number; pack: number; gap: number; prep: number;
    flyers: boolean; hasFlyers: boolean; boss?: BossKind; name: string; hint: string;
};

export function planWave(wave: number, airDefense: boolean, extraEnemies: boolean): WavePlan {
    const n = Math.max(1, Math.min(finalWave, wave));
    const opening = n <= openingWaves.through;
    const boss = !opening && n % eventInterval === 0 ? rotation[(n / eventInterval - 2) % rotation.length] : undefined;
    const flyers = n >= firstAirWave && airDefense;
    let formation: Formation = 'standard';
    if (boss) formation = 'commander';
    else if (!opening) {
        switch (n % 10) {
            case 2: case 7: formation = 'swarm'; break;
            case 4: formation = 'sprint'; break;
            case 6: formation = flyers ? 'air' : 'sprint'; break;
            case 9: formation = 'armor'; break;
        }
    }
    const regular = opening ? openingWaves.count : Math.min(60, 20 + Math.floor((n - 10) / 6));
    const count = Math.round(regular * (formation === 'swarm' ? 1.25 : 1) * (extraEnemies ? 1.1 : 1));
    const pack = opening ? 1 : n <= 35 ? 2 : n <= 65 ? 3 : n <= 120 ? 4 : n <= 200 ? 5 : n <= 300 ? 7 : 9;
    return {
        wave: n, formation, boss, flyers, count, pack,
        hasFlyers: flyers && formation !== 'armor' && formation !== 'sprint',
        gap: opening ? Math.max(0.27, 0.92 - n * 0.036) : n <= 35 ? 1.05 : n <= 100 ? 0.92 : 0.8,
        prep: n === 1 ? 10 : opening || boss || n === openingWaves.through + 1 || n === firstAirWave ? 7 : 4,
        name: boss ? bosses[boss].title : formations[formation].name,
        hint: boss ? bosses[boss].hint : formations[formation].hint,
    };
}

export function enemyAt(plan: WavePlan, index: number) {
    // Boss arrives with the second pack, giving a full approach before it reaches the city.
    const boss = index === plan.pack ? plan.boss : undefined;
    const { wave, formation } = plan;
    const opening = wave <= openingWaves.through;
    const ordinal = index + 1;
    const heavy = !!boss || (wave >= 3 && ordinal % (formation === 'armor' ? 3 : 6) === 0);
    const runner = wave >= 2 && !heavy && ordinal % (formation === 'sprint' || formation === 'air' ? 2 : 3) === 0;
    const kind = heavy ? 'brute' : runner ? 'runner' : 'crawler';
    const airborne = runner && plan.flyers && (formation === 'air' || formation !== 'sprint' && ordinal % 4 !== 0);
    const age = Math.max(0, wave - 10);
    const late = Math.max(0, wave - 30);
    const baseHp = 10 + age * 2 + late * 0.6 + late * late * 0.012;
    const hp = opening ? openingWaves.hp : Math.round(baseHp * (boss ? bosses[boss].health : heavy ? 2.2 : runner ? 0.72 : 1));
    const damage = opening ? openingWaves.damage : (1 + age * 0.075) * (boss ? 2.5 : heavy ? 1.7 : runner ? 0.8 : 1);
    const speed = boss ? bosses[boss].speed : (heavy ? 21 : runner ? 65 : 40) + Math.min(16, wave);
    return { kind, airborne, boss, hp, damage, speed } as const;
}
