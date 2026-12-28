import { Label, Node, Sprite } from 'cc';
import { Defense, SoldierKind, upgrades, battlefieldWidth, designWidth } from './Defense';
import { AMBER, BLUE, button, color, DARK, INK, inventory, label, MINT, MUTED, nodeAt, RED, setFill, Visuals } from './Visuals';
import { bosses } from './Waves';

/** Forecast and boss gauge occupy the same space so neither obscures the station circle. */
export class WavePanel {
    private icon: Sprite;
    private name: Label;
    private caption: Label;
    private skip: Node;
    private gauge: Node;
    private fill: Sprite;
    private metric: Label;

    constructor(private ui: Visuals, parent: Node, private model: Defense, skip: () => void) {
        const root = nodeAt(parent, '波次预报', 10, 87, 238, 65);
        ui.panel(root, 'card', 0, 0, 238, 65, '#fffffff5');
        this.icon = ui.picture(root, 'crawler', 10, 16, 43, 33);
        this.name = label(root, '', 60, 20, 164, 16, INK, false, true);
        this.caption = label(root, '', 60, 44, 75, 14, MUTED);
        this.metric = label(root, '', 193, 32, 77, 14, BLUE, true, true);
        this.skip = nodeAt(root, '提前开波区域', 137, 9, 93, 47);
        const face = ui.panel(this.skip, 'amber', 0, 0, 93, 47);
        label(this.skip, '提前开波', 46, 23, 84, 15, DARK, true, true);
        button(this.skip, '提前开波', -2, -3, 98, 53, skip, face);
        this.gauge = nodeAt(root, '首领血量', 59, 33, 166, 28);
        this.fill = ui.meter(this.gauge, 'health', 0, 6, 165, 15);
        this.fill.spriteFrame = ui.frame('danger');
    }

    refresh(paused: boolean) {
        const { model, ui } = this;
        const plan = model.forecast;
        const boss = model.boss;
        const alert = model.needsAirDefense;
        const waiting = model.preparing && !model.finished;
        const kind = plan.boss;
        this.icon.spriteFrame = ui.frame(kind ?? (alert || plan.formation === 'air' ? 'flyer' :
            plan.formation === 'armor' ? 'brute' : plan.formation === 'sprint' ? 'runner' : 'crawler'));
        this.gauge.active = !!boss;
        this.skip.active = waiting && model.timer > 0 && !paused;
        this.caption.node.active = !boss;
        this.metric.node.active = !boss && !this.skip.active;
        this.name.color = color(kind || alert ? RED : INK);
        this.name.string = plan.name;
        this.caption.string = '击杀 ' + inventory(model.kills);
        this.caption.color = color(AMBER);
        this.metric.string = alert ? '缺少对空' : plan.hasFlyers ? '空地混合' : '地面敌人';
        this.metric.color = color(alert ? RED : BLUE);
        if (boss?.boss) {
            const ratio = boss.hp / boss.maxHp;
            const trait = boss.boss === 'bulwark' && ratio <= 0.5 ? '破甲' :
                boss.boss === 'reaper' && ratio > 0.5 ? '蓄势' : bosses[boss.boss].trait;
            this.name.string = plan.name + ' · ' + trait + '  ' + Math.ceil(ratio * 100) + '%';
            setFill(this.fill, ratio);
        } else if (kind && !waiting && model.remaining < plan.count - plan.pack) {
            this.name.string = '首领已击破';
            this.name.color = color(MINT);
        }
    }
}

export function battleReport(ui: Visuals, parent: Node, height: number, model: Defense, back: () => void) {
    const root = ui.overlay(parent, '战斗报告', battlefieldWidth, height);
    const y = (height - 818) / 2;
    ui.panel(root, 'frame', 22, y, 496, 818);
    ui.icon(root, 'medal', 80, y + 49, 49);
    label(root, '本局战报', 122, y + 49, 200, 25, INK, false, true);
    const close = () => {
        root.active = false;
        root.destroy();
        back();
    };
    ui.control(root, 'close', '关闭战报', 467, y + 47, 44, close);
    const seconds = Math.floor(model.time);
    const duration = Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒';
    ui.panel(root, 'card', 44, y + 90, 452, 105);
    const stats = [
        ['击杀', inventory(model.kills)], ['击破首领', String(model.bossesDefeated)],
        ['基地承伤', inventory(Math.round(model.damageTaken))], ['战斗时间', duration],
    ];
    stats.forEach(([title, value], i) => {
        const x = 157 + i % 2 * 224, cy = y + 119 + Math.floor(i / 2) * 43;
        label(root, title, x - 93, cy, 81, 15, MUTED);
        label(root, value, x + 38, cy, 116, 16, MINT, true, true);
    });
    label(root, '兵种伤害占比', 50, y + 228, 191, 18, INK, false, true);
    label(root, '伤害', 348, y + 228, 97, 16, BLUE, true, true);
    label(root, '击杀', 449, y + 228, 85, 16, BLUE, true, true);
    const rows = model.combat.breakdown;
    const active = new Set<SoldierKind>(rows.map(row => row.kind));
    for (const { kind } of model.squad) {
        if (!active.has(kind)) rows.push({ kind, damage: 0, kills: 0 });
        active.add(kind);
    }
    const total = rows.reduce((sum, row) => sum + row.damage, 0);
    const { content } = ui.scroll(root, '兵种战绩', 44, y + 252, 452, 420, rows.length * 70, 0,
        designWidth / battlefieldWidth);
    for (const [i, row] of rows.entries()) {
        const cy = i * 70 + 33;
        const share = total > 0 ? row.damage / total : 0;
        ui.panel(content, i === 0 && total ? 'card' : 'slot', 0, cy - 32, 438, 64);
        ui.icon(content, row.kind, 36, cy, 52, 48);
        label(content, upgrades[row.kind].title.split(' · ')[1], 70, cy - 10, 127, 16, INK, false, true);
        label(content, (share * 100).toFixed(1) + '%', 219, cy - 10, 70, 14, i ? BLUE : AMBER, true, true);
        setFill(ui.meter(content, i ? 'progress' : 'wave', 70, cy + 8, 178, 13), share);
        label(content, inventory(Math.round(row.damage)), 304, cy, 98, 16, INK, true, true);
        label(content, inventory(row.kills), 401, cy, 63, 15, MINT, true, true);
    }
    label(root, total ? '计入技能伤害，超出敌人剩余生命的部分不计入' : '交战后可查看各兵种的实际伤害和击杀',
        270, y + 700, 443, 15, MUTED, true);
    ui.action(root, '返回', 'jade', 100, y + 729, 340, 58, close, '返回战报上级');
}
