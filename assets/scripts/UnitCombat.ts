import type { Defense, Enemy, Effect, Soldier, SoldierKind } from './Defense';
import { shellReduction } from './Waves';
import { SkillRank, skillTuning as spec } from './UnitSkills';

type Point = { x: number; y: number };
type Weapon = {
    targets?: 'ground' | 'air'; style?: Effect['style']; directTargets?: number; splash?: number;
};
type Shot = {
    shooter: Soldier; target: Enemy; weapon: Weapon; rank: SkillRank; range: number; damage: number;
};
type Conditions = {
    burn?: { remaining: number; perSecond: number; explosion: number };
    slow?: { until: number; ratio: number };
    exposedUntil?: number;
    pushImmuneUntil?: number;
};
type UnitState = {
    heat: number; lastShot: number; shots: number; charge: number;
    wingCooldown: number; wingHits: number;
};
type Explosion = Point & { radius: number; damage: number };
type World = Pick<Defense, 'enemies' | 'effects' | 'time'>;
const ground: Weapon = { targets: 'ground' };
const anyTarget: Weapon = {};
const epsilon = 1e-8;
const distance2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function canTarget(weapon: Weapon, enemy: Enemy) {
    return enemy.hp > 0 && !enemy.entering && (!weapon.targets || weapon.targets === (enemy.airborne ? 'air' : 'ground'));
}

export function isHeavy(enemy: Enemy) {
    return enemy.kind === 'brute' || !!enemy.enlarged;
}

export function wingPosition(carrier: Soldier, index: number, time: number) {
    const angle = time * 1.85 + carrier.postAngle + index * Math.PI;
    return { x: carrier.x + Math.cos(angle) * 29, y: carrier.y + Math.sin(angle) * 20 - 3 };
}

/** One instance per battle. Effects expire on simulation time and never enter a permanent save. */
export class UnitCombat {
    private readonly report = new Map<SoldierKind, { kind: SoldierKind; damage: number; kills: number }>();
    get breakdown() {
        return Array.from(this.report.values()).sort((a, b) => b.damage - a.damage);
    }

    private readonly conditions = new WeakMap<Enemy, Conditions>();
    private readonly units = new WeakMap<Soldier, UnitState>();
    private readonly echoes: (Explosion & { due: number })[] = [];
    private readonly detonations: Explosion[] = [];

    constructor(private world: World, private rangeUnit: number) {}

    status(enemy: Enemy) { return this.conditions.get(enemy); }
    state(unit: Soldier) { return this.units.get(unit); }

    private condition(enemy: Enemy) {
        let data = this.conditions.get(enemy);
        if (!data) {
            data = {};
            this.conditions.set(enemy, data);
        }
        return data;
    }

    private unitState(unit: Soldier) {
        let data = this.units.get(unit);
        if (!data) {
            data = { heat: 0, lastShot: -Infinity, shots: 0, charge: 0, wingCooldown: 0, wingHits: 0 };
            this.units.set(unit, data);
        }
        return data;
    }

    private nearest(center: Point, radius: number, weapon: Weapon, exclude?: Enemy | Enemy[]) {
        let best: Enemy | undefined;
        let closest = radius * radius + epsilon;
        for (const enemy of this.world.enemies) {
            if (!canTarget(weapon, enemy) || (Array.isArray(exclude) ? exclude.includes(enemy) : enemy === exclude)) continue;
            const d = distance2(center, enemy);
            if (d < closest) {
                best = enemy;
                closest = d;
            }
        }
        return best;
    }

    private slow(enemy: Enemy, ratio: number, seconds: number) {
        if (enemy.hp <= 0) return;
        const state = this.condition(enemy);
        state.slow = { until: this.world.time + seconds, ratio };
    }

    /** Account for the last fraction of a slow even on a large speed-up step. */
    movementMultiplier(enemy: Enemy, dt: number) {
        const slow = this.conditions.get(enemy)?.slow;
        if (!slow || dt <= 0) return 1;
        const active = Math.min(dt, Math.max(0, slow.until - (this.world.time - dt)));
        return 1 - slow.ratio * active / dt;
    }

