export type SoldierKind = 'rifle' | 'flamer' | 'heavy' | 'elite' | 'tank' | 'tank2' | 'tank3' | 'fighter' | 'fighter2' | 'carrier';
type LegacyTech = 'mechanicalTech' | 'flightTech' | 'carrierTech';
export type Recruit = 'capacity' | 'miner' | 'driller' | SoldierKind;
export type Research = 'base' | 'armor' | 'repair' | 'damage' | 'rate' | 'waveOre' | 'waveOil'
    | 'oilUnlock' | 'barracks' | 'infantryTech' | 'tankCamp' | 'tankDamage' | 'tankRate' | 'tankTech'
    | 'airCamp' | 'airDamage' | 'airRate' | 'airTech' | LegacyTech;
export type Upgrade = Recruit | Research;
export type Cost = { ore: number; oil: number };
type Levels = Record<Upgrade, number>;
type EnemyKind = 'crawler' | 'runner' | 'brute';
type Position = { x: number; y: number };
export type Soldier = Position & {
    kind: SoldierKind; postAngle: number; facing: number; cooldown: number;
    populationExempt?: boolean; copied?: boolean;
};
export type Enemy = {
    id: number; kind: EnemyKind; x: number; y: number;
    hp: number; maxHp: number; speed: number; damage: number; hit: number; airborne?: boolean;
    attackElapsed?: number; enlarged?: boolean;
};
export type Effect = {
    type: 'shot' | 'hit' | 'burst' | 'strike' | 'flame';
    x: number; y: number; toX: number; toY: number; time: number;
    style?: 'flame' | 'shell' | 'air'; radius?: number; damage?: number;
};

const FULL_TURN = Math.PI * 2;
const radians = (degrees: number) => degrees * Math.PI / 180;
export const flameHalfAngle = radians(30);
export const station = { inner: 120, outer: 160, tolerance: radians(10) };
const postRadius = (station.inner + station.outer) / 2;
const cityAlert = 220;
const maxBaseLevel = 4;
const initialGold = 100_100;
const initialOil = 100_000;
const initialHp = 10;
const initialRepair = 1;
const armorStep = 2;
const repairStep = 0.2;
const waveSupplyStep = 2;
const openingWaves = { through: 10, count: 20, hp: 5, damage: 1, attackInterval: 1 };
export const finalWave = 1000;
const eventInterval = 10;
const eventChance = 0.2;
const eventBoost = 1.1;
const enlargedBoost = 1.5;
const waveEvents = {
    none: '什么事也没发生',
    ore: '金矿采集效率 +10%',
    oil: '石油采集效率 +10%',
    enemySpeed: '怪物移动速度 +10%',
    enemyHealth: '怪物生命 +10%',
    enemyDamage: '怪物伤害 +10%',
    enlarged: '20% 怪物体型变大，生命与伤害 +50%',
    enemyCount: '每波怪物数量 +10%',
    freePopulation: '雇佣部队有 20% 概率不占人口',
    copyTroop: '人口充足时，雇佣部队有 20% 概率额外获得 1 个',
    freeRecruit: '雇佣部队有 20% 概率使同兵种下次免费',
    freeResearch: '升级研究有 20% 概率使同项目下次免费',
} as const;
type WaveEvent = keyof typeof waveEvents;
const waveEventKinds = Object.keys(waveEvents) as WaveEvent[];
type AdRewardNode = {
    kind: 'ore' | 'capacity';
    amount: number;
    clearedWave: number;
    requiresFullPopulation?: boolean;
};
const adRewardNodes: readonly AdRewardNode[] = [
    { kind: 'ore', amount: 1000, clearedWave: 0 },
    { kind: 'capacity', amount: 3, clearedWave: 1, requiresFullPopulation: true },
];
type AdRewardProgress = { next: number; unlocked: boolean };
const enemyDamageScale = 0.2;
export const designWidth = 720;
export const battlefieldWidth = 540;
const rangeUnit = 70 * battlefieldWidth / designWidth;
const movementUnit = 64;
const damageStep = 4;
const speedStep = 5;
const tankDamageStep = 25;
const tankSpeedStep = 20;
const airDamageStep = 25;
const airSpeedStep = 20;
type Troop = {
    firstAngle: number; alert: number; range: number; speed: number;
    damage: number; reload: number; population: number; role: string;
    branch: 'infantry' | 'tank' | 'air';
    targets?: 'ground' | 'air'; directTargets?: number; splash?: number; style?: Effect['style'];
};
const troops: Record<SoldierKind, Troop> = {
    rifle: { firstAngle: radians(100), alert: 205, range: 2.5 * rangeUnit, speed: 1.3 * movementUnit,
        damage: 7, reload: 1 / 1.7, population: 1, branch: 'infantry', role: '远程连射 · 对地', targets: 'ground' },
    flamer: { firstAngle: radians(145), alert: 182, range: 2.6 * rangeUnit, speed: 1.2 * movementUnit,
        damage: 10, reload: 1 / 2.2, population: 2, branch: 'infantry', role: '火焰射击 · 对地/空', style: 'flame' },
    heavy: { firstAngle: radians(190), alert: 190, range: 2.7 * rangeUnit, speed: 0.7 * movementUnit,
        damage: 40, reload: 1 / 0.6, population: 2, branch: 'infantry', role: '对地 · 一次最多攻击 3 个', targets: 'ground',
        directTargets: 3, style: 'shell' },
    elite: { firstAngle: radians(40), alert: 222, range: 2.3 * rangeUnit, speed: 0.9 * movementUnit,
        damage: 30, reload: 1 / 1.4, population: 3, branch: 'infantry', role: '持续火焰 · 范围对地', targets: 'ground' },
    tank: { firstAngle: radians(235), alert: 227, range: 3.3 * rangeUnit, speed: 1.4 * movementUnit,
        damage: 90, reload: 1, population: 2, branch: 'tank', role: '单体对空', targets: 'air', style: 'shell' },
    tank2: { firstAngle: radians(275), alert: 240, range: 3.1 * rangeUnit, speed: 1.1 * movementUnit,
        damage: 130, reload: 1 / 0.6, population: 3, branch: 'tank', role: '溅射炮击 · 对地', targets: 'ground', splash: 45, style: 'shell' },
    tank3: { firstAngle: radians(325), alert: 245, range: 2.8 * rangeUnit, speed: 0.6 * movementUnit,
        damage: 50, reload: 1 / 2.4, population: 5, branch: 'tank', role: '快速单体炮击 · 对地/空', style: 'shell' },
    fighter: { firstAngle: radians(305), alert: 246, range: 185, speed: 185, damage: 52, reload: 0.72,
        population: 2, branch: 'air', role: '高速空中单体打击', style: 'air' },
    fighter2: { firstAngle: radians(350), alert: 250, range: 200, speed: 150, damage: 88, reload: 1,
        population: 3, branch: 'air', role: '重型空中单体打击', style: 'air' },
    carrier: { firstAngle: radians(20), alert: 252, range: 207, speed: 78, damage: 125, reload: 1.75,
        population: 3, branch: 'air', role: '远程空中范围打击', splash: 71, style: 'air' },
};
function canTarget(troop: Troop, enemy: Enemy) {
    return enemy.hp > 0 && (troop.targets === undefined || troop.targets === (enemy.airborne ? 'air' : 'ground'));
}
const soldierKinds = Object.keys(troops) as SoldierKind[];
const unavailable: Upgrade[] = ['mechanicalTech', 'flightTech', 'carrierTech'];
const researchOnce: Upgrade[] = ['oilUnlock', 'barracks', 'infantryTech', 'tankCamp', 'tankTech', 'airCamp', 'airTech'];
const tankCampItems: Upgrade[] = ['tank', 'tank2', 'tank3', 'tankDamage', 'tankRate', 'tankTech'];
const airCampItems: Upgrade[] = ['fighter', 'fighter2', 'carrier', 'airDamage', 'airRate', 'airTech'];

