import { Label, Node, ScrollView, Sprite, UIOpacity, UITransform } from 'cc';
import { Defense, isSoldierKind, ResearchQuantity, SoldierKind, Upgrade, upgrades } from './Defense';
import { skillsFor } from './UnitSkills';
import { AMBER, amount, ArtKey, BLUE, button, color, INK, label, MINT, MUTED, nodeAt, Plate, statValue, Visuals } from './Visuals';

export type Tab = 'research' | 'recruit';
type Row = {
    key: Upgrade;
    count: Label; detail: Label; price: Label; icon: Sprite;
    first: Sprite; second: Sprite; oilPrice: Label;
    face: Sprite; width: number; height: number; state?: string; quantity?: Label;
};

function iconFor(key: Upgrade): ArtKey {
    switch (key) {
        case 'oilUnlock': case 'waveOil': return 'oil';
        case 'waveOre': return 'ore';
        case 'airDamage': case 'tankDamage': return 'damage';
        case 'airRate': case 'tankRate': return 'rate';
        case 'infantryTraining': case 'infantryMastery': case 'tankTraining':
        case 'tankMastery': case 'airTraining': case 'airMastery': return 'tech';
        case 'infantryTech': return 'rifle';
        case 'tankTech': case 'mechanicalTech': return 'tank2';
        case 'airTech': case 'flightTech': case 'carrierTech': return 'fighter';
        default: return key;
    }
}

/** One model drives both the permanent upgrades and the in-battle price/lock state. */
export class UpgradeList {
    readonly scroll: ScrollView;
    readonly rowsHeight: number;
    readonly container: Node;
    private rows: Row[] = [];
    private compact: boolean;

    constructor(private ui: Visuals, root: Node, private model: Defense, private tab: Tab, private permanent: boolean,
        keys: readonly Upgrade[], top: number, height: number, offset: number, scale: number, onTap: (key: Upgrade) => void,
        private inspect?: (key: SoldierKind) => void) {
        this.compact = !permanent && tab === 'research';
        const pitch = permanent ? height / Math.max(1, Math.floor(height / 80)) : this.compact ? 103 : 68;
        const columns = this.compact ? 2 : 1;
        const total = this.rowsHeight = Math.round(Math.ceil(keys.length / columns) * pitch);
        // Keep the draggable rail outside the mask, but toggle it together with its list.
        const title = tab === 'research' ? '研究清单' : '雇佣清单';
        this.container = nodeAt(root, title + '区域', 14, top, 512, height);
        const { scroll, content } = ui.scroll(this.container, title, 0, 0, 512, height, total, offset, scale);
        this.scroll = scroll;
        const gap = this.compact ? 6 : 0;
        const w = (512 - (total > height ? 14 : 0) - gap) / columns;
        keys.forEach((key, index) => {
            const x = index % columns * (w + gap);
            const y = Math.floor(index / columns) * pitch + 2;
            this.addRow(content, key, x, y, w, pitch - 5, () => onTap(key));
        });
        if (total > height) {
            // The mask clips partial rows. Skip rendering the fully hidden rows without
            // disabling nodes which may still own the current finger's scroll gesture.
            const visibility = content.children.map(node => node.addComponent(UIOpacity));
            const updateVisible = () => {
                const top = scroll.getScrollOffset().y;
                const first = Math.floor(top / pitch) * columns;
                const pastLast = Math.ceil((top + height) / pitch) * columns;
                for (let i = 0; i < visibility.length; i++) {
                    visibility[i].opacity = i >= first && i < pastLast ? 255 : 0;
                }
            };
            content.on(Node.EventType.TRANSFORM_CHANGED, updateVisible);
            updateVisible();
        }
        this.refresh();
    }

    private addRow(parent: Node, key: Upgrade, x: number, y: number, w: number, h: number, onTap: () => void) {
        const { ui, compact, permanent } = this;
        const data = upgrades[key];
        const unit = permanent && isSoldierKind(key);
        const root = nodeAt(parent, data.title, x, y, w, h);
        ui.panel(root, 'card', 0, 0, w, h);
        const cx = compact ? 28 : permanent ? 44 : 35, cy = compact ? 27 : h / 2;
        const size = compact ? 34 : permanent ? 54 : 43;
        if (!compact) ui.panel(root, 'slot', cx - size / 2 - 4, cy - size / 2 - 4, size + 8, size + 8);
        const icon = ui.icon(root, iconFor(key), cx, cy, size);
        const start = compact ? 52 : permanent ? 85 : 67;
        const titleY = compact ? 18 : h / 2 - 11;
        const priceW = compact ? 143 : 141;
        const priceH = compact ? 37 : permanent ? 52 : 46;
        const bx = w - priceW - 10, by = compact ? h - priceH - 7 : (h - priceH) / 2;
        const center = by + priceH / 2;
        const textWidth = (compact ? w - 7 : bx - 6) - start;
        label(root, data.title, start, titleY, textWidth - (compact ? 54 : 84), permanent ? 18 : compact ? 16 : 17, INK, false, true);
        const count = label(root, '', compact ? w - 35 : bx - 47, titleY, compact ? 49 : 86,
            permanent ? 15 : 14, BLUE, true, true);
        const detail = label(root, '', start, titleY + (permanent ? 26 : 23), textWidth, permanent ? 15 : 14, MUTED);
        const quantity = compact ? label(root, '研究', 43, center, 75, 14, BLUE, true, true) : undefined;
        const face = ui.panel(root, 'steel', bx, by, priceW, priceH);
        const first = unit ? ui.picture(root, skillsFor(key)[0].icon, bx + 13, center - 16, 32, 32)
            : ui.icon(root, key === 'waveOil' ? 'oil' : permanent ? 'coin' : 'ore', bx + 35, center, 21);
        const second = ui.icon(root, 'oil', bx + 82, center, 20);
        const price = label(root, '', bx + priceW / 2, center - 1, 91, 17, INK, true, true);
        const oilPrice = label(root, '', bx + 110, center - 1, 39, 14, INK, true, true);
        if (unit) button(root, '查看' + data.title, 0, 0, w, h, onTap, face);
        else {
            if (this.inspect && isSoldierKind(key)) {
                ui.icon(root, 'arrow', cx + 19, cy + 16, 14);
                button(root, '查看战场' + data.title, 0, 0, bx - 7, h, () => this.inspect!(key), icon);
            }
            button(root, key === 'capacity' ? '扩充人口' : '购买' + data.title, bx - 4, by - 4, priceW + 8, priceH + 8, onTap, face);
        }
        this.rows.push({ key, count, detail, price, icon, first, second, oilPrice, face, quantity, width: priceW, height: priceH });
    }

