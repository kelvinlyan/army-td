import { finalWave } from './Waves';
import { buildings } from './Buildings';

export const startingWallet = { gold: 500, oil: 0, blueprints: 150 };
export type RewardKind = 'gold' | 'blueprints';
export type Prize = { kind: RewardKind; amount: number };
export type PassTrack = 'free' | 'ad';
type PassReward = { wave: number; kind: RewardKind; free: number; ad: number };
export const passTracks: readonly PassTrack[] = ['free', 'ad'];
export const passRewards = Array.from({ length: Math.floor(finalWave / 5) }, (_, i): PassReward => {
    const wave = finalWave - i * 5;
    if (wave % 20 === 0) {
        const tier = Math.floor(wave / 100);
        return { wave, kind: 'blueprints', free: 5 + 5 * tier, ad: 20 + 10 * tier };
    }
    return { wave, kind: 'gold', free: 4 * wave, ad: 50 + 10 * wave };
});

export function passSummary(best: number, claims: ReadonlySet<string>) {
    let free = 0, ad = 0, first = -1;
    let next = 0;
    for (const [i, row] of passRewards.entries()) {
        if (row.wave > best) {
            next = row.wave;
            continue;
        }
        const left = !claims.has(row.wave + ':free'), right = !claims.has(row.wave + ':ad');
        if (left) free++;
        if (right) ad++;
        if (first < 0 && (left || right)) first = i;
    }
    return { free, ad, first, next };
}

export function claimPass(best: number, claims: Set<string>, wave: number | 'allFree', track: PassTrack) {
    let gold = 0, blueprints = 0, count = 0;
    if (!passTracks.includes(track) || (wave === 'allFree' && track !== 'free')) return undefined;
    for (const row of passRewards) {
        if (row.wave > best || (wave !== 'allFree' && row.wave !== wave)) continue;
        const key = row.wave + ':' + track;
        if (claims.has(key)) continue;
        claims.add(key);
        count++;
        if (row.kind === 'gold') gold += row[track];
        else blueprints += row[track];
    }
    return count ? { gold, blueprints, count } : undefined;
}

export const achievements = [
    { wave: 5, title: '站稳阵脚', hint: '首次守住 5 波', icon: 'rifle', kind: 'gold', amount: 100 },
    { wave: 20, title: '破甲先锋', hint: '首次击退铁甲虫王并守住本波', icon: 'bulwark', kind: 'gold', amount: 200 },
    { wave: buildings.barracks.requiredWave, title: '步兵集结', hint: '开放建设步兵营', icon: 'barracks', kind: 'blueprints', amount: 25 },
    { wave: buildings.tankCamp.requiredWave, title: '钢铁洪流', hint: '开放建设坦克营', icon: 'tankCamp', kind: 'blueprints', amount: 40 },
    { wave: buildings.airCamp.requiredWave, title: '制空权', hint: '开放建设飞机营', icon: 'airCamp', kind: 'blueprints', amount: 60 },
    { wave: 200, title: '百战老兵', hint: '单局守住第 200 波', icon: 'tank3', kind: 'gold', amount: 1500 },
    { wave: 350, title: '深空舰队', hint: '单局守住第 350 波', icon: 'carrier', kind: 'gold', amount: 2500 },
    { wave: 500, title: '半程坚守', hint: '单局守住第 500 波', icon: 'armor', kind: 'gold', amount: 4000 },
    { wave: 750, title: '虫潮终结者', hint: '单局守住第 750 波', icon: 'brood', kind: 'gold', amount: 6000 },
    { wave: finalWave, title: '无限冲锋', hint: '完成全部 1000 波防御', icon: 'rank', kind: 'gold', amount: 10000 },
] as const;

export function claimAchievement(best: number, claimed: Set<number>, wave: number): Prize | undefined {
    const achievement = achievements.find(item => item.wave === wave);
    if (!achievement || best < wave || claimed.has(wave)) return;
    claimed.add(wave);
    return { kind: achievement.kind, amount: achievement.amount };
}

