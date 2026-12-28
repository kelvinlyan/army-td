import { finalWave } from './Waves';
import { buildings } from './Buildings';

export const startingWallet = { gold: 500, blueprints: 150, diamonds: 900 };
export type RewardKind = 'gold' | 'blueprints';
export type Prize = { kind: RewardKind; amount: number };
export type PassTrack = 'free' | 'ad';
export const dailySupplyGold = { free: 50, ad: 150 } as const;
const dailyProducts = [
    { id: 'goldGift', kind: 'gold', amount: dailySupplyGold.ad, price: 0 },
    { id: 'goldSmall', kind: 'gold', amount: 5000, price: 150 },
    { id: 'goldLarge', kind: 'gold', amount: 10000, price: 300 },
    { id: 'plansGift', kind: 'blueprints', amount: 10, price: 0 },
    { id: 'plansSmall', kind: 'blueprints', amount: 30, price: 150 },
    { id: 'plansLarge', kind: 'blueprints', amount: 60, price: 300 },
] as const;
type ProductId = typeof dailyProducts[number]['id'];
export type ShopPayment = 'free' | 'ad' | 'diamonds';
type ShopSave = { date: number; diamonds: number; resetUsed: boolean; freeGoldClaimed: boolean; sold: ProductId[] };

export function localDate(now: Date) {
    return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export class DailyShop {
    private stock: ShopSave;

    constructor(now = new Date()) {
        this.stock = { date: localDate(now), diamonds: startingWallet.diamonds, resetUsed: false, freeGoldClaimed: false, sold: [] };
    }

    get save() { return { ...this.stock, sold: [...this.stock.sold] }; }
    get diamonds() { return this.stock.diamonds; }
    get resetUsed() { return this.stock.resetUsed; }
    get freeGoldAvailable() { return !this.stock.resetUsed && !this.stock.freeGoldClaimed; }

    restore(value?: Partial<ShopSave>, legacySupplies: readonly PassTrack[] = []) {
        if (!value) {
            this.stock.freeGoldClaimed = legacySupplies.includes('free');
            if (legacySupplies.includes('ad')) this.stock.sold = ['goldGift'];
            return;
        }
        if (typeof value.diamonds === 'number' && Number.isSafeInteger(value.diamonds) && value.diamonds >= 0) {
            this.stock.diamonds = value.diamonds;
        }
        if (value.date !== this.stock.date) return;
        this.stock.resetUsed = value.resetUsed === true;
        this.stock.freeGoldClaimed = value.freeGoldClaimed === true;
        if (Array.isArray(value.sold)) this.stock.sold = dailyProducts.map(product => product.id).filter(id => value.sold!.includes(id));
    }

    refresh(now = new Date()) {
        const date = localDate(now);
        if (date === this.stock.date) return false;
        this.stock = { date, diamonds: this.diamonds, resetUsed: false, freeGoldClaimed: false, sold: [] };
        return true;
    }

    reset(now = new Date()) {
        this.refresh(now);
        if (this.stock.resetUsed) return false;
        this.stock.resetUsed = true;
        this.stock.sold = [];
        return true;
    }

    get offers() {
        return dailyProducts.map(product => {
            const free = product.id === 'goldGift' && this.freeGoldAvailable;
            const payment: ShopPayment = free ? 'free' : product.price ? 'diamonds' : 'ad';
            return {
                ...product, payment, amount: free ? dailySupplyGold.free : product.amount,
                sold: !free && this.stock.sold.includes(product.id),
            };
        });
    }

    purchase(id: ProductId, payment: ShopPayment, now = new Date()): Prize | undefined {
        this.refresh(now);
        const offer = this.offers.find(product => product.id === id);
        if (!offer || offer.sold || offer.payment !== payment || this.diamonds < offer.price) return;
        this.stock.diamonds -= offer.price;
        if (payment === 'free') this.stock.freeGoldClaimed = true;
        else this.stock.sold.push(id);
        return { kind: offer.kind, amount: offer.amount };
    }
}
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
    { key: 'objectives', name: '完成委托', goal: 3, icon: 'daily', kind: 'gold', amount: 180, hint: '完成 3 次战场任务' },
] as const;
export type DailyKey = typeof dailyMissions[number]['key'];

type Category = 'combat' | 'supply' | 'recruit';
const categories = {
    kills: 'combat', earnOre: 'supply', spendOre: 'supply', earnOil: 'supply', spendOil: 'supply',
    hireTroop: 'recruit', hireMiner: 'recruit', hireDriller: 'recruit',
} as const satisfies Record<string, Category>;
function emptyReport(now: Date) {
    return { date: localDate(now), combat: 0, supply: 0, recruit: 0, ore: 0 };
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
        return { kind: 'gold', amount: dailySupplyGold[track] };
    }
}
