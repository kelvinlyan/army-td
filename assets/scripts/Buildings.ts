const supportCosts = [25, 45, 70, 100, 140] as const;

/** Campaign gates and blueprint prices shared by the building map, results and rewards. */
export const buildings = {
    base: { name: '基地', requiredWave: 0, costs: [30, 50, 80, 120] },
    barracks: { name: '步兵营', requiredWave: 30, costs: [25, 45, 70, 100, 140] },
    tankCamp: { name: '坦克营', requiredWave: 60, costs: [40, 60, 85, 115, 155] },
    airCamp: { name: '飞机营', requiredWave: 100, costs: [60, 80, 105, 135, 175] },
    goldMine: { name: '金矿挖掘所', requiredWave: 0, costs: supportCosts },
    oilRefinery: { name: '石油精炼厂', requiredWave: 0, costs: supportCosts },
    goldWorks: { name: '金币加工场', requiredWave: 0, costs: supportCosts },
    bountyCenter: { name: '赏金中心', requiredWave: 0, costs: supportCosts },
} as const;

export type Building = keyof typeof buildings;
export const camps = ['barracks', 'tankCamp', 'airCamp'] as const;
export type Camp = typeof camps[number];
export const supportBuildings = ['goldMine', 'oilRefinery', 'goldWorks', 'bountyCenter'] as const;
export type SupportBuilding = typeof supportBuildings[number];
export const buildingKeys: readonly Building[] = ['base', ...camps, ...supportBuildings];
export const maxBaseLevel = buildings.base.costs.length + 1;
type Levels = Readonly<Record<Building, number>>;

export function openedCamps(levels: Readonly<Record<Camp, number>>, previous: number, best: number) {
    return camps.filter(key => levels[key] === 0 && buildings[key].requiredWave > previous
        && buildings[key].requiredWave <= best);
}

export const supportEffects: Record<SupportBuilding, readonly string[]> = {
    goldMine: ['开局获得 100 金矿', '开局获得 1 名金矿工人，不占人口', '每过一回合有 5% 概率获得 1,000 金矿',
        '每过一回合有 5% 概率获得 1 名不占人口的金矿工人', '金矿采集效率 +20%'],
    oilRefinery: ['开局获得 100 石油', '开局获得 1 名石油工人，不占人口', '每过一回合有 5% 概率获得 1,000 石油',
        '每过一回合有 5% 概率获得 1 名不占人口的石油工人', '石油采集效率 +20%'],
    goldWorks: ['离线金币每小时产量 +50%', '金币累计时间上限变为 16 小时', '离线金币每小时产量 +100%',
        '金币累计时间上限变为 24 小时', '离线金币每小时产量 +200%'],
    bountyCenter: ['每击杀 1 个敌人获得额外 1 金矿', '每击杀 1 个敌人获得额外 1 石油', '每次击杀有 10% 概率获得 10 金矿',
        '每次击杀有 10% 概率获得 10 石油', '每次击杀有 20% 概率获得 10 金矿和 10 石油'],
};

export function offlineProduction(level: number) {
    return {
        hours: level >= 4 ? 24 : level >= 2 ? 16 : 8,
        goldPerHour: level >= 5 ? 180 : level >= 3 ? 120 : level >= 1 ? 90 : 60,
    };
}

export function buildingUpgrade(key: Building, levels: Levels, best: number, blueprints: number) {
    const { requiredWave, costs } = buildings[key];
    const level = levels[key];
    const cost: number | undefined = costs[key === 'base' ? level - 1 : level];
    const reason = cost === undefined ? '已达到最高等级' :
        best < requiredWave ? `通关第 ${requiredWave} 波后可建设，当前最高 ${best} 波` :
        key !== 'base' && level >= levels.base ? '请先将基地升至 Lv.' + (level + 1) :
        blueprints < cost ? `设计图纸不足，还需 ${cost - blueprints} 张` : '';
    return { cost, reason };
}
