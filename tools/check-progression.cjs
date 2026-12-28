const assert = require('node:assert/strict');
const { test } = require('node:test');
const { gameLoader } = require('./load-game.cjs');
const load = gameLoader();
const { Defense, upgrades, isSoldierKind } = load('./Defense');
const { bosses, planWave, enemyAt, finalWave } = load('./Waves');
const { claimAchievement, achievements, DailyTasks, passRewards, claimPass, passSummary } = load('./Rewards');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
const simulate = (game, seconds) => game.advance(seconds, 270, 248, 248);
function battle(levels = {}) {
    const profile = new Defense(() => 0);
    Object.assign(profile.levels, levels);
    const game = new Defense(() => 0);
    game.applyPermanentUpgrades(profile);
    return game;
}
function target(options = {}) {
    return { id: 1, kind: 'crawler', x: 160, y: 0, hp: 100, maxHp: 100, hit: 0, speed: 0, damage: 1, ...options };
}

test('Every forecast matches the actual roster, with or without air and enemy-count events', () => {
    assert.equal(finalWave, 1000);
    const encounters = new Set();
    for (let wave = 1; wave <= finalWave; wave++) {
        for (const aa of [true, false]) for (const extra of [true, false]) {
            const plan = planWave(wave, aa, extra);
            encounters.add(plan.formation);
            let commander = 0, air = 0;
            assert.ok(plan.count >= 20 && plan.pack >= 1 && plan.pack < plan.count);
            if (wave <= 10) assert.equal(plan.count, extra ? 22 : 20);
            for (let i = 0; i < plan.count; i++) {
                const creep = enemyAt(plan, i);
                if (creep.boss) {
                    commander++;
                    assert.equal(i, plan.pack);
                    assert.equal(creep.boss, plan.boss);
                    assert.ok(bosses[creep.boss] && !creep.airborne);
                }
                if (creep.airborne) {
                    assert.ok(aa && wave > 30);
                    air++;
                }
                if (wave <= 10) {
                    assert.equal(creep.hp, 5);
                    assert.equal(creep.damage, 1);
                }
                assert.ok(creep.hp > 0 && creep.damage > 0 && creep.speed > 0);
            }
            assert.equal(!!air, plan.hasFlyers, 'Air report on wave ' + wave);
            assert.equal(commander, Number(wave >= 20 && wave % 10 === 0));
        }
    }
    assert.equal(encounters.size, 6);
});

test('Opening monsters attack the base once per second and the base never attacks back', () => {
    const game = battle();
    game.wave = 1;
    game.squad = [];
    game.enemies = [target({ x: 30, hp: 5, maxHp: 5 })];
    simulate(game, 59 / 60);
    assert.equal(game.hp, 10);
    simulate(game, 1 / 60);
    assert.equal(game.hp, 9);
    simulate(game, 1);
    near(game.damageTaken, 2);
    assert.equal(game.enemies[0].hp, 5);
    assert.deepEqual(game.combat.breakdown, []);
});

test('A fresh profile with only rifles can earn the first camp, then start a clean run', () => {
    const game = battle();
    assert.deepEqual(game.unitOptions, ['rifle']);
    for (let i = 0; i < 3; i++) assert.equal(game.buy('capacity'), '');
    for (let i = 0; i < 14; i++) assert.equal(game.buy('rifle'), '');
    for (let i = 0; i < 10; i++) assert.equal(game.buy('armor'), '');
    for (let i = 0; i < 5; i++) assert.equal(game.buy('repair'), '');
    while (!game.finished && game.clearedWaves < 30 && game.time < 1500) {
        assert(!game.forecast.hasFlyers);
        simulate(game, 0.25);
    }
    assert.equal(game.clearedWaves, 30);
    assert.equal(game.bossesDefeated, 2);
    const fresh = battle({ barracks: 1 });
    assert.equal(fresh.wave, 0);
    assert.equal(fresh.squad.length, 1);
    assert.equal(fresh.kills + fresh.bossesDefeated + fresh.damageTaken, 0);
    assert.deepEqual(fresh.combat.breakdown, []);
    assert.ok(fresh.unitOptions.includes('flamer'));
});

