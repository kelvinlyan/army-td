import type { Node } from 'cc';
import type { Defense } from './Defense';
import { buildings, camps } from './Buildings';
import { Feedback, Preferences } from './Feedback';
import { bosses, BossKind } from './Waves';
import { AMBER, ArtKey, BLUE, INK, label, MINT, MUTED, Visuals } from './Visuals';

export function settings(ui: Visuals, root: Node, height: number, feedback: Feedback, close: () => void, save: () => void) {
    const overlay = ui.overlay(root, '设置面板', 540, height);
    const y = (height - 544) / 2;
    ui.panel(overlay, 'frame', 24, y, 492, 544);
    ui.icon(overlay, 'gear', 77, y + 53, 41);
    label(overlay, '游戏设置', 116, y + 52, 236, 24, INK, false, true);
    ui.control(overlay, 'close', '关闭设置', 466, y + 50, 44, close);
    const options: [keyof Preferences, ArtKey, string, string][] = [
        ['sound', 'speaker', '游戏音效', '操作、奖励、作战和基地受击提示'],
        ['numbers', 'damage', '伤害数字', '关闭数字仍会显示敌人血条和状态'],
        ['skipQuiet', 'clock', '快速开波', '普通波准备 1 秒，首领与空袭保留倒计时'],
    ];
    options.forEach(([key, icon, name, hint], index) => {
        const top = y + 97 + index * 112;
        ui.panel(overlay, 'card', 47, top, 446, 105);
        ui.icon(overlay, icon, 87, top + 51, 47);
        label(overlay, name, 123, top + 31, 200, 18, INK, false, true);
        label(overlay, hint, 123, top + 72, 346, 15, MUTED);
        const on = feedback.prefs[key];
        ui.action(overlay, on ? '开启' : '关闭', on ? 'jade' : 'steel', 371, top + 10, 100, 44, () => {
            feedback.prefs[key] = !on;
            feedback.play('tap');
            save();
        }, '切换' + name, 16);
    });
    label(overlay, '设置自动保存，快速开波不会跳过敌人或自动领奖', 270, y + 475, 431, 15, BLUE, true);
    label(overlay, '战斗进度仅在本局有效', 270, y + 502, 420, 14, MUTED, true);
}

export function guide(ui: Visuals, root: Node, height: number, model: Defense, best: number, close: () => void) {
    const overlay = ui.overlay(root, '作战手册面板', 540, height);
    const y = (height - 831) / 2;
    ui.panel(overlay, 'frame', 20, y, 500, 831);
    ui.icon(overlay, 'manual', 75, y + 49, 48);
    label(overlay, '作战手册', 113, y + 49, 260, 24, INK, false, true);
    ui.control(overlay, 'close', '关闭作战手册', 469, y + 47, 46, close);
    const tips = [
        ['rifle', '建立防线', '基地只承受伤害。先扩充人口，多雇机枪兵分守四周。'],
        ['miner', '持续补给', '雇佣工人提高产量，战场右上角的任务奖励需手动领取。'],
        ['upgrade', '永久升级', '结算金币用于局外升级，兵种在 10、30、50 级激活技能。'],
        ['barracks', '解锁对空部队', '通关 ' + buildings.barracks.requiredWave + ' 波建步兵营，步兵攻击力达 120% 后雇佣喷火兵。'],
    ] as const;
    tips.forEach(([icon, title, hint], i) => {
        const cy = y + 130 + i * 85;
        ui.panel(overlay, 'card', 43, cy - 39, 454, 79);
        ui.icon(overlay, icon, 80, cy, 53, 55);
        label(overlay, title, 119, cy - 15, 329, 17, MINT, false, true);
        label(overlay, hint, 119, cy + 14, 365, 15, INK);
    });
    label(overlay, '首领档案', 49, y + 456, 170, 19, AMBER, false, true);
    label(overlay, '从第 20 波起，每 10 波来袭', 360, y + 456, 255, 15, MUTED, true);
    (Object.keys(bosses) as BossKind[]).forEach((kind, i) => {
        const boss = bosses[kind], cy = y + 519 + i * 84;
        ui.panel(overlay, 'slot', 43, cy - 39, 454, 78);
        ui.icon(overlay, kind, 90, cy, 75, 61);
        label(overlay, boss.title, 142, cy - 14, 202, 18, INK, false, true);
        ui.icon(overlay, boss.icon, 389, cy - 14, 23);
        label(overlay, boss.trait, 437, cy - 14, 64, 15, AMBER, true, true);
        label(overlay, boss.hint, 142, cy + 15, 343, 15, MUTED);
    });
    const key = camps.find(camp => !model.levels[camp]);
    const target = !key ? '查看通行证领取已解锁的通关奖励'
        : best < buildings[key].requiredWave ? '通关 ' + buildings[key].requiredWave + ' 波开放' + buildings[key].name
        : '前往「建筑」建造' + buildings[key].name;
    label(overlay, '当前目标  ·  ' + target, 270, y + 776, 440, 17, BLUE, true, true);
}
