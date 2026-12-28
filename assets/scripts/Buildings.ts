/** Campaign gates and blueprint prices shared by the building map, results and rewards. */
export const buildings = {
    base: { name: '基地', requiredWave: 0, costs: [30, 50, 80, 120] },
    barracks: { name: '步兵营', requiredWave: 30, costs: [25, 45, 70, 100, 140] },
    tankCamp: { name: '坦克营', requiredWave: 60, costs: [40, 60, 85, 115, 155] },
    airCamp: { name: '飞机营', requiredWave: 100, costs: [60, 80, 105, 135, 175] },
} as const;

export type Building = keyof typeof buildings;
export const camps = ['barracks', 'tankCamp', 'airCamp'] as const;
export type Camp = typeof camps[number];
export const buildingKeys: readonly Building[] = ['base', ...camps];
export const maxBaseLevel = buildings.base.costs.length + 1;
type Levels = Readonly<Record<Building, number>>;

export function openedCamps(levels: Levels, previous: number, best: number) {
    return camps.filter(key => levels[key] === 0 && buildings[key].requiredWave > previous
        && buildings[key].requiredWave <= best);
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