test('Air warning updates during preparation, then the committed roster stays fixed', () => {
    const game = battle({ barracks: 1, damage: 4 });
    game.wave = 35;
    assert.equal(game.forecast.formation, 'sprint');
    assert.equal(game.buy('damage'), '');
    assert.equal(game.forecast.formation, 'air');
    assert.ok(game.needsAirDefense);
    assert.equal(game.buy('capacity'), '');
    assert.equal(game.buy('flamer'), '');
    assert(!game.needsAirDefense);
    const plan = game.forecast;
    assert(game.callNextWave());
    assert(!game.callNextWave());
    simulate(game, 1 / 60);
    assert.equal(game.wave, 36);
    assert.equal(game.forecast, plan);
    assert(!game.callNextWave());
    assert.equal(game.enemies.length + game.remaining, plan.count);
    const late = battle({ barracks: 1, damage: 4 });
    late.wave = 35;
    late.callNextWave();
    simulate(late, 1 / 60);
    late.buy('damage');
    assert(!late.forecast.hasFlyers);
    for (const camp of ['tankCamp', 'airCamp']) {
        assert(!battle({ [camp]: 1 }).canFieldAntiAir);
        assert(battle({ base: 2, [camp]: 1 }).canFieldAntiAir);
    }
});

test('Rolling a new event never rewrites the defeated wave size', () => {
    const game = battle();
    game.wave = 9;
    game.waveEvent = 'enemyCount';
    game.callNextWave();
    simulate(game, 1 / 60);
    assert.equal(game.waveSize, 22);
    game.remaining = 0;
    game.enemies[0].hp = 0;
    simulate(game, 1 / 60);
    assert.equal(game.forecast.wave, 11);
    assert.equal(game.forecast.count, 20);
    assert.equal(game.waveSize, 22);
});

test('Shell armor only reduces damage above 50%, and overkill never inflates statistics', () => {
    const game = battle();
    const boss = target({ boss: 'bulwark', kind: 'brute' });
    game.combat.hurt('rifle', boss, 40);
    near(boss.hp, 74);
    game.combat.hurt('rifle', boss, 50);
    near(boss.hp, 24 / 0.65);
    game.combat.hurt('tank3', boss, 999);
    game.combat.hurt('rifle', boss, 999);
    const rows = game.combat.breakdown;
    assert.equal(rows[0].kind, 'rifle');
    assert.equal(rows[1].kills, 1);
    assert.equal(rows[0].kills, 0);
    near(rows[0].damage + rows[1].damage, 100);
});

test('The hunter takes twice the distance per second at half health', () => {
    const game = battle();
    game.wave = 30;
    game.squad = [];
    const hunter = target({ boss: 'reaper', kind: 'brute', speed: 25 });
    game.enemies = [hunter];
    simulate(game, 1);
    near(hunter.x, 135);
    hunter.hp = 50;
    simulate(game, 1);
    near(hunter.x, 85);
});

test('Killing the brood mother delays clear and settlement until all four larvae die', () => {
    const game = battle({ base: 2 });
    game.wave = 40;
    game.squad = [];
    game.enemies = [target({ boss: 'brood', kind: 'brute' })];
    const before = game.ore;
    game.combat.hurt('fighter', game.boss, 500);
    simulate(game, 1 / 60);
    assert.equal(game.bossesDefeated, 1);
    assert.equal(game.kills, 1);
    assert.equal(game.clearedWaves, 39);
    assert.equal(game.enemies.length, 4);
    assert.equal(game.waveSize, planWave(40, false, false).count + 4);
    assert.ok(game.enemies.every(e => e.hatchling && e.hp > 0));
    near(game.ore - before, 140 + 1 / 60);
    for (const larva of game.enemies) game.combat.hurt('tank2', larva, 100);
    simulate(game, 1 / 60);
    assert.equal(game.kills, 5);
    assert.equal(game.clearedWaves, 40);
    assert.deepEqual(game.settlement, { gold: 405, blueprints: 200, oil: 200 });
});

test('A burn kill on the tick of defeat is credited once while the unfinished wave gives no bonus', () => {
    const game = battle();
    game.wave = 14;
    game.squad = [];
    game.hp = 0.5;
    const burning = target({ hp: 2 });
    game.enemies = [burning, target({ id: 2, x: 30, damage: 200 })];
    game.combat.condition(burning).burn = { remaining: 1, perSecond: 200, explosion: 0 };
    simulate(game, 1);
    assert.ok(game.lost);
    assert.equal(game.clearedWaves, 13);
    assert.equal(game.kills, 1);
    assert.deepEqual(game.combat.breakdown, [{ kind: 'flamer', damage: 2, kills: 1 }]);
    assert.deepEqual(game.settlement, { gold: 131, blueprints: 65, oil: 0 });
});