export function isSoldierKind(key: Upgrade): key is SoldierKind {
    return Object.prototype.hasOwnProperty.call(troops, key);
}

export const upgrades: Record<Upgrade, { title: string; cost: Cost; growth?: number; increase?: Cost }> = {
    capacity: { title: '购买人口', cost: { ore: 200, oil: 0 }, increase: { ore: 250, oil: 0 } },
    miner: { title: '金矿工人', cost: { ore: 75, oil: 0 }, increase: { ore: 185, oil: 0 } },
    driller: { title: '石油工人', cost: { ore: 70, oil: 65 }, increase: { ore: 195, oil: 185 } },
    rifle: { title: '步兵 1 · 机枪兵', cost: { ore: 25, oil: 0 }, increase: { ore: 75, oil: 0 } },
    flamer: { title: '步兵 2 · 喷火兵', cost: { ore: 55, oil: 0 }, increase: { ore: 165, oil: 0 } },
    heavy: { title: '步兵 3 · 火箭兵', cost: { ore: 95, oil: 60 }, increase: { ore: 240, oil: 150 } },
    elite: { title: '步兵 4 · 焚烧兵', cost: { ore: 80, oil: 110 }, increase: { ore: 197, oil: 301 } },
    tank: { title: '坦克 1 · 防空战车', cost: { ore: 59, oil: 69 }, increase: { ore: 157, oil: 186 } },
    tank2: { title: '坦克 2 · 攻城坦克', cost: { ore: 98, oil: 147 }, increase: { ore: 261, oil: 396 } },
    tank3: { title: '坦克 3 · 重装机甲', cost: { ore: 155, oil: 194 }, increase: { ore: 411, oil: 516 } },
    fighter: { title: '飞机 1 · 战斗机', cost: { ore: 210, oil: 76 }, growth: 1.34 },
    fighter2: { title: '飞机 2 · 重型战斗机', cost: { ore: 270, oil: 105 }, growth: 1.37 },
    carrier: { title: '飞机 3 · 空中航母', cost: { ore: 340, oil: 135 }, growth: 1.40 },
    base: { title: '基地等级', cost: { ore: 100, oil: 0 } },
    armor: { title: '基地生命值', cost: { ore: 10, oil: 0 }, increase: { ore: 8, oil: 0 } },
    repair: { title: '基地回血速度', cost: { ore: 7, oil: 0 }, increase: { ore: 7, oil: 0 } },
    damage: { title: '步兵攻击力', cost: { ore: 15, oil: 0 }, increase: { ore: 7, oil: 0 } },
    rate: { title: '步兵攻速', cost: { ore: 30, oil: 0 }, increase: { ore: 8, oil: 0 } },
    waveOre: { title: '每回合获得金矿数', cost: { ore: 10, oil: 0 }, increase: { ore: 10, oil: 0 } },
    waveOil: { title: '每回合获得石油数', cost: { ore: 0, oil: 10 }, increase: { ore: 0, oil: 10 } },
    oilUnlock: { title: '解锁石油', cost: { ore: 100, oil: 0 } },
    barracks: { title: '解锁步兵营', cost: { ore: 100, oil: 0 } },
    infantryTech: { title: '步兵科技', cost: { ore: 1000, oil: 500 } },
    tankCamp: { title: '解锁坦克营', cost: { ore: 135, oil: 0 }, growth: 1 },
    tankDamage: { title: '坦克攻击力', cost: { ore: 120, oil: 0 }, growth: 1.55 },
    tankRate: { title: '坦克攻速', cost: { ore: 105, oil: 0 }, growth: 1.5 },
    tankTech: { title: '坦克科技', cost: { ore: 200, oil: 0 }, growth: 1 },
    airCamp: { title: '解锁飞机营', cost: { ore: 200, oil: 0 } },
    airDamage: { title: '飞机攻击力', cost: { ore: 150, oil: 0 }, growth: 1.55 },
    airRate: { title: '飞机攻速', cost: { ore: 130, oil: 0 }, growth: 1.5 },
    airTech: { title: '飞机科技', cost: { ore: 270, oil: 0 } },
    mechanicalTech: { title: '装甲制造', cost: { ore: 115, oil: 33 }, growth: 1 },
    flightTech: { title: '航空工程', cost: { ore: 170, oil: 55 }, growth: 1 },
    carrierTech: { title: '空中舰载', cost: { ore: 230, oil: 95 }, growth: 1 },
};

