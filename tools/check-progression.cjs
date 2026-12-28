const assert = require('node:assert/strict');
const { test } = require('node:test');
const { gameLoader } = require('./load-game.cjs');
const load = gameLoader();
const { Defense, upgrades, isSoldierKind, stationPoint } = load('./Defense');
const { accessoryKeys, accessoryLimit, accessorySpecs, sanitizeAccessories } = load('./Accessories');
const { bosses, planWave, enemyAt, finalWave, openingSeconds, waveSeconds } = load('./Waves');
const { claimAchievement, achievements, DailyShop, DailyTasks, passRewards, claimPass, passSummary } = load('./Rewards');
const { planNicknameChange, playerProgress, restoreIdentity } = load('./PlayerIdentity');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
const simulate = (game, seconds) => game.advance(seconds, 270, 248, 248);
function battle(levels = {}, accessories = [], accessoryLevels) {
    const profile = new Defense(() => 0);
    Object.assign(profile.levels, levels);
    const game = new Defense(() => 0, () => 1);
    game.applyPermanentUpgrades(profile, accessories, accessoryLevels);
    return game;
}
function target(options = {}) {
    return { id: 1, kind: 'crawler', x: 160, y: 0, hp: 100, maxHp: 100, hit: 0, speed: 0, damage: 1, ...options };
}

test('Troops station closer to base and wait for a spawned enemy to enter the visible field', () => {
    const game = battle();
    const rifle = game.squad[0];
    near(Math.hypot(rifle.x, rifle.y), 98);

    game.roundRemaining = 0;
    game.step(1 / 60, 270, 248, 248);
    const enemy = game.enemies[0];
    assert.equal(enemy.entering, true);
    assert.ok(Math.abs(enemy.y) > 248 || Math.abs(enemy.x) > 270);
    game.timer = 100;
    enemy.hp = enemy.maxHp = 1;
    rifle.x = enemy.x * 0.7;
    rifle.y = enemy.y * 0.7;

    game.step(1 / 60, 270, 248, 248);
    assert.equal(enemy.hp, 1);
    assert.equal(game.kills, 0);

    for (let i = 0; i < 180 && enemy.entering; i++) game.step(1 / 60, 270, 248, 248);
    assert.equal(enemy.entering, false);
    assert.ok(Math.abs(enemy.x) <= 252 && Math.abs(enemy.y) <= 230);
    assert.equal(game.kills, 1);
});

test('Resource buildings grant opening and wave bonuses without using population or increasing worker prices', () => {
    const profile = new Defense(() => 0);
    Object.assign(profile.levels, { base: 5, goldMine: 5, oilRefinery: 5 });
    const game = new Defense(() => 0);
    const original = { ore: game.ore, oil: battle().oil, population: game.population, price: game.cost('miner').ore };
    game.applyPermanentUpgrades(profile);
    assert.equal(game.ore, original.ore + 100);
    assert.equal(game.oil, original.oil + 100);
    assert.equal(game.workerCount('miner'), 1);
    assert.equal(game.workerCount('driller'), 1);
    near(game.oreRate, 2.4);
    near(game.oilRate, 2.4);
    assert.equal(game.population, original.population);
    assert.equal(game.cost('miner').ore, original.price);

    game.wave = 3;
    game.timer = 10;
    game.roundRemaining = 1 / 60;
    game.enemies = [target({ hp: 0 })];
    const supply = game.waveSupply(3);
    game.step(1 / 60, 270, 248, 248);
    near(game.ore, original.ore + 100 + 4 + supply.ore + 1000 + 2.4 / 60);
    near(game.oil, original.oil + 100 + supply.oil + 1000 + 2.4 / 60);
    assert.equal(game.workerCount('miner'), 2);
    assert.equal(game.workerCount('driller'), 2);
    assert.equal(game.population, original.population);
    const settledOre = game.ore;
    game.step(0, 270, 248, 248);
    assert.equal(game.ore, settledOre);
    assert.equal(game.buy('miner'), '');
    assert.equal(game.population, original.population + 1);
    assert.equal(game.workerCount('miner'), 3);
    near(game.oreRate, 4.8);

    const restored = new Defense();
    restored.restore(game.serialize());
    assert.equal(restored.oil, game.oil);
    assert.equal(restored.workerCount('miner'), 3);
    assert.equal(restored.population, game.population);
    near(restored.oilRate, game.oilRate);
    const oilAtBaseOne = battle({ oilRefinery: 1 });
    assert.equal(oilAtBaseOne.oil, battle().oil + 100);
    assert.equal(oilAtBaseOne.oilUnlocked, false);
    assert.equal(oilAtBaseOne.workerCount('driller'), 0);
});

test('Resource wave probabilities and bounty tiers award only the eligible resources', () => {
    const closeWave = game => {
        game.wave = 3;
        game.timer = 10;
        game.roundRemaining = 1 / 60;
        game.remaining = 0;
        game.enemies = [target({ hp: 0 })];
        const before = { ore: game.ore + game.oreRate / 60, oil: game.oil + game.oilRate / 60 };
        game.step(1 / 60, 270, 248, 248);
        return { ore: Math.round(game.ore - before.ore), oil: Math.round(game.oil - before.oil) };
    };
    const resource = battle({ base: 5, goldMine: 3, oilRefinery: 3 });
    resource.random = () => 0.05;
    const supply = resource.waveSupply(3);
    assert.deepEqual(closeWave(resource), { ore: supply.ore + 4, oil: supply.oil });
    resource.random = () => 0.049;
    assert.deepEqual(closeWave(resource), { ore: supply.ore + 1004, oil: supply.oil + 1000 });
    assert.equal(resource.workerCount('miner'), 1);
    assert.equal(resource.workerCount('driller'), 1);

    for (const [level, rolls, expected] of [
        [1, [], [5, 0]],
        [2, [], [5, 1]],
        [3, [0.099], [15, 1]],
        [4, [0.1, 0.099], [5, 11]],
        [5, [0.1, 0.1, 0.199], [15, 11]],
        [5, [0.1, 0.1, 0.2], [5, 1]],
        [5, [0, 0, 0], [25, 21]],
    ]) {
        const game = battle({ base: 5, bountyCenter: level });
        game.wave = 3;
        game.remaining = 1;
        game.timer = 10;
        game.enemies = [target({ hp: 0 })];
        game.random = () => rolls.shift() ?? 0.9;
        const before = [game.ore, game.oil];
        game.step(0, 270, 248, 248);
        game.step(0, 270, 248, 248);
        assert.deepEqual([game.ore - before[0], game.oil - before[1]], expected);
        assert.equal(game.kills, 1);
    }
});