test('All ten unit shortcuts use the single-level cost curve, respect the cap and activate matching skills', () => {
    const model = new Defense(() => 0);
    Object.assign(model.levels, { base: 5, barracks: 5, tankCamp: 5, airCamp: 5,
        damage: 5, rate: 5, tankDamage: 2, airDamage: 2, infantryTraining: 1, tankTraining: 1, airTraining: 1,
        infantryMastery: 1, tankMastery: 1, airMastery: 1 });
    const kinds = Object.keys(upgrades).filter(isSoldierKind);
    for (const kind of kinds) {
        const singles = new Defense(() => 0);
        Object.assign(singles.levels, model.levels);
        singles.ore = model.ore = 100000;
        for (const [rank, level] of [10, 30, 50].entries()) {
            const offer = model.nextSkillUpgrade(kind);
            assert.equal(offer.target, level);
            const before = model.ore;
            assert.ok(model.upgradeUnit(kind, level + 1));
            assert.equal(model.ore, before);
            model.ore = offer.cost - 1;
            assert.equal(model.upgradeUnit(kind, level), '金币不足');
            assert.equal(model.ore, offer.cost - 1);
            model.ore = before;
            assert.equal(model.upgradeUnit(kind, level), '');
            for (let i = 0; i < offer.steps; i++) assert.equal(singles.upgradeUnit(kind), '');
            assert.equal(model.ore, before - offer.cost);
            assert.equal(model.ore, singles.ore);
            assert.equal(model.unitUpgrades[kind], level);
            assert.equal(model.unitSkillRank(kind), rank + 1);
            near(model.unitCombatStats(kind).damage, offer.damage);
        }
        assert.equal(model.nextSkillUpgrade(kind), undefined);
        assert.ok(model.upgradeUnit(kind));
    }
    const capped = new Defense(() => 0);
    assert.ok(capped.upgradeUnit('carrier', 10));
    assert.equal(capped.upgradeUnit('rifle', 10), '');
    assert.equal(capped.nextSkillUpgrade('rifle'), undefined);
    assert.ok(capped.upgradeUnit('rifle', 30));
    const deployed = battle();
    assert.equal(deployed.nextSkillUpgrade('rifle'), undefined);
    assert.ok(deployed.upgradeUnit('rifle', 10));
});

test('Manual objective payout and two-minute cooldown are on the battle clock', () => {
    const game = battle();
    game.timer = 500;
    game.mission = { kind: 'hireTroop', goal: 1, progress: 0, cooldown: 0 };
    const before = game.ore;
    assert.equal(game.buy('rifle'), '');
    assert.ok(game.objective.ready);
    assert.equal(game.ore, before - 25);
    assert.equal(game.claimObjective(), 75);
    assert.equal(game.claimObjective(), 0);
    assert.equal(game.ore, before + 50);
    simulate(game, 39 * 3);
    near(game.objective.cooldown, 3);
    simulate(game, 3);
    assert.equal(game.objective.cooldown, 0);
    assert.equal(game.objective.progress, 0);
    assert.equal(game.objective.ore, 110);
});

test('Pass receipts are separate, milestone-gated, and never paid twice after reload', () => {
    assert.equal(passRewards.length, 200);
    assert.deepEqual(passRewards.slice(-4).map(r => [r.wave, r.free, r.ad]),
        [[20, 5, 20], [15, 60, 200], [10, 40, 150], [5, 20, 100]]);
    const claims = new Set();
    assert.deepEqual(passSummary(4, claims), { first: -1, free: 0, ad: 0, next: 5 });
    assert.equal(claimPass(4, claims, 5, 'free'), undefined);
    assert.equal(claimPass(20, claims, 'allFree', 'ad'), undefined);
    assert.deepEqual(claimPass(20, claims, 5, 'ad'), { gold: 100, blueprints: 0, count: 1 });
    assert.deepEqual(claimPass(20, claims, 'allFree', 'free'), { gold: 120, blueprints: 5, count: 4 });
    const persisted = new Set(JSON.parse(JSON.stringify([...claims])));
    assert.equal(claimPass(20, persisted, 'allFree', 'free'), undefined);
    assert.equal(claimPass(20, persisted, 5, 'ad'), undefined);
    assert.deepEqual(passSummary(20, persisted), { first: 196, free: 0, ad: 3, next: 25 });
    assert.equal(claimPass(1000, persisted, 'allFree', 'free').count, 196);
    for (const row of passRewards) {
        if (row.wave !== 5) assert.equal(claimPass(1000, persisted, row.wave, 'ad').count, 1);
    }
    assert.equal(persisted.size, 400);
    assert.deepEqual(passSummary(1000, persisted), { first: -1, free: 0, ad: 0, next: 0 });
});