    private hurt(source: SoldierKind, enemy: Enemy, damage: number, execute = 0, flash = true) {
        if (enemy.hp <= 0 || enemy.entering) return 0;
        const state = this.conditions.get(enemy);
        if ((state?.exposedUntil ?? 0) > this.world.time) damage *= 1 + spec.elite.vulnerability;
        const before = enemy.hp;
        if (enemy.boss === 'bulwark' && before > enemy.maxHp / 2) {
            // Only the part of the hit above half health passes through intact armor.
            const shielded = Math.min(damage, (before - enemy.maxHp / 2) / (1 - shellReduction));
            damage -= shielded * shellReduction;
        }
        // Fractional damage accumulates across ticks. A rounding remnant must not
        // keep a target alive or suppress its on-death effect on the last tick.
        const remaining = before - damage;
        enemy.hp = remaining <= enemy.maxHp * execute + epsilon ? 0 : remaining;
        if (flash) enemy.hit = 0.14;
        if (enemy.hp === 0 && state?.burn?.explosion) {
            this.detonations.push({ x: enemy.x, y: enemy.y, radius: spec.flamer.radius * this.rangeUnit,
                damage: state.burn.explosion });
        }
        let row = this.report.get(source);
        if (!row) {
            row = { kind: source, damage: 0, kills: 0 };
            this.report.set(source, row);
        }
        row.damage += before - enemy.hp;
        if (!enemy.hp) row.kills++;
        return before - enemy.hp;
    }

    private impact(type: Effect['type'], point: Point, time: number, radius?: number) {
        this.world.effects.push({ type, x: point.x, y: point.y, toX: point.x, toY: point.y, time, radius });
    }

    private line(type: Effect['type'], from: Point, to: Point, style?: Effect['style'], offset = 0) {
        this.world.effects.push({ type, x: from.x, y: from.y + offset, toX: to.x, toY: to.y,
            time: type === 'arc' ? 0.18 : 0.115, style });
    }

    private hit(source: SoldierKind, enemy: Enemy, damage: number, style?: Effect['style'], radius?: number, execute?: number) {
        const dealt = this.hurt(source, enemy, damage, execute);
        if (dealt > 0) this.world.effects.push({ type: 'hit', x: enemy.x, y: enemy.y, toX: 0, toY: 0,
            time: 0.22, style, radius, damage: dealt });
    }

    private area(source: SoldierKind, center: Point, radius: number, weapon: Weapon, damage: number, except?: Enemy,
        after?: (enemy: Enemy) => void) {
        for (const enemy of this.world.enemies) {
            if (enemy === except || !canTarget(weapon, enemy) || distance2(center, enemy) > radius * radius) continue;
            this.hurt(source, enemy, damage);
            if (after && enemy.hp > 0) after(enemy);
        }
    }

    /** Queue instead of recursing. Each enemy can cross zero health only once. */
    resolveDeaths() {
        for (let i = 0; i < this.detonations.length; i++) {
            const blast = this.detonations[i];
            this.impact('detonate', blast, 0.32, blast.radius);
            this.area('flamer', blast, blast.radius, anyTarget, blast.damage);
        }
        this.detonations.length = 0;
    }

    step(dt: number) {
        for (const enemy of this.world.enemies) {
            enemy.hit = Math.max(0, enemy.hit - dt);
            const status = this.conditions.get(enemy);
            if (status?.burn) {
                const burn = status.burn;
                const elapsed = Math.min(dt, burn.remaining);
                this.hurt('flamer', enemy, burn.perSecond * elapsed, 0, false);
                burn.remaining -= elapsed;
                if (burn.remaining <= epsilon) status.burn = undefined;
            }
        }
        for (let i = this.echoes.length - 1; i >= 0; i--) {
            const echo = this.echoes[i];
            if (echo.due > this.world.time + epsilon) continue;
            this.echoes.splice(i, 1);
            this.impact('aftershock', echo, 0.32, echo.radius);
            this.area('tank2', echo, echo.radius, ground, echo.damage, undefined, enemy => this.push(enemy));
        }
        this.resolveDeaths();
    }