test('Support buildings upgrade from old saves and offline gold observes the hourly rate and cap', () => {
    const storage = new Map();
    const { Outpost } = gameLoader({
        _decorator: { ccclass: () => target => target, property: () => () => {} },
        Component: class {}, Color: class { fromHEX() { return this; } },
        sys: { localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } },
    })('./Outpost');
    const { supportBuildings, offlineProduction } = load('./Buildings');
    const profile = new Outpost();
    profile.layout = () => {};
    const legacy = JSON.parse(profile.profile.serialize());
    legacy.oil = 5000;
    legacy.ore = 1234;
    for (const key of supportBuildings) delete legacy.levels[key];
    delete legacy.bonusWorkers;
    delete legacy.inBattle;
    const key = 'border-outpost.upgrades.v1';
    const storageTime = Date.now() + 1000;
    storage.set(key, JSON.stringify({ research: JSON.stringify(legacy), offlineTime: 60_000, lastActiveAt: storageTime }));
    profile.loadProfile();
    assert.equal(profile.profile.ore, 1234);
    assert.equal(profile.profile.oil, 0);
    assert.equal(profile.offlineGold, 1);
    profile.blueprints = 10000;
    for (const building of supportBuildings) {
        assert.equal(profile.profile.levels[building], 0);
        profile.upgradeBuilding(building);
        assert.equal(profile.profile.levels[building], 1);
        assert.match(profile.buildingOffer(building).reason, /基地/);
    }
    profile.profile.levels.base = 5;
    for (const building of supportBuildings) {
        for (let level = 2; level <= 5; level++) profile.upgradeBuilding(building);
        assert.equal(profile.profile.levels[building], 5);
        assert.match(profile.buildingOffer(building).reason, /最高等级/);
    }
    assert.deepEqual(Array.from({ length: 6 }, (_, level) => Object.values(offlineProduction(level))),
        [[8, 60], [8, 90], [16, 90], [16, 120], [24, 120], [24, 180]]);
    assert.equal(profile.offlineGold, 1);
    profile.accrueOfflineTime(0, 30 * 3600_000);
    assert.equal(profile.offlineTime, 24 * 3600_000);
    assert.equal(profile.offlineGold, 4318);
    profile.saveProfile();
    assert.equal(Object.hasOwn(JSON.parse(JSON.parse(storage.get(key)).research), 'oil'), false);
    const restored = new Outpost();
    restored.loadProfile();
    assert.equal(restored.offlineGold, 4318);
    for (const building of supportBuildings) assert.equal(restored.profile.levels[building], 5);
    const gold = profile.profile.ore;
    profile.claimOfflineReward();
    assert.equal(profile.profile.ore, gold + 4318);
    assert.equal(profile.offlineGold, 0);
});

