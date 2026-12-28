import type { Node } from 'cc';
import { battlefieldWidth as WIDTH } from './Defense';
import { AMBER, ArtKey, INK, inventory, label, nodeAt, Visuals } from './Visuals';

const rewardIcons = {
    gold: ['金币', 'coin'],
    blueprints: ['设计图纸', 'plan'],
    tickets: ['芯片', 'chip'],
} as const satisfies Record<string, readonly [string, ArtKey]>;

type Resource = keyof typeof rewardIcons;
export type RewardAmounts = Partial<Record<Resource, number>>;

export function hasRewards(rewards: RewardAmounts) {
    return Object.values(rewards).some(value => value > 0);
}

export function showReward(ui: Visuals, parent: Node, height: number, rewards: RewardAmounts, close: () => void) {
    const panelHeight = 184;
    const y = (height - panelHeight) / 2;
    const root = ui.overlay(parent, '奖励弹窗', WIDTH, height, [0, y, WIDTH, panelHeight], close);
    ui.panel(root, 'card', 0, y + 48, WIDTH, 136, '#90aceb');
    label(root, '奖励', WIDTH / 2, y + 24, 200, 25, INK, true, true);

    const items = (Object.keys(rewardIcons) as Resource[]).filter(key => (rewards[key] ?? 0) > 0);
    const pitch = 98;
    items.forEach((key, i) => {
        const [name, icon] = rewardIcons[key];
        const x = (WIDTH - items.length * pitch) / 2 + i * pitch + 5;
        const tile = nodeAt(root, name, x, y + 72, 88, 88);
        ui.panel(tile, 'slot', 0, 0, 88, 88);
        ui.icon(tile, icon, 44, 30, 44);
        label(tile, inventory(rewards[key] ?? 0), 44, 67, 78, 18, AMBER, true, true);
    });
}