    prepare(soldier: Soldier, rank: SkillRank, dt: number) {
        if (soldier.kind === 'tank' && rank >= 3) {
            const state = this.unitState(soldier);
            state.charge = Math.min(spec.tank.chargeTime * spec.tank.reserve, state.charge + dt);
        } else if (soldier.kind === 'tank3' && rank) {
            const state = this.unitState(soldier);
            if (this.world.time - state.lastShot >= spec.tank3.expiry - epsilon) state.heat = 0;
        }
    }

    /** A continuous cone has no discrete attacks, so all its damage scales with actual firing time. */
    burn(shooter: Soldier, range: number, halfAngle: number, damage: number, rank: SkillRank, duration: number) {
        const vx = Math.cos(shooter.facing), vy = Math.sin(shooter.facing);
        const edge = Math.cos(halfAngle);
        for (const enemy of this.world.enemies) {
            if (!canTarget(ground, enemy)) continue;
            const dx = enemy.x - shooter.x, dy = enemy.y - shooter.y;
            const distance = Math.hypot(dx, dy);
            if (distance > range + 1e-6 || dx * vx + dy * vy + epsilon < distance * edge) continue;
            if (rank >= 2) this.slow(enemy, spec.elite.slow, spec.elite.slowDuration);
            if (rank >= 3) this.condition(enemy).exposedUntil = this.world.time + spec.elite.duration;
            this.hurt('elite', enemy, damage);
        }
        this.world.effects.push({ type: 'flame', x: shooter.x, y: shooter.y,
            toX: shooter.x + vx * range, toY: shooter.y + vy * range, time: duration, halfAngle });
    }

    private rifleRound(shot: Shot, target: Enemy, power: number, offset = 0) {
        const { shooter, rank, range } = shot;
        this.line('shot', shooter, target, undefined, offset);
        this.hit(shooter.kind, target, power);
        if (!rank) return;
        const vx = Math.cos(shooter.facing), vy = Math.sin(shooter.facing);
        const dx = target.x - shooter.x, dy = target.y - shooter.y, length = Math.hypot(dx, dy);
        const ux = length ? dx / length : vx, uy = length ? dy / length : vy;
        const halfWidth = spec.rifle.width * this.rangeUnit / 2;
        let first: Enemy | undefined, second: Enemy | undefined;
        let firstDist = Infinity, secondDist = Infinity;
        for (const enemy of this.world.enemies) {
            if (enemy === target || !canTarget(ground, enemy)) continue;
            const x = enemy.x - shooter.x, y = enemy.y - shooter.y;
            const d = x * ux + y * uy;
            if (d <= length || x * x + y * y > range * range || Math.abs(x * uy - y * ux) > halfWidth) continue;
            if (d < firstDist) {
                second = first;
                secondDist = firstDist;
                first = enemy;
                firstDist = d;
            } else if (d < secondDist) {
                second = enemy;
                secondDist = d;
            }
        }
        if (!first) return;
        this.line('pierce', target, rank >= 2 && second ? second : first);
        this.hit(shooter.kind, first, power * (rank >= 2 ? 1 : spec.rifle.pierce));
        if (rank >= 2 && second) this.hit(shooter.kind, second, power);
    }

    private ignite(enemy: Enemy, power: number, rank: SkillRank) {
        const state = this.condition(enemy);
        state.burn = {
            remaining: spec.flamer.duration, perSecond: power * spec.flamer.dps,
            explosion: rank >= 3 ? power * spec.flamer.explosion : 0,
        };
    }

    private fireball({ shooter, target, damage, rank }: Shot) {
        if (rank) this.ignite(target, damage, rank);
        this.line('shot', shooter, target, 'flame');
        this.hit(shooter.kind, target, damage, 'flame');
        if (rank < 2) return;
        const affected = [target];
        for (let i = 0; i < spec.flamer.spread; i++) {
            const neighbor = this.nearest(target, spec.flamer.radius * this.rangeUnit, anyTarget, affected);
            if (!neighbor) break;
            affected.push(neighbor);
            this.line('shot', target, neighbor, 'flame');
            this.ignite(neighbor, damage, rank);
        }
    }