type SaveProgress = {
    levels: Levels; ore: number; oil: number; hp: number;
    wave: number; kills: number; time: number; remaining: number; timer: number;
    enemies: Enemy[];
};
const objectiveTypes = {
    kills: { label: '击杀怪物', goal: 15, oil: false },
    earnOre: { label: '获得金矿', goal: 80, oil: false },
    spendOre: { label: '消耗金矿', goal: 60, oil: false },
    earnOil: { label: '获得石油', goal: 30, oil: true },
    spendOil: { label: '消耗石油', goal: 30, oil: true },
    hireTroop: { label: '雇佣战斗部队', goal: 1, oil: false },
    hireMiner: { label: '雇佣金矿工人', goal: 1, oil: false },
    hireDriller: { label: '雇佣石油工人', goal: 1, oil: true },
} as const;
type ObjectiveKind = keyof typeof objectiveTypes;
type Objective = { kind: ObjectiveKind; goal: number; progress: number; cooldown: number };
const objectiveKinds = Object.keys(objectiveTypes) as ObjectiveKind[];
const objectiveCooldown = 120;
type Save = SaveProgress & {
    version: 11; squad: Soldier[]; claimedObjectives: number; mission: Objective;
    waveEvent: WaveEvent; freePurchases?: Upgrade[];
    adRewards?: { openingClaimed: boolean; populationClaimed: boolean };
    adRewardProgress?: AdRewardProgress;
};

const initialLevels: Levels = {
    capacity: 0, miner: 0, driller: 0, rifle: 1, flamer: 0, heavy: 0, elite: 0, tank: 0, fighter: 0, carrier: 0,
    base: 1, infantryTech: 0, mechanicalTech: 0, flightTech: 0, carrierTech: 0,
    armor: 0, repair: 0, damage: 0, rate: 0, waveOre: 0, waveOil: 0, oilUnlock: 0, barracks: 0,
    tank2: 0, tank3: 0, tankCamp: 0, tankDamage: 0, tankRate: 0, tankTech: 0,
    fighter2: 0, airCamp: 0, airDamage: 0, airRate: 0, airTech: 0,
};
const legacyKeys: Upgrade[] = ['capacity', 'miner', 'driller', 'rifle', 'heavy', 'armor', 'repair', 'damage', 'rate'];
const levelKeys = Object.keys(initialLevels) as Upgrade[];
const version9Keys = levelKeys.filter(key => !['fighter2', 'airCamp', 'airDamage', 'airRate', 'airTech'].includes(key));
const version5Keys = version9Keys.filter(key => !['tank2', 'tank3', 'tankCamp', 'tankDamage', 'tankRate', 'tankTech'].includes(key));
const version4Keys = version5Keys.filter(key => !['elite', 'oilUnlock', 'barracks'].includes(key));
const version3Keys = version4Keys.filter(key => key !== 'waveOre' && key !== 'waveOil');

function assignedAngle(base: number, index: number, total: number): number {
    return (base + FULL_TURN * index / total) % FULL_TURN;
}

export function stationPoint(angle: number): Position {
    return { x: Math.cos(angle) * postRadius, y: Math.sin(angle) * postRadius };
}

function stationedSquad(levels: Levels): Soldier[] {
    return soldierKinds.flatMap(kind => Array.from({ length: levels[kind] }, (_, index) => {
        const postAngle = assignedAngle(troops[kind].firstAngle, index, levels[kind]);
        return { kind, postAngle, ...stationPoint(postAngle), facing: postAngle, cooldown: 0 };
    }));
}

function insideStation(x: number, y: number, postAngle: number): boolean {
    const radius = Math.hypot(x, y);
    const offset = Math.atan2(y, x) - postAngle;
    const angleError = Math.atan2(Math.sin(offset), Math.cos(offset));
    return radius >= station.inner && radius <= station.outer && Math.abs(angleError) <= station.tolerance;
}

function objectiveTarget(index: number) {
    return 25 * (index + 1) * (index + 2) / 2;
}

function scaledWaveSize(wave: number) {
    return 6 + wave * 3;
}

export class Defense {
    levels = { ...initialLevels };
    unitUpgrades: Partial<Record<SoldierKind, number>> = {};
    ore = initialGold;
    oil = initialOil;
    hp = initialHp;
    wave = 0;
    kills = 0;
    time = 0;
    remaining = 0;
    timer = 10;
    enemies: Enemy[] = [];
    effects: Effect[] = [];
    squad = stationedSquad(this.levels);
    private claimedObjectives = 0;
    private mission: Objective;
    private nextId = 1;
    private dispatches = 0;
    private waveEvent: WaveEvent;
    private freePurchases = new Set<Upgrade>();
    purchaseBonus = '';
    private adRewardProgress: AdRewardProgress = { next: 0, unlocked: false };

    constructor(private readonly random = Math.random) {
        this.mission = this.rollObjective();
        this.waveEvent = this.rollWaveEvent();
    }

    private rollWaveEvent() {
        return waveEventKinds[Math.floor(this.random() * waveEventKinds.length)];
    }

    get eventDescription() {
        const count = this.freePurchases.size;
        return waveEvents[this.waveEvent] + (count ? ` · ${count} 项待用免费` : '');
    }

    get population() {
        return this.squad.reduce((total, soldier) => total + (soldier.populationExempt ? 0 : troops[soldier.kind].population),
            this.levels.miner + this.levels.driller);
    }
    get capacity() {
        let capacity = 2 + this.levels.capacity * 5;
        for (let i = 0; i < this.adRewardProgress.next; i++) {
            const reward = adRewardNodes[i];
            if (reward.kind === 'capacity') capacity += reward.amount;
        }
        return capacity;
    }

    get adReward() {
        if (this.finished) return undefined;
        const node = adRewardNodes[this.adRewardProgress.next];
        if (!node) return undefined;
        const clearedWave = this.preparing ? this.wave : this.wave - 1;
        const eligible = clearedWave >= node.clearedWave
            && (!node.requiresFullPopulation || this.population >= this.capacity);
        return this.adRewardProgress.unlocked || eligible ? node : undefined;
    }

    claimAdReward() {
        const reward = this.adReward;
        if (!reward) return undefined;
        this.adRewardProgress = { next: this.adRewardProgress.next + 1, unlocked: false };
        if (reward.kind === 'ore') this.addIncome(reward.amount, 0);
        this.unlockAdReward();
        return reward;
    }

