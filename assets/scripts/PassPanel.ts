import { Node, Vec2 } from 'cc';
import { passRewards, passSummary, PassTrack, passTracks } from './Rewards';
import { AMBER, BLUE, button, DARK, INK, label, MINT, MUTED, nodeAt, Visuals } from './Visuals';

const top = 282;
function passLayout(navTop: number) {
    const h = navTop - top - 100;
    return { h, pitch: h / Math.max(3, Math.floor(h / 158)) };
}

// Preserve the reward at the center when resizing changes both the row height and visible count.
export function passCursor(navTop: number, offset: number) {
    const { h, pitch } = passLayout(navTop);
    return (offset + h / 2) / pitch;
}

export function passPanel(ui: Visuals, root: Node, navTop: number, scale: number, cursor: number | undefined,
    best: number, claims: Set<string>, notice: string, claim: (wave: number | 'allFree', track: PassTrack) => void) {
    const summary = passSummary(best, claims);
    ui.panel(root, 'titleBar', 14, 218, 512, 55);
    ui.icon(root, 'medal', 61, 245, 33);
    label(root, '免费领取', 132, 245, 120, 18, MINT, true, true);
    label(root, '波次', 265, 245, 88, 16, MUTED, true);
    ui.icon(root, 'video', 363, 245, 30);
    label(root, '广告领取', 437, 245, 119, 18, AMBER, true, true);
    const { h, pitch } = passLayout(navTop);
    const focus = summary.first >= 0 ? summary.first : Math.max(0, passRewards.findIndex(row => row.wave === summary.next));
    const centerOn = (at: number) => Math.min(pitch * passRewards.length - h, Math.max(0, at * pitch - h / 2));
    const initial = centerOn(focus + 0.5);
    const { scroll, content } = ui.scroll(root, '通行证奖励', 15, top, 510, h, pitch * passRewards.length,
        cursor === undefined ? initial : centerOn(cursor), scale);

    function createRow(index: number) {
        const reward = passRewards[index];
        const reached = best >= reward.wave;
        const cy = pitch / 2;
        const cardH = Math.min(pitch - 8, 213);
        const row = nodeAt(content, '通行证第 ' + reward.wave + ' 波', 0, index * pitch, 498, pitch);
        const y = cy - cardH / 2;
        ui.panel(row, reached ? 'blue' : 'slot', 199, cy - 23, 103, 46);
        label(row, '第 ' + reward.wave + ' 波', 250, cy, 94, 16, reached ? INK : MUTED, true, true);
        for (const track of passTracks) {
            const ad = track === 'ad';
            const x = ad ? 310 : 2;
            const claimed = claims.has(reward.wave + ':' + track);
            const ready = reached && !claimed;
            const gold = reward.kind === 'gold';
            const bg = ui.panel(row, claimed ? 'disabled' : ad ? 'goldReward' : 'silverReward', x, y,
                187, cardH, ready ? undefined : '#abb9c7');
            const iconSize = Math.min(71, cardH * 0.33);
            ui.icon(row, gold ? 'coin' : 'plan', x + 94, cy - cardH * 0.22, iconSize).grayscale = claimed;
            label(row, (gold ? '金币' : '图纸') + ' ×' + reward[track], x + 94, cy + cardH * 0.05,
                164, 17, INK, true, true);
            const actionY = cy + cardH * 0.28;
            if (ready) {
                ui.panel(row, ad ? 'amber' : 'jade', x + 24, actionY - 19, 139, 38);
                label(row, ad ? '广告领取' : '领取', x + 94, actionY - 1, 124, 15, DARK, true, true);
                button(row, '第 ' + reward.wave + ' 波' + (ad ? '广告' : '免费') + '奖励',
                    x, y, 187, cardH, () => claim(reward.wave, track), bg);
            } else {
                ui.icon(row, claimed ? 'check' : 'lock', x + 56, actionY, 19);
                label(row, claimed ? '已领取' : '未解锁', x + 108, actionY, 79, 15, claimed ? MINT : MUTED, true, true);
            }
        }
        return row;
    }

    // Only instantiate the visible rewards and one extra row on either side.
    // A touch remains bound to its original wave even when the rail is dragged rapidly.
    const rows = new Map<number, Node>();
    let previous = -1;
    const visible = () => {
        const topRow = Math.max(0, Math.floor(scroll.getScrollOffset().y / pitch));
        if (topRow === previous) return;
        previous = topRow;
        const first = Math.max(0, topRow - 1);
        const end = Math.min(passRewards.length, topRow + Math.ceil(h / pitch) + 2);
        for (const [i, row] of rows) {
            if (i >= first && i < end) continue;
            row.active = false;
            row.destroy();
            rows.delete(i);
        }
        for (let i = first; i < end; i++) if (!rows.has(i)) rows.set(i, createRow(i));
    };
    content.on(Node.EventType.TRANSFORM_CHANGED, visible);
    visible();

    const jump = () => {
        scroll.stopAutoScroll();
        scroll.scrollToOffset(new Vec2(0, initial));
    };
    label(root, notice || '免费 ' + summary.free + ' 份可领   ·   广告 ' + summary.ad + ' 份可领',
        270, navTop - 80, 497, 15, notice ? MINT : BLUE, true, true, 1);
    ui.action(root, summary.first >= 0 ? '定位可领' : summary.next ? '下一档' : '回到顶端',
        'steel', 21, navTop - 60, 181, 50, jump, '定位奖励', 17);
    ui.action(root, summary.free ? '一键领取免费  ×' + summary.free : '暂无免费奖励', summary.free ? 'jade' : 'steel',
        212, navTop - 60, 304, 50, summary.free ? () => claim('allFree', 'free') : undefined, '一键领取免费', 17);
    return scroll;
}