    private rockets({ shooter, target, damage, rank, weapon, range }: Shot) {
        const count = rank ? spec.heavy.rockets : weapon.directTargets!;
        const targets = [target];
        while (targets.length < count) {
            const next = this.nearest(shooter, range, weapon, targets);
            if (!next) break;
            targets.push(next);
        }
        const radius = rank >= 3 ? spec.heavy.radius * this.rangeUnit : undefined;
        // Resolve all primary impacts before splash so the volley can hit every assigned enemy.
        for (const enemy of targets) {
            this.line('shot', shooter, enemy, 'shell');
            this.hit(shooter.kind, enemy, damage, 'shell', radius);
        }
        let extras = 0;
        if (rank >= 2) {
            for (let i = targets.length; i < count && target.hp > 0; i++) {
                this.line('shot', shooter, target, 'shell', [7, -7, 13][extras++]);
                this.hit(shooter.kind, target, damage * spec.heavy.focus, 'shell');
            }
        }
        if (radius) {
            for (const enemy of targets) {
                const power = enemy === target ? 1 + extras * spec.heavy.focus : 1;
                this.area(shooter.kind, enemy, radius, weapon, damage * power * spec.heavy.splash, enemy);
            }
        }
    }

    private flak({ shooter, target, damage, range, weapon, rank }: Shot) {
        const data = spec.tank;
        const state = rank >= 3 ? this.unitState(shooter) : undefined;
        const stored = state ? Math.floor((state.charge + epsilon) / data.chargeTime) : 0;
        const radius = rank ? data.radius * this.rangeUnit : undefined;
        const slow = rank >= 2 ? (enemy: Enemy) => this.slow(enemy, data.slow, data.slowDuration) : undefined;
        let fired = 0;
        for (let i = 0; i <= stored; i++) {
            const next = target.hp > 0 ? target : this.nearest(shooter, range, weapon);
            if (!next) break;
            this.line('shot', shooter, next, 'shell', i === 0 ? 0 : i === 1 ? -9 : 9);
            this.hit(shooter.kind, next, damage, 'shell', radius);
            if (slow) slow(next);
            if (radius) this.area(shooter.kind, next, radius, weapon, damage * data.splash, next, slow);
            fired++;
        }
        // Keep unused missiles when the first hit has already cleared the sky.
        if (state) state.charge = (stored - Math.max(0, fired - 1)) * data.chargeTime;
    }

    private push(enemy: Enemy) {
        if (enemy.hp <= 0) return;
        const state = this.condition(enemy);
        if ((state.pushImmuneUntil ?? 0) > this.world.time + epsilon) return;
        const length = Math.hypot(enemy.x, enemy.y);
        if (length < epsilon) return;
        const scale = 1 + spec.tank2.push * this.rangeUnit / length;
        enemy.x *= scale;
        enemy.y *= scale;
        state.pushImmuneUntil = this.world.time + spec.tank2.immunity;
    }

    private siege({ shooter, target, damage, weapon, rank }: Shot) {
        const data = spec.tank2;
        const radius = weapon.splash! * (rank ? 1 + data.radiusBonus : 1);
        const center = { x: target.x, y: target.y };
        this.line('shot', shooter, center, 'shell');
        this.hit(shooter.kind, target, damage, 'shell', radius);
        this.area(shooter.kind, center, radius, weapon, damage * 0.55, target, rank >= 2 ? enemy => this.push(enemy) : undefined);
        if (rank >= 2) this.push(target);
        if (rank >= 3) {
            this.echoes.push({ ...center, radius, damage: damage * data.echo, due: this.world.time + data.delay });
            this.impact('warning', center, data.delay, radius);
        }
    }

    private gatling({ shooter, target, damage, weapon, rank, range }: Shot) {
        this.line('shot', shooter, target, 'shell');
        this.hit(shooter.kind, target, damage, 'shell');
        if (!rank) return 1;
        const state = this.unitState(shooter);
        const data = spec.tank3;
        state.lastShot = this.world.time;
        state.heat = Math.min(state.heat + 1, data.stacks);
        state.shots++;
        const interval = rank >= 3 ? data.salvoInterval : data.interval;
        if (rank >= 2 && state.shots % interval === 0) {
            const count = rank >= 3 ? data.salvo : data.missiles;
            const selected: Enemy[] = [];
            for (let i = 0; i < count; i++) {
                const next = this.nearest(shooter, range, weapon, selected) ?? this.nearest(shooter, range, weapon);
                if (!next) break;
                selected.push(next);
                this.line('shot', shooter, next, 'shell', (i % 2 ? -1 : 1) * (8 + Math.floor(i / 2) * 7));
                this.hit(shooter.kind, next, damage * data.power, 'shell');
            }
        }
        return 1 / (1 + state.heat * data.speed);
    }