    private unlockAdReward() {
        if (this.adReward) this.adRewardProgress.unlocked = true;
    }
    get oreRate() { return (1 + this.levels.miner) * (this.waveEvent === 'ore' ? eventBoost : 1); }
    get oilUnlocked() { return this.levels.oilUnlock > 0; }
    get barracksUnlocked() { return this.levels.barracks > 0; }
    get tankCampUnlocked() { return this.levels.tankCamp > 0; }
    get airCampUnlocked() { return this.levels.airCamp > 0; }
    get oilRate() { return this.oilUnlocked ? (1 + this.levels.driller) * (this.waveEvent === 'oil' ? eventBoost : 1) : 0; }
    get infantryDamage() { return 100 + this.levels.damage * damageStep; }
    get infantrySpeed() { return 100 + this.levels.rate * speedStep; }
    get tankDamage() { return 100 + this.levels.tankDamage * tankDamageStep; }
    get tankSpeed() { return 100 + this.levels.tankRate * tankSpeedStep; }
    get airDamage() { return 100 + this.levels.airDamage * airDamageStep; }
    get airSpeed() { return 100 + this.levels.airRate * airSpeedStep; }
    get maxHp() { return initialHp + this.levels.armor * armorStep; }
    get repair() { return initialRepair + this.levels.repair * repairStep; }
    get lost() { return this.hp <= 0; }
    get preparing() { return this.remaining === 0 && this.enemies.length === 0; }
    get won() { return !this.lost && this.wave >= finalWave && this.preparing; }
    get finished() { return this.lost || this.won; }
    private get openingWave() { return this.wave >= 1 && this.wave <= openingWaves.through; }
    get waveSize() {
        const size = this.openingWave ? openingWaves.count : scaledWaveSize(this.wave);
        return this.waveEvent === 'enemyCount' ? Math.round(size * eventBoost) : size;
    }
    waveSupply(wave: number): Cost {
        return {
            ore: 24 + wave * 6 + this.levels.waveOre * waveSupplyStep,
            oil: this.oilUnlocked ? 4 + wave + this.levels.waveOil * waveSupplyStep : 0,
        };
    }
    get objective() {
        const { kind, goal, progress, cooldown } = this.mission;
        return {
            label: objectiveTypes[kind].label, goal, progress, cooldown,
            ready: !this.finished && cooldown === 0 && progress === goal,
            ore: 75 + (this.claimedObjectives - Number(cooldown > 0)) * 35,
        };
    }

    private rollObjective(): Objective {
        const available = objectiveKinds.filter(kind => !objectiveTypes[kind].oil || this.oilUnlocked);
        const kind = available[Math.floor(this.random() * available.length)];
        const base = objectiveTypes[kind].goal;
        const goal = base === 1 ? 1 : Math.round(base * (0.8 + 0.2 * Math.floor(this.random() * 3)));
        return { kind, goal, progress: 0, cooldown: 0 };
    }

    private tickObjective(seconds: number) {
        if (this.mission.cooldown === 0) return;
        this.mission.cooldown = Math.max(0, this.mission.cooldown - seconds);
        if (this.mission.cooldown <= 1e-8) this.mission = this.rollObjective();
    }

    private advanceObjective(kind: ObjectiveKind, amount = 1) {
        const mission = this.mission;
        if (mission.kind !== kind || mission.cooldown > 0 || amount <= 0) return;
        mission.progress = Math.min(mission.goal, mission.progress + amount);
        if (mission.progress + 1e-8 < mission.goal) return;
        mission.progress = mission.goal;
    }

    claimObjective(): number {
        const { ready, ore } = this.objective;
        if (!ready) return 0;
        this.ore += ore;
        this.claimedObjectives++;
        this.mission.cooldown = objectiveCooldown;
        return ore;
    }

    private addIncome(ore: number, oil: number) {
        this.ore += ore;
        this.oil += oil;
        this.advanceObjective('earnOre', ore);
        this.advanceObjective('earnOil', oil);
    }
    get waveProgress() {
        if (this.won) return 1;
        return this.preparing ? 1 - Math.max(0, this.timer) / (this.wave === 0 ? 10 : 7)
            : Math.max(0, 1 - (this.remaining + this.enemies.length) / this.waveSize);
    }

    description(key: Upgrade): string {
        const level = this.levels[key];
        if (isSoldierKind(key)) {
            const { role, population, branch } = troops[key];
            if (branch !== 'infantry' && !this.oilUnlocked) return `需解锁石油 · 占 ${population} 人口`;
            return `${role} · 占 ${population} 人口`;
        }
        switch (key) {
            case 'capacity': return `上限 ${this.capacity}  →  ${this.capacity + 5}`;
            case 'miner': return '每人 +1 金矿 / 秒 · 占 1 人口';
            case 'driller': return '每人 +1 石油 / 秒 · 占 1 人口';
            case 'base': return level === maxBaseLevel ? '基地已达到最高等级'
                : level === 1 ? '升至 Lv.2 · 开放石油和步兵营研究'
                : level === 2 ? '升至 Lv.3 · 开放坦克营研究' : '升至 Lv.4 · 开放飞机营研究';
            case 'armor': return `最大生命 ${this.maxHp}  →  ${this.maxHp + armorStep}`;
            case 'repair': return `${this.repair.toFixed(1)}  →  ${(this.repair + repairStep).toFixed(1)} 生命 / 秒`;
            case 'damage': return `${this.infantryDamage}%  →  ${this.infantryDamage + damageStep}%`;
            case 'rate': return `${this.infantrySpeed}%  →  ${this.infantrySpeed + speedStep}%`;
            case 'waveOre': return `每回合额外金矿 +${level * waveSupplyStep}  →  +${(level + 1) * waveSupplyStep}`;
            case 'waveOil': return `每回合额外石油 +${level * waveSupplyStep}  →  +${(level + 1) * waveSupplyStep}`;
            case 'oilUnlock': return '解锁后每秒产出 1 石油，并获得清波石油';
            case 'barracks': return '开放步兵攻击力、攻速与科技研究';
            case 'infantryTech': return '解锁步兵 4';
            case 'tankCamp': return '开放坦克招募与研究';
            case 'tankDamage': return `${this.tankDamage}%  →  ${this.tankDamage + tankDamageStep}%`;
            case 'tankRate': return `${this.tankSpeed}%  →  ${this.tankSpeed + tankSpeedStep}%`;
            case 'tankTech': return '解锁坦克 3';
            case 'airCamp': return '开放飞机招募与研究';
            case 'airDamage': return `${this.airDamage}%  →  ${this.airDamage + airDamageStep}%`;
            case 'airRate': return `${this.airSpeed}%  →  ${this.airSpeed + airSpeedStep}%`;
            case 'airTech': return '解锁飞机 3';
            case 'mechanicalTech': return '解锁坦克';
            case 'flightTech': return '解锁战斗机';
            case 'carrierTech': return '解锁空中航母';
        }
    }