test('Battle research unlocks oil and camp branches at the required base levels and resets next battle', () => {
    const storage = new Map();
    const { Outpost } = gameLoader({
        _decorator: { ccclass: () => target => target, property: () => () => {} },
        Color: class { fromHEX() { return this; } },
        Component: class {},
        sys: { localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } },
    })('./Outpost');
    const outpost = new Outpost();
    let layouts = 0;
    outpost.layout = () => { layouts++; };
    outpost.blueprints = 0;
    outpost.saveProfile();
    outpost.startBattle();
    const screen = outpost.battle;
    const game = screen.model;
    screen.refresh = () => {};
    screen.art = { draw() {} };
    game.wave = 3;
    game.hp = 5;
    game.ore = 599;
    assert.equal(game.oilUnlocked, false);
    assert.ok(game.researchOptions.includes('base'));
    assert.equal(game.researchOptions.includes('oilUnlock'), false);
    assert.equal(game.buy('barracks'), '需要基地 Lv.2');
    screen.tab = 'research';
    screen.purchase('base');
    assert.equal(layouts, 2);
    assert.equal(game.levels.base, 2);
    assert.equal(game.ore, 499);
    assert.equal(game.oilUnlocked, false);
    for (const key of ['oilUnlock', 'barracks']) assert.ok(game.researchOptions.includes(key));
    for (const key of ['waveOil', 'damage', 'rate', 'infantryTech', 'tankCamp']) {
        assert.equal(game.researchOptions.includes(key), false);
    }
    assert.equal(game.buy('infantryTech'), '需要解锁步兵营');
    assert.equal(game.wave, 3);
    assert.equal(game.hp, 5);
    assert.equal(outpost.blueprints, 0);

    assert.equal(game.blockage('base'), '金矿不足');
    screen.purchase('base');
    assert.equal(game.levels.base, 2);
    assert.equal(game.ore, 499);
    game.ore = 500;
    screen.purchase('base');
    assert.equal(game.levels.base, 3);
    assert.equal(game.ore, 0);

    assert.ok(game.researchOptions.includes('tankCamp'));
    assert.equal(game.researchOptions.includes('airCamp'), false);
    assert.equal(game.buy('airCamp'), '需要基地 Lv.4');
    game.ore = 1000;
    screen.purchase('base');
    assert.equal(game.levels.base, 4);
    assert.equal(game.ore, 0);
    assert.equal(game.researchOptions.includes('base'), false);
    assert.ok(game.researchOptions.includes('airCamp'));

    game.ore = 535;
    screen.purchase('oilUnlock');
    assert.equal(game.oilUnlocked, true);
    assert.ok(game.researchOptions.includes('waveOil'));
    assert.equal(game.gate('driller'), '');
    for (const [camp, unit, ...research] of [
        ['barracks', 'flamer', 'damage', 'rate', 'infantryTech'],
        ['tankCamp', 'tank', 'tankDamage', 'tankRate', 'tankTech'],
        ['airCamp', 'fighter', 'airDamage', 'airRate', 'airTech'],
    ]) {
        assert.equal(game.unitOptions.includes(unit), false);
        screen.purchase(camp);
        assert.equal(game.researchOptions.includes(camp), false);
        assert.ok(game.unitOptions.includes(unit));
        for (const key of research) assert.ok(game.researchOptions.includes(key));
    }
    assert.equal(game.ore, 0);
    game.ore = 100;
    screen.purchase('armor');
    assert.equal(game.levels.armor, 1);
    assert.equal(game.ore, 90);
    assert.equal(outpost.profile.levels.base, 1);
    const reloaded = new Outpost();
    reloaded.loadProfile();
    assert.equal(reloaded.profile.levels.base, 1);
    assert.equal(reloaded.blueprints, 0);

    outpost.startBattle();
    assert.equal(outpost.battle.model.levels.base, 1);
    assert.equal(outpost.battle.model.oilUnlocked, false);
    assert.equal(outpost.battle.model.barracksUnlocked, false);
    outpost.battle.withdrawn = true;
    outpost.battle.purchase('base');
    assert.equal(outpost.battle.model.levels.base, 1);

    outpost.blueprints = 30;
    outpost.upgradeBuilding('base');
    assert.equal(outpost.blueprints, 0);
    outpost.startBattle();
    assert.equal(outpost.battle.model.levels.base, 2);
    assert.equal(outpost.battle.model.battleBaseUpgradeCost, 500);
    assert.equal(outpost.battle.model.oilUnlocked, true);
    assert.equal(battle({ base: 4 }).gate('base'), '已达到战斗升级上限');
});

test('Player identity keeps avatars, ignores old frame settings, and validates nickname code points', () => {
    assert.deepEqual(restoreIdentity({ nickname: '  ', avatar: 'old-unit', frame: 'old-frame' }),
        { nickname: '哨站守卫', avatar: 'rifle' });
    assert.deepEqual(restoreIdentity({ nickname: '  哨站新兵  ', avatar: 'tank', frame: 'crystal' }),
        { nickname: '哨站新兵', avatar: 'tank' });
    assert.deepEqual([0, 9, 10, 26].map(playerProgress), [
        { level: 1, experience: 0 }, { level: 1, experience: 90 }, { level: 2, experience: 0 }, { level: 3, experience: 60 },
    ]);
    for (const name of ['   ', '甲', '一二三四五六七八九']) assert.equal(planNicknameChange(name, '旧名', 100).error, '昵称请输入 2–8 个字');
    assert.deepEqual(planNicknameChange(' 旧名 ', '旧名', 0), { nickname: '旧名', cost: 0 });
    assert.equal(planNicknameChange('新名', '旧名', 99).error, '钻石不足');
    assert.deepEqual(planNicknameChange(' 🛡甲 ', '旧名', 100), { nickname: '🛡甲', cost: 100 });
    assert.deepEqual(planNicknameChange('一二三四五六七八', '旧名', 100), { nickname: '一二三四五六七八', cost: 100 });
});

test('Nickname, avatar, and cumulative waves persist with one charge and no changes on storage failure', () => {
    const storage = new Map();
    let failSave = false;
    const { Outpost } = gameLoader({
        _decorator: { ccclass: () => type => type, property: () => () => {} },
        Color: class { fromHEX() { return this; } },
        Component: class {},
        sys: { localStorage: {
            getItem: key => storage.get(key),
            setItem: (key, value) => {
                if (failSave) throw Error('Storage unavailable');
                storage.set(key, value);
            },
        } },
    })('./Outpost');
    const outpost = new Outpost();
    const seed = outpost.shop.diamonds;
    outpost.bestClearedWave = 12;
    outpost.saveProfile();
    const migrated = new Outpost();
    migrated.loadProfile();
    assert.equal(migrated.clearedWaves, 12);
    migrated.recordBattleProgress({ clearedWaves: 4, kills: 10 });
    migrated.recordBattleProgress({ clearedWaves: 4, kills: 10 });
    assert.equal(migrated.clearedWaves, 16);
    assert.equal(migrated.bestClearedWave, 12);

    failSave = true;
    assert.equal(migrated.renamePlayer('新哨兵'), '保存失败，请重试');
    assert.equal(migrated.shop.diamonds, seed);
    assert.equal(migrated.identity.nickname, '哨站守卫');
    assert.equal(migrated.savePlayerAvatar('flamer'), false);
    assert.equal(migrated.identity.avatar, 'rifle');
    failSave = false;
    assert.equal(migrated.renamePlayer(' 新哨兵 '), '');
    assert.equal(migrated.renamePlayer('新哨兵'), '');
    assert.equal(migrated.shop.diamonds, seed - 100);

    assert.equal(migrated.savePlayerAvatar('flamer'), true);
    assert.equal(migrated.identity.avatar, 'flamer');
    const restored = new Outpost();
    restored.loadProfile();
    assert.deepEqual(restored.identity, { nickname: '新哨兵', avatar: 'flamer' });
    assert.equal(restored.shop.diamonds, seed - 100);
    assert.equal(restored.clearedWaves, 16);
});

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

