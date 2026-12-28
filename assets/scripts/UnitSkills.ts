import type { Defense, Soldier, SoldierKind } from './Defense';

export const unitUltimates: Partial<Record<SoldierKind, (soldier: Soldier, model: Defense) => void>> = {};

export const skillLevels = [10, 30, 50] as const;
export type SkillRank = 0 | 1 | 2 | 3;
export type SkillLevel = typeof skillLevels[number];
export type SkillIcon = `skill_${SoldierKind}_${SkillLevel}`;

export function skillRank(level: number): SkillRank {
    return level >= skillLevels[2] ? 3 : level >= skillLevels[1] ? 2 : level >= skillLevels[0] ? 1 : 0;
}

// All distances use the same unit as the range shown in the unit details.
// Durations use battle seconds. Ratios are fractions of the unit's current attack.
export const skillTuning = {
    rifle: { width: 0.32, pierce: 0.7, extraShot: 0.6 },
    flamer: { duration: 3, dps: 0.3, radius: 1.2, spread: 2, explosion: 0.8 },
    heavy: { rockets: 4, focus: 0.4, splash: 0.35, radius: 0.85 },
    elite: { cone: 90, slow: 0.35, slowDuration: 1, vulnerability: 0.25, duration: 2 },
    tank: { radius: 1.2, splash: 0.6, slow: 0.5, slowDuration: 2, chargeTime: 2, reserve: 2 },
    tank2: { radiusBonus: 0.4, push: 0.4, immunity: 2, delay: 0.6, echo: 0.8 },
    tank3: { speed: 0.08, stacks: 5, expiry: 2, interval: 5, missiles: 2, power: 0.6, salvoInterval: 3, salvo: 4 },
    fighter: { radius: 1.5, chain: 0.65, jumps: 3, killCooldown: 0.5 },
    fighter2: { bonus: 0.5, health: 0.06, cap: 2, execute: 0.2 },
    carrier: { interval: 1.2, shot: 0.3, wings: 2, hits: 6, orbital: 1.5, radius: 1.35 },
} as const;