    researchComplete(key: Upgrade): boolean {
        return key === 'base' ? this.levels.base >= maxBaseLevel : researchOnce.includes(key) && this.levels[key] > 0;
    }

    get researchOptions(): Research[] {
        const keys: Research[] = ['base', 'waveOre', 'armor', 'repair'];
        if (this.levels.base >= 2) {
            keys.push('oilUnlock');
            if (this.oilUnlocked) keys.push('waveOil');
            keys.push('barracks');
            if (this.barracksUnlocked) keys.push('damage', 'rate', 'infantryTech');
        }
        if (this.levels.base >= 3) {
            keys.push('tankCamp');
            if (this.tankCampUnlocked) keys.push('tankDamage', 'tankRate', 'tankTech');
        }
        if (this.levels.base >= 4) {
            keys.push('airCamp');
            if (this.airCampUnlocked) keys.push('airDamage', 'airRate', 'airTech');
        }
        return keys.filter(key => !this.researchComplete(key));
    }

    get unlockedUnits(): SoldierKind[] {
        return soldierKinds.filter(key => !this.gate(key) && (this.oilUnlocked || upgrades[key].cost.oil === 0));
    }

    applyPermanentUpgrades(profile: Defense) {
        for (const key of levelKeys) {
            if (!isSoldierKind(key) && key !== 'capacity' && key !== 'miner' && key !== 'driller') {
                this.levels[key] = profile.levels[key];
            }
        }
        this.unitUpgrades = { ...profile.unitUpgrades };
        this.hp = this.maxHp;
    }

    unitUpgradeCost(key: SoldierKind) {
        return 100 + (this.unitUpgrades[key] ?? 0) * 50;
    }

    unitDamagePercent(key: SoldierKind) {
        return 100 + (this.unitUpgrades[key] ?? 0) * 10;
    }

    gate(key: Upgrade): string {
        if (this.researchComplete(key)) return key === 'base' ? '基地已达到最高等级' : '已研究';
        if (unavailable.includes(key)) return '当前版本未开放';
        if (['oilUnlock', 'waveOil', 'barracks', 'damage', 'rate', 'infantryTech', 'flamer', 'heavy', 'elite'].includes(key)
            && this.levels.base < 2) return '需要基地 Lv.2';
        if ((key === 'waveOil' || key === 'driller') && !this.oilUnlocked) return '需要解锁石油';
        if (['damage', 'rate', 'infantryTech'].includes(key) && !this.barracksUnlocked) return '需要解锁步兵营';
        if (key === 'flamer' && (!this.barracksUnlocked || this.infantryDamage < 120)) return '步兵攻击力达到 120% 解锁';
        if (key === 'heavy' && (!this.barracksUnlocked || this.infantrySpeed < 125)) return '步兵攻速达到 125% 解锁';
        if (key === 'elite' && (!this.barracksUnlocked || this.levels.infantryTech === 0)) return '研究步兵科技解锁';
        if ((key === 'tankCamp' || tankCampItems.includes(key)) && this.levels.base < 3) return '需要基地 Lv.3';
        if (tankCampItems.includes(key) && !this.tankCampUnlocked) return '需要解锁坦克营';
        if (key === 'tank2' && this.tankDamage < 150) return '坦克攻击力达到 150% 解锁';
        if (key === 'tank3' && this.levels.tankTech === 0) return '研究坦克科技解锁';
        if ((key === 'airCamp' || airCampItems.includes(key)) && this.levels.base < 4) return '需要基地 Lv.4';
        if (airCampItems.includes(key) && !this.airCampUnlocked) return '需要解锁飞机营';
        if (key === 'fighter2' && this.airDamage < 150) return '飞机攻击力达到 150% 解锁';
        if (key === 'carrier' && this.levels.airTech === 0) return '研究飞机科技解锁';
        return '';
    }

    cost(key: Upgrade): Cost {
        if (this.freePurchases.has(key)) return { ore: 0, oil: 0 };
        return this.normalCost(key);
    }

    private normalCost(key: Upgrade): Cost {
        const { cost, growth = 1, increase } = upgrades[key];
        const copies = isSoldierKind(key) ? this.squad.filter(soldier => soldier.kind === key && soldier.copied).length : 0;
        const level = Math.max(0, this.levels[key] - copies - (key === 'rifle' ? initialLevels.rifle : 0));
        if (key === 'base' && level === 2) return { ore: 158, oil: 0 };
        if (key === 'base' && level === 3) return { ore: 250, oil: 0 };
        if (increase) return { ore: cost.ore + increase.ore * level, oil: cost.oil + increase.oil * level };
        const scale = growth ** level;
        return { ore: Math.round(cost.ore * scale), oil: Math.round(cost.oil * scale) };
    }

    blockage(key: Upgrade): string {
        if (this.lost) return '基地已失守';
        if (this.won) return '本局已通关';
        const gate = this.gate(key);
        if (gate) return gate;
        const population = isSoldierKind(key) ? troops[key].population : key === 'miner' || key === 'driller' ? 1 : 0;
        if (population > 0 && this.population + population > this.capacity) {
            return '人口已满，请升级人口上限';
        }
        const { ore, oil } = this.cost(key);
        if (!this.oilUnlocked && this.normalCost(key).oil > 0) return '需要解锁石油';
        const missing = [this.ore < ore ? '金矿' : '', this.oil < oil ? '石油' : ''].filter(Boolean);
        return missing.length ? `${missing.join('和')}不足` : '';
    }

