import {
    _decorator, BlockInputEvents, Component, Graphics, Label, Layers, Mask, Node,
    ResolutionPolicy, ScrollView, Texture2D, UITransform, Vec2, resources, screen, sys, view,
} from 'cc';
import { BattleArt } from './BattleArt';
import { battlefieldWidth as WIDTH, Defense, designWidth as DESIGN_WIDTH, finalWave, isSoldierKind, SoldierKind, Upgrade, upgrades } from './Defense';
import { arenaActors, arenaGround, box, color, disk, icon, line, outline, poly, ring } from './Visuals';

const { ccclass } = _decorator;
const DESIGN_HEIGHT = 1280;
const SCALE = DESIGN_WIDTH / WIDTH;
const CONSOLE_HEIGHT = 374;
const NAV_TOP = CONSOLE_HEIGHT - 59;
const LIST_WIDTH = 508;
const LIST_HEIGHT = 206;
const WAVE_BAR = { x: 184, y: 57, width: 172, height: 4 };
const HP_BAR = { x: 25, y: 48, width: 171, height: 8 };
const INK = '#e4eee9';
const MUTED = '#9aafad';
const MINT = '#99e6c4';
const AMBER = '#edba75';
const BLUE = '#a4def0';

type Tab = 'recruit' | 'research';
const homeTabs = [
    { title: '商店', icon: 'ore' },
    { title: '升级', icon: 'rate' },
    { title: '科技', icon: 'rate' },
] as const;
type HomeTab = typeof homeTabs[number]['title'];
const buildings = {
    base: { name: '基地', requiredBase: 1, requiredWave: 0, costs: [30, 50, 80] },
    barracks: { name: '步兵营', requiredBase: 2, requiredWave: 10, costs: [25] },
    tankCamp: { name: '坦克营', requiredBase: 3, requiredWave: 20, costs: [40] },
    airCamp: { name: '机场', requiredBase: 4, requiredWave: 30, costs: [60] },
} as const;
type Building = keyof typeof buildings;
const buildingKeys: readonly Building[] = ['base', 'barracks', 'tankCamp', 'airCamp'];
type Row = {
    key: Upgrade; root: Node; count: Label; detail: Label; price: Label; art: Graphics;
    button: { x: number; y: number; height: number }; state?: string;
};

@ccclass('Outpost')
export class Outpost extends Component {
    private model!: Defense;
    private mode: 'home' | 'battle' = 'home';
    private homeTab?: HomeTab;
    private upgradeTab: Tab = 'research';
    private profile = new Defense(() => 0);
    private discovered = new Set<SoldierKind>(['rifle']);
    private upgradeMessage = '';
    private blueprints = 150;
    private selectedBuilding?: Building;
    private buildingMessage = '';
    private bestClearedWave = 0;
    private settled = false;
    private settlementText = '';
    private surface!: Node;
    private actors!: Graphics;
    private shadows!: Graphics;
    private atlas?: Texture2D;
    private art?: BattleArt;
    private meters!: Graphics;
    private objectiveArt!: Graphics;
    private objectiveTitle!: Label;
    private objectiveProgress!: Label;
    private objectiveReward!: Label;
    private damageLabels: Label[] = [];
    private controlArt!: Graphics;
    private navArt!: Graphics;
    private lists?: Record<Tab, ScrollView>;
    private results!: Node;
    private resultTitle!: Label;
    private rows: Row[] = [];
    private tab: Tab = 'recruit';
    private height = 960;
    private fieldTop = 72;
    private fieldBottom = 960 - CONSOLE_HEIGHT;
    private centerY = 346;
    private paused = false;
    private speed = 1;
    private uiClock = 0;
    private messageTime = 0;
    private wave!: Label;
    private waveStatus!: Label;
    private eventText!: Label;
    private adRewardButton!: Node;
    private adRewardAmount!: Label;
    private kills!: Label;
    private baseHealth!: Label;
    private baseLevel!: Label;
    private population!: Label;
    private ore!: Label;
    private oil!: Label;
    private oreIncome!: Label;
    private oilIncome!: Label;
    private oilPanel!: Node;
    private speedText!: Label;
    private recruitText!: Label;
    private researchText!: Label;
    private toast!: Label;
    private result!: Label;
    private message = '';

    start() {
        this.loadProfile();
        this.layout();
        resources.load('army/texture', Texture2D, (error, texture) => {
            if (!this.isValid) return;
            if (error) {
                console.warn('单位图集加载失败', error);
                return;
            }
            texture.addRef();
            this.atlas = texture;
            this.layout();
        });
        screen.on('window-resize', this.onResize, this);
    }

    private loadProfile() {
        this.profile.ore = 500;
        this.profile.oil = 0;
        try {
            const raw = sys.localStorage.getItem('border-outpost.upgrades.v1');
            if (!raw) return;
            const data = JSON.parse(raw);
            this.profile.restore(data.research);
            if (Number.isSafeInteger(data.blueprints) && data.blueprints >= 0) this.blueprints = data.blueprints;
            if (Number.isSafeInteger(data.bestClearedWave) && data.bestClearedWave >= 0 && data.bestClearedWave <= finalWave) {
                this.bestClearedWave = data.bestClearedWave;
            }
            for (const key of Object.keys(upgrades) as Upgrade[]) {
                if (!isSoldierKind(key)) continue;
                if (Array.isArray(data.discovered) && data.discovered.includes(key)) this.discovered.add(key);
                const level = data.units?.[key];
                if (Number.isSafeInteger(level) && level > 0) this.profile.unitUpgrades[key] = level;
            }
        } catch { /* Use the available profile when local storage is unavailable. */ }
    }

    private saveProfile() {
        try {
            sys.localStorage.setItem('border-outpost.upgrades.v1', JSON.stringify({
                research: this.profile.serialize(), units: this.profile.unitUpgrades, discovered: [...this.discovered],
                blueprints: this.blueprints, bestClearedWave: this.bestClearedWave,
            }));
        } catch { /* Keep upgrades available for the current session. */ }
    }

    onDestroy() {
        this.art?.destroy();
        this.atlas?.decRef();
        screen.off('window-resize', this.onResize, this);
    }