type Description = readonly [name: string, effect: string, enhanced?: { at: SkillLevel; effect: string }];
const pct = (ratio: number) => Math.round(ratio * 100) + '%';
const { rifle, flamer, heavy, elite, tank, tank2, tank3, fighter, fighter2, carrier } = skillTuning;
const skills: Record<SoldierKind, readonly [Description, Description, Description]> = {
    rifle: [
        ['穿甲弹', `贯穿后方 1 个敌人，造成 ${pct(rifle.pierce)} 伤害`,
            { at: 30, effect: '子弹贯穿射程内同一直线上的地面敌人' }],
        ['钨芯弹', '改为贯穿后方 2 个敌人，伤害不再衰减'],
        ['双联枪管', `每次多射 1 发 ${pct(rifle.extraShot)} 伤害的穿甲弹`],
    ],
    flamer: [
        ['黏性燃料', `点燃 ${flamer.duration} 秒，每秒造成 ${pct(flamer.dps)} 伤害，重复刷新`],
        ['火星飞溅', `同时点燃目标附近最多 ${flamer.spread} 个敌人`],
        ['连环殉爆', `燃烧的敌人死亡时造成 ${pct(flamer.explosion)} 范围伤害`],
    ],
    heavy: [
        ['四联齐射', `每轮最多攻击 ${heavy.rockets} 个不同的地面目标`],
        ['集中轰炸', `剩余火箭集火主目标，每枚造成 ${pct(heavy.focus)} 伤害`],
        ['集束弹头', `每枚火箭对周围敌人造成 ${pct(heavy.splash)} 溅射伤害`],
    ],
    elite: [
        ['扩散喷口', `持续火焰的扇形角度从 60° 扩至 ${elite.cone}°`],
        ['热浪压制', `火焰使敌人减速 ${pct(elite.slow)}，持续 ${elite.slowDuration} 秒`],
        ['熔甲', `命中后 ${elite.duration} 秒内，敌人受到的伤害提高 ${pct(elite.vulnerability)}`],
    ],
    tank: [
        ['近炸引信', `导弹对附近空中敌人造成 ${pct(tank.splash)} 溅射伤害`],
        ['电磁脉冲', `主弹和溅射使敌人减速 ${pct(tank.slow)}，持续 ${tank.slowDuration} 秒`],
        ['待机装填', `停火每 ${tank.chargeTime} 秒储存 1 枚导弹，最多追加 ${tank.reserve} 枚`],
    ],
    tank2: [
        ['高爆弹药', `炮弹的爆炸半径增加 ${pct(tank2.radiusBonus)}`],
        ['震荡炮击', `爆炸击退地面敌人，每个敌人每 ${tank2.immunity} 秒限 1 次`],
        ['二次爆破', `${tank2.delay} 秒后原地再爆炸，造成 ${pct(tank2.echo)} 范围伤害`],
    ],
    tank3: [
        ['机炮预热', `每次开火攻速 +${pct(tank3.speed)}，最多 ${tank3.stacks} 层，停火 ${tank3.expiry} 秒清空`],
        ['肩炮联动', `每 ${tank3.interval} 次开火追加 ${tank3.missiles} 枚 ${pct(tank3.power)} 伤害的导弹`,
            { at: 50, effect: `肩炮发射的每枚导弹造成 ${pct(tank3.power)} 伤害` }],
        ['全弹发射', `肩炮改为每 ${tank3.salvoInterval} 次开火追加 ${tank3.salvo} 枚导弹`],
    ],
    fighter: [
        ['弹射电弧', `电弧跳向附近 1 个敌人，造成 ${pct(fighter.chain)} 伤害`,
            { at: 30, effect: `电弧在敌人之间跳跃，每次造成 ${pct(fighter.chain)} 伤害` }],
        ['连锁闪电', `最多弹射 ${fighter.jumps} 次，同一目标只命中 1 次`],
        ['闪击', `本轮击杀敌人后，下次攻击间隔缩短 ${pct(1 - fighter.killCooldown)}`],
    ],
    fighter2: [
        ['猎杀锁定', `优先攻击重型或巨化敌人，对其伤害 +${pct(fighter2.bonus)}`],
        ['破甲狙击', `附加敌人生命上限 ${pct(fighter2.health)} 的伤害，最多 ${fighter2.cap} 倍攻击力`],
        ['终结打击', `命中后剩余生命不超过 ${pct(fighter2.execute)} 时直接击杀`],
    ],
    carrier: [
        ['舰载机', `1 架舰载机每 ${carrier.interval} 秒独立攻击，造成 ${pct(carrier.shot)} 伤害`,
            { at: 30, effect: `每架每 ${carrier.interval} 秒独立攻击，造成 ${pct(carrier.shot)} 伤害` }],
        ['双机编队', `舰载机增至 ${carrier.wings} 架，优先分头攻击`],
        ['轨道轰炸', `舰载机累计命中 ${carrier.hits} 次，触发 ${pct(carrier.orbital)} 范围打击`],
    ],
};

export const tactics: Record<SoldierKind, string> = {
    rifle: '第二发优先打另一个敌人，只有一个目标时两发集火',
    flamer: '队友击杀燃烧目标也能引爆，殉爆可以连锁触发',
    heavy: `只剩一个目标时，一轮火箭可造成 ${pct(1 + (heavy.rockets - 1) * heavy.focus)} 直击伤害`,
    elite: '熔甲能放大队友的伤害，搭配火箭兵清理密集敌群',
    tank: '空中目标被清空时，没用完的储备导弹会保留',
    tank2: '搭配焚烧兵减速，让敌人留在二次爆破的范围内',
    tank3: `每台机甲独立预热，持续开火最多提高 ${pct(tank3.speed * tank3.stacks)} 攻速`,
    fighter: '电弧能在空地目标之间跳跃，适合追击混编敌群',
    fighter2: '优先猎杀高血量重型敌人，搭配熔甲更容易触发斩杀',
    carrier: '同一艘航母的舰载机共享轰炸进度，不额外占用人口',
};

export function skillsFor(kind: SoldierKind, unitLevel = 0) {
    return skills[kind].map(([name, baseEffect, upgrade], index) => {
        const level = skillLevels[index];
        const icon: SkillIcon = `skill_${kind}_${level}`;
        const enhanced = !!upgrade && unitLevel >= upgrade.at;
        return { level, name, effect: enhanced ? upgrade.effect : baseEffect, icon, enhanced };
    });
}