    buy(key: Upgrade): string {
        this.purchaseBonus = '';
        const blockage = this.blockage(key);
        if (blockage) return blockage;
        const { ore, oil } = this.cost(key);
        const troop = isSoldierKind(key);
        const free = this.freePurchases.delete(key);
        if (free) this.purchaseBonus = '本次免费';
        this.ore -= ore;
        this.oil -= oil;
        this.levels[key]++;
        if (key === 'armor') this.hp += armorStep;
        if (troop) {
            const exempt = this.waveEvent === 'freePopulation' && this.random() < eventChance;
            const hasCopy = this.waveEvent === 'copyTroop' && this.population + 2 * troops[key].population <= this.capacity
                && this.random() < eventChance;
            this.enlist(key, exempt, hasCopy);
            if (exempt) this.purchaseBonus = '本单位不占人口';
            if (hasCopy) {
                this.levels[key]++;
                this.purchaseBonus = '额外获得 1 个单位';
            }
            if (this.waveEvent === 'freeRecruit' && this.random() < eventChance) {
                this.freePurchases.add(key);
                this.purchaseBonus = free ? '本次免费，该兵种下次也免费' : '该兵种下次免费';
            }
        } else if (key !== 'capacity' && key !== 'miner' && key !== 'driller'
            && this.waveEvent === 'freeResearch' && !this.researchComplete(key) && this.random() < eventChance) {
            this.freePurchases.add(key);
            this.purchaseBonus = free ? '本次免费，该研究下次也免费' : '该研究下次免费';
        }
        this.advanceObjective('spendOre', ore);
        this.advanceObjective('spendOil', oil);
        if (isSoldierKind(key)) this.advanceObjective('hireTroop');
        if (key === 'miner') this.advanceObjective('hireMiner');
        if (key === 'driller') this.advanceObjective('hireDriller');
        this.unlockAdReward();
        return '';
    }

    private enlist(kind: SoldierKind, populationExempt: boolean, hasCopy: boolean) {
        const company = this.squad.filter(soldier => soldier.kind === kind);
        const base = company[0]?.postAngle ?? troops[kind].firstAngle;
        const total = company.length + (hasCopy ? 2 : 1);
        company.forEach((soldier, index) => {
            soldier.postAngle = assignedAngle(base, index, total);
        });
        for (let index = company.length; index < total; index++) {
            const postAngle = assignedAngle(base, index, total);
            this.squad.push({ kind, ...stationPoint(postAngle), postAngle, facing: postAngle, cooldown: 0,
                populationExempt, copied: index > company.length });
        }
    }

    step(dt: number, halfWidth: number, north: number, south: number) {
        if (this.finished) return;
        this.time += dt;
        this.tickObjective(dt);
        this.addIncome(this.oreRate * dt, this.oilRate * dt);
        this.hp = Math.min(this.maxHp, this.hp + this.repair * dt);
        for (const effect of this.effects) effect.time -= dt;
        this.effects = this.effects.filter(effect => effect.time > 0 && effect.type !== 'flame');

        const wasFighting = !this.preparing;
        this.timer -= dt;
        if (this.preparing && this.timer <= 0) {
            this.wave++;
            this.remaining = this.waveSize;
            this.dispatches = 0;
        }
        if (this.remaining > 0 && this.timer <= 0) {
            this.spawn(halfWidth, north, south);
            this.remaining--;
            this.timer = Math.max(0.27, 0.92 - this.wave * 0.036);
        }
        for (const enemy of this.enemies) {
            enemy.hit = Math.max(0, enemy.hit - dt);
            const distance = Math.hypot(enemy.x, enemy.y);
            const advance = Math.min(Math.max(0, distance - 30), enemy.speed * dt);
            if (advance > 0) {
                enemy.x -= enemy.x / distance * advance;
                enemy.y -= enemy.y / distance * advance;
            }
            const timeToContact = distance <= 31 ? 0 : (distance - 31) / enemy.speed;
            if (timeToContact < dt) this.attackBase(enemy, dt - timeToContact);
        }
        if (this.lost) return;
        for (const soldier of this.squad) this.act(soldier, dt);
        this.enemies = this.enemies.filter(enemy => {
            if (enemy.hp > 0) return true;
            this.kills++;
            this.addIncome(enemy.kind === 'brute' ? 12 : 4, 0);
            this.advanceObjective('kills');
            this.effects.push({ type: 'burst', x: enemy.x, y: enemy.y, toX: 0, toY: 0, time: 0.32 });
            return false;
        });
        if (wasFighting && this.preparing) this.completeWave();
    }

    private completeWave() {
        const supply = this.waveSupply(this.wave);
        this.addIncome(supply.ore, supply.oil);
        this.timer = this.won ? 0 : 7;
        this.unlockAdReward();
        if (this.wave % eventInterval === 0) this.waveEvent = this.rollWaveEvent();
    }

    private attackBase(enemy: Enemy, contactTime: number) {
        if (this.openingWave) {
            const elapsed = (enemy.attackElapsed ?? 0) + contactTime;
            const attacks = Math.floor((elapsed + 1e-9) / openingWaves.attackInterval);
            enemy.attackElapsed = Math.max(0, elapsed - attacks * openingWaves.attackInterval);
            if (attacks === 0) return;
            this.hp = Math.max(0, this.hp - attacks * enemy.damage);
        } else {
            this.hp = Math.max(0, this.hp - enemy.damage * contactTime);
            if (this.random() >= contactTime * 2) return;
        }
        this.effects.push({ type: 'strike', x: enemy.x, y: enemy.y, toX: 0, toY: 0, time: 0.16 });
    }

    private spawn(halfWidth: number, north: number, south: number) {
        const angle = (this.dispatches++ * 2.399963 + this.wave * 1.14 + this.random() * 0.62) % (Math.PI * 2);
        const vx = Math.cos(angle);
        const vy = Math.sin(angle);
        const distance = Math.min((halfWidth + 12) / Math.abs(vx), ((vy < 0 ? north : south) + 12) / Math.abs(vy));
        const kind: EnemyKind = this.wave >= 3 && this.dispatches % 6 === 0 ? 'brute'
            : this.wave >= 2 && this.dispatches % 3 === 0 ? 'runner' : 'crawler';
        const scale = 1 + (this.wave - 1) * 0.20 + Math.max(0, this.wave - 6) * 0.06;
        const baseHp = this.openingWave ? openingWaves.hp : (kind === 'brute' ? 100 : kind === 'runner' ? 24 : 33) * scale;
        const baseDamage = this.openingWave ? openingWaves.damage
            : (kind === 'brute' ? 18 : kind === 'runner' ? 6 : 8) * scale * enemyDamageScale;
        const enlarged = this.waveEvent === 'enlarged' && this.random() < eventChance;
        const hp = baseHp * (enlarged ? enlargedBoost : this.waveEvent === 'enemyHealth' ? eventBoost : 1);
        const damage = baseDamage * (enlarged ? enlargedBoost : this.waveEvent === 'enemyDamage' ? eventBoost : 1);
        const speed = (kind === 'brute' ? 21 : kind === 'runner' ? 65 : 40) + Math.min(16, this.wave);
        this.enemies.push({
            id: this.nextId++, kind, x: vx * distance, y: vy * distance, hp, maxHp: hp, hit: 0,
            speed: speed * (this.waveEvent === 'enemySpeed' ? eventBoost : 1),
            damage, enlarged,
            airborne: !this.openingWave && kind === 'runner',
        });
    }