export const dailyMissions = [
    { key: 'kills', name: '清剿异虫', goal: 50, icon: 'skull', kind: 'gold', amount: 100, hint: '累计击退 50 个敌人' },
    { key: 'waves', name: '坚守基地', goal: 10, icon: 'armor', kind: 'blueprints', amount: 10, hint: '累计守住 10 波进攻' },
    { key: 'objectives', name: '完成委托', goal: 3, icon: 'daily', kind: 'gold', amount: 180, hint: '手动领取 3 次战场任务奖励' },
] as const;
export type DailyKey = typeof dailyMissions[number]['key'];

type Category = 'combat' | 'supply' | 'recruit';
const categories = {
    kills: 'combat', earnOre: 'supply', spendOre: 'supply', earnOil: 'supply', spendOil: 'supply',
    hireTroop: 'recruit', hireMiner: 'recruit', hireDriller: 'recruit',
} as const satisfies Record<string, Category>;
function emptyReport(now: Date) {
    const date = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    return { date, combat: 0, supply: 0, recruit: 0, ore: 0 };
}
function emptyDaily() {
    return { kills: 0, waves: 0, claimed: [] as DailyKey[], supplies: [] as PassTrack[] };
}
type DailySave = ReturnType<typeof emptyReport> & ReturnType<typeof emptyDaily>;

/** Only counters and receipts persist. The wave, units and resources of a battle never enter this data. */
export class DailyTasks {
    private report = emptyReport(new Date());
    private progress = emptyDaily();

    restore(value?: Partial<DailySave>) {
        if (!value || value.date !== this.report.date) return;
        for (const key of ['combat', 'supply', 'recruit', 'ore', 'kills', 'waves'] as const) {
            const n = value[key];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) continue;
            if (key === 'kills' || key === 'waves') this.progress[key] = n;
            else this.report[key] = n;
        }
        if (Array.isArray(value.claimed)) {
            this.progress.claimed = dailyMissions.map(m => m.key).filter(k => value.claimed!.includes(k));
        }
        if (Array.isArray(value.supplies)) {
            this.progress.supplies = passTracks.filter(k => value.supplies!.includes(k));
        }
    }

    refresh(now = new Date()) {
        const fresh = emptyReport(now);
        if (fresh.date === this.report.date) return false;
        this.report = fresh;
        this.progress = emptyDaily();
        return true;
    }

    record(kind: keyof typeof categories, ore: number) {
        if (ore <= 0) return;
        this.refresh();
        this.report[categories[kind]]++;
        this.report.ore += ore;
    }

    advance(kills: number, waves: number) {
        if (kills <= 0 && waves <= 0) return;
        this.refresh();
        this.progress.kills += Math.max(0, kills);
        this.progress.waves += Math.max(0, waves);
    }

    get summary() { return this.report; }
    get save(): DailySave { return { ...this.report, ...this.progress }; }
    get missions() {
        return dailyMissions.map(mission => {
            const { key, goal } = mission;
            const value = key === 'objectives' ? this.report.combat + this.report.supply + this.report.recruit : this.progress[key];
            const claimed = this.progress.claimed.includes(key);
            return { ...mission, value, claimed, ready: value >= goal && !claimed };
        });
    }

    claim(key: DailyKey): Prize | undefined {
        this.refresh();
        const item = this.missions.find(m => m.key === key);
        if (!item?.ready) return;
        this.progress.claimed.push(key);
        return { kind: item.kind, amount: item.amount };
    }

    available(track: PassTrack) { return passTracks.includes(track) && !this.progress.supplies.includes(track); }
    supply(track: PassTrack): Prize | undefined {
        this.refresh();
        if (!this.available(track)) return;
        this.progress.supplies.push(track);
        return { kind: 'gold', amount: track === 'free' ? 50 : 150 };
    }
}
