import { accessoryKeys, accessoryLimit, accessoryMaxLevel } from './Accessories';
import { localDate } from './Rewards';
import type { AccessoryKey, AccessoryLevels } from './Accessories';

const costs = [5, 10, 15, 20, 25];
const maxFragments = costs.reduce((sum, cost) => sum + cost, 0);
const fragmentsPerDraw = 5;
export const accessoryTicketPrice = 30;
export const craftAdLimit = 3;

export class AccessoryCollection {
    tickets = 0;
    levels: AccessoryLevels = {};
    private sockets: (AccessoryKey | null)[] = [];
    private daily = { date: 0, used: 0 };
    private parts: AccessoryLevels = {};

    get equipped() { return this.sockets.filter((key): key is AccessoryKey => !!key); }
    get loadout(): readonly (AccessoryKey | null)[] { return this.sockets; }

    get save() {
        return { tickets: this.tickets, levels: { ...this.levels }, equipped: [...this.sockets],
            fragments: { ...this.parts }, daily: { ...this.daily } };
    }

    restore(raw: unknown) {
        const data = raw as Partial<AccessoryCollection['save']> | undefined;
        const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : 0;
        this.tickets = count(data?.tickets);
        this.levels = {};
        this.parts = {};
        for (const key of accessoryKeys) {
            const level = Math.min(accessoryMaxLevel, count(data?.levels?.[key]));
            if (level) this.levels[key] = level;
            const fragments = Math.min(maxFragments, count(data?.fragments?.[key]));
            if (fragments || level) this.parts[key] = fragments;
        }
        this.sockets = [];
        if (Array.isArray(data?.equipped)) {
            for (const key of data.equipped.slice(0, accessoryLimit)) {
                this.sockets.push(key && accessoryKeys.includes(key) && this.level(key) && !this.sockets.includes(key) ? key : null);
            }
        }
        this.daily = { date: count(data?.daily?.date), used: Math.min(1 + craftAdLimit, count(data?.daily?.used)) };
    }

    level(key: AccessoryKey) { return this.levels[key] ?? 0; }
    activateAllForTesting() {
        for (const key of accessoryKeys) {
            if (!this.level(key)) this.levels[key] = 1;
        }
    }

    fragments(key: AccessoryKey) { return this.parts[key] ?? 0; }
    upgradeCost(key: AccessoryKey) { return costs[this.level(key)] ?? 0; }
    private needed(key: AccessoryKey) { return costs.slice(this.level(key)).reduce((sum, cost) => sum + cost, 0); }

    get availableDraws() {
        return accessoryKeys.reduce((sum, key) => {
            const remaining = Math.max(0, this.needed(key) - this.fragments(key));
            return sum + Math.ceil(remaining / fragmentsPerDraw);
        }, 0);
    }

    dailyUsed(now = new Date()) {
        return this.daily.date === localDate(now) ? this.daily.used : 0;
    }

    craftDaily(ad: boolean, now = new Date(), random = Math.random) {
        const used = this.dailyUsed(now);
        if (ad !== (used > 0) || used >= 1 + craftAdLimit || !this.availableDraws) return [];
        this.daily = { date: localDate(now), used: used + 1 };
        return this.produce(1, random);
    }

    get batchSize() { return Math.min(this.tickets, this.availableDraws); }

    draw(count: number, random = Math.random) {
        if (!Number.isSafeInteger(count) || count <= 0 || count > this.batchSize) return [];
        this.tickets -= count;
        return this.produce(count, random);
    }

    private produce(count: number, random: () => number) {
        const rewards = new Map<AccessoryKey, number>();
        for (let i = 0; i < count; i++) {
            const pool = accessoryKeys.filter(key => this.fragments(key) < this.needed(key));
            const key = pool[Math.floor(random() * pool.length)];
            const amount = Math.min(fragmentsPerDraw, this.needed(key) - this.fragments(key));
            this.parts[key] = this.fragments(key) + amount;
            rewards.set(key, (rewards.get(key) ?? 0) + amount);
        }
        return Array.from(rewards, ([key, amount]) => ({ key, amount }));
    }

    upgrade(key: AccessoryKey) {
        const cost = this.upgradeCost(key);
        if (!cost || this.fragments(key) < cost) return false;
        this.parts[key] = this.fragments(key) - cost;
        this.levels[key] = this.level(key) + 1;
        return true;
    }

    equip(key: AccessoryKey, index?: number) {
        if (!this.level(key)) return false;
        const from = this.sockets.indexOf(key);
        if (index === undefined) {
            if (from >= 0) return false;
            index = this.sockets.indexOf(null);
            if (index < 0) index = this.sockets.length;
        }
        if (!Number.isInteger(index) || index < 0 || index >= accessoryLimit || index === from) return false;
        while (this.sockets.length <= index) this.sockets.push(null);
        if (from >= 0) this.sockets[from] = this.sockets[index];
        this.sockets[index] = key;
        return true;
    }

    unequip(key: AccessoryKey) {
        const index = this.sockets.indexOf(key);
        if (index < 0) return false;
        this.sockets[index] = null;
        return true;
    }
}
