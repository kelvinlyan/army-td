// A reproducible fresh-account route using the game's starting stocks and legal purchases.
// No ad, offline, daily or shop gifts. No edits to a battle's levels, wave, damage or clock.
const assert = require('node:assert/strict');
const load = require('./load-game.cjs').gameLoader();
const { Defense, finalWave, isSoldierKind, researchQuantities } = load('./Defense');
const { buildingUpgrade, camps } = load('./Buildings');
const { startingWallet, claimPass, achievements, claimAchievement } = load('./Rewards');

const profile = new Defense(() => 0);
profile.ore = startingWallet.gold;
profile.oil = startingWallet.oil;
let best = 0, plans = startingWallet.blueprints, seed = 111;
const claims = new Set(), earned = new Set();
const random = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646;

function build(key, target) {
    while (profile.levels[key] < target) {
        const { cost, reason } = buildingUpgrade(key, profile.levels, best, plans);
        assert.equal(reason, '', key + ' ' + reason);
        plans -= cost;
        profile.levels[key]++;
    }
}

function invest(model, orders) {
    const menu = model === profile ? model.permanentResearchOptions : model.researchOptions;
    for (const [key, goal] of Object.entries(orders)) {
        assert(menu.includes(key) || key === 'capacity' || isSoldierKind(key) && model.unitOptions.includes(key),
            'Hidden purchase ' + key);
        while (model.levels[key] < goal) {
            const remaining = goal - model.levels[key];
            const quantity = [...researchQuantities].reverse().find(n => n <= remaining);
            const failure = model.buy(key, quantity);
            assert.equal(failure, '', key + ' at level ' + model.levels[key] + ' on wave ' + model.wave + ' ' + failure);
            assert(model.ore >= 0 && model.oil >= 0 && model.population <= model.capacity);
        }
    }
}

function train(kind, goal) {
    while ((profile.unitUpgrades[kind] ?? 0) < goal) {
        const offer = profile.nextSkillUpgrade(kind);
        assert.equal(profile.upgradeUnit(kind, offer?.target === goal ? goal : undefined), '');
    }
}

function play(until, deployment, orders = {}) {
    const game = new Defense(random);
    game.applyPermanentUpgrades(profile);
    assert.equal(game.wave + game.kills + game.bossesDefeated, 0);
    assert.equal(game.squad.length, 1);
    invest(game, deployment);
    let cleared = 0;
    while (!game.finished && cleared < until && game.time < 20000) {
        game.advance(0.2, 270, 248, 248);
        if (!game.preparing || game.wave === cleared) continue;
        cleared = game.wave;
        if (orders[cleared]) invest(game, orders[cleared]);
    }
    assert.equal(game.clearedWaves, until);
    assert.equal(game.won, until === finalWave);
    assert.equal(game.bossesDefeated, until / 10 - 1);
    assert.equal(game.combat.breakdown.reduce((sum, e) => sum + e.kills, 0), game.kills);
    best = Math.max(best, game.clearedWaves);
    const rewards = game.settlement;
    plans += rewards.blueprints;
    profile.ore += rewards.gold;
    profile.oil += rewards.oil;
    const pass = claimPass(best, claims, 'allFree', 'free');
    if (pass) {
        plans += pass.blueprints;
        profile.ore += pass.gold;
    }
    for (const { wave } of achievements) {
        const reward = claimAchievement(best, earned, wave);
        if (reward?.kind === 'gold') profile.ore += reward.amount;
        if (reward?.kind === 'blueprints') plans += reward.amount;
    }
    console.log('Cleared', cleared, '| units', game.squad.length, '| kills', game.kills, '| bosses', game.bossesDefeated,
        '| minutes at 3x', (game.time / 180).toFixed(2), '| wallet', profile.ore, profile.oil, plans);
}

// Unlock the first camp using only the rifle unit.
play(30, { capacity: 3, rifle: 15, armor: 10, repair: 5 });
build('base', 3);
build('barracks', 3);
invest(profile, { damage: 5, rate: 5, infantryTraining: 1 });
train('rifle', 5);

// Add anti-air infantry and gather the plans needed for the other two branches.
play(130, { capacity: 10, armor: 35, repair: 12, damage: 42, rate: 38, rifle: 7, flamer: 7, heavy: 6, elite: 5 });
for (const key of camps) build(key, 3);
invest(profile, { tankDamage: 2, airDamage: 2, tankRate: 2, airRate: 2, tankTraining: 1, airTraining: 1 });
train('tank3', 10);
train('fighter', 10);

// Deploy all ten types. Each subsequent order is placed between cleared waves using battle income.
play(finalWave, {
    capacity: 14, armor: 40, repair: 16, damage: 35, rate: 30, rifle: 4, flamer: 4, heavy: 3, elite: 3,
    tank: 2, tank2: 3, tank3: 3, fighter: 3, fighter2: 2, carrier: 1, airDamage: 6, tankDamage: 6, airRate: 6, tankRate: 6,
}, {
    50: { armor: 60, repair: 25, damage: 48, rate: 38 },
    100: { armor: 85, repair: 36, tankDamage: 9, tankRate: 9, airRate: 9, airDamage: 9 },
    160: { capacity: 20, heavy: 6, flamer: 8, rifle: 8, elite: 6, damage: 85, rate: 70 },
    200: { damage: 105, rate: 100, armor: 105, repair: 50 },
    300: { capacity: 24, flamer: 10, heavy: 9, elite: 8, rifle: 10, tank3: 4, damage: 155, rate: 130 },
    500: { armor: 150, repair: 100, damage: 255, rate: 200 },
    700: { capacity: 30, flamer: 14, heavy: 12, elite: 10, armor: 180, damage: 355, rate: 250 },
});
assert.equal(earned.size, achievements.length);
assert.equal(claims.size, finalWave / 5);