test('All achievement prizes require a completed wave and a manual claim', () => {
    assert.equal(achievements.length, 10);
    const claimed = new Set();
    for (const entry of achievements) {
        const { wave, kind, amount } = entry;
        assert.equal(claimAchievement(wave - 1, claimed, wave), undefined);
        assert.deepEqual(claimAchievement(wave, claimed, wave), { kind, amount });
        assert.equal(claimAchievement(1000, claimed, wave), undefined);
    }
    assert.equal(claimed.size, achievements.length);
});

test('Daily missions and supply gifts keep their own receipts and reset at local midnight', () => {
    const tasks = new DailyTasks();
    tasks.advance(49, 8);
    tasks.record('kills', 75);
    tasks.record('hireMiner', 110);
    tasks.record('earnOil', 0);
    assert(!tasks.missions.some(m => m.ready));
    assert.equal(tasks.claim('kills'), undefined);
    tasks.advance(1, 2);
    tasks.record('earnOil', 145);
    assert(tasks.missions.every(m => m.ready));
    assert.equal(tasks.summary.ore, 330);
    assert.deepEqual(tasks.supply('free'), { kind: 'gold', amount: 50 });
    assert.deepEqual(tasks.supply('ad'), { kind: 'gold', amount: 150 });
    assert.deepEqual(tasks.claim('kills'), { kind: 'gold', amount: 100 });
    assert.deepEqual(tasks.claim('waves'), { kind: 'blueprints', amount: 10 });
    assert.deepEqual(tasks.claim('objectives'), { kind: 'gold', amount: 180 });
    const restored = new DailyTasks();
    restored.restore(JSON.parse(JSON.stringify(tasks.save)));
    assert(restored.missions.every(m => m.claimed && !m.ready));
    assert.equal(restored.claim('objectives'), undefined);
    assert.equal(restored.supply('free'), undefined);
    assert.equal(restored.supply('ad'), undefined);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    assert(restored.refresh(tomorrow));
    assert(!restored.refresh(tomorrow));
    assert(restored.available('free') && restored.available('ad'));
    assert(restored.missions.every(m => !m.claimed && !m.ready && m.value === 0));
    assert.equal(restored.summary.ore, 0);
    const legacy = new DailyTasks();
    legacy.restore({ ...tasks.summary, kills: -1, waves: 0.5, claimed: ['fake'] });
    assert.equal(legacy.summary.ore, 330);
    assert.equal(legacy.save.kills + legacy.save.waves + legacy.save.claimed.length, 0);
    assert(legacy.missions.find(m => m.key === 'objectives').ready);
});

test('Audio settings, missing clips, simultaneous shots and destruction are handled independently', () => {
    const played = [], clips = [];
    const source = { isValid: true, playOneShot(clip, volume) {
        assert(volume > 0 && volume <= 1);
        played.push(clip.name);
    } };
    let late;
    const { Feedback } = gameLoader({ resources: { load(name, type, resolve) {
        if (name === 'sfx/notice') return resolve(new Error('unavailable'));
        const clip = { name, refs: 0, addRef() { this.refs++; }, decRef() { this.refs--; } };
        clips.push(clip);
        if (name === 'sfx/lost') late = () => resolve(null, clip);
        else resolve(null, clip);
    } } })('./Feedback');
    const fx = new Feedback();
    fx.load({ addComponent: () => source });
    assert.equal(source.playOnAwake, false);
    fx.play('notice');
    fx.play('reward');
    fx.play('reward', 999999);
    const shot = { type: 'shot' };
    fx.combat({ effects: [shot, { type: 'shot' }] });
    fx.combat({ effects: [shot] });
    fx.restore({ sound: false, numbers: 'bad', skipQuiet: true });
    assert.equal(fx.prefs.numbers, true);
    assert(fx.prefs.skipQuiet);
    fx.play('deploy');
    fx.combat({ effects: [{ type: 'strike' }] });
    fx.restore({ sound: true });
    fx.combat({ effects: [{ type: 'strike' }, { type: 'orbital' }] });
    fx.destroy();
    late();
    fx.play('lost');
    assert.deepEqual(played, ['sfx/reward', 'sfx/burst', 'sfx/damage']);
    assert(clips.every(clip => clip.refs === 0));
});

