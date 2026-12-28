// A fixed party and a deterministic seed keep this high-wave regression reproducible.
// Use actual recruitment, normal timers and the 60 Hz simulation, without a renderer.
const assert = require('node:assert/strict');
const load = require('./load-game.cjs').gameLoader();
const { Defense, upgrades, isSoldierKind } = load('./Defense');
const { broodSize, finalWave, openingSeconds, waveSeconds } = load('./Waves');

const seed = Number(process.argv[2] ?? 2026);
assert(Number.isInteger(seed) && seed > 0 && seed < 2147483647);
let rng = seed;
const model = new Defense(() => ((rng = rng * 16807 % 2147483647) - 1) / 2147483646);
const profile = new Defense(() => 0);
const units = Object.keys(upgrades).filter(isSoldierKind);
Object.assign(profile.levels, {
    base: 5, barracks: 5, tankCamp: 5, airCamp: 5, armor: 120, repair: 60,
    rate: 24, damage: 50, airDamage: 9, airRate: 7, tankRate: 9, tankDamage: 9,
    infantryTraining: 1, infantryMastery: 1, tankTraining: 1, tankMastery: 1, airTraining: 1, airMastery: 1,
});
for (const key of units) profile.unitUpgrades[key] = 50;
model.applyPermanentUpgrades(profile);
for (let i = 0; i < 16; i++) assert.equal(model.buy('capacity'), '');
for (let i = 0; i < 3; i++) {
    for (const key of units) if (key !== 'rifle' || i) assert.equal(model.buy(key), '');
}
const armySize = model.squad.length;
let peak = 0, wave = 0, cleared = 0, expectedEnemies = 0;
const bossCounts = { bulwark: 0, reaper: 0, brood: 0 };
while (!model.finished && model.time < 30000) {
    model.advance(0.2, 270, 248, 248);
    peak = Math.max(peak, model.enemies.length);
    if (model.wave !== wave) {
        assert.equal(model.wave, wave + 1);
        wave = model.wave;
        const { boss, count, pack, gap } = model.forecast;
        expectedEnemies += count;
        assert.ok((Math.ceil(count / pack) - 1) * gap < waveSeconds, 'Roster does not fit in wave ' + wave);
        if (boss) bossCounts[boss]++;
    }
    if (cleared === model.clearedWaves) continue;
    assert.equal(model.clearedWaves, ++cleared);
    const rows = model.combat.breakdown;
    assert.equal(rows.reduce((sum, row) => sum + row.kills, 0), model.kills, 'Unassigned kill at ' + wave);
    assert(rows.every(row => Number.isFinite(row.damage) && row.damage > 0));
    assert(model.squad.every(s => Number.isFinite(s.x + s.y + s.cooldown)));
    if (cleared % 200 === 0) console.log('Cleared', cleared, '| kills', model.kills, '| bosses', model.bossesDefeated);
}
assert(model.won, 'Campaign stopped on wave ' + model.wave);
assert.equal(cleared, finalWave);
assert.equal(model.remaining, 0);
const survivingBosses = model.enemies.filter(enemy => enemy.boss);
assert.equal(model.bossesDefeated + survivingBosses.length, 99);
const broodsDefeated = bossCounts.brood - survivingBosses.filter(enemy => enemy.boss === 'brood').length;
assert.equal(model.kills + model.enemies.length, expectedEnemies + broodsDefeated * broodSize);
assert.ok(Math.abs(model.time - (openingSeconds + waveSeconds * finalWave)) < 1e-4);
assert.deepEqual(bossCounts, { bulwark: 33, reaper: 33, brood: 33 });
assert.equal(model.combat.breakdown.length, units.length);
const settlement = model.settlement;
model.advance(60, 270, 248, 248);
assert.deepEqual(model.settlement, settlement);
assert.equal(model.ore >= 0 && model.oil >= 0, true);
console.log({ seed, armySize, peakEnemies: peak, gameSeconds: Math.round(model.time),
    minutesAt3x: +(model.time / 180).toFixed(2), settlement });