    update(delta: number) {
        if (!this.surface || this.mode !== 'battle') return;
        const dt = Math.min(delta, 0.12);
        if (!this.paused && !this.model.finished) {
            const remaining = dt * this.speed;
            const slices = Math.max(1, Math.ceil(remaining / 0.05));
            for (let i = 0; i < slices; i++) {
                this.model.step(remaining / slices, WIDTH / 2,
                    this.centerY - this.fieldTop, this.fieldBottom - this.centerY);
            }
            this.drawBattle();
            this.showDamage();
            if (!this.model.lost && this.model.preparing && this.model.wave > this.bestClearedWave) {
                this.bestClearedWave = this.model.wave;
                this.saveProfile();
            }
        }
        this.messageTime = Math.max(0, this.messageTime - dt);
        this.uiClock += dt;
        if (this.uiClock >= 0.1) {
            this.uiClock = 0;
            this.refresh();
        }
    }

    private onResize() {
        const { width, height } = screen.windowSize;
        if (width > 0 && height > 0 && this.height !== this.layoutHeight(width, height)) this.layout();
    }

    private drawBattle() {
        arenaActors(this.actors, this.model, WIDTH / 2, this.centerY, this.fieldTop, this.fieldBottom,
            this.shadows, this.art);
    }

    private layoutHeight(width: number, height: number) {
        return Math.round(Math.max(DESIGN_HEIGHT / SCALE, Math.min(1230, WIDTH * height / Math.max(1, width))));
    }