    private act(soldier: Soldier, dt: number) {
        const troop = troops[soldier.kind];
        const { alert, range, speed } = troop;
        const previousCooldown = soldier.cooldown;
        soldier.cooldown = Math.max(0, soldier.cooldown - dt);
        let personal: Enemy | undefined;
        let support: Enemy | undefined;
        let personalDistance = Number.POSITIVE_INFINITY;
        let supportDistance = Number.POSITIVE_INFINITY;
        for (const enemy of this.enemies) {
            if (!canTarget(troop, enemy)) continue;
            const distance = Math.hypot(enemy.x - soldier.x, enemy.y - soldier.y);
            if (distance <= alert && distance < personalDistance) {
                personal = enemy;
                personalDistance = distance;
            }
            if (distance < supportDistance && Math.hypot(enemy.x, enemy.y) <= cityAlert) {
                support = enemy;
                supportDistance = distance;
            }
        }
        const target = personal ?? support;
        if (!target) {
            this.returnToStation(soldier, speed * dt);
            return;
        }
        const distance = personal ? personalDistance : supportDistance;
        const dx = target.x - soldier.x;
        const dy = target.y - soldier.y;
        if (distance > 0) soldier.facing = Math.atan2(dy, dx);
        const approach = Math.max(0, distance - range);
        const travel = Math.min(approach, speed * dt);
        if (travel > 0) {
            soldier.x += dx / distance * travel;
            soldier.y += dy / distance * travel;
        }
        if (travel < approach || soldier.cooldown > 0) return;
        if (soldier.kind === 'elite') {
            const firingTime = dt - Math.max(approach / speed, previousCooldown);
            if (firingTime > 0) this.burn(soldier, firingTime);
            return;
        }
        this.fire(soldier, target);
    }

    private burn(soldier: Soldier, dt: number) {
        const troop = troops.elite;
        const damage = troop.damage * (this.infantryDamage / 100) * (this.unitDamagePercent(soldier.kind) / 100)
            * (this.infantrySpeed / 100) * dt / troop.reload;
        const vx = Math.cos(soldier.facing);
        const vy = Math.sin(soldier.facing);
        const edge = Math.cos(flameHalfAngle);
        for (const enemy of this.enemies) {
            if (!canTarget(troop, enemy)) continue;
            const dx = enemy.x - soldier.x;
            const dy = enemy.y - soldier.y;
            const distance = Math.hypot(dx, dy);
            if (distance > troop.range + 1e-6 || dx * vx + dy * vy < distance * edge) continue;
            enemy.hp -= damage;
            enemy.hit = 0.14;
        }
        this.effects.push({ type: 'flame', x: soldier.x, y: soldier.y,
            toX: soldier.x + vx * troop.range, toY: soldier.y + vy * troop.range, time: dt });
    }

    private returnToStation(soldier: Soldier, movement: number) {
        const angle = soldier.postAngle;
        if (insideStation(soldier.x, soldier.y, angle)) {
            soldier.facing = angle;
            return;
        }
        const post = stationPoint(angle);
        const dx = post.x - soldier.x;
        const dy = post.y - soldier.y;
        const distance = Math.hypot(dx, dy);
        let fraction = Math.min(1, movement / distance);
        soldier.facing = Math.atan2(dy, dx);
        if (insideStation(soldier.x + dx * fraction, soldier.y + dy * fraction, angle)) {
            // Stop just inside the sector along the straight route to its midpoint.
            let outside = 0;
            for (let i = 0; i < 10; i++) {
                const middle = (outside + fraction) / 2;
                if (insideStation(soldier.x + dx * middle, soldier.y + dy * middle, angle)) fraction = middle;
                else outside = middle;
            }
            soldier.facing = angle;
        }
        soldier.x += dx * fraction;
        soldier.y += dy * fraction;
    }

    private fire(soldier: Soldier, target: Enemy) {
        const troop = troops[soldier.kind];
        const { damage: baseDamage, reload, style, splash, branch, range, directTargets } = troop;
        const damagePercent = branch === 'infantry' ? this.infantryDamage : branch === 'tank' ? this.tankDamage : this.airDamage;
        const speedPercent = branch === 'infantry' ? this.infantrySpeed : branch === 'tank' ? this.tankSpeed : this.airSpeed;
        const damage = baseDamage * (damagePercent / 100) * (this.unitDamagePercent(soldier.kind) / 100);
        const targets = [target];
        if (directTargets) {
            const nearby = this.enemies.filter(enemy => enemy !== target && canTarget(troop, enemy))
                .map(enemy => ({ enemy, distance: Math.hypot(enemy.x - soldier.x, enemy.y - soldier.y) }))
                .filter(candidate => candidate.distance <= range)
                .sort((first, second) => first.distance - second.distance);
            targets.push(...nearby.slice(0, directTargets - 1).map(candidate => candidate.enemy));
        }
        for (const enemy of targets) {
            const dealt = Math.min(enemy.hp, damage);
            enemy.hp -= damage;
            enemy.hit = 0.14;
            this.effects.push({ type: 'shot', x: soldier.x, y: soldier.y, toX: enemy.x, toY: enemy.y, time: 0.115, style });
            this.effects.push({ type: 'hit', x: enemy.x, y: enemy.y, toX: 0, toY: 0, time: 0.22, style, radius: splash, damage: dealt });
        }
        if (splash) {
            for (const enemy of this.enemies) {
                if (enemy === target || !canTarget(troop, enemy) || Math.hypot(enemy.x - target.x, enemy.y - target.y) > splash) continue;
                enemy.hp -= damage * 0.55;
                enemy.hit = 0.14;
            }
        }
        soldier.cooldown = reload * 100 / speedPercent;
    }

    serialize(): string {
        const { levels, ore, oil, hp, wave, kills, time, remaining, timer, enemies, squad, claimedObjectives, mission,
            waveEvent, freePurchases } = this;
        const state: Save = { version: 11, levels, ore, oil, hp, wave, kills, time, remaining, timer, enemies, squad,
            claimedObjectives, mission, waveEvent, freePurchases: [...freePurchases], adRewardProgress: this.adRewardProgress };
        return JSON.stringify(state);
    }