    refresh(quantity: ResearchQuantity = 1) {
        const { model, permanent, ui } = this;
        const research = this.tab === 'research';
        for (const row of this.rows) {
            const { key } = row;
            const unit = permanent && isSoldierKind(key) ? key : undefined;
            const gate = unit ? '' : model.gate(key);
            const steps = model.researchSteps(key, quantity);
            const enabled = !!unit || !model.blockage(key, steps);
            const cost = model.cost(key, steps);
            const free = !cost.ore && !cost.oil;
            const dual = !!(cost.ore && cost.oil);
            const level = unit ? model.unitUpgrades[unit] ?? 0 : model.levels[key];
            const cap = unit ? model.unitUpgradeLimit(unit) : 0;
            const state = [level, cap, cost.ore, cost.oil, gate, enabled, model.capacity, steps].join('|');
            if (row.state === state) continue;
            row.state = state;
            const trained = isSoldierKind(key) ? model.unitUpgrades[key] ?? 0 : 0;
            row.count.string = unit ? `Lv.${level}/${cap}` : gate ? '' : key === 'capacity' ? `上限 ${model.capacity}`
                : trained ? `Lv.${trained}  ×${level}`
                : research ? (/Tech|Training|Mastery/.test(key) ? '' : `Lv.${level}`) : `× ${level}`;
            if (unit) {
                const { damage, nextDamage, target } = model.unitCombatStats(unit);
                const change = level >= cap ? ' · 已达上限' : ' → ' + statValue(nextDamage);
                row.detail.string = '攻击力 ' + statValue(damage) + change + ' · ' + target;
            } else row.detail.string = gate || model.description(key, steps);
            if (row.quantity) {
                row.quantity.string = steps > 1 ? '升 ' + steps + ' 级' : '研究';
                row.quantity.color = color(steps > 1 ? AMBER : BLUE);
            }
            row.detail.color = color(gate ? AMBER : unit ? MINT : MUTED);
            row.icon.grayscale = !!gate;
            const plate: Plate = !enabled ? 'steel' : free && !unit ? 'amber' : research || unit ? 'blue' : 'jade';
            ui.skin(row.face, plate, row.width, row.height);
            row.face.color = color(enabled ? '#ffffff' : '#bbc4d0');
            const bright = plate === 'jade' || plate === 'amber';
            const priceColor = color(!enabled ? MUTED : bright ? '#102234' : INK);
            const { x, y } = row.face.node.position;
            const plain = !!unit || !!gate || free;
            const rank = unit ? model.unitSkillRank(unit) : 0;
            row.price.string = unit ? '技能 ' + rank + '/3' : gate ? '锁定' : free ? '免费' : amount(cost.ore || cost.oil);
            row.price.color = row.oilPrice.color = priceColor;
            row.price.fontSize = dual && !plain ? 14 : 17;
            row.price.node.setPosition(x + (unit ? 18 : plain ? 0 : dual ? -26 : 11), y + 1);
            row.price.node.getComponent(UITransform)!.setContentSize(dual && !plain ? 42 : 86, 26);
            row.first.node.active = !!unit || !plain;
            if (unit) {
                const frame = ui.frame(skillsFor(unit)[Math.max(0, rank - 1)].icon);
                const { width, height } = frame.rect;
                const ratio = 34 / Math.max(width, height);
                row.first.spriteFrame = frame;
                row.first.node.getComponent(UITransform)!.setContentSize(width * ratio, height * ratio);
                row.first.grayscale = !rank;
            } else if (!plain) row.first.node.setPosition(x - (dual ? 51 : 36), y);
            row.second.node.active = row.oilPrice.node.active = !plain && dual;
            row.oilPrice.string = dual ? amount(cost.oil) : '';
        }
    }
}