test('Settlement camp links, map costs and level requirements agree at all three milestones', () => {
    const { buildings, camps, openedCamps, buildingUpgrade } = load('./Buildings');
    const levels = { base: 1, barracks: 0, tankCamp: 0, airCamp: 0 };
    assert.deepEqual(openedCamps(levels, 0, 29), []);
    assert.deepEqual(openedCamps(levels, 0, 100), [...camps]);
    assert.deepEqual(openedCamps(levels, 30, 99), ['tankCamp']);
    for (const key of camps) {
        const { requiredWave, costs } = buildings[key];
        const achievement = achievements.find(entry => entry.icon === key);
        assert.equal(achievement.wave, requiredWave);
        assert.equal(achievement.amount, costs[0]);
        assert.deepEqual(openedCamps(levels, requiredWave - 1, requiredWave), [key]);
        assert.ok(buildingUpgrade(key, levels, requiredWave - 1, 500).reason);
        assert.ok(buildingUpgrade(key, levels, requiredWave, costs[0] - 1).reason);
        assert.deepEqual(buildingUpgrade(key, levels, requiredWave, costs[0]), { cost: costs[0], reason: '' });
        levels[key]++;
        assert.ok(buildingUpgrade(key, levels, 1000, 999).reason.includes('基地'));
    }
    assert.deepEqual(openedCamps(levels, 0, 1000), []);
    for (let i = 2; i <= 5; i++) {
        assert.equal(buildingUpgrade('base', levels, 0, 500).cost, buildings.base.costs[i - 2]);
        levels.base++;
        for (const key of camps) {
            assert.equal(buildingUpgrade(key, levels, 100, 500).reason, '');
            levels[key]++;
        }
    }
    for (const key of Object.keys(buildings)) assert.ok(buildingUpgrade(key, levels, 100, 500).reason);
});

test('10 and 100 level research transactions match single purchases and never partially spend', () => {
    const camps = { base: 3, barracks: 3, tankCamp: 3, airCamp: 3 };
    for (const key of battle(camps).researchOptions) for (const count of [10, 100]) {
        const multi = battle(camps), single = battle(camps);
        multi.levels[key] = single.levels[key] = 2;
        const cost = multi.cost(key, count);
        let ore = 0, oil = 0;
        for (let i = 0; i < count; i++) {
            const step = single.cost(key);
            ore += step.ore;
            oil += step.oil;
            single.ore = step.ore;
            single.oil = step.oil;
            assert.equal(single.buy(key), '');
        }
        assert.deepEqual(cost, { ore, oil });
        if (ore > Number.MAX_SAFE_INTEGER) {
            assert.ok(multi.buy(key, count));
            continue;
        }
        const currency = ore > 0 ? 'ore' : 'oil';
        multi[currency] = cost[currency] - 1;
        assert.ok(multi.buy(key, count));
        assert.equal(multi[currency], cost[currency] - 1);
        assert.equal(multi.levels[key], 2);
        multi[currency]++;
        multi.mission = { kind: ore > 0 ? 'spendOre' : 'spendOil', goal: cost[currency], progress: 0, cooldown: 0 };
        assert.equal(multi.buy(key, count), '');
        assert(multi.objective.ready);
        assert.equal(multi[currency], 0);
        assert.deepEqual(multi.levels, single.levels);
        assert.equal(multi.hp, single.hp);
        assert.equal(multi.description(key), single.description(key));
    }
});

test('Pending free research, unlocked tech, recruitment and permanent upgrades stay single purchases', () => {
    const game = battle({ base: 2, barracks: 1 });
    game.waveEvent = 'freeResearch';
    assert(!game.canBatchResearch);
    assert.equal(game.buy('armor', 100), '');
    const wallet = game.ore;
    assert.equal(game.levels.armor, 1);
    assert.equal(game.cost('armor', 100).ore, 0);
    game.waveEvent = 'none';
    assert.equal(game.researchSteps('armor', 100), 1);
    assert.equal(game.researchSteps('damage', 100), 100);
    assert.equal(game.buy('armor', 100), '');
    assert.equal(game.ore, wallet);
    assert.equal(game.levels.armor, 2);
    assert.equal(game.researchSteps('armor', 100), 100);
    for (const key of ['infantryTech', 'capacity', 'rifle']) {
        const old = game.levels[key];
        assert.equal(game.buy(key, 100), '');
        assert.equal(game.levels[key], old + 1);
    }
    assert.ok(game.buy('infantryTech'));
    const profile = new Defense(() => 0);
    assert.equal(profile.buy('armor', 100), '');
    assert.equal(profile.levels.armor, 1);
});
