import { Node } from 'cc';
import { achievements, DailyKey, DailyTasks, RewardKind } from './Rewards';
import { AMBER, ArtKey, BLUE, button, DARK, INK, inventory, label, MINT, MUTED, nodeAt, setFill, Visuals } from './Visuals';

type Goal = {
    icon: ArtKey; name: string; hint: string; goal: number; value: number;
    claimed: boolean; ready: boolean; kind: RewardKind; amount: number;
};

function taskRow(ui: Visuals, parent: Node, data: Goal, y: number, h: number, claim: () => void) {
    const { claimed, ready, value, goal, kind, amount } = data;
    const cy = y + h / 2;
    ui.panel(parent, ready ? 'card' : 'slot', 0, y, 493, h, ready ? '#c1f6ed' : undefined);
    ui.icon(parent, data.icon, 53, cy, 81, Math.min(78, h - 14)).grayscale = claimed;
    label(parent, data.name, 106, cy - 30, 214, 18, INK, false, true);
    label(parent, data.hint, 106, cy - 3, 222, 14, MUTED);
    setFill(ui.meter(parent, 'progress', 105, cy + 19, 122, 14), value / goal);
    label(parent, Math.min(value, goal) + ' / ' + goal, 277, cy + 25, 90, 14, ready || claimed ? MINT : BLUE, true, true);
    ui.icon(parent, kind === 'gold' ? 'coin' : 'plan', 364, cy - 24, 27);
    label(parent, '+' + inventory(amount), 425, cy - 24, 88, 16, claimed ? MUTED : AMBER, true, true);
    const face = ui.panel(parent, ready ? 'jade' : 'steel', 339, cy - 2, 137, 46);
    label(parent, claimed ? '已领取' : ready ? '领取' : '进行中', 407, cy + 20, 116, 16,
        claimed ? MINT : ready ? DARK : MUTED, true, true);
    if (ready) button(parent, '领取' + data.name, 333, cy - 9, 149, 58, claim, face);
}

export function dailyPanel(ui: Visuals, root: Node, navTop: number, tasks: DailyTasks, notice: string,
    claim: (key: DailyKey) => void, startBattle: () => void) {
    label(root, '今日目标', 26, 306, 235, 19, INK, false, true);
    label(root, '每日 0 点重置', 439, 306, 153, 15, MUTED, true);
    const pitch = Math.min(166, (navTop - 472) / 3);
    const content = nodeAt(root, '每日进度', 22, 328, 497, 3 * pitch);
    tasks.missions.forEach((task, i) => taskRow(ui, content, task, i * pitch, pitch - 7, () => claim(task.key)));
    const ledger = tasks.summary;
    const cy = (328 + 3 * pitch + navTop - 78) / 2;
    label(root, notice || '今日战场已领  ·  击杀 ' + ledger.combat + '    资源 ' + ledger.supply + '    雇佣 ' + ledger.recruit,
        270, cy - 15, 489, 15, notice ? MINT : BLUE, true, true, 1);
    label(root, '战场任务共获 ' + inventory(ledger.ore) + ' 金矿，仅本局可用', 270, cy + 11, 491, 14, MUTED, true, false, 1);
    ui.action(root, '前往战斗', 'amber', 113, navTop - 74, 314, 58, startBattle, '前往战斗', 20);
}

export function achievementPanel(ui: Visuals, root: Node, navTop: number, best: number, claims: Set<number>,
    notice: string, offset: number | undefined, scale: number, claim: (wave: number) => void) {
    const pitch = 119;
    const next = achievements.findIndex(goal => !claims.has(goal.wave));
    label(root, '通关里程碑', 26, 306, 248, 19, INK, false, true);
    label(root, '已领取 ' + claims.size + ' / ' + achievements.length, 435, 306, 162, 15, BLUE, true, true);
    const { scroll, content } = ui.scroll(root, '成就进度', 17, 330, 506, navTop - 381, pitch * achievements.length,
        offset ?? Math.max(0, next - 1) * pitch, scale);
    achievements.forEach((entry, i) => {
        const claimed = claims.has(entry.wave);
        taskRow(ui, content, { ...entry, name: entry.title, goal: entry.wave, value: best, claimed,
            ready: best >= entry.wave && !claimed }, i * pitch, pitch - 7, () => claim(entry.wave));
    });
    label(root, notice || '通关奖励可领取一次，营地请在建筑页建设', 270, navTop - 26, 480, 15,
        notice ? MINT : MUTED, true, true, 1);
    return scroll;
}
