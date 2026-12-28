import { EventTouch, Node, UITransform, Vec3 } from 'cc';
import { accessoryKeys, accessoryLimit, accessoryMaxLevel, accessorySpec, AccessoryKey } from './Accessories';
import { AccessoryCollection, craftAdLimit } from './AccessoryCollection';
import { drawAccessoryIcon } from './AccessoryIcons';
import { AMBER, BLUE, INK, MINT, MUTED, button, label, nodeAt, setFill, Visuals } from './Visuals';

type Change = (action: () => boolean, sound?: 'tap' | 'upgrade' | 'reward') => boolean;
type Rewards = ReturnType<AccessoryCollection['draw']>;

export function accessoryPanel(ui: Visuals, parent: Node, height: number, navTop: number,
    collection: AccessoryCollection, change: Change, crafting: boolean,
    select: (crafting: boolean) => void, ad: (receive: () => void) => void) {
    for (const [i, title] of ['哨兵', '制作'].entries()) {
        const active = crafting === !!i, x = 20 + i * 255;
        const face = ui.panel(parent, active ? 'amber' : 'steel', x, 15, 245, 62);
        ui.icon(parent, i ? 'chip' : 'sentry_hub', x + 85, 46, 40);
        label(parent, title, x + 147, 46, 94, 23, active ? '#241909' : INK, true, true);
        if (!active) button(parent, title, x, 15, 245, 62, () => select(!!i), face);
    }

    let page: Node;
    const render = () => {
        if (page) { page.active = false; page.destroy(); }
        page = nodeAt(parent, crafting ? '制作台' : '哨兵仓库', 0, 0, 540, navTop);
        if (crafting) workshop();
        else roster();
    };

    function progress(root: Node, key: AccessoryKey, x: number, y: number, width: number, h: number) {
        const count = collection.fragments(key), cost = collection.upgradeCost(key);
        const ready = count >= cost;
        setFill(ui.meter(root, ready ? 'health' : 'progress', x, y, width, h), cost ? count / cost : 1);
        label(root, cost ? count + '/' + cost : '已满级', x + width / 2, y + h / 2,
            width - 6, h - 7, INK, true, true, 1.7);
    }

    function details(key: AccessoryKey) {
        const level = collection.level(key), spec = accessorySpec(key, level);
        const y = (height - 646) / 2;
        const modal = ui.overlay(parent, '哨兵详情', 540, height, [48, y, 444, 646], () => {});
        const root = nodeAt(modal, '等级详情', 48, y, 444, 646);
        ui.panel(root, 'titleBar', 14, 13, 416, 48);
        label(root, level ? 'Lv.' + level : '未激活', 29, 37, 88, 17, AMBER, false, true);
        label(root, spec.name, 222, 37, 240, 23, INK, true, true);
        drawAccessoryIcon(ui, root, key, 222, 121, 111);
        ui.panel(root, 'slot', 22, 183, 400, 76);
        label(root, spec.cooldown + ' 秒 / 次', 222, 204, 340, 17, BLUE, true, true);
        label(root, spec.description, 222, 233, 378, 17, INK, true);
        label(root, '各级效果', 222, 282, 260, 18, BLUE, true, true);
        for (let i = 1; i <= accessoryMaxLevel; i++) {
            const row = 302 + (i - 1) * 42;
            const info = accessorySpec(key, i);
            const tint = i <= level ? MINT : '#8593ad';
            ui.panel(root, i === level ? 'card' : 'slot', 21, row, 402, 38);
            label(root, 'Lv.' + i, 52, row + 19, 56, 15, i === level ? AMBER : tint, true, true);
            label(root, info.cooldown + '秒 · ' + info.description, 85, row + 19, 325, 14, tint);
        }
        progress(root, key, 92, 520, 260, 26);
        const cost = collection.upgradeCost(key);
        const enabled = cost > 0 && collection.fragments(key) >= cost;
        ui.action(root, !cost ? '已满级' : level ? '升级' : '激活', enabled ? 'jade' : 'steel',
            104, 559, 236, 66, enabled ? () => {
                if (!change(() => collection.upgrade(key), 'upgrade')) return;
                modal.active = false;
                modal.destroy();
                render();
                details(key);
            } : undefined, '升级哨兵', 22);
    }

    function roster() {
        const slots = collection.equipped;
        ui.panel(page, 'card', 16, 91, 508, 158);
        label(page, '已装配', 34, 117, 200, 20, INK, false, true);
        label(page, slots.length + ' / ' + accessoryLimit, 468, 117, 72, 18, MINT, true, true);
        const faces: ReturnType<Visuals['panel']>[] = [];
        const rowHeight = Math.min(177, Math.floor((navTop - 299) / 3));
        const toLocal = (e: EventTouch) => {
            const p = e.getUILocation();
            return page.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
        };
        let finger: number | null | undefined;
        function bind(key: AccessoryKey, socket: boolean, x: number, y: number, w: number, h: number) {
            const hit = nodeAt(page, (socket ? '孔位 · ' : '列表 · ') + accessorySpec(key, 1).name, x, y, w, h);
            let start: Vec3 | undefined, ghost: Node | undefined;
            const target = (p: Vec3) => {
                const i = Math.floor((p.x - 27) / 81);
                return i >= 0 && i < accessoryLimit && -p.y >= 130 && -p.y <= 247 ? i : -1;
            };
            const highlight = (index: number) => faces.forEach((face, i) => {
                ui.skin(face, i === index ? 'blue' : 'slot', 75, 91);
            });
            hit.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
                if (finger != null) return;
                finger = e.getID();
                start = toLocal(e);
            });
            hit.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
                if (!start || finger !== e.getID() || !collection.level(key)) return;
                const p = toLocal(e);
                if (!ghost && Vec3.distance(p, start) < 8) return;
                if (!ghost) ghost = drawAccessoryIcon(ui, page, key, 0, 0, 80).node;
                ghost.setPosition(p.x, p.y, 0);
                highlight(target(p));
            });
            // Creator delivers TOUCH_CANCEL when the release is outside the source tile.
            const release = (e: EventTouch) => {
                if (!start || finger !== e.getID()) return;
                const p = toLocal(e), tap = !ghost && Vec3.distance(p, start) < 8;
                finger = start = undefined;
                if (tap) { details(key); return; }
                if (!ghost) return;
                ghost.destroy();
                ghost = undefined;
                highlight(-1);
                const index = target(p);
                if (index >= 0) {
                    if (change(() => collection.equip(key, index))) render();
                } else if (socket && -p.y >= 253 && -p.y < navTop && p.x >= 0 && p.x < 540) {
                    if (change(() => collection.unequip(key))) render();
                }
            };
            hit.on(Node.EventType.TOUCH_END, release);
            hit.on(Node.EventType.TOUCH_CANCEL, release);
        }
        for (let i = 0; i < accessoryLimit; i++) {
            const key = collection.loadout[i], x = 30 + i * 81;
            faces.push(ui.panel(page, 'slot', x, 143, 75, 91));
            if (key) {
                drawAccessoryIcon(ui, page, key, x + 37, 177, 62);
                label(page, 'Lv.' + collection.level(key), x + 37, 217, 68, 15, MINT, true, true);
                bind(key, true, x, 143, 75, 91);
            } else label(page, '＋', x + 37, 188, 55, 26, MUTED, true);
        }
        label(page, '哨兵列表', 27, 274, 200, 20, INK, false, true, 2);
        label(page, '拖动上阵或下阵', 416, 274, 193, 15, MUTED, true, false, 2);
        accessoryKeys.forEach((key, i) => {
            const x = 19 + i % 5 * 101, y = 297 + Math.floor(i / 5) * rowHeight;
            const level = collection.level(key), equipped = slots.includes(key);
            const h = rowHeight - 9;
            ui.panel(page, equipped ? 'card' : 'slot', x, y, 96, h);
            label(page, level ? 'Lv.' + level : '未激活', x + 10, y + 16, 60, 14, level ? MINT : MUTED, false, true);
            if (equipped) ui.icon(page, 'check', x + 77, y + 16, 18);
            drawAccessoryIcon(ui, page, key, x + 48, y + (h - 25) / 2, Math.min(83, h - 69)).grayscale = !level;
            label(page, accessorySpec(key, level).name, x + 48, y + h - 45, 89, 15, level ? INK : MUTED, true, true);
            progress(page, key, x + 6, y + h - 31, 84, 23);
            bind(key, false, x, y, 96, h);
        });
    }

    function result(rewards: Rewards) {
        const h = 92 + Math.ceil(rewards.length / 5) * 103, top = (height - h) / 2;
        const modal = ui.overlay(parent, '制作结果', 540, height, [26, top, 488, h], () => {});
        label(modal, '获得哨兵碎片', 270, top + 40, 420, 23, AMBER, true, true);
        rewards.forEach(({ key, amount }, i) => {
            const columns = Math.min(5, rewards.length - Math.floor(i / 5) * 5);
            const x = 270 + (i % 5 - (columns - 1) / 2) * 92, y = top + 93 + Math.floor(i / 5) * 103;
            drawAccessoryIcon(ui, modal, key, x, y, 58);
            label(modal, accessorySpec(key, 1).name, x, y + 36, 90, 14, INK, true);
            label(modal, '×' + amount, x, y + 57, 84, 17, MINT, true, true);
        });
    }

    function workshop() {
        const used = collection.dailyUsed(), left = 1 + craftAdLimit - used;
        const count = collection.batchSize, full = !collection.availableDraws;
        const bottom = navTop - 104;
        ui.panel(page, 'card', 20, 94, 500, bottom - 108);
        ui.panel(page, 'slot', 137, 114, 266, 55);
        ui.icon(page, 'chip', 172, 141, 39);
        label(page, '芯片', 203, 141, 94, 20, BLUE, false, true);
        label(page, String(collection.tickets), 334, 141, 114, 22, AMBER, true, true);
        const poolTop = bottom - 224;
        ui.icon(page, 'fabricator', 270, (poolTop + 133) / 2, Math.min(310, poolTop - 195));
        label(page, full ? '所有哨兵碎片已集齐' : '每次随机获得 5 个同名碎片', 270, poolTop - 20, 447, 18, BLUE, true);
        ui.panel(page, 'slot', 38, poolTop + 3, 464, 187);
        accessoryKeys.forEach((key, i) => {
            const x = 110 + (i % 5) * 80, y = poolTop + 40 + Math.floor(i / 5) * 56;
            drawAccessoryIcon(ui, page, key, x, y, 56);
            button(page, accessorySpec(key, 1).name, x - 34, y - 27, 68, 54, () => details(key));
        });
        const produce = (mode: 'free' | 'ad' | 'chips') => {
            let rewards: Rewards = [];
            if (!change(() => {
                rewards = mode === 'chips' ? collection.draw(count) : collection.craftDaily(mode === 'ad');
                return rewards.length > 0;
            }, 'reward')) return;
            render();
            result(rewards);
        };
        const daily = !full && left > 0;
        const caption = !used ? '免费' : left ? '广告制作 ' + left + '/' + craftAdLimit : '今日已用完';
        const action = ui.action(page, caption, daily ? 'blue' : 'steel', 22, bottom, 239, 78,
            daily ? () => used ? ad(() => produce('ad')) : produce('free') : undefined, '每日制作', 20);
        if (used && left) {
            ui.icon(page, 'video', 65, bottom + 39, 32);
            action.node.setPosition(161, action.node.position.y);
        }
        ui.action(page, '制作 ×' + count, count ? 'jade' : 'steel', 279, bottom, 239, 78,
            count ? () => produce('chips') : undefined, '芯片制作', 22);
    }

    render();
}