test('Anti-air research changes the next roster and leaves the current roster fixed', () => {
    const game = battle({ barracks: 1, damage: 4 });
    game.wave = 35;
    const preceding = game.forecast;
    assert(!preceding.hasFlyers);
    assert.equal(game.buy('damage'), '');
    assert.equal(game.forecast, preceding);
    game.roundRemaining = 1 / 60;
    simulate(game, 1 / 60);
    assert.equal(game.wave, 36);
    assert.equal(game.forecast.formation, 'air');
    assert.ok(game.needsAirDefense);
    assert.equal(game.buy('capacity'), '');
    assert.equal(game.buy('flamer'), '');
    assert(!game.needsAirDefense);
    const plan = game.forecast;
    simulate(game, 1 / 60);
    assert.equal(game.forecast, plan);
    assert.equal(game.enemies.length + game.remaining, plan.count);
    const late = battle({ barracks: 1, damage: 4 });
    late.wave = 35;
    late.roundRemaining = 1 / 60;
    simulate(late, 1 / 60);
    late.buy('damage');
    assert(!late.forecast.hasFlyers);
    for (const camp of ['tankCamp', 'airCamp']) {
        assert(!battle({ [camp]: 1 }).canFieldAntiAir);
        assert(battle({ base: 2, [camp]: 1 }).canFieldAntiAir);
    }
});

test('A new event changes the upcoming roster without altering enemies already on the field', () => {
    const game = battle();
    game.wave = 9;
    game.waveEvent = 'enemyCount';
    game.roundRemaining = 0;
    simulate(game, 1 / 60);
    const previous = game.forecast;
    const survivor = game.enemies[0];
    assert.equal(game.waveSize, 22);
    game.remaining = 0;
    game.roundRemaining = 1 / 60;
    simulate(game, 1 / 60);
    assert.equal(game.forecast.wave, 11);
    assert.equal(game.forecast.count, 20);
    assert.equal(previous.count, 22);
    assert.equal(survivor.wave, 10);
    assert.ok(game.enemies.includes(survivor));
});

