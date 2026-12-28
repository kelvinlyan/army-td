import { Node } from 'cc';
import { battlefieldWidth as WIDTH, Defense, SoldierKind, upgrades } from './Defense';
import { skillsFor, tactics } from './UnitSkills';
import { AMBER, BLUE, button, color, DARK, INK, inventory, label, MINT, MUTED, statValue, Visuals } from './Visuals';

type Actions = { close: () => void; upgrade?: (target?: number) => void };

/** In combat this is a read-only snapshot. The armory keeps its scroll position and refreshes the card in place. */
export function showUnitDetails(ui: Visuals, parent: Node, height: number, model: Defense, key: SoldierKind, actions: Actions) {
    const permanent = !!actions.upgrade;
    const root = ui.overlay(parent, permanent ? '兵种详情' : '战场兵种详情', WIDTH, height);
    const y = (height - 828) / 2;
    const limit = model.unitUpgradeLimit(key);
    const skills = skillsFor(key);
    const stats = model.unitCombatStats(key);
    const close = () => {
        root.active = false;
        root.destroy();
        actions.close();
    };
    ui.panel(root, 'frame', 24, y, 492, 828);
    label(root, stats.branch, 55, y + 44, 82, 17, BLUE, false, true);
    label(root, upgrades[key].title.split(' · ')[1], 270, y + 43, 280, 26, INK, true, true);
    ui.control(root, 'close', permanent ? '关闭兵种详情' : '关闭战场兵种详情', 469, y + 43, 44, close);
    ui.panel(root, 'card', 48, y + 77, 444, 137);
    ui.icon(root, 'portrait', 122, y + 145, 116);
    ui.icon(root, key, 122, y + 144, 103, 99);
    const levelText = label(root, '', 198, y + 106, 276, 17, AMBER, false, true);
    const attack = label(root, '', 198, y + 144, 278, 21, MINT, false, true);
    const next = label(root, '', 198, y + 183, 276, 15, MUTED);
    const attributes = [
        ['攻击速度', statValue(stats.attackSpeed)], ['射程', statValue(stats.range)],
        ['移动速度', statValue(stats.movement)], ['攻击目标', stats.target],
    ];
    attributes.forEach(([name, value], i) => {
        const x = 48 + i % 2 * 225, cy = y + 240 + Math.floor(i / 2) * 46;
        ui.panel(root, 'slot', x, cy - 21, 219, 42);
        label(root, name, x + 15, cy, 95, 15, MUTED);
        label(root, value, x + 157, cy, 101, 16, INK, true, true);
    });
    const role = label(root, '', 270, y + 328, 436, 16, BLUE, true);
    label(root, '兵种技能', 54, y + 367, 200, 19, INK, false, true);
    const count = label(root, '', 429, y + 367, 117, 15, MINT, true, true);
    const rows = skills.map((skill, i) => {
        const cy = y + 429 + i * 84;
        const panel = ui.panel(root, 'slot', 48, cy - 39, 444, 78);
        const icon = ui.icon(root, skill.icon, 86, cy, 53, 53);
        const level = label(root, 'Lv.' + skill.level, 123, cy - 15, 53, 15, AMBER, false, true);
        const title = label(root, skill.name, 181, cy - 16, 167, 17, INK, false, true);
        const badge = ui.icon(root, 'check', 389, cy - 15, 17);
        const status = label(root, '', 441, cy - 15, 80, 14, MINT, true, true);
        const effect = label(root, skill.effect, 123, cy + 14, 357, 15, MUTED);
        return { panel, icon, level, title, badge, status, effect };
    });
    const tip = label(root, '', 270, y + 784, 448, 15, MUTED, true);
    const refreshStats = () => {
        const level = model.unitUpgrades[key] ?? 0;
        const currentSkills = skillsFor(key, level);
        const rank = model.unitSkillRank(key);
        const current = model.unitCombatStats(key);
        const bonus = current.damage - current.baseDamage;
        levelText.string = '等级  ' + level + ' / ' + limit;
        attack.string = '攻击力  ' + statValue(current.damage) + (bonus > 0 ? '  (+' + statValue(bonus) + ')' : '');
        next.string = !permanent ? '本局已部署  × ' + model.levels[key] : level < limit
            ? '下一级攻击力  ' + statValue(current.nextDamage) : '已达到当前等级上限';
        role.string = current.role + ' · 占 ' + current.population + ' 人口';
        count.string = '已激活  ' + rank + ' / ' + skills.length;
        rows.forEach((row, i) => {
            const threshold = skills[i].level;
            const active = level >= threshold;
            const gated = limit < threshold;
            const upcoming = i === rank && !gated;
            const tint = active ? MINT : upcoming ? AMBER : MUTED;
            ui.skin(row.panel, active || upcoming ? 'card' : 'slot', 444, 78);
            row.panel.color = color(active ? '#adebdd' : upcoming ? '#ffecd3' : '#ffffff');
            row.icon.grayscale = gated || (!active && !upcoming);
            row.icon.color = color(active || upcoming ? '#ffffff' : '#b7c4d8');
            row.level.color = row.status.color = color(tint);
            row.title.color = color(active || upcoming ? INK : MUTED);
            row.effect.color = color(active ? INK : MUTED);
            row.badge.spriteFrame = ui.frame(active ? 'check' : upcoming ? 'arrow' : 'lock');
            row.effect.string = currentSkills[i].effect;
            row.status.string = currentSkills[i].enhanced ? '已强化' : active ? '已激活'
                : gated ? '需科技 ' + (i === 1 ? 'I' : 'II') : '还差 ' + (threshold - level) + ' 级';
        });
        return { level, rank };
    };
    if (!actions.upgrade) {
        const { rank } = refreshStats();
        label(root, '查看期间战斗暂停', 270, y + 662, 410, 16, BLUE, true, true);
        ui.action(root, '返回战场', 'jade', 76, y + 700, 388, 60, close, '返回战场', 20);
        tip.string = model.gate(key) || (rank === skills.length ? tactics[key] : '在主界面「升级 · 雇佣」中提升兵种等级');
        return;
    }

    ui.icon(root, 'coin', 191, y + 662, 27);
    const balance = label(root, '', 216, y + 662, 232, 17, AMBER, false, true);
    let selected: ReturnType<Defense['nextSkillUpgrade']>;
    const single = ui.panel(root, 'amber', 48, y + 695, 188, 66);
    const caption = label(root, '', 142, y + 727, 172, 17, DARK, true, true);
    const confirm = button(root, '确认兵种升级', 48, y + 695, 188, 66, () => {
        if (selected) {
            selected = undefined;
            refresh();
            return;
        }
        const before = model.unitSkillRank(key);
        actions.upgrade!();
        refresh(before);
    }, single);
    const multi = ui.panel(root, 'jade', 245, y + 695, 247, 66);
    const targetTitle = label(root, '', 368, y + 715, 224, 17, DARK, true, true);
    const targetCost = label(root, '', 368, y + 740, 224, 15, DARK, true, true);
    const advance = button(root, '直升下一技能', 245, y + 695, 247, 66, () => {
        const offer = model.nextSkillUpgrade(key);
        if (!offer || offer.steps <= 1 || offer.cost > model.ore) return;
        if (selected?.target !== offer.target || selected.cost !== offer.cost) {
            selected = offer;
            refresh();
            return;
        }
        const before = model.unitSkillRank(key);
        selected = undefined;
        actions.upgrade!(offer.target);
        refresh(before);
    }, multi);
    const refresh = (before?: number) => {
        const { level, rank } = refreshStats();
        const cost = model.unitUpgradeCost(key);
        const canUpgrade = level < limit && model.ore >= cost;
        const offer = model.nextSkillUpgrade(key);
        const available = offer && offer.steps > 1 && model.ore >= offer.cost;
        balance.string = '余额  ' + inventory(model.ore);
        caption.string = selected ? '取消' : level >= limit ? '已达上限' : '升 1 级 · ' + inventory(cost) + ' 金币';
        caption.color = color(canUpgrade ? DARK : MUTED);
        ui.skin(single, selected ? 'jade' : canUpgrade ? 'amber' : 'steel', 188, 66);
        confirm.active = canUpgrade;
        advance.active = !!available;
        ui.skin(multi, selected ? 'amber' : available ? 'jade' : 'steel', 247, 66);
        targetTitle.color = targetCost.color = color(available ? DARK : MUTED);
        targetTitle.string = !offer ? (level >= 50 ? '全部技能已激活' : '提升等级上限')
            : offer.steps === 1 ? '再升 1 级激活' : (selected ? '确认升至 Lv.' : '直升 Lv.') + offer.target;
        targetCost.string = !offer ? (level >= 50 ? '已满级' : '需研究科技 ' + (level === 10 ? 'I' : 'II'))
            : offer.steps === 1 ? skills[rank].name : inventory(offer.cost) + ' 金币' + (available ? '' : '（不足）');
        const activated = before !== undefined && rank > before;
        if (activated) {
            next.string = '已激活  ·  ' + skills[rank - 1].name;
            next.color = color(MINT);
        } else next.color = color(MUTED);
        tip.color = color(level >= limit && limit < 50 ? AMBER : rank === skills.length ? MINT : MUTED);
        if (selected) {
            next.string = 'Lv.' + selected.target + ' 攻击力  ' + statValue(selected.damage);
            next.color = color(AMBER);
            tip.color = color(AMBER);
            tip.string = '激活「' + skills[rank].name + '」后余额 ' + inventory(model.ore - selected.cost) + ' 金币';
        } else if (rank === skills.length) tip.string = tactics[key];
        else if (level >= limit) {
            const tier = limit === 10 ? 'I' : 'II';
            tip.string = `${stats.branch}营 Lv.${limit === 10 ? 2 : 4} 后研究${stats.branch}科技 ${tier}，可升至 ${skills[rank].level} 级`;
        } else if (!canUpgrade) {
            tip.string = '还差 ' + inventory(cost - model.ore) + ' 金币升 1 级，可通过战斗结算获得';
        } else {
            tip.string = `再升 ${skills[rank].level - level} 级激活「${skills[rank].name}」`;
        }
    };
    refresh();
}
