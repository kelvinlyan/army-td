import { Label, Node, RichText, ScrollView, Sprite, UIOpacity, UITransform } from 'cc';
import { Defense, isSoldierKind, SoldierKind, Upgrade, upgrades } from './Defense';
import { AMBER, amount, ArtKey, BLUE, button, color, INK, label, MINT, MUTED, nodeAt, Plate, statValue, Visuals } from './Visuals';

export type Tab = 'research' | 'recruit';
type Row = {
    key: Upgrade;
    count: Label; detail: Label; price: Label; icon: Sprite;
    first: Sprite; second: Sprite; oilPrice: Label;
    face: Sprite; width: number; height: number; state?: string;
};
type UnitRow = {
    key: SoldierKind; count: Label; stats: RichText; coin: Sprite; price: Label; face: Sprite;
};
type ResearchRow = {
    key: Upgrade; title: Label; value: Label; face: Sprite; price: Label; oilPrice: Label;
    ore: Sprite; oil: Sprite; state?: string;
};
type RecruitRow = {
    key: Upgrade; title: Label; detail: Label; icon: Sprite; income?: Sprite;
    face: Sprite; price: Label; oilPrice: Label; ore: Sprite; oil: Sprite; state?: string;
};
const priceWidth = 141;
const researchPriceWidth = 86;
const researchPriceHeight = 52;
const recruitPriceWidth = 110;
const recruitPriceHeight = 52;
const capacityTitle = '人口上限 (+5)';
const permanentPriceHeight = 52;
const permanentIconX = 44;
const permanentIconSize = 54;
const formatLevel = (level: number) => level === 0 ? '' : `Lv.${level}`;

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
    private unitRows: UnitRow[] = [];
    private researchRows: ResearchRow[] = [];
    private recruitRows: RecruitRow[] = [];

    constructor(private ui: Visuals, root: Node, private model: Defense, private tab: Tab, private permanent: boolean,
        keys: readonly Upgrade[], top: number, height: number, offset: number, scale: number, onTap: (key: Upgrade) => void,
        private inspect?: (key: SoldierKind) => void) {
        const compact = !permanent && tab === 'research';
        const pitch = permanent ? height / Math.max(1, Math.floor(height / 80)) : 68;
        const columns = compact ? 2 : 1;
        const fullRows = compact && keys[0] === 'base' ? 1 : 0;
        const rowAt = (index: number) => index < fullRows ? index : fullRows + Math.floor((index - fullRows) / columns);
        const rowCount = fullRows + Math.ceil((keys.length - fullRows) / columns);
        const total = this.rowsHeight = Math.round(rowCount * pitch);
        // Keep the draggable rail outside the mask, but toggle it together with its list.
        const title = tab === 'research' ? '研究清单' : '雇佣清单';
        this.container = nodeAt(root, title + '区域', 14, top, 512, height);
        const { scroll, content } = ui.scroll(this.container, title, 0, 0, 512, height, total, offset, scale);
        this.scroll = scroll;
        const gap = compact ? 6 : 0;
        const contentWidth = 512 - (total > height ? 14 : 0);
        const w = (contentWidth - gap) / columns;
        keys.forEach((key, index) => {
            const fullWidth = index < fullRows;
            const x = fullWidth ? 0 : (index - fullRows) % columns * (w + gap);
            const y = rowAt(index) * pitch + 2;
            const purchase = () => onTap(key);
            if (compact) this.addResearchRow(content, key, x, y, fullWidth ? contentWidth : w, pitch - 5, purchase);
            else if (!permanent) this.addRecruitRow(content, key, x, y, w, pitch - 5, purchase);
            else if (isSoldierKind(key)) this.addUnitRow(content, key, x, y, w, pitch - 5, purchase);
            else this.addRow(content, key, x, y, w, pitch - 5, purchase);
        });
        if (total > height) {
            // The mask clips partial rows. Skip rendering the fully hidden rows without
            // disabling nodes which may still own the current finger's scroll gesture.
            const visibility = content.children.map(node => node.addComponent(UIOpacity));
            const updateVisible = () => {
                const top = scroll.getScrollOffset().y;
                const first = Math.floor(top / pitch);
                const pastLast = Math.ceil((top + height) / pitch);
                for (let i = 0; i < visibility.length; i++) {
                    const row = rowAt(i);
                    visibility[i].opacity = row >= first && row < pastLast ? 255 : 0;
                }
            };
            content.on(Node.EventType.TRANSFORM_CHANGED, updateVisible);
            updateVisible();
        }
        this.refresh();
    }

    private addUnitRow(parent: Node, key: SoldierKind, x: number, y: number, w: number, h: number, purchase: () => void) {
        const { ui, inspect } = this;
        const name = upgrades[key].title.split(' · ')[1];
        const root = nodeAt(parent, name, x, y, w, h);
        const bx = w - priceWidth - 10;
        const by = (h - permanentPriceHeight) / 2;
        const center = h / 2;
        const titleY = center - 11;
        ui.panel(root, 'card', 0, 0, w, h);
        this.addIcon(root, key, permanentIconX, center, permanentIconSize);
        label(root, name, 85, titleY, bx - 175, 18, INK, false, true);
        const count = label(root, '', bx - 47, titleY, 86, 15, BLUE, true, true);
        const stats = nodeAt(root, '兵种属性', 85, titleY + 26, bx - 91, 24, 0, 0.5).addComponent(RichText);
        stats.fontFamily = count.fontFamily;
        stats.fontSize = 15;
        stats.lineHeight = 19;
        stats.fontColor = color(MINT);
        stats.handleTouchEvent = false;

        const face = ui.panel(root, 'steel', bx, by, priceWidth, permanentPriceHeight);
        const coin = ui.icon(root, 'coin', bx + priceWidth / 2 - 36, center, 21);
        const price = label(root, '', bx + priceWidth / 2 + 11, center - 1, 86, 17, INK, true, true);
        const left = bx - 4, top = by - 4;
        const right = bx + priceWidth + 4, bottom = by + permanentPriceHeight + 4;
        button(root, '升级' + name, left, top, right - left, bottom - top, purchase, face);
        if (inspect) {
            const open = () => inspect(key);
            const inspectTitle = '查看' + name + '详情';
            button(root, inspectTitle, 0, 0, left, h, open);
            button(root, inspectTitle, right, 0, w - right, h, open);
            button(root, inspectTitle, left, 0, right - left, top, open);
            button(root, inspectTitle, left, bottom, right - left, h - bottom, open);
        }
        this.unitRows.push({ key, count, stats, coin, price, face });
    }

    private addResearchRow(parent: Node, key: Upgrade, x: number, y: number, w: number, h: number, purchase: () => void) {
        const { ui } = this;
        const name = upgrades[key].title;
        const root = nodeAt(parent, name, x, y, w, h);
        const bx = w - researchPriceWidth - 8;
        const by = (h - researchPriceHeight) / 2;
        ui.panel(root, 'slot', 0, 0, w, h);
        const textX = key === 'base' ? 68 : 11;
        if (key === 'base') ui.icon(root, 'hq', 34, h / 2, 48);
        const title = label(root, name, textX, h / 2 - 11, bx - textX - 7, 17, INK, false, true);
        const value = label(root, '', textX, h / 2 + 11, bx - textX - 7, 15, BLUE);
        const face = ui.panel(root, 'steel', bx, by, researchPriceWidth, researchPriceHeight);
        const ore = ui.icon(root, 'ore', bx + 17, h / 2, 17);
        const oil = ui.icon(root, 'oil', bx + 17, h / 2, 17);
        const price = label(root, '', bx + 51, h / 2, 58, 16, INK, true, true);
        const oilPrice = label(root, '', bx + 51, h / 2 + 11, 58, 16, INK, true, true);
        button(root, '购买' + name, bx - 3, by - 3, researchPriceWidth + 6, researchPriceHeight + 6, purchase, face);
        this.researchRows.push({ key, title, value, face, price, oilPrice, ore, oil });
    }

    private addIcon(root: Node, key: Upgrade, x: number, y: number, size: number) {
        this.ui.panel(root, 'slot', x - size / 2 - 4, y - size / 2 - 4, size + 8, size + 8);
        return this.ui.icon(root, iconFor(key), x, y, size);
    }

    private addRecruitRow(parent: Node, key: Upgrade, x: number, y: number, w: number, h: number, purchase: () => void) {
        const { ui, model, inspect } = this;
        const soldier = isSoldierKind(key);
        const capacity = key === 'capacity';
        const worker = key === 'miner' || key === 'driller';
        const name = capacity ? capacityTitle : soldier ? upgrades[key].title.split(' · ')[1] : upgrades[key].title;
        const root = nodeAt(parent, name, x, y, w, h);
        const bx = w - recruitPriceWidth - 8;
        const by = (h - recruitPriceHeight) / 2;
        const cy = h / 2;
        ui.panel(root, 'slot', 0, 0, w, h);
        if (!capacity) ui.panel(root, 'card', 10, 7, 74, h - 14);
        const icon = ui.icon(root, iconFor(key), capacity ? 21 : 47, capacity ? cy - 11 : cy, capacity ? 18 : 40);
        const start = capacity ? 35 : 94;
        const title = label(root, name, start, cy - 11, bx - start - 62, 17, INK, false, true);
        const detailX = capacity ? 12 : worker ? start + 21 : start;
        const detail = label(root, '', detailX, cy + 11, bx - detailX - 62, 15, BLUE);
        const income = worker ? ui.icon(root, key === 'miner' ? 'ore' : 'oil', start + 8, cy + 11, 16) : undefined;
        if (!capacity) {
            const population = soldier ? model.unitCombatStats(key).population : 1;
            ui.icon(root, 'capacity', bx - 42, cy, 18);
            label(root, String(population), bx - 30, cy, 23, 15, MINT, false, true);
        }
        const face = ui.panel(root, 'steel', bx, by, recruitPriceWidth, recruitPriceHeight);
        const ore = ui.icon(root, 'ore', bx + 18, cy, 17);
        const oil = ui.icon(root, 'oil', bx + 18, cy, 17);
        const price = label(root, '', bx + 63, cy, 68, 16, INK, true, true);
        const oilPrice = label(root, '', bx + 64, cy + 11, 68, 16, INK, true, true);
        if (soldier && inspect) button(root, '查看' + name + '详情', 0, 0, bx - 6, h, () => inspect(key), icon);
        button(root, capacity ? '扩充人口' : '雇佣' + name, bx - 3, by - 3, recruitPriceWidth + 6, recruitPriceHeight + 6, purchase, face);
        this.recruitRows.push({ key, title, detail, icon, income, face, price, oilPrice, ore, oil });
    }

    private addRow(parent: Node, key: Upgrade, x: number, y: number, w: number, h: number, onTap: () => void) {
        const { ui, permanent } = this;
        const data = upgrades[key];
        const root = nodeAt(parent, data.title, x, y, w, h);
        ui.panel(root, 'card', 0, 0, w, h);
        const cx = permanent ? permanentIconX : 35, cy = h / 2;
        const size = permanent ? permanentIconSize : 43;
        const icon = this.addIcon(root, key, cx, cy, size);
        const start = permanent ? 85 : 67;
        const titleY = h / 2 - 11;
        const priceW = priceWidth;
        const priceH = permanent ? permanentPriceHeight : 46;
        const bx = w - priceW - 10, by = (h - priceH) / 2;
        const center = by + priceH / 2;
        const textWidth = bx - 6 - start;
        label(root, data.title, start, titleY, textWidth - 84, permanent ? 18 : 17, INK, false, true);
        const count = label(root, '', bx - 47, titleY, 86, permanent ? 15 : 14, BLUE, true, true);
        const detail = label(root, '', start, titleY + (permanent ? 26 : 23), textWidth, permanent ? 15 : 14, MUTED);
        const face = ui.panel(root, 'steel', bx, by, priceW, priceH);
        const first = ui.icon(root, permanent ? 'coin' : key === 'waveOil' ? 'oil' : 'ore', bx + 35, center, 21);
        const second = ui.icon(root, 'oil', bx + 82, center, 20);
        const price = label(root, '', bx + priceW / 2, center - 1, 91, 17, INK, true, true);
        const oilPrice = label(root, '', bx + 110, center - 1, 39, 14, INK, true, true);
        if (this.inspect && isSoldierKind(key)) {
            ui.icon(root, 'arrow', cx + 19, cy + 16, 14);
            button(root, '查看战场' + data.title, 0, 0, bx - 7, h, () => this.inspect!(key), icon);
        }
        button(root, key === 'capacity' ? '扩充人口' : '购买' + data.title, bx - 4, by - 4, priceW + 8, priceH + 8, onTap, face);
        this.rows.push({ key, count, detail, price, icon, first, second, oilPrice, face, width: priceW, height: priceH });
    }

    refresh() {
        const { model, ui } = this;
        const research = this.tab === 'research';
        for (const row of this.researchRows) this.refreshResearch(row);
        for (const row of this.recruitRows) this.refreshRecruit(row);
        for (const row of this.unitRows) {
            const level = model.unitUpgrades[row.key] ?? 0;
            const cap = model.unitUpgradeLimit(row.key);
            const cost = model.unitUpgradeCost(row.key);
            const { damage, target } = model.unitCombatStats(row.key);
            const capped = level >= cap;
            const enabled = !capped && model.ore >= cost;
            row.count.string = formatLevel(level);
            const targetText = target.replace(' / ', '/').replace('地面', `<color=${BLUE}>地面</color>`);
            row.stats.string = `攻击力 ${statValue(damage)} ${targetText}`;
            row.price.string = capped ? '已达上限' : amount(cost);
            row.price.color = this.stylePrice(row.face, enabled ? 'blue' : 'steel', enabled, priceWidth, permanentPriceHeight);
            row.coin.node.active = !capped;
            const { x, y } = row.face.node.position;
            row.price.node.setPosition(x + (capped ? 0 : 11), y + 1);
        }
        for (const row of this.rows) {
            const { key } = row;
            const gate = model.gate(key);
            const enabled = !model.blockage(key);
            const cost = model.cost(key);
            const free = !cost.ore && !cost.oil;
            const dual = !!(cost.ore && cost.oil);
            const level = model.levels[key];
            const state = [level, cost.ore, cost.oil, gate, enabled, model.capacity].join('|');
            if (row.state === state) continue;
            row.state = state;
            const trained = isSoldierKind(key) ? model.unitUpgrades[key] ?? 0 : 0;
            row.count.string = gate ? '' : key === 'capacity' ? `上限 ${model.capacity}`
                : trained ? `Lv.${trained}  ×${level}`
                : research ? (/Tech|Training|Mastery/.test(key) ? '' : formatLevel(level)) : `× ${level}`;
            row.detail.string = gate || model.description(key);
            row.detail.color = color(gate ? AMBER : MUTED);
            row.icon.grayscale = !!gate;
            const plate: Plate = !enabled ? 'steel' : free ? 'amber' : research ? 'blue' : 'jade';
            const priceColor = this.stylePrice(row.face, plate, enabled, row.width, row.height);
            const { x, y } = row.face.node.position;
            const plain = !!gate || free;
            row.price.string = gate ? '锁定' : free ? '免费' : amount(cost.ore || cost.oil);
            row.price.color = row.oilPrice.color = priceColor;
            row.price.fontSize = dual && !plain ? 14 : 17;
            row.price.node.setPosition(x + (plain ? 0 : dual ? -26 : 11), y + 1);
            row.price.node.getComponent(UITransform)!.setContentSize(dual && !plain ? 42 : 86, 26);
            row.first.node.active = !plain;
            if (!plain) row.first.node.setPosition(x - (dual ? 51 : 36), y);
            row.second.node.active = row.oilPrice.node.active = !plain && dual;
            row.oilPrice.string = dual ? amount(cost.oil) : '';
        }
    }

    private refreshRecruit(row: RecruitRow) {
        const { model } = this;
        const { key } = row;
        const worker = key === 'miner' || key === 'driller';
        const count = worker ? model.workerCount(key) : model.levels[key];
        const rate = worker ? model.workerRate(key) : 0;
        const stats = isSoldierKind(key) ? model.unitCombatStats(key) : undefined;
        const { ore, oil } = model.cost(key);
        const gate = model.gate(key);
        const enabled = !model.blockage(key);
        const state = [count, rate, stats?.damage, ore, oil, gate, enabled, model.capacity].join('|');
        if (row.state === state) return;
        row.state = state;

        const capacity = key === 'capacity';
        const name = capacity ? capacityTitle : stats ? upgrades[key].title.split(' · ')[1] : upgrades[key].title;
        row.title.string = count > 0 && !capacity ? `${name} (×${count})` : name;
        row.detail.string = gate || (capacity ? String(model.capacity)
            : stats ? `攻击力 ${statValue(stats.damage)}   ${stats.target.replace(' / ', '/')}` : '+' + statValue(rate) + '/s');
        row.detail.color = color(gate ? AMBER : BLUE);
        row.icon.grayscale = !!gate;
        if (row.income) row.income.node.active = !gate;

        const free = ore === 0 && oil === 0;
        const showCost = !gate && !free;
        const dual = showCost && ore > 0 && oil > 0;
        const plate: Plate = !enabled ? 'steel' : free ? 'amber' : capacity ? 'blue' : 'jade';
        row.price.color = row.oilPrice.color =
            this.stylePrice(row.face, plate, enabled, recruitPriceWidth, recruitPriceHeight);
        row.price.string = gate ? '锁定' : free ? '免费' : amount(ore || oil);
        row.oilPrice.string = dual ? amount(oil) : '';
        row.ore.node.active = showCost && ore > 0;
        row.oil.node.active = showCost && oil > 0;
        row.oilPrice.node.active = dual;
        const { x, y } = row.face.node.position;
        row.price.node.setPosition(x + (showCost ? 9 : 0), y + (dual ? 11 : 0));
        row.ore.node.setPosition(x - 28, y + (dual ? 11 : 0));
        row.oil.node.setPosition(x - 28, y - (dual ? 11 : 0));
    }

    private refreshResearch(row: ResearchRow) {
        const { model } = this;
        const { key } = row;
        const { ore, oil } = model.cost(key);
        const gate = model.gate(key);
        const enabled = !model.blockage(key);
        const level = model.levels[key];
        const state = [level, ore, oil, gate, enabled].join('|');
        if (row.state === state) return;
        row.state = state;

        const complete = model.researchComplete(key);
        const unlock = upgrades[key].title.startsWith('解锁');
        row.value.string = key === 'base' ? formatLevel(level) : gate || (unlock ? '' : model.description(key));
        row.value.color = color(gate && !complete ? AMBER : BLUE);

        const free = ore === 0 && oil === 0;
        const showCost = !gate && !free;
        const dual = showCost && ore > 0 && oil > 0;
        row.price.string = complete ? '已完成' : gate ? '锁定' : free ? '免费' : amount(ore || oil);
        row.oilPrice.string = dual ? amount(oil) : '';
        row.price.color = row.oilPrice.color = this.stylePrice(row.face, enabled ? 'blue' : 'steel',
            enabled, researchPriceWidth, researchPriceHeight);
        row.ore.node.active = showCost && ore > 0;
        row.oil.node.active = showCost && oil > 0;
        row.oilPrice.node.active = dual;
        const { x, y } = row.face.node.position;
        row.title.node.setPosition(row.title.node.position.x, y + (row.value.string ? 11 : 0));
        row.price.node.setPosition(x + (showCost ? 8 : 0), y + (dual ? 11 : 0));
        row.ore.node.setPosition(x - 26, y + (dual ? 11 : 0));
        row.oil.node.setPosition(x - 26, y - (dual ? 11 : 0));
    }

    private stylePrice(face: Sprite, plate: Plate, enabled: boolean, width: number, height: number) {
        this.ui.skin(face, plate, width, height);
        face.color = color(enabled ? '#ffffff' : '#bbc4d0');
        const bright = plate === 'jade' || plate === 'amber';
        return color(!enabled ? MUTED : bright ? '#102234' : INK);
    }
}