test('Each round lasts exactly 20 seconds, survives reload, and advances even with enemy survivors', () => {
    const game = battle({ armor: 1000 });
    assert.deepEqual(Array.from(game.squad, unit => unit.kind), ['rifle']);
    assert.equal(game.population, 1);
    assert.equal(game.cost('rifle').ore, 25);
    game.squad[0].cooldown = openingSeconds + waveSeconds + 1;
    simulate(game, openingSeconds - 1 / 60);
    assert.equal(game.wave, 0);
    assert.equal(game.enemies.length, 0);
    assert.equal(game.clearedWaves, 0);
    simulate(game, 1 / 60);
    assert.equal(game.wave, 1);
    assert.equal(game.roundRemaining, waveSeconds);
    simulate(game, waveSeconds - 0.5);
    assert.equal(game.wave, 1);
    assert.equal(game.clearedWaves, 0);
    near(game.roundRemaining, 0.5);
    const restored = new Defense(() => 0);
    restored.restore(game.serialize());
    near(restored.roundRemaining, 0.5);
    const firstRoster = restored.forecast.count;
    simulate(restored, 0.5);
    assert.equal(restored.wave, 2);
    assert.equal(restored.clearedWaves, 1);
    assert.equal(restored.roundRemaining, 20);
    assert.equal(restored.enemies.filter(enemy => enemy.wave === 1).length, firstRoster);

    const empty = battle();
    empty.wave = 2;
    empty.roundRemaining = waveSeconds;
    simulate(empty, 10);
    assert.equal(empty.wave, 2);
    assert.equal(empty.clearedWaves, 1);
    simulate(empty, 10);
    assert.equal(empty.wave, 3);
    assert.equal(empty.clearedWaves, 2);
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

test('The brood mother spawns four larvae that survive the round boundary', () => {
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
    game.roundRemaining = 1 / 60;
    simulate(game, 1 / 60);
    assert.equal(game.kills, 1);
    assert.equal(game.clearedWaves, 40);
    assert.equal(game.wave, 41);
    assert.equal(game.enemies.filter(enemy => enemy.hatchling && enemy.wave === 40).length, 4);
    assert.equal(game.earnedGold, 400);
    assert.deepEqual(game.settlement, { gold: 400, blueprints: 200 });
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
    assert.equal(game.earnedGold, 130);
    assert.deepEqual(game.settlement, { gold: 130, blueprints: 65 });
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

test('Daily shop purchases, ad claims and the single manual restock survive a save and reset at midnight', () => {
    const today = new Date(2026, 0, 3, 23, 59, 59);
    const tomorrow = new Date(2026, 0, 4);
    const shop = new DailyShop(today);
    assert.deepEqual(shop.offers.map(({ amount, price, payment }) => [amount, price, payment]), [
        [50, 0, 'free'], [5000, 150, 'diamonds'], [10000, 300, 'diamonds'],
        [10, 0, 'ad'], [30, 150, 'diamonds'], [60, 300, 'diamonds'],
    ]);
    assert.equal(shop.purchase('goldGift', 'ad', today), undefined);
    assert.deepEqual(shop.purchase('goldGift', 'free', today), { kind: 'gold', amount: 50 });
    assert.equal(shop.purchase('goldGift', 'free', today), undefined);
    assert.deepEqual(shop.purchase('goldGift', 'ad', today), { kind: 'gold', amount: 150 });
    for (const [id, kind, amount, payment] of [
        ['goldSmall', 'gold', 5000, 'diamonds'], ['goldLarge', 'gold', 10000, 'diamonds'],
        ['plansGift', 'blueprints', 10, 'ad'], ['plansSmall', 'blueprints', 30, 'diamonds'],
        ['plansLarge', 'blueprints', 60, 'diamonds'],
    ]) {
        assert.deepEqual(shop.purchase(id, payment, today), { kind, amount });
        assert.equal(shop.purchase(id, payment, today), undefined);
    }
    assert.equal(shop.diamonds, 0);
    assert.equal(shop.reset(today), true);
    assert(shop.offers.every(offer => !offer.sold));
    assert.equal(shop.offers[0].payment, 'ad');
    assert.equal(shop.purchase('plansLarge', 'diamonds', today), undefined);
    assert.deepEqual(shop.purchase('plansGift', 'ad', today), { kind: 'blueprints', amount: 10 });

    const restored = new DailyShop(today);
    restored.restore(JSON.parse(JSON.stringify(shop.save)));
    assert.equal(restored.diamonds, 0);
    assert.equal(restored.reset(today), false);
    assert.equal(restored.purchase('plansGift', 'ad', today), undefined);
    assert.deepEqual(restored.purchase('goldGift', 'ad', today), { kind: 'gold', amount: 150 });
    assert.equal(restored.refresh(tomorrow), true);
    assert.equal(restored.diamonds, 0);
    assert.equal(restored.resetUsed, false);
    assert.equal(restored.offers[0].payment, 'free');
    assert(restored.offers.every(offer => !offer.sold));

    const skipped = new DailyShop(today);
    skipped.reset(today);
    assert.equal(skipped.purchase('goldGift', 'free', today), undefined);
    assert.deepEqual(skipped.purchase('goldGift', 'ad', today), { kind: 'gold', amount: 150 });

    const migrated = new DailyShop(today);
    migrated.restore(undefined, ['free', 'ad']);
    assert.equal(migrated.purchase('goldGift', 'ad', today), undefined);
    assert.equal(migrated.diamonds, 900);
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
    fx.restore({ sound: false, numbers: 'bad' });
    assert.equal(fx.prefs.numbers, true);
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

test('Background music follows the current scene, loops, and respects its own setting', () => {
    const pending = new Map();
    const { Feedback } = gameLoader({ resources: { load(name, type, finish) {
        pending.set(name, finish);
    } } })('./Feedback');
    const sounds = { isValid: true };
    const calls = [];
    const music = { isValid: true, clip: null,
        play() { calls.push('play:' + this.clip.name); },
        pause() { calls.push('pause'); },
        stop() { calls.push('stop'); },
    };
    const clip = name => ({ name, refs: 0, addRef() { this.refs++; }, decRef() { this.refs--; } });
    const home = clip('home'), battle = clip('battle');
    const sources = [sounds, music];
    const feedback = new Feedback();
    feedback.load({ addComponent: () => sources.shift() });
    assert.equal(music.loop, true);
    assert.equal(music.playOnAwake, false);

    feedback.setMusicScene('home');
    feedback.setMusicScene('battle');
    pending.get('music/home')(null, home);
    assert.deepEqual(calls, []);
    pending.get('music/battle')(null, battle);
    feedback.setMusicScene('battle');
    assert.deepEqual(calls, ['play:battle']);
    feedback.suspendMusic(true);
    feedback.suspendMusic(false);
    feedback.restore({ sound: false });
    feedback.setMusicScene('home');
    feedback.restore({ music: false });
    feedback.restore({ music: true });
    feedback.destroy();
    assert.deepEqual(calls, ['play:battle', 'pause', 'play:battle', 'stop', 'play:home', 'pause', 'play:home', 'stop']);
    assert.equal(music.clip, null);
    assert.equal(home.refs + battle.refs, 0);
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
    const camps = { base: 4, barracks: 3, tankCamp: 3, airCamp: 3 };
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

test('Permanent research spends gold while battle oil research spends oil', () => {
    const profile = new Defense(() => 0);
    Object.assign(profile.levels, { base: 5, barracks: 5, tankCamp: 5, airCamp: 5 });
    profile.ore = 9;
    assert(profile.permanentResearchOptions.includes('waveOil'));
    assert(profile.permanentResearchOptions.every(key => profile.cost(key).oil === 0));
    assert.deepEqual(profile.cost('waveOil'), { ore: 10, oil: 0 });
    assert.equal(profile.buy('waveOil'), '金矿不足');
    assert.equal(profile.oil, 0);
    profile.ore = 10;
    assert.equal(profile.buy('waveOil'), '');
    assert.equal(profile.ore, 0);
    assert.equal(profile.oil, 0);
    assert.deepEqual(profile.cost('waveOil'), { ore: 20, oil: 0 });

    const game = new Defense(() => 0);
    game.applyPermanentUpgrades(profile);
    game.ore = 0;
    game.oil = 20;
    assert.deepEqual(game.cost('waveOil'), { ore: 0, oil: 20 });
    assert.equal(game.buy('waveOil'), '');
    assert.equal(game.oil, 0);
    assert.equal(game.levels.waveOil, 2);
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

// Trigger the equipped skills on the next tick with no new enemies in this round.
function readyAccessories(keys, levels = {}, accessoryLevels) {
    const game = battle(levels, keys, accessoryLevels);
    simulate(game, openingSeconds);
    game.remaining = 0;
    for (const slot of game.accessories.slots) slot.remaining = 0;
    return game;
}

test('Accessory loadouts allow six distinct choices and start their clocks after preparation', () => {
    assert.equal(accessoryKeys.length, 15);
    assert.equal(accessoryLimit, 6);
    assert.deepEqual(sanitizeAccessories(undefined), []);
    const valid = ['shield', 'mine', 'slow', 'gravity', 'barrier', 'heal'];
    assert.deepEqual(sanitizeAccessories(['missing', null, 'constructor', 'shield', ...valid, 'haste']), valid);
    const game = battle({}, ['mine']);
    const slot = game.accessories.slots[0];
    simulate(game, openingSeconds);
    near(slot.remaining, accessorySpecs.mine.cooldown);
    game.remaining = 0;
    simulate(game, slot.remaining - 1 / 60);
    assert.equal(game.accessories.fields.length, 0);
    simulate(game, 1 / 60);
    assert.equal(game.accessories.fields[0].kind, 'mine');
    near(slot.remaining, accessorySpecs.mine.cooldown);
    game.roundRemaining = 1 / 60;
    simulate(game, 1 / 60);
    near(slot.remaining, accessorySpecs.mine.cooldown - 1 / 60);
});

test('Mines stun nearby enemies once and nets wait for a visible target', () => {
    const game = readyAccessories(['mine', 'net']);
    game.squad[0].cooldown = 60;
    const enemy = target({ x: 280, entering: true, speed: 20 });
    game.enemies = [enemy];
    simulate(game, 1 / 60);
    const [mine] = game.accessories.fields;
    assert.equal(game.accessories.slots[1].remaining, 0);
    assert.deepEqual(game.accessories.cues.map(cue => cue.kind), ['mine']);
    Object.assign(enemy, { x: mine.x, y: mine.y, entering: false });
    const neighbor = target({ id: 2, x: mine.x + 35, y: mine.y, speed: 20 });
    game.enemies.push(neighbor);
    simulate(game, 1 / 60);
    assert.equal(game.accessories.fields.length, 0);
    assert.deepEqual(game.accessories.cues.map(({ kind, x, y }) => [kind, x, y]),
        ['mine', 'net', 'detonate'].map(kind => [kind, mine.x, mine.y]));
    near(game.accessories.status(enemy).netUntil, game.time + 4);
    near(game.accessories.status(neighbor).stunUntil, game.time + 3);
    simulate(game, 3.5);
    near(enemy.x, mine.x);
    near(enemy.y, mine.y);
    assert.ok(Math.hypot(neighbor.x - mine.x - 35, neighbor.y - mine.y) > 0);
    assert.equal(enemy.hp + neighbor.hp, 200);
});

test('Sentinel cues preserve cast origins and targets across simulation ticks, then expire', () => {
    const game = readyAccessories(['copy', 'net']);
    const { cues, slots } = game.accessories;
    slots[1].remaining = 7;
    simulate(game, 1 / 60);
    assert.deepEqual(cues, []); // The copier cannot trigger a net without a target.
    const enemy = target({ x: 120, y: -60 });
    game.enemies = [enemy];
    simulate(game, 1 / 60);
    const cast = { source: 'copy', time: game.time, x: 120, y: -60 };
    enemy.x = 150;
    simulate(game, 1);
    assert.deepEqual(cues, [{ ...cast, kind: 'net' }, { ...cast, kind: 'copy', copied: 'net' }]);
    simulate(game, 0.25);
    assert.deepEqual(cues, []);
    assert.ok(game.accessories.status(enemy).netUntil > game.time);
});

test('Higher accessory levels increase mine stun and actual rifle attack frequency', () => {
    function measure(level) {
        const game = readyAccessories(['mine', 'boost'], {}, { mine: level, boost: level });
        simulate(game, 1 / 60);
        const [mine] = game.accessories.fields;
        const enemy = target({ x: mine.x, y: mine.y, hp: 1000, maxHp: 1000 });
        game.enemies = [enemy];
        Object.assign(game.squad[0], { x: mine.x, y: mine.y + 10 });
        simulate(game, 1 / 60);
        const stun = game.accessories.status(enemy).stunUntil - game.time;
        simulate(game, 4.9);
        return { stun, damage: enemy.maxHp - enemy.hp };
    }
    const basic = measure(1), upgraded = measure(5);
    assert.ok(upgraded.stun > basic.stun);
    assert.ok(upgraded.damage > basic.damage);
});

test('Slow and gravity zones affect movement while destructible barriers intercept ground troops', () => {
    for (const key of ['slow', 'gravity', 'barrier']) {
        const game = readyAccessories([key]);
        game.squad[0].cooldown = 60;
        simulate(game, 1 / 60);
        const [field] = game.accessories.fields;
        assert.deepEqual(game.accessories.cues, [
            { kind: key, source: key, time: game.time, x: field.x, y: field.y },
        ]);
        const enemy = target({ x: field.x, y: field.y, speed: 60 });
        game.enemies = [enemy];
        if (key === 'slow') {
            simulate(game, 0.5);
            near(Math.hypot(enemy.x - field.x, enemy.y - field.y), 15);
        } else if (key === 'gravity') {
            enemy.x += 30;
            enemy.speed = 0;
            simulate(game, 0.25);
            assert.ok(Math.hypot(enemy.x - field.x, enemy.y - field.y) < 30);
        } else {
            near(field.hp, game.maxHp * 0.3);
            enemy.damage = field.hp;
            simulate(game, 1.1);
            assert.ok(field.hp <= 0);
            near(game.hp, game.maxHp);
        }
        assert.equal(enemy.hp, 100);
    }
});

test('Resource and repair sentinels use current balances, and the copier repeats their effects', () => {
    const dt = 1 / 60;
    const game = readyAccessories(['supply', 'copy'], { base: 2 }, { supply: 5 });
    game.ore = 500;
    const oil = game.oil;
    simulate(game, dt);
    near(game.ore, (500 + game.oreRate * dt) * 1.03 ** 2);
    const [first, second, copy] = game.accessories.cues;
    near(first.amount + second.amount, game.ore - 500 - game.oreRate * dt);
    assert.deepEqual([first.source, second.source, copy.copied], ['supply', 'copy', 'supply']);
    near(game.oil, oil + game.oilRate * dt);
    near(game.accessories.slots[0].remaining, accessorySpecs.supply.cooldown - 4);
    const afterCast = game.ore;
    simulate(game, dt);
    near(game.ore, afterCast + game.oreRate * dt);

    const damaged = readyAccessories(['heal'], { armor: 45 });
    damaged.hp = 30;
    simulate(damaged, dt);
    near(damaged.hp, (30 + damaged.repair * dt) * 1.1);
    damaged.hp = damaged.maxHp - 1;
    damaged.accessories.slots[0].remaining = 0;
    simulate(damaged, dt);
    near(damaged.hp, damaged.maxHp);
    near(damaged.accessories.cues[1].amount, 1 - damaged.repair * dt);
});

test('Boost, mirror and chance expire without changing the roster or recruitment costs', () => {
    const game = readyAccessories(['boost', 'mirror', 'chance']);
    assert.equal(game.buy('rifle'), '');
    const price = game.cost('rifle');
    const squad = [...game.squad];
    const accessories = game.accessories;
    simulate(game, 1 / 60);
    assert.ok(accessories.modifier);
    assert.equal(squad.filter(unit => accessories.boosted(unit)).length, 1);
    assert.equal(accessories.mirrors.length, 2);
    const [boost, ...others] = accessories.cues;
    const boosted = squad.find(unit => accessories.boosted(unit));
    assert.deepEqual([boost.kind, boost.x, boost.y], ['boost', boosted.x, boosted.y]);
    assert.deepEqual(others.filter(cue => cue.kind === 'mirror').map(cue => [cue.x, cue.y]),
        accessories.mirrors.map(unit => [unit.x, unit.y]));
    assert.equal(others.find(cue => cue.kind === 'chance').positive, accessories.modifier.positive);
    assert.ok(accessories.mirrors.every(unit => !squad.includes(unit)));
    assert.equal(game.population, 2);
    assert.deepEqual(game.cost('rifle'), price);
    simulate(game, 5.1);
    assert.equal(squad.some(unit => accessories.boosted(unit)), false);
    simulate(game, 1);
    assert.equal(accessories.mirrors.length, 0);
    assert.equal(accessories.modifier, undefined);
    assert.deepEqual(game.squad, squad);
});

test('Mirrors spawn and idle on their own random starting-ring posts', () => {
    const game = readyAccessories(['mirror']);
    assert.equal(game.buy('rifle'), '');
    const rolls = [0, 0.125, 0, 0.625];
    game.accessories.random = () => rolls.shift() ?? 0;
    simulate(game, 0.5);
    assert.equal(game.accessories.mirrors.length, 2);
    game.accessories.mirrors.forEach((mirror, i) => {
        const angle = Math.PI * (0.25 + i);
        const post = stationPoint(angle);
        near(mirror.postAngle, angle);
        near(mirror.facing, angle);
        near(mirror.x, post.x);
        near(mirror.y, post.y);
    });
});

test('Free research skips base level and unlocks, and shields absorb incoming damage first', () => {
    const game = readyAccessories(['research', 'shield']);
    game.ore = 0;
    const before = { ...game.levels };
    simulate(game, 1 / 60);
    const changes = Object.keys(before).filter(key => game.levels[key] !== before[key]);
    assert.equal(changes.length, 1);
    assert.ok(['armor', 'repair', 'waveOre'].includes(changes[0]));
    assert.equal(game.levels[changes[0]], 1);
    near(game.ore, game.oreRate / 60);
    const shield = game.accessories.shield;
    near(shield, game.maxHp * 0.2);
    game.enemies = [target({ x: 30, attackElapsed: 59 / 60, damage: shield + 1 })];
    simulate(game, 1 / 60);
    near(game.accessories.shield, 0);
    near(game.hp, game.maxHp - 1);
    assert.deepEqual(game.accessories.cues.map(cue => cue.kind), ['research', 'shield', 'break']);
});

test('Shield VFX group rapid contact hits but always emit a separate break', () => {
    const game = readyAccessories(['shield']);
    simulate(game, 1 / 60);
    const gear = game.accessories;
    const shield = gear.shield;
    gear.absorb(shield / 4, { x: -26, y: 11 });
    gear.absorb(shield / 4, { x: 16, y: 24 });
    gear.absorb(shield);
    gear.absorb(1);
    assert.deepEqual(gear.cues.map(cue => cue.kind), ['shield', 'absorb', 'break']);
    assert.deepEqual([gear.cues[1].x, gear.cues[1].y], [-26, 11]);
    near(gear.cues[1].amount, shield / 2);
    near(gear.cues[2].amount, shield / 2);
});

test('Cooldown reduction excludes itself and ultimate dispatch waits for a compatible soldier', () => {
    const { unitUltimates } = load('./UnitSkills');
    const game = readyAccessories(['haste', 'mine', 'ultimate']);
    const [haste, mine, ultimate] = game.accessories.slots;
    mine.remaining = 7;
    simulate(game, 1 / 60);
    near(haste.remaining, accessorySpecs.haste.cooldown);
    near(mine.remaining, 4 - 1 / 60);
    assert.equal(ultimate.remaining, 0);
    assert.deepEqual(game.accessories.cues.map(cue => cue.kind), ['haste']);
    const casts = [];
    unitUltimates.rifle = (soldier, model) => casts.push([soldier, model]);
    try {
        simulate(game, 2 / 60);
        assert.equal(casts.length, 1);
        assert.deepEqual(game.accessories.cues.map(cue => cue.kind), ['haste', 'ultimate']);
        assert.equal(casts[0][0], game.squad[0]);
        assert.equal(casts[0][1], game);
    } finally {
        delete unitUltimates.rifle;
    }
});

test('Tickets can be bought, earned every ten completed rounds, and drawn into saved level-five gear', () => {
    const storage = new Map();
    const { Outpost } = gameLoader({
        _decorator: { ccclass: () => target => target, property: () => () => {} },
        Component: class {}, Color: class { fromHEX() { return this; } },
        sys: { localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } },
    })('./Outpost');
    const outpost = new Outpost();
    outpost.layout = () => {};
    outpost.loadProfile();
    const gear = outpost.accessories;
    assert.equal(gear.equip('mine'), false);
    const diamonds = outpost.shop.diamonds;
    outpost.buyAccessoryTicket();
    const { accessoryTicketPrice } = load('./AccessoryCollection');
    assert.equal(outpost.shop.diamonds, diamonds - accessoryTicketPrice);
    assert.equal(gear.tickets, 1);
    assert.deepEqual(gear.draw(1, () => 0), [{ key: 'mine', amount: 5 }]);
    assert.equal(gear.upgrade('mine'), true);
    assert.equal(gear.equip('mine'), true);
    gear.tickets = 14;
    assert.deepEqual(gear.draw(10, () => 0), [{ key: 'mine', amount: 50 }]);
    for (let i = 0; i < 4; i++) gear.draw(1, () => 0);
    for (let i = 0; i < 4; i++) assert.equal(gear.upgrade('mine'), true);
    assert.equal(gear.level('mine'), 5);
    assert.equal(gear.upgrade('mine'), false);
    outpost.saveProfile();
    const restored = new Outpost();
    restored.loadProfile();
    assert.deepEqual(restored.accessories.save, gear.save);
    restored.accessories.activateAllForTesting();
    assert.ok(accessoryKeys.every(key => restored.accessories.level(key) >= 1));
    assert.equal(restored.accessories.level('mine'), 5);
    assert.deepEqual(restored.accessories.equipped, ['mine']);

    for (const roll of [0, 0.9]) {
        const game = new Defense(() => 0, () => roll);
        game.applyPermanentUpgrades(outpost.profile, gear.equipped, gear.levels);
        game.wave = 9;
        game.roundRemaining = 1 / 60;
        simulate(game, 1 / 60);
        assert.equal(game.settlement.tickets ?? 0, 0);
        game.remaining = 0;
        game.roundRemaining = 1 / 60;
        simulate(game, 1 / 60);
        assert.equal(game.settlement.tickets ?? 0, roll === 0 ? 1 : 0);
        assert.equal(game.accessories.slots[0].level, 5);
    }
});

test('Socket moves, swaps, replacements and empty orbit positions survive reload', () => {
    const { AccessoryCollection } = load('./AccessoryCollection');
    const gear = new AccessoryCollection();
    gear.restore({ tickets: 2, equipped: ['mine', 'net'], levels: { mine: 1, net: 2, slow: 1 } });
    assert.equal(gear.equip('mine', 5), true);
    assert.equal(gear.equip('net', 5), true);
    assert.equal(gear.equip('slow', 1), true);
    assert.equal(gear.equip('heal', 0), false);
    assert.equal(gear.unequip('slow'), true);
    gear.restore(JSON.parse(JSON.stringify(gear.save)));
    assert.deepEqual(gear.equipped, ['net']);
    assert.equal(gear.loadout[5], 'net');
    const game = battle({}, gear.loadout, gear.levels);
    assert.equal(game.accessories.slots[0].socket, 5);
    assert.equal(game.accessories.slots[0].level, 2);
});

test('Daily fabrication allows one free craft followed by three ad crafts, independent of chips', () => {
    const { AccessoryCollection } = load('./AccessoryCollection');
    const gear = new AccessoryCollection();
    gear.tickets = 7;
    const today = new Date(2026, 11, 31, 23, 59);
    const next = new Date(2027, 0, 1);
    const craft = ad => gear.craftDaily(ad, today, () => 0).length;
    assert.equal(craft(true), 0);
    assert.equal(craft(false), 1);
    assert.equal(craft(false), 0);
    assert.equal(craft(true), 1);
    gear.restore(gear.save);
    assert.equal(craft(true), 1);
    assert.equal(craft(true), 1);
    assert.equal(craft(true), 0);
    assert.equal(gear.fragments('mine'), 20);
    assert.equal(gear.tickets, 7);
    assert.equal(gear.craftDaily(false, next).length, 1);
    assert.equal(gear.dailyUsed(next), 1);
    assert.equal(gear.draw(0).length, 0);
    assert.equal(gear.draw(1.5).length, 0);
    assert.equal(gear.draw(gear.batchSize).reduce((n, item) => n + item.amount, 0), 35);
    assert.equal(gear.tickets, 0);
    gear.tickets = gear.availableDraws + 11;
    gear.draw(gear.batchSize);
    assert.equal(gear.tickets, 11);
    assert.equal(gear.craftDaily(true, next).length, 0);
    assert.equal(gear.dailyUsed(next), 1);
});