    private lightning({ shooter, target, damage, weapon, rank }: Shot) {
        this.line('shot', shooter, target, 'air');
        this.hit(shooter.kind, target, damage, 'air');
        if (!rank) return 1;
        const data = spec.fighter;
        const struck = [target];
        const count = rank >= 2 ? data.jumps : 1;
        for (let i = 0; i < count; i++) {
            const from = struck[i];
            const next = this.nearest(from, data.radius * this.rangeUnit, weapon, struck);
            if (!next) break;
            struck.push(next);
            this.line('arc', from, next);
            this.hit(shooter.kind, next, damage * data.chain, 'air');
        }
        return rank >= 3 && struck.some(enemy => enemy.hp <= 0) ? data.killCooldown : 1;
    }

    private hunt({ shooter, target, damage, rank }: Shot) {
        const data = spec.fighter2;
        const heavy = rank && isHeavy(target);
        const bonus = rank >= 2 ? Math.min(damage * data.cap, target.maxHp * data.health) : 0;
        const power = damage * (heavy ? 1 + data.bonus : 1) + bonus;
        this.line('shot', shooter, target, 'air');
        this.hit(shooter.kind, target, power, 'air', undefined, rank >= 3 ? data.execute : 0);
        if (heavy || (rank >= 3 && target.hp <= 0)) this.impact('lockOn', target, 0.3);
    }

    /** Launched craft use the carrier's command radius, but their own timer and targets. */
    wings(carrier: Soldier, rank: SkillRank, range: number, damage: number, dt: number, speed = 1) {
        const state = this.unitState(carrier);
        // Carry only the overrun of a running timer. A newly launched or idle wing fires immediately.
        state.wingCooldown = state.wingCooldown > 0 ? state.wingCooldown - dt * speed : 0;
        if (state.wingCooldown > epsilon) return;
        const data = spec.carrier;
        const count = rank >= 2 ? data.wings : 1;
        let previous: Enemy | undefined;
        for (let i = 0; i < count; i++) {
            const enemy: Enemy | undefined = this.nearest(carrier, range, anyTarget, previous)
                ?? (previous && previous.hp > 0 ? previous : undefined);
            if (!enemy) break;
            previous = enemy;
            this.line('shot', wingPosition(carrier, i, this.world.time), enemy, 'air');
            this.hit('carrier', enemy, damage * data.shot, 'air');
            if (rank >= 3 && ++state.wingHits >= data.hits) {
                state.wingHits = 0;
                const radius = data.radius * this.rangeUnit;
                this.impact('orbital', enemy, 0.4, radius);
                this.area('carrier', enemy, radius, anyTarget, damage * data.orbital);
            }
        }
        state.wingCooldown = previous ? data.interval + Math.min(0, state.wingCooldown) : 0;
    }

    /** Return the multiplier for this soldier's next firing interval. */
    fire(shot: Shot): number {
        const { shooter, target, weapon, rank, range, damage } = shot;
        switch (shooter.kind) {
            case 'rifle': {
                this.rifleRound(shot, target, damage);
                if (rank >= 3) {
                    const next = this.nearest(shooter, range, weapon, target) ?? (target.hp > 0 ? target : undefined);
                    if (next) this.rifleRound(shot, next, damage * spec.rifle.extraShot, -6);
                }
                break;
            }
            case 'flamer': this.fireball(shot); break;
            case 'heavy': this.rockets(shot); break;
            case 'tank': this.flak(shot); break;
            case 'tank2': this.siege(shot); break;
            case 'tank3': return this.gatling(shot);
            case 'fighter': return this.lightning(shot);
            case 'fighter2': this.hunt(shot); break;
            case 'carrier': {
                this.line('shot', shooter, target, 'air');
                this.hit(shooter.kind, target, damage, 'air', weapon.splash);
                this.area(shooter.kind, target, weapon.splash!, weapon, damage * 0.55, target);
                break;
            }
        }
        return 1;
    }
}