    private layout(resetScroll = false) {
        const offsets = resetScroll || this.mode !== 'battle' || !this.lists ? undefined : {
            recruit: this.lists.recruit.getScrollOffset().y,
            research: this.lists.research.getScrollOffset().y,
        };
        const { width, height } = screen.windowSize;
        this.height = this.layoutHeight(width, height);
        const tall = this.height > DESIGN_HEIGHT / SCALE;
        view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, tall ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.SHOW_ALL);
        if (this.surface) {
            this.surface.active = false;
            this.surface.destroy();
            this.art?.destroy();
            this.art = undefined;
        }
        this.surface = this.nodeAt(this.node, this.mode === 'home' ? '主界面' : '战斗界面',
            -DESIGN_WIDTH / 2, -this.height * SCALE / 2, WIDTH, this.height);
        this.surface.setScale(SCALE, SCALE, 1);
        if (this.mode === 'home') {
            this.lists = undefined;
            this.makeHome();
            return;
        }
        this.rows = [];
        this.fieldBottom = this.height - CONSOLE_HEIGHT;
        this.centerY = (this.fieldTop + this.fieldBottom) / 2;
        const ground = this.graphics(this.surface, 'Terrain');
        box(ground, 0, 0, WIDTH, this.height, '#121d22');
        arenaGround(ground, this.fieldTop, this.fieldBottom, WIDTH / 2, this.centerY);
        this.shadows = this.graphics(this.surface, 'Shadows');
        if (this.atlas) this.art = new BattleArt(this.nodeAt(this.surface, 'Units', 0, 0, WIDTH, this.height), this.atlas);
        this.actors = this.graphics(this.surface, 'Combat');
        this.damageLabels = [];
        this.makeHeader();
        this.makeConsole();
        if (offsets && this.lists) {
            for (const tab of ['recruit', 'research'] as const) {
                const list = this.lists[tab];
                const offset = Math.max(0, Math.min(offsets[tab], list.getMaxScrollOffset().y));
                list.scrollToOffset(new Vec2(0, offset));
            }
        }
        this.makeResults();
        this.drawBattle();
        this.switchTab(this.tab);
        this.refresh();
    }

    private nodeAt(parent: Node, name: string, x: number, y: number, w: number, h: number) {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        parent.addChild(node);
        node.setPosition(x, -y);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(w, h);
        return node;
    }

    private graphics(parent: Node, name: string): Graphics {
        return this.nodeAt(parent, name, 0, 0, WIDTH, this.height).addComponent(Graphics);
    }

    private label(parent: Node, content: string, x: number, y: number, width: number, size: number,
        tint = INK, center = false, bold = false): Label {
        const node = this.nodeAt(parent, content ? `Label · ${content}` : 'Value', x, y, width, size + 5);
        node.getComponent(UITransform)!.setAnchorPoint(center ? 0.5 : 0, 0.5);
        const label = node.addComponent(Label);
        label.fontFamily = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Droid Sans Fallback", sans-serif';
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.isBold = bold;
        label.horizontalAlign = center ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.color = color(tint);
        label.string = content;
        return label;
    }

    private button(parent: Node, name: string, x: number, y: number, w: number, h: number, action: () => void) {
        const node = this.nodeAt(parent, name, x + w / 2, y + h / 2, w, h);
        node.on(Node.EventType.TOUCH_END, action, this);
    }

    private makeHome() {
        const root = this.surface;
        const art = this.graphics(root, '主界面背景');
        const middle = this.height / 2;
        const navTop = this.height - 94;
        box(art, 0, 0, WIDTH, this.height, '#121d22');
        if (this.homeTab === '升级') {
            if (this.atlas) this.art = new BattleArt(root, this.atlas);
            this.makeUpgradePanel(root, art, navTop);
        } else if (this.homeTab === '科技') {
            if (this.atlas) this.art = new BattleArt(root, this.atlas);
            this.makeTechnologyMap(root, art, navTop);
        } else {
            arenaGround(art, 0, middle + 2, WIDTH / 2, middle - 166);
            box(art, 40, 56, 460, 76, '#152329f2', 12);
            line(art, [[61, 119], [479, 119]], '#405458');
            this.label(root, '边境哨站', 270, 88, 420, 32, INK, true, true);
            for (const radius of [68, 92, 116]) ring(art, 270, middle - 166, radius, '#55837b80');
            if (this.atlas) {
                this.art = new BattleArt(root, this.atlas);
                this.art.icon(root, 'base', 270, middle - 166, 145);
            } else icon(art, 'base', 270, middle - 164, 67, MINT);
            box(art, 109, middle - 32, 322, 69, '#a1e4c3', 10);
            outline(art, 109, middle - 32, 322, 69, '#c5f4da', 10, 2);
            icon(art, 'play', 217, middle + 2, 18, '#24433b');
            this.label(root, '战斗', 290, middle + 2, 114, 29, '#182b27', true, true);
            this.button(root, '战斗', 109, middle - 32, 322, 69, () => this.startBattle());
            if (this.homeTab) this.makeHomePanel(root, middle + 66, this.homeTab);
        }
        box(art, 0, navTop, WIDTH, 94, '#101a1f');
        line(art, [[0, navTop], [WIDTH, navTop]], '#405458');
        for (const [index, tab] of homeTabs.entries()) {
            const x = 16 + index * 171;
            const selected = this.homeTab === tab.title;
            box(art, x, navTop + 13, 166, 62, selected ? '#2e514a' : '#202f35', 8);
            outline(art, x, navTop + 13, 166, 62, selected ? MINT : '#3e5356', 8);
            icon(art, tab.icon, x + 49, navTop + 44, 20, selected ? MINT : MUTED);
            this.label(root, tab.title, x + 99, navTop + 44, 70, 18, selected ? MINT : INK, true, true);
            this.button(root, tab.title, x, navTop + 13, 166, 62, () => {
                this.homeTab = tab.title;
                this.upgradeMessage = '';
                this.buildingMessage = '';
                this.selectedBuilding = undefined;
                this.layout();
            });
        }
        if (this.homeTab === '科技' && this.selectedBuilding) this.makeBuildingDetails(root, this.selectedBuilding);
    }

    private makeHomePanel(root: Node, top: number, tab: HomeTab) {
        const art = this.graphics(root, tab);
        box(art, 32, top, 476, 236, '#19282e', 10);
        outline(art, 32, top, 476, 236, '#3e5356', 10);
        this.label(root, tab, 54, top + 30, 430, 21, INK, false, true);
        if (tab === '商店') {
            this.label(root, '暂无商品', 270, top + 129, 390, 17, MUTED, true);
            return;
        }
    }

    private buildingCost(key: Building) {
        const level = this.profile.levels[key];
        return buildings[key].costs[key === 'base' ? level - 1 : level];
    }

    private upgradeBuilding(key: Building) {
        const cost = this.buildingCost(key);
        if (cost === undefined || this.profile.levels.base < buildings[key].requiredBase
            || this.bestClearedWave < buildings[key].requiredWave || this.blueprints < cost) return;
        this.blueprints -= cost;
        this.profile.levels[key]++;
        this.buildingMessage = `${buildings[key].name}已升至 Lv.${this.profile.levels[key]}`;
        this.saveProfile();
        this.layout();
    }

    private makeTechnologyMap(root: Node, art: Graphics, navTop: number) {
        const panelY = navTop;
        const mid = (112 + panelY) / 2;
        const sites = {
            base: [270, mid],
            barracks: [131, mid - 152],
            tankCamp: [126, mid + 152],
            airCamp: [410, mid + 123],
        } as const;
        box(art, 0, 93, WIDTH, panelY - 93, '#252c37');
        for (let i = 0; i < 100; i++) {
            const x = (31 + i * 71) % WIDTH;
            const y = 100 + (i * 53) % (panelY - 107);
            disk(art, x, y, i % 5 === 0 ? 2 : 1, '#8799ae33');
        }
        for (const key of buildingKeys) {
            if (key === 'base') continue;
            const [x, y] = sites[key];
            line(art, [[270, mid], [x, y]], '#161e29', 18);
            line(art, [[270, mid], [x, y]], '#596877', 2);
        }
        this.label(root, '科技基地', 30, 52, 240, 27, INK, false, true);
        box(art, 318, 31, 194, 42, '#223641', 6);
        this.label(root, `设计图纸  ${this.amount(this.blueprints)}`, 415, 52, 186, 17, BLUE, true, true);
        for (const key of buildingKeys) {
            const [x, y] = sites[key];
            const selected = key === this.selectedBuilding;
            const level = this.profile.levels[key];
            const rim = selected ? MINT : level ? '#617a93' : '#4d5767';
            poly(art, [[x, y - 58], [x + 79, y - 4], [x + 79, y + 17], [x, y + 65],
                [x - 79, y + 17], [x - 79, y - 4]], '#19222e', rim, selected ? 2.5 : 1.3);
            if (key === 'base') {
                if (!this.art?.icon(root, 'base', x, y - 10, 112)) icon(art, 'base', x, y - 10, 75, MINT);
            } else this.drawFacility(art, key, x, y, level > 0);
            box(art, x - 78, y + 50, 156, 27, '#121923', 5);
            this.label(root, `${buildings[key].name}  Lv.${level}`, x, y + 63, 150, 15, selected ? MINT : INK, true, true);
            this.button(root, buildings[key].name, x - 79, y - 64, 158, 142, () => {
                this.selectedBuilding = key;
                this.buildingMessage = '';
                this.layout();
            });
        }
    }

    private makeBuildingDetails(parent: Node, key: Building) {
        const root = this.nodeAt(parent, '建筑详情', 0, 0, WIDTH, this.height);
        root.getComponent(UITransform)!.setAnchorPoint(0, 1);
        root.addComponent(BlockInputEvents);
        const art = this.graphics(root, '建筑详情背景');
        const bottom = this.height - 88;
        const panelY = Math.round(bottom * 0.39);
        const displayY = (65 + panelY) / 2;
        box(art, 0, 0, WIDTH, this.height, '#141c28');
        arenaGround(art, 65, panelY + 2, 270, displayY);
        box(art, 0, 0, WIDTH, 65, '#19232e');
        this.label(root, '科技基地', 25, 33, 230, 22, INK, false, true);
        this.label(root, `设计图纸  ${this.amount(this.blueprints)}`, 405, 33, 220, 16, BLUE, true, true);
        if (key === 'base') {
            if (!this.art?.icon(root, 'base', 270, displayY, 168)) icon(art, 'base', 270, displayY, 100, MINT);
        } else {
            const display = this.nodeAt(root, '建筑立绘', 270, displayY, 200, 120);
            display.setScale(1.55, 1.55, 1);
            this.drawFacility(this.graphics(display, '建筑'), key, 0, 0, this.profile.levels[key] > 0);
        }
        const level = this.profile.levels[key];
        const cost = this.buildingCost(key);
        const { requiredBase, requiredWave } = buildings[key];
        const available = cost !== undefined && this.profile.levels.base >= requiredBase
            && this.bestClearedWave >= requiredWave && this.blueprints >= cost;
        box(art, 16, panelY, 508, bottom - panelY - 10, '#151f2b', 9);
        outline(art, 16, panelY, 508, bottom - panelY - 10, '#526779', 9, 2);
        box(art, 30, panelY + 16, 480, 115, available ? '#233e37' : '#25303e', 6);
        this.label(root, `${buildings[key].name} · Lv.${level}`, 45, panelY + 41, 450, 25, MINT, false, true);
        this.label(root, cost === undefined ? '已达到当前最高等级' : `下一级 Lv.${level + 1} · ${cost} 张设计图纸`,
            45, panelY + 74, 447, 15, INK);
        if (cost !== undefined && requiredWave > 0) {
            this.label(root, `需要基地 Lv.${requiredBase} · 通关第 ${requiredWave} 波（纪录 ${this.bestClearedWave} 波）`,
                45, panelY + 103, 447, 14, available ? MUTED : AMBER);
        }
        this.label(root, '建筑升级效果', 36, panelY + 155, 460, 16, INK, false, true);
        const effects = {
            base: ['开放基地生命、回血和金矿补给研究', '开放步兵营建设和石油研究', '开放坦克营建设', '开放机场建设'],
            barracks: ['开放步兵系招募条件与对应研究'],
            tankCamp: ['开放坦克系招募条件与对应研究'],
            airCamp: ['开放飞机系招募条件与对应研究'],
        }[key];
        effects.forEach((effect, index) => {
            const y = panelY + 176 + index * 42;
            const unlocked = level > index;
            box(art, 32, y, 476, 36, unlocked ? '#213732' : '#202b38', 4);
            this.label(root, `Lv.${index + 1}`, 44, y + 18, 57, 14, unlocked ? MINT : MUTED, false, true);
            this.label(root, effect, 107, y + 18, 388, 14, unlocked ? INK : MUTED);
        });
        if (this.buildingMessage) this.label(root, this.buildingMessage, 270, bottom - 85, 470, 13, MINT, true);
        const buttonY = bottom - 66;
        box(art, 32, buttonY, 476, 43, available ? MINT : '#283942', 6);
        const caption = cost === undefined ? '已完成' : `升级 · ${cost} 张设计图纸${this.blueprints < cost ? '（不足）' : ''}`;
        this.label(root, caption, 270, buttonY + 21, 455, 17, available ? '#182c26' : MUTED, true, true);
        if (available) this.button(root, '升级建筑', 32, buttonY, 476, 43, () => this.upgradeBuilding(key));
        box(art, 177, bottom + 16, 186, 50, '#703e40', 9);
        this.label(root, '离开', 270, bottom + 41, 170, 20, INK, true, true);
        this.button(root, '离开', 177, bottom + 16, 186, 50, () => {
            this.selectedBuilding = undefined;
            this.buildingMessage = '';
            this.layout();
        });
    }

    private drawFacility(art: Graphics, key: Exclude<Building, 'base'>, x: number, y: number, built: boolean) {
        const roof = !built ? '#50596b' : key === 'barracks' ? '#68918b' : key === 'tankCamp' ? '#9b7856' : '#6985a9';
        const body = built ? '#374c63' : '#333b49';
        poly(art, [[x - 57, y - 15], [x, y - 45], [x + 57, y - 16], [x, y + 16]], roof, '#202632', 2);
        poly(art, [[x - 57, y - 15], [x, y + 16], [x, y + 44], [x - 57, y + 13]], body, '#202632', 2);
        poly(art, [[x, y + 16], [x + 57, y - 16], [x + 57, y + 12], [x, y + 44]], '#252f40', '#202632', 2);
        icon(art, key === 'barracks' ? 'rifle' : key === 'tankCamp' ? 'tank' : 'fighter', x, y - 15, 39, built ? '#e3f3f9' : '#a8b2c1');
        line(art, [[x + 10, y + 30], [x + 45, y + 11]], built ? MINT : AMBER, 3);
    }

    private makeUpgradePanel(root: Node, art: Graphics, navTop: number) {
        this.rows = [];
        this.label(root, '升级', 270, 54, 180, 28, INK, true, true);
        this.label(root, `金币 ${this.amount(this.profile.ore)}    石油 ${this.amount(this.profile.oil)}`, 270, 105, 480, 18, AMBER, true);
        for (const [index, tab] of (['research', 'recruit'] as const).entries()) {
            const x = 16 + index * 258;
            const selected = this.upgradeTab === tab;
            const title = tab === 'research' ? '研究' : '雇佣';
            box(art, x, 135, 250, 50, selected ? MINT : '#213238', 7);
            this.label(root, title, x + 125, 160, 200, 18, selected ? '#182c26' : INK, true, true);
            this.button(root, title, x, 135, 250, 50, () => {
                this.upgradeTab = tab;
                this.upgradeMessage = '';
                this.layout();
            });
        }
        const research = this.upgradeTab === 'research';
        const keys = research ? this.profile.researchOptions.filter(key => !buildingKeys.some(building => building === key))
            : [...new Set([...this.discovered, ...this.profile.unlockedUnits])];
        const panel = this.nodeAt(root, '升级清单', 0, 114, WIDTH, navTop - 114);
        this.makeList(panel, '升级项目', keys, research, navTop - 285);
        this.refreshRows(this.profile, this.upgradeTab, !research);
        this.label(root, this.upgradeMessage, 270, navTop - 68, 480, 14, AMBER, true);
        box(art, 166, navTop - 48, 208, 38, '#213238', 7);
        this.label(root, '返回', 270, navTop - 29, 180, 16, INK, true);
        this.button(root, '返回', 166, navTop - 48, 208, 38, () => {
            this.homeTab = undefined;
            this.layout();
        });
    }

    private purchasePermanent(key: Upgrade) {
        if (buildingKeys.some(building => building === key)) return;
        if (isSoldierKind(key)) {
            if (!this.discovered.has(key) && !this.profile.unlockedUnits.includes(key)) return;
            const cost = this.profile.unitUpgradeCost(key);
            if (this.profile.ore < cost) this.upgradeMessage = '金币不足';
            else {
                this.profile.ore -= cost;
                this.profile.unitUpgrades[key] = (this.profile.unitUpgrades[key] ?? 0) + 1;
                this.upgradeMessage = `${upgrades[key].title} · 升级完成`;
                this.saveProfile();
            }
        } else {
            const failure = this.profile.buy(key);
            this.upgradeMessage = failure.replace('金矿', '金币') || `${upgrades[key].title} · 研究完成`;
            if (!failure) this.saveProfile();
        }
        this.layout();
    }

    private startBattle() {
        this.model = new Defense();
        this.model.applyPermanentUpgrades(this.profile);
        this.settled = false;
        this.settlementText = '';
        this.mode = 'battle';
        this.paused = false;
        this.speed = 1;
        this.uiClock = 0;
        this.messageTime = 0;
        this.tab = 'recruit';
        this.layout(true);
    }

    private makeHeader() {
        const root = this.nodeAt(this.surface, 'Top controls', 0, 0, WIDTH, 133);
        const art = this.graphics(root, 'Header plates');
        box(art, 0, 0, WIDTH, this.fieldTop, '#162328');
        box(art, 0, this.fieldTop - 2, WIDTH, 2, '#405454');
        poly(art, [[17, 20], [23, 14], [57, 14], [63, 20], [63, 52], [57, 58], [23, 58], [17, 52]], '#2c4c46', '#50746a');
        icon(art, 'base', 40, 35, 28, MINT);
        this.label(root, '边境哨站', 70, 36, 108, 18, INK, false, true);
        this.wave = this.label(root, '', 270, 21, 174, 20, INK, true, true);
        this.waveStatus = this.label(root, '', 270, 43, 174, 12, AMBER, true);
        box(art, WAVE_BAR.x, WAVE_BAR.y, WAVE_BAR.width, WAVE_BAR.height, '#334547', 2);
        box(art, 365, 15, 112, 42, '#202f35', 8);
        outline(art, 365, 15, 112, 42, '#3e5356', 8);
        line(art, [[397, 21], [397, 51]], '#405454');
        line(art, [[445, 21], [445, 51]], '#405454');
        this.speedText = this.label(root, '', 421, 36, 46, 16, INK, true, true);
        this.label(root, '−', 381, 36, 31, 23, MINT, true, true);
        this.label(root, '+', 461, 36, 31, 23, MINT, true, true);
        box(art, 483, 15, 40, 42, '#202f35', 8);
        outline(art, 483, 15, 40, 42, '#3e5356', 8);
        this.controlArt = this.graphics(root, 'Playback icon');

        box(art, 17, 84, 103, 29, '#152329e8', 6);
        icon(art, 'target', 30, 98, 15, AMBER);
        this.kills = this.label(root, '', 44, 98, 72, 13, AMBER, false, true);
        box(art, 264, 84, 259, 48, '#152329f2', 7);
        outline(art, 264, 84, 259, 48, '#466061', 7);
        icon(art, 'target', 279, 103, 15, AMBER);
        box(art, 291, 118, 119, 3, '#334547', 1.5);
        this.objectiveArt = this.graphics(root, 'Objective reward');
        this.objectiveTitle = this.label(root, '', 291, 97, 122, 13, INK, false, true);
        this.objectiveProgress = this.label(root, '', 291, 110, 122, 11, MUTED, false, true);
        this.objectiveReward = this.label(root, '', 467, 108, 95, 13, MINT, true, true);
        this.button(root, '领取任务奖励', 414, 84, 108, 48, () => {
            const reward = this.model.claimObjective();
            if (!reward) return;
            this.message = `任务奖励 · 金矿 +${reward}`;
            this.messageTime = 2.3;
            this.refresh();
        });
        box(art, 17, 137, 506, 26, '#152329e8', 6);
        this.eventText = this.label(root, '', 29, 150, 482, 12, AMBER, false, true);
        this.adRewardButton = this.nodeAt(root, '广告奖励', 17, 174, 120, 48);
        const rewardArt = this.graphics(this.adRewardButton, 'Reward plate');
        box(rewardArt, 0, 0, 120, 48, '#25373c', 7);
        outline(rewardArt, 0, 0, 120, 48, '#edba75', 7);
        icon(rewardArt, 'play', 17, 24, 13, AMBER);
        this.label(this.adRewardButton, '广告奖励', 33, 14, 78, 11, MUTED);
        this.adRewardAmount = this.label(this.adRewardButton, '', 33, 33, 81, 14, AMBER, false, true);
        this.button(this.adRewardButton, '领取广告奖励', 0, 0, 120, 48, () => {
            const reward = this.model.claimAdReward();
            if (!reward) return;
            this.message = reward.kind === 'ore' ? `金矿 +${reward.amount}` : `人口上限 +${reward.amount}`;
            this.messageTime = 2.3;
            this.refresh();
        });
        this.button(root, '降低战斗速度', 365, 11, 32, 49, () => {
            this.speed = Math.max(1, this.speed - 1);
            this.refresh();
        });
        this.button(root, '提高战斗速度', 445, 11, 32, 49, () => {
            this.speed = Math.min(3, this.speed + 1);
            this.refresh();
        });
        this.button(root, '暂停或继续', 480, 11, 46, 49, () => {
            this.paused = !this.paused;
            this.refresh();
        });
    }

    private showDamage() {
        let count = 0;
        const effects = this.model.effects;
        for (let index = effects.length - 1; index >= 0 && count < 24; index--) {
            const effect = effects[index];
            if (!effect.damage) continue;
            const label = this.damageLabels[count] ?? this.label(this.actors.node, '', 0, 0, 48, 13, INK, true, true);
            this.damageLabels[count++] = label;
            label.node.active = true;
            label.node.setPosition(WIDTH / 2 + effect.x, -(this.centerY + effect.y - 18 - (0.22 - effect.time) * 48));
            label.string = String(Math.max(1, Math.round(effect.damage)));
            label.color = color(effect.radius ? AMBER : INK);
        }
        for (let index = count; index < this.damageLabels.length; index++) this.damageLabels[index].node.active = false;
    }

    private makeConsole() {
        const top = this.fieldBottom;
        const root = this.nodeAt(this.surface, 'Command console', 0, top, WIDTH, CONSOLE_HEIGHT);
        const art = this.graphics(root, 'Console plates');
        box(art, 0, 0, WIDTH, CONSOLE_HEIGHT, '#142126');
        box(art, 0, 0, WIDTH, 2, '#58736b');
        box(art, 16, 9, 189, 56, '#263e3c', 8);
        outline(art, 16, 9, 189, 56, '#58756d', 8);
        for (const [x, w] of [[214, 83], [304, this.model.oilUnlocked ? 106 : 220]]) {
            box(art, x, 15, w, 46, '#1f3034', 7);
            outline(art, x, 15, w, 46, '#3c5153', 7);
        }
        icon(art, 'base', 34, 29, 18, MINT);
        icon(art, 'capacity', 226, 31, 16, MINT);
        icon(art, 'ore', 319, 31, 19, AMBER);
        this.baseLevel = this.label(root, '', 46, 29, 73, 13, MINT, false, true);
        this.baseHealth = this.label(root, '', 155, 29, 80, 15, INK, true, true);
        this.population = this.label(root, '', 239, 31, 55, 15, MINT, false, true);
        this.ore = this.label(root, '', 332, 31, this.model.oilUnlocked ? 72 : 173, 16, AMBER, false, true);
        this.label(root, '人口', 255, 49, 73, 11, MUTED, true);
        this.oreIncome = this.label(root, '', 332, 49, this.model.oilUnlocked ? 72 : 178, 11, MUTED);
        this.oilPanel = this.nodeAt(root, 'Oil stockpile', 417, 15, 107, 46);
        const oilArt = this.graphics(this.oilPanel, 'Oil plate');
        box(oilArt, 0, 0, 107, 46, '#1f3034', 7);
        outline(oilArt, 0, 0, 107, 46, '#3c5153', 7);
        icon(oilArt, 'oil', 15, 16, 18, BLUE);
        this.oil = this.label(this.oilPanel, '', 28, 16, 72, 16, BLUE, false, true);
        this.oilIncome = this.label(this.oilPanel, '', 53, 34, 99, 11, MUTED, true);
        this.oilPanel.active = this.model.oilUnlocked;
        box(art, HP_BAR.x, HP_BAR.y, HP_BAR.width, HP_BAR.height, '#111f23', 3);
        box(art, 16, 74, 508, 214, '#101d22', 9);
        outline(art, 16, 74, 508, 214, '#334b4d', 9);
        box(art, 0, NAV_TOP, WIDTH, CONSOLE_HEIGHT - NAV_TOP, '#101a1f');
        line(art, [[0, NAV_TOP], [540, NAV_TOP]], '#405458');
        this.meters = this.graphics(this.surface, 'Progress meters');
        const recruits: Upgrade[] = ['capacity', 'miner'];
        if (this.model.oilUnlocked) recruits.push('driller');
        recruits.push('rifle');
        if (this.model.levels.base >= 2) {
            recruits.push('flamer', 'heavy', 'elite');
        }
        if (this.model.levels.base >= 3 && this.model.tankCampUnlocked) {
            recruits.push('tank', 'tank2', 'tank3');
        }
        if (this.model.levels.base >= 4 && this.model.airCampUnlocked) {
            recruits.push('fighter', 'fighter2', 'carrier');
        }
        this.lists = {
            recruit: this.makeList(root, '雇佣清单', recruits, false),
            research: this.makeList(root, '研究清单', this.model.researchOptions, true),
        };
        this.toast = this.label(root, '', 270, 301, 506, 13, MUTED, true);
        this.navArt = this.graphics(root, 'Navigation');
        this.researchText = this.label(root, '研究', 153, NAV_TOP + 28, 112, 20, INK, true, true);
        this.recruitText = this.label(root, '雇佣', 406, NAV_TOP + 28, 112, 20, INK, true, true);
        this.button(root, '研究页卡', 15, NAV_TOP + 3, 252, 50, () => this.switchTab('research'));
        this.button(root, '雇佣页卡', 273, NAV_TOP + 3, 252, 50, () => this.switchTab('recruit'));
    }

    private makeList(parent: Node, name: string, keys: readonly Upgrade[], compact: boolean, listHeight = LIST_HEIGHT): ScrollView {
        const viewport = this.nodeAt(parent, name, 16, 78, LIST_WIDTH, listHeight);
        viewport.getComponent(UITransform)!.setAnchorPoint(0, 1);
        viewport.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        const rowCount = compact ? Math.ceil(keys.length / 2) : keys.length;
        const rowPitch = compact ? 80 : 53;
        const contentHeight = Math.max(listHeight, rowCount * rowPitch + 4);
        const content = this.nodeAt(viewport, 'List content', 0, 0, LIST_WIDTH, contentHeight);
        content.getComponent(UITransform)!.setAnchorPoint(0, 1);
        keys.forEach((key, index) => this.makeRow(content, key, index, compact, rowPitch));
        const scroll = viewport.addComponent(ScrollView);
        scroll.horizontal = false;
        scroll.vertical = contentHeight > listHeight;
        scroll.elastic = false;
        scroll.cancelInnerEvents = true;
        scroll.content = content;
        return scroll;
    }

    private makeRow(parent: Node, key: Upgrade, index: number, compact: boolean, rowPitch: number) {
        const data = upgrades[key];
        const left = compact ? 6 + index % 2 * 251 : 6;
        const top = 5 + (compact ? Math.floor(index / 2) : index) * rowPitch;
        const width = compact ? 245 : 496;
        const height = compact ? 73 : 47;
        const root = this.nodeAt(parent, data.title, left, top, width, height);
        const bg = this.graphics(root, 'Row plate');
        const tint = ['driller', 'flamer', 'heavy', 'tank', 'tank2', 'tank3', 'tankCamp', 'tankDamage', 'tankRate',
            'tankTech', 'damage', 'rate'].includes(key) ? AMBER
            : ['miner', 'fighter', 'fighter2', 'carrier', 'airCamp', 'airDamage', 'airRate', 'airTech'].includes(key) ? BLUE : MINT;
        box(bg, 0, 0, width, height, '#1c2b30', 6);
        outline(bg, 0, 0, width, height, '#34474a', 6);
        box(bg, 5, 5, 35, height - 10, '#293f43', 5);
        if (!this.art?.icon(root, key, 22.5, height / 2, 33)) icon(bg, key, 22.5, height / 2, 23, tint);
        this.label(root, data.title, 48, 15, compact ? 129 : 215, 15, INK, false, true);
        const detail = this.label(root, '', 48, 33, compact ? 189 : 245, 12, MUTED);
        const count = this.label(root, '', compact ? 209 : 303, compact ? 15 : 23, 60, 12, tint, true, true);
        const buyX = width - 136;
        const buyY = compact ? 41 : 6;
        const buyHeight = compact ? 28 : height - 12;
        const art = this.graphics(root, 'Purchase plate');
        const price = this.label(root, '', buyX + 65, buyY + buyHeight / 2, 100, 14, INK, true, true);
        this.button(root, `购买${data.title}`, buyX - 2, compact ? 39 : 0, 138, compact ? 34 : height, () => {
            if (this.mode === 'home') this.purchasePermanent(key);
            else this.purchase(key);
        });
        this.rows.push({ key, root, count, detail, price, art, button: { x: buyX, y: buyY, height: buyHeight } });
    }

    private makeResults() {
        const root = this.nodeAt(this.surface, 'Run results', 0, 0, WIDTH, this.height);
        root.getComponent(UITransform)!.setAnchorPoint(0, 1);
        root.addComponent(BlockInputEvents);
        const art = this.graphics(root, 'Results plate');
        const y = this.height * 0.39;
        box(art, 0, 0, WIDTH, this.height, '#0b1419d9');
        box(art, 57, y, 426, 269, '#1c2b30', 13);
        outline(art, 57, y, 426, 269, '#526763', 13);
        box(art, 233, y + 20, 74, 3, AMBER, 1.5);
        this.resultTitle = this.label(root, '', 270, y + 58, 380, 31, INK, true, true);
        this.result = this.label(root, '', 270, y + 102, 380, 17, MUTED, true);
        box(art, 113, y + 143, 314, 48, '#a1e4c3', 8);
        this.label(root, '重新部署', 270, y + 167, 250, 20, '#182b27', true, true);
        this.button(root, '重新部署', 113, y + 142, 314, 50, () => this.startBattle());
        box(art, 113, y + 201, 314, 44, '#25373c', 8);
        this.label(root, '返回主界面', 270, y + 223, 250, 16, INK, true, true);
        this.button(root, '返回主界面', 113, y + 201, 314, 44, () => {
            this.mode = 'home';
            this.layout(true);
        });
        this.results = root;
        root.active = false;
    }

    private switchTab(tab: Tab) {
        this.tab = tab;
        if (this.lists) {
            this.lists.recruit.node.active = tab === 'recruit';
            this.lists.research.node.active = tab === 'research';
        }
        this.navArt.clear();
        for (const [index, left] of [17, 274].entries()) {
            const selected = index === (tab === 'research' ? 0 : 1);
            box(this.navArt, left, NAV_TOP + 6, 249, 44, selected ? '#a1e4c3' : '#213238', 8);
            outline(this.navArt, left, NAV_TOP + 6, 249, 44, selected ? '#b9f4d6' : '#416064', 8);
            icon(this.navArt, index === 0 ? 'rate' : 'capacity', left + 93, NAV_TOP + 28, 19, selected ? '#24433b' : MUTED);
        }
        this.recruitText.color = color(tab === 'recruit' ? '#182c26' : MUTED);
        this.researchText.color = color(tab === 'research' ? '#182c26' : MUTED);
        this.refresh();
    }

    private purchase(key: Upgrade) {
        const failure = this.model.buy(key);
        this.message = failure || `${upgrades[key].title} · ${this.tab === 'research' || key === 'capacity' ? '升级完成' : '已雇佣'}`;
        if (!failure && this.model.purchaseBonus) this.message += ` · ${this.model.purchaseBonus}`;
        this.messageTime = 2.3;
        if (!failure) {
            if (key === 'base' || this.model.researchComplete(key)) {
                this.layout();
                return;
            }
            if (this.paused) this.drawBattle();
        }
        this.refresh();
    }

    private refresh() {
        const model = this.model;
        const nextWave = model.wave + (model.preparing && !model.finished ? 1 : 0);
        this.wave.string = `第 ${model.wave === 0 ? 0 : nextWave} / ${finalWave} 波`;
        this.waveStatus.string = model.won ? '已通关' : this.paused ? '已暂停' : model.preparing
            ? (model.wave > 0 ? `已清波 · 下波 ${Math.max(0, Math.ceil(model.timer))} 秒`
                : `来袭倒计时 ${Math.max(0, Math.ceil(model.timer))} 秒`)
            : `剩余威胁  ${model.enemies.length + model.remaining}`;
        this.kills.string = `累计 ${this.amount(model.kills)}`;
        this.eventText.string = `随机事件 · ${model.eventDescription}`;
        const reward = model.adReward;
        this.adRewardButton.active = reward !== undefined;
        if (reward) this.adRewardAmount.string = `+${reward.amount} ${reward.kind === 'ore' ? '金矿' : '人口'}`;
        this.baseLevel.string = `基地 Lv.${model.levels.base}`;
        this.baseHealth.string = `${Math.ceil(model.hp)} / ${model.maxHp}`;
        this.population.string = `${model.population} / ${model.capacity}`;
        this.ore.string = this.amount(model.ore);
        this.oil.string = this.amount(model.oil);
        this.oreIncome.string = `金矿 +${Number(model.oreRate.toFixed(1))} / 秒`;
        this.oilIncome.string = model.oilRate > 0 ? `石油 +${Number(model.oilRate.toFixed(1))} / 秒` : '石油存量';
        this.speedText.string = `${this.speed}×`;
        this.controlArt.clear();
        icon(this.controlArt, this.paused ? 'play' : 'pause', 503, 36, 23, this.paused ? AMBER : INK);
        const objective = model.objective;
        const cooling = objective.cooldown > 0;
        const seconds = Math.ceil(objective.cooldown);
        const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        this.objectiveTitle.string = cooling ? '下个任务' : objective.label;
        this.objectiveProgress.string = cooling ? countdown
            : `${this.amount(objective.progress)} / ${this.amount(objective.goal)}`;
        this.objectiveReward.string = objective.ready ? `领取 +${this.amount(objective.ore)}`
            : cooling ? `已领 +${this.amount(objective.ore)}` : `+${this.amount(objective.ore)} 金矿`;
        this.objectiveReward.color = color(objective.ready ? '#122c25' : cooling ? MINT : MUTED);
        this.objectiveArt.clear();
        box(this.objectiveArt, 415, 91, 103, 34, objective.ready ? MINT : '#25373c', 5);
        if (!cooling && objective.progress > 0) {
            box(this.objectiveArt, 291, 118, 119 * objective.progress / objective.goal, 3, AMBER, 1.5);
        }
        this.meters.clear();
        const health = Math.max(0, Math.min(1, model.hp / model.maxHp));
        const progress = Math.max(0, Math.min(1, model.waveProgress));
        if (health > 0) box(this.meters, HP_BAR.x, this.fieldBottom + HP_BAR.y, HP_BAR.width * health, HP_BAR.height,
            health < 0.3 ? '#f28d76' : MINT, 3);
        if (progress > 0) box(this.meters, WAVE_BAR.x, WAVE_BAR.y, WAVE_BAR.width * progress, WAVE_BAR.height,
            model.preparing ? AMBER : MINT, 2);
        if (this.messageTime > 0) this.toast.string = this.message;
        else if (model.wave > 0 && model.preparing && !model.finished) {
            const { ore, oil } = model.waveSupply(nextWave);
            this.toast.string = `下波清波补给 · 金矿 +${this.amount(ore)}${model.oilUnlocked ? `   石油 +${this.amount(oil)}` : ''}`;
        } else this.toast.string = '';
        this.refreshRows(model, this.tab);
        if (model.finished && !this.results.active) {
            if (!this.settled) {
                this.settled = true;
                const cleared = model.won ? model.wave : Math.max(0, model.wave - 1);
                const gold = cleared * 10 + model.kills;
                const oil = model.oilUnlocked ? cleared * 5 : 0;
                const blueprints = cleared * 5;
                this.profile.ore += gold;
                this.profile.oil += oil;
                this.blueprints += blueprints;
                for (const kind of model.unlockedUnits) this.discovered.add(kind);
                this.settlementText = `金币 +${this.amount(gold)}${oil ? `  石油 +${this.amount(oil)}` : ''}  图纸 +${this.amount(blueprints)}`;
                this.saveProfile();
            }
            this.resultTitle.string = model.won ? '防守成功' : '基地失守';
            this.result.string = `${model.won ? '通关' : '守至'}第 ${model.wave} 波 · 击退 ${model.kills} · ${this.settlementText}`;
            this.results.active = true;
        }
    }

    private refreshRows(model: Defense, tab: Tab, upgradeUnits = false) {
        const research = tab === 'research';
        for (const row of this.rows) {
            if (!row.root.activeInHierarchy) continue;
            const { key } = row;
            const unit = upgradeUnits && isSoldierKind(key) ? key : undefined;
            const cost = unit ? { ore: model.unitUpgradeCost(unit), oil: 0 } : model.cost(key);
            const gate = unit ? '' : model.gate(key);
            const enabled = unit ? model.ore >= cost.ore : !model.blockage(key);
            const free = !cost.ore && !cost.oil;
            const state = gate ? 'locked' : free ? (enabled ? 'free' : 'free-blocked')
                : enabled ? 'buyable' : 'unaffordable';
            row.count.string = unit ? `Lv. ${model.unitUpgrades[unit] ?? 0}` : key === 'capacity' ? `上限 ${model.capacity}`
                : gate ? '未解锁'
                : research ? (key.endsWith('Tech') ? '' : `Lv. ${model.levels[key]}`) : `× ${model.levels[key]}`;
            row.detail.string = unit ? `攻击力 ${model.unitDamagePercent(unit)}% → ${model.unitDamagePercent(unit) + 10}%`
                : gate || model.description(key);
            row.price.string = gate ? '锁定' : free ? '免费' : cost.ore && cost.oil
                ? `${this.amount(cost.ore)} / ${this.amount(cost.oil)}` : this.amount(cost.ore || cost.oil);
            if (row.state !== state) {
                row.state = state;
                row.art.clear();
                const { x, y, height } = row.button;
                const middle = y + height / 2;
                box(row.art, x, y, 130, height, enabled ? (research ? '#314c60' : '#35584e') : '#26353a', 5);
                outline(row.art, x, y, 130, height, enabled ? (research ? '#62859c' : '#6daa91') : '#415357', 5);
                if (!gate && !free) {
                    const oilOnly = cost.ore === 0 && cost.oil > 0;
                    icon(row.art, oilOnly ? 'oil' : 'ore', x + 14, middle, 15, oilOnly ? BLUE : AMBER);
                    if (cost.ore && cost.oil) icon(row.art, 'oil', x + 116, middle, 14, BLUE);
                    else disk(row.art, x + 116, middle, 2, enabled ? MINT : MUTED);
                }
                row.price.color = color(enabled ? INK : MUTED);
            }
        }
    }

    private amount(value: number): string {
        if (value < 10_000) return String(Math.floor(value));
        if (value < 1_000_000) return `${(value / 1000).toFixed(1)}k`;
        if (value < 1_000_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
        return value.toExponential(1);
    }
}