    restore(raw: string) {
        const state = JSON.parse(raw) as Partial<Omit<Save, 'version'> & { version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 }>;
        const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
        const count = (value: unknown): value is number => valid(value) && Number.isInteger(value) && value >= 0;
        const savedLevelKeys = [legacyKeys, legacyKeys, version3Keys, version4Keys, version5Keys,
            version9Keys, version9Keys, version9Keys, version9Keys, levelKeys, levelKeys];
        if (!state?.version || !savedLevelKeys[state.version - 1] || !state.levels
            || !savedLevelKeys[state.version - 1]
                .every(key => count(state.levels?.[key]))
            || !valid(state.ore) || state.ore < 0 || !valid(state.oil) || state.oil < 0
            || !valid(state.hp) || state.hp < 0 || !count(state.wave) || !count(state.kills)
            || !valid(state.time) || state.time < 0 || !count(state.remaining) || !valid(state.timer)
            || !Array.isArray(state.enemies) || !state.enemies.every(enemy => enemy
                && ['crawler', 'runner', 'brute'].includes(enemy.kind) && count(enemy.id)
                && (enemy.airborne === undefined || typeof enemy.airborne === 'boolean')
                && (enemy.enlarged === undefined || typeof enemy.enlarged === 'boolean')
                && (enemy.attackElapsed === undefined || (valid(enemy.attackElapsed) && enemy.attackElapsed >= 0
                    && enemy.attackElapsed < openingWaves.attackInterval))
                && [enemy.x, enemy.y, enemy.hp, enemy.maxHp, enemy.speed, enemy.damage, enemy.hit].every(valid)
                && enemy.hp > 0 && enemy.maxHp >= enemy.hp && enemy.speed > 0 && enemy.damage > 0)) return;
        const levels = { ...initialLevels, ...state.levels };
        const claimed = state.version >= 4 ? state.claimedObjectives : 0;
        if (!count(claimed) || (state.version < 9 && claimed > 0 && objectiveTarget(claimed - 1) > state.kills)) return;
        const mission = state.mission;
        if (state.version >= 9 && (!mission || !objectiveKinds.includes(mission.kind)
            || !count(mission.goal) || mission.goal === 0 || !valid(mission.progress) || mission.progress < 0
            || mission.progress > mission.goal || !valid(mission.cooldown) || mission.cooldown < 0
            || mission.cooldown > objectiveCooldown
            || (mission.cooldown > 0 && (mission.progress !== mission.goal || claimed === 0))
            || (objectiveTypes[mission.kind].oil && levels.oilUnlock === 0))) return;
        const savedEvent = state.waveEvent;
        if (state.version >= 11 && (!savedEvent || !waveEventKinds.includes(savedEvent))) return;
        const freePurchases = state.freePurchases;
        if (freePurchases !== undefined && (!Array.isArray(freePurchases) || !freePurchases.every(key =>
            levelKeys.includes(key) && !unavailable.includes(key) && !researchOnce.includes(key)
            && key !== 'capacity' && key !== 'miner' && key !== 'driller'
            && (key !== 'base' || levels.base < maxBaseLevel)))) return;
        const adProgress = state.adRewardProgress;
        if (adProgress !== undefined && (!adProgress || !count(adProgress.next)
            || adProgress.next > adRewardNodes.length || typeof adProgress.unlocked !== 'boolean')) return;
        if (state.version < 5) {
            levels.base = Math.min(levels.base, maxBaseLevel);
            if (levels.base >= 2) {
                levels.oilUnlock = Number(levels.driller > 0 || levels.waveOil > 0);
                levels.barracks = Number(levels.infantryTech > 0 || levels.damage > 0 || levels.rate > 0);
            }
        }
        if (levels.base < 1 || levels.base > maxBaseLevel || researchOnce.some(key => levels[key] > 1)) return;
        const squad = state.version === 1 ? stationedSquad(levels) : state.squad;
        if (!Array.isArray(squad) || !squad.every(soldier => soldier
            && soldierKinds.includes(soldier.kind)
            && (soldier.populationExempt === undefined || typeof soldier.populationExempt === 'boolean')
            && (soldier.copied === undefined || typeof soldier.copied === 'boolean')
            && [soldier.x, soldier.y, soldier.postAngle, soldier.facing, soldier.cooldown].every(valid)
            && soldier.postAngle >= 0 && soldier.postAngle < FULL_TURN && soldier.cooldown >= 0)
            || !soldierKinds.every(kind => squad.filter(soldier => soldier.kind === kind).length === levels[kind])) return;
        this.levels = { ...levels };
        this.squad = squad;
        this.claimedObjectives = claimed;
        this.ore = state.ore;
        this.oil = state.oil;
        const migratedHp = state.version < 7 ? state.hp / (300 + levels.armor * 100) * this.maxHp : state.hp;
        this.hp = Math.min(migratedHp, this.maxHp);
        this.wave = state.wave;
        this.kills = state.kills;
        this.time = state.time;
        this.remaining = state.remaining;
        this.timer = state.timer;
        this.enemies = state.enemies;
        this.waveEvent = state.version >= 11 && savedEvent ? savedEvent
            : this.preparing && this.wave % eventInterval === 0 ? this.rollWaveEvent() : 'none';
        this.freePurchases = new Set(freePurchases);
        this.purchaseBonus = '';
        this.adRewardProgress = adProgress ? { ...adProgress }
            : { next: state.adRewards?.populationClaimed === true ? 2 : state.adRewards?.openingClaimed === true ? 1 : 0,
                unlocked: false };
        this.mission = state.version >= 9 && mission ? { ...mission } : this.rollObjective();
        if (state.version < 8 && this.openingWave && !this.preparing) {
            const spawned = scaledWaveSize(this.wave) - this.remaining;
            this.remaining = Math.max(0, this.waveSize - spawned);
            for (const enemy of this.enemies) {
                enemy.hp = openingWaves.hp * (enemy.hp / enemy.maxHp);
                enemy.maxHp = openingWaves.hp;
                enemy.damage = openingWaves.damage;
            }
            if (this.preparing && !this.lost) this.completeWave();
        } else if (state.version < 7) {
            for (const enemy of this.enemies) enemy.damage *= enemyDamageScale;
        }
        this.nextId = this.enemies.reduce((id, enemy) => Math.max(id, enemy.id + 1), 1);
        this.dispatches = Math.max(0, this.waveSize - this.remaining);
        this.effects = [];
    }
}
