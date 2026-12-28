import { BlockInputEvents, Graphics, Label, Node, Sprite } from 'cc';
import { BattleObjectivePanel } from './BattlePanels';
import { hasRewards } from './RewardPanel';
import { Feedback, Preferences } from './Feedback';
import { BattleArt } from './BattleArt';
import { AccessoryFeedback } from './AccessoryArt';
import { buildings, Camp } from './Buildings';
import {
    battlefieldWidth as WIDTH, Defense, designWidth, SoldierKind, Upgrade, upgrades,
} from './Defense';
import { showUnitDetails } from './UnitDetails';
import { Tab, UpgradeList } from './UpgradeList';
import { AMBER, amount, ArtKey, BLUE, button, color, DARK, dismissOutside, INK, inventory, label, MINT, MUTED, nodeAt, RED, setFill, Visuals } from './Visuals';

const CONSOLE_HEIGHT = 386;
const TOP = 78;
const SCALE = designWidth / WIDTH;
type Settlement = Defense['settlement'];
type Actions = {
    home: (loot: Settlement) => void;
    bestWave: () => number;
    bonusRemaining: () => number;
    claimGoldBonus: (parent: Node, gold: number, credited: () => void) => void;
    opened: () => Camp[];
    inspectCamp: (key: Camp) => void;
    layout: () => void;
    claimed: (kind: Defense['objective']['kind'], ore: number) => void;
    settle: () => Settlement;
};

export class BattleScreen {
    private root!: Node;
    private height = 960;
    private centerY = 0;
    private fieldBottom = 0;
    private art!: BattleArt;
    private accessoryFeedback?: AccessoryFeedback;
    private tab: Tab = 'recruit';
    private lists?: Record<Tab, UpgradeList>;
    private tabs!: Record<Tab, { face: Sprite; text: Label }>;
    private speed = 1;
    private paused = false;
    private inspected?: SoldierKind;
    private withdrawn = false;
    private settlement?: Settlement;
    private results?: Node;
    private uiClock = 0;
    private wave!: Label;
    private waveBar!: Sprite;
    private eventIcon!: Sprite;
    private battleGold!: Label;
    private speedText!: Label;
    private pauseIcon!: Sprite;
    private pausePanel!: Node;
    private pauseBest!: Label;
    private pauseWave!: Label;
    private eventOpen = false;
    private announced = 0;
    private objectivePanel!: BattleObjectivePanel;
    private objectiveFlashTime = 0;
    private adButton!: Node;
    private adAmount!: Label;
    private adResourceIcon!: Sprite;
    private baseLevel!: Label;
    private baseHealth!: Label;
    private healthBar!: Sprite;
    private population!: Label;
    private ore!: Label;
    private oil?: Label;
    private oreIncome!: Label;
    private oilIncome?: Label;

    constructor(private ui: Visuals, readonly model: Defense, private actions: Actions, private feedback: Feedback,
        private savePreferences: () => void) {}

    mount(root: Node, height: number) {
        this.root = root;
        this.height = height;
        this.results = undefined;
        this.fieldBottom = height - CONSOLE_HEIGHT;
        this.centerY = (TOP + this.fieldBottom) / 2;
        this.art = new BattleArt(root, this.ui, this.centerY, TOP, this.fieldBottom);
        this.makeHeader();
        this.makeConsole();
        this.makePausePanel();
        this.art.draw(this.model, this.feedback.prefs.numbers);
        this.switchTab(this.tab);
        if (this.eventOpen) this.openEvent();
        else if (this.inspected) this.inspect(this.inspected);
    }

    pauseForBackground() {
        if (this.paused || this.results || this.model.finished) return;
        this.paused = true;
        this.refresh();
    }

    update(delta: number) {
        if (this.results || this.withdrawn || this.inspected || this.eventOpen) return;
        const dt = Math.min(delta, 0.12);
        if (!this.paused && !this.model.finished) {
            const m = this.model;
            this.model.advance(dt * this.speed, WIDTH / 2, this.centerY - TOP, this.fieldBottom - this.centerY);
            this.feedback.combat(m);
            if (!m.finished && m.forecast.wave !== this.announced) {
                this.announced = m.forecast.wave;
                if (m.forecast.boss || m.forecast.formation === 'air' || m.needsAirDefense) this.feedback.play('notice');
            }
            this.art.draw(this.model, this.feedback.prefs.numbers);
        }
        this.objectiveFlashTime = Math.max(0, this.objectiveFlashTime - dt);
        this.uiClock += dt;
        if (this.uiClock >= 0.1 || this.model.finished || this.model.objective.ready) {
            this.uiClock = 0;
            this.refresh();
        }
    }

    private collectObjective() {
        if (this.withdrawn) return;
        const { kind } = this.model.objective;
        const reward = this.model.claimObjective();
        if (!reward) return;
        this.objectiveFlashTime = 0.9;
        this.actions.claimed(kind, reward);
        this.feedback.play('reward');
    }

    private makeHeader() {
        const ui = this.ui;
        const headerHeight = 54;
        const root = nodeAt(this.root, '战场状态', 0, 0, WIDTH, headerHeight);
        ui.picture(root, 'shade', 0, -150, WIDTH, headerHeight + 150);
        ui.panel(root, 'card', -5, -5, WIDTH + 10, headerHeight + 6, '#bccae0');
        const eventWidth = 84, eventHeight = 72;
        const event = nodeAt(root, '随机事件框', 3, 2, eventWidth, eventHeight);
        const eventFace = ui.panel(event, 'slot', 0, 0, eventWidth, eventHeight);
        this.eventIcon = ui.icon(event, `event_${this.model.eventKind}`, eventWidth / 2, 34, 76);
        button(event, '查看随机事件', 0, 0, eventWidth, eventHeight, () => this.openEvent(), eventFace);
        const gold = nodeAt(root, '当局累计金币', 3, 2 + eventHeight + 3, 94, 25);
        ui.panel(gold, 'slot', 0, 0, 94, 25);
        ui.icon(gold, 'coin', 13, 12.5, 15);
        this.battleGold = label(gold, '', 25, 12.5, 62, 14, AMBER, false, true);
        const waveBarWidth = 132;
        this.wave = label(root, '', WIDTH / 2, 18, waveBarWidth, 19, INK, true, true);
        this.waveBar = ui.meter(root, 'wave', (WIDTH - waveBarWidth) / 2, 31, waveBarWidth, 9);
        ui.panel(root, 'slot', 376, 9, 93, 28);
        this.speedText = label(root, '', 422, 23, 37, 14, AMBER, true, true);
        ui.control(root, 'minus', '降低战斗速度', 380, 23, 30, () => {
            this.speed = Math.max(1, this.speed - 1);
            this.refresh();
        });
        ui.control(root, 'plus', '提高战斗速度', 464, 23, 30, () => {
            this.speed = Math.min(3, this.speed + 1);
            this.refresh();
        });
        this.pauseIcon = ui.control(root, 'pause', '暂停或继续', 515, 23, 33, () => {
            this.paused = !this.paused;
            this.refresh();
        });

        this.objectivePanel = new BattleObjectivePanel(ui, root, headerHeight + 8);
    }

    private makeAdButton(console: Node) {
        const { ui } = this;
        const size = 72;
        const center = size / 2;
        this.adButton = nodeAt(console, '广告奖励', 10, -size - 3, size, size);
        const face = nodeAt(this.adButton, '圆形底板', center, center, size, size, 0.5, 0.5).addComponent(Graphics);
        face.fillColor = color('#222d45');
        face.circle(0, 0, center - 2);
        face.fill();
        face.strokeColor = color(AMBER);
        face.lineWidth = 2;
        face.circle(0, 0, center - 2);
        face.stroke();
        this.adResourceIcon = ui.icon(this.adButton, 'ore', center, center - 9, 25);
        this.adAmount = label(this.adButton, '', center, center + 15, 58, 15, AMBER, true, true);
        ui.icon(this.adButton, 'video', 11, 10, 16);
        button(this.adButton, '领取广告奖励', 0, 0, size, size, () => {
            const reward = this.model.claimAdReward();
            if (!reward) return;
            this.feedback.play('reward');
            this.refresh();
        });
    }

    private makePausePanel() {
        const { ui } = this;
        const panel = this.pausePanel = nodeAt(this.root, '暂停弹窗', 0, 0, WIDTH, this.height);
        panel.addComponent(BlockInputEvents);
        ui.picture(panel, 'shade', 0, 0, WIDTH, this.height, '#555a83d9');
        const h = 400;
        const y = (this.height - h) / 2;
        const resume = () => {
            this.paused = false;
            this.refresh();
        };
        dismissOutside(panel, [0, 0, WIDTH, this.height], [22, y, 496, h], resume);
        ui.panel(panel, 'frame', 22, y, 496, h);
        ui.panel(panel, 'titleBar', 37, y + 15, 466, 47);
        label(panel, '暂停', WIDTH / 2, y + 38, 300, 24, INK, true, true);

        const options: [keyof Preferences, ArtKey, string][] = [
            ['music', 'speaker', '背景音乐'],
            ['sound', 'speaker', '游戏音效'],
            ['numbers', 'damage', '伤害数字'],
        ];
        options.forEach(([key, icon, name], index) => {
            const x = (WIDTH - 120 - (options.length - 1) * 129) / 2 + index * 129;
            const face = ui.panel(panel, 'steel', x, y + 84, 120, 88);
            const symbol = ui.icon(panel, icon, x + 60, y + 116, 34);
            const text = label(panel, name, x + 60, y + 150, 112, 16, INK, true, true);
            const update = () => {
                const enabled = this.feedback.prefs[key];
                ui.skin(face, enabled ? 'amber' : 'steel', 120, 88);
                symbol.grayscale = !enabled;
                text.color = color(enabled ? DARK : INK);
            };
            button(panel, '切换' + name, x, y + 84, 120, 88, () => {
                this.feedback.prefs[key] = !this.feedback.prefs[key];
                this.savePreferences();
                this.feedback.play('tap');
                if (key === 'music') this.feedback.refreshMusic();
                if (key === 'numbers') this.art.draw(this.model, this.feedback.prefs.numbers);
                update();
            }, face);
            update();
        });
        this.pauseBest = label(panel, '', WIDTH / 2, y + 218, 384, 21, MINT, true, true);
        this.pauseWave = label(panel, '', WIDTH / 2, y + 255, 384, 20, INK, true, true);
        ui.panel(panel, 'card', 38, y + 295, 464, 88);
        ui.action(panel, '放弃', 'red', 63, y + 307, 197, 62, () => {
            this.withdrawn = true;
            this.refresh();
        }, '放弃', 24);
        ui.action(panel, '继续', 'jade', 280, y + 307, 197, 62, resume, '继续', 24);
    }

    private openEvent() {
        this.eventOpen = true;
        const { ui, model } = this;
        const y = (this.height - 238) / 2;
        const root = ui.overlay(this.root, '随机事件详情', WIDTH, this.height, [43, y, 454, 238], () => {
            this.eventOpen = false;
        });
        ui.icon(root, `event_${model.eventKind}`, WIDTH / 2, y + 71, 76);
        label(root, '随机事件', WIDTH / 2, y + 130, 200, 21, INK, true, true);
        const [effect, bonus] = model.eventDescription.split(' · ');
        label(root, effect, WIDTH / 2, y + 171, 410, 18, INK, true);
        if (bonus) label(root, bonus, WIDTH / 2, y + 199, 393, 15, AMBER, true);
    }

    private makeConsole() {
        const { ui, model } = this;
        const root = nodeAt(this.root, '战斗控制台', 0, this.fieldBottom, WIDTH, CONSOLE_HEIGHT);
        ui.picture(root, 'shade', 0, 0, WIDTH, CONSOLE_HEIGHT + 150);
        ui.panel(root, 'frame', -4, -3, WIDTH + 8, CONSOLE_HEIGHT + 12);
        ui.panel(root, 'card', 13, 10, 182, 63);
        ui.icon(root, 'armor', 34, 32, 25);
        this.baseLevel = label(root, '', 52, 31, 69, 14, INK, false, true);
        this.baseHealth = label(root, '', 151, 31, 72, 15, MINT, true, true);
        this.healthBar = ui.meter(root, 'health', 24, 47, 160, 15);
        ui.panel(root, 'card', 197, 10, 91, 63);
        ui.icon(root, 'capacity', 219, 41, 25);
        this.population = label(root, '', 237, 41, 46, 16, MINT, false, true);
        const stock = (key: 'ore' | 'oil', x: number, w: number) => {
            ui.panel(root, 'card', x, 10, w, 63);
            ui.icon(root, key, x + 23, 31, 25, 25);
            const total = label(root, '', x + 41, 31, w - 48, 17, key === 'ore' ? AMBER : BLUE, false, true);
            const rate = label(root, '', x + w / 2, 53, w - 13, 14, MUTED, true);
            return [total, rate];
        };
        [this.ore, this.oreIncome] = stock('ore', 290, model.oilUnlocked ? 117 : 237);
        if (model.oilUnlocked) [this.oil, this.oilIncome] = stock('oil', 409, 118);
        this.makeAdButton(root);
        this.accessoryFeedback = model.accessories.slots.length ? new AccessoryFeedback(root, WIDTH - 10) : undefined;
        const recruits: Upgrade[] = ['capacity', 'miner'];
        if (model.oilUnlocked) recruits.push('driller');
        recruits.push(...model.unitOptions);
        const list = (tab: Tab, keys: Upgrade[]) => new UpgradeList(ui, root, model, tab, false,
            keys, 77, 231, this.lists?.[tab].scroll.getScrollOffset().y ?? 0, SCALE,
            key => this.purchase(key), key => this.inspect(key));
        this.lists = { recruit: list('recruit', recruits), research: list('research', model.researchOptions) };

        const tab = (key: Tab, title: string, icon: ArtKey, x: number) => {
            const face = ui.panel(root, 'steel', x, 315, 253, 58);
            ui.icon(root, icon, x + 90, 343, 35);
            const text = label(root, title, x + 151, 343, 82, 22, INK, true, true);
            button(root, title + '页卡', x, 312, 253, 65, () => this.switchTab(key), face);
            return { face, text };
        };
        this.tabs = { research: tab('research', '研究', 'research', 13), recruit: tab('recruit', '雇佣', 'rifle', 274) };
    }

    private inspect(key: SoldierKind) {
        if (this.model.finished || this.withdrawn) return;
        this.inspected = key;
        showUnitDetails(this.ui, this.root, this.height, this.model, key, {
            inBattle: true,
            close: () => { this.inspected = undefined; },
        });
    }

    private switchTab(tab: Tab) {
        this.tab = tab;
        for (const name of ['research', 'recruit'] as const) {
            const active = tab === name;
            this.lists![name].container.active = active;
            this.ui.skin(this.tabs[name].face, active ? 'amber' : 'steel', 253, 58);
            this.tabs[name].text.color = color(active ? DARK : INK);
        }
        this.refresh();
    }

    private purchase(key: Upgrade) {
        if (this.model.finished || this.withdrawn || this.inspected || this.eventOpen) return;
        const research = this.tab === 'research';
        const failure = this.model.buy(key);
        if (!failure) {
            this.feedback.play(research ? 'upgrade' : 'deploy', 165);
            if (key === 'base' || this.model.researchComplete(key)) {
                this.actions.layout();
                return;
            }
            this.art.draw(this.model, this.feedback.prefs.numbers);
        }
        this.refresh();
    }

    private refresh() {
        const { model, ui } = this;
        this.collectObjective();
        this.accessoryFeedback?.refresh(model.accessories, model.time);
        const current = Math.max(1, model.wave);
        this.wave.string = model.wave === 0 ? '战斗准备' : `第 ${current} 回合`;
        this.eventIcon.spriteFrame = ui.frame(`event_${model.eventKind}`);
        this.battleGold.string = inventory(model.earnedGold);
        setFill(this.waveBar, model.waveProgress);
        this.speedText.string = this.speed + '×';
        this.pauseIcon.spriteFrame = ui.frame(this.paused ? 'play' : 'pause');
        this.pausePanel.active = this.paused && !model.finished && !this.withdrawn;
        if (this.pausePanel.active) {
            this.pauseBest.string = '最高回合 ' + Math.max(this.actions.bestWave(), model.clearedWaves);
            this.pauseWave.string = '当前回合 ' + current;
        }
        this.population.string = `${model.population}/${model.capacity}`;
        this.population.color = color(model.population >= model.capacity ? AMBER : MINT);
        this.baseLevel.string = '基地 Lv.' + model.levels.base;
        this.baseHealth.string = `${Math.ceil(model.hp)} / ${model.maxHp}`;
        const hp = model.hp / model.maxHp;
        this.baseHealth.color = color(hp < 0.3 ? RED : MINT);
        this.healthBar.spriteFrame = ui.frame(hp < 0.3 ? 'danger' : 'healthFill');
        setFill(this.healthBar, hp);
        this.ore.string = inventory(model.ore);
        this.oreIncome.string = `+${Number(model.oreRate.toFixed(1))}/s`;
        if (this.oil && this.oilIncome) {
            this.oil.string = inventory(model.oil);
            this.oilIncome.string = `+${Number(model.oilRate.toFixed(1))}/s`;
        }
        const ad = model.adReward;
        this.adButton.active = !!ad;
        if (ad) {
            this.adAmount.string = amount(ad.amount);
            this.adResourceIcon.spriteFrame = ui.frame(ad.kind);
        }
        this.objectivePanel.refresh(model.objective, this.objectiveFlashTime > 0);
        this.lists![this.tab].refresh();
        if ((model.finished || this.withdrawn) && !this.results) this.showResults();
    }

    private showResults() {
        const { ui, model } = this;
        const cleared = model.clearedWaves;
        if (!this.settlement) this.feedback.play(model.won || this.withdrawn ? 'clear' : 'lost');
        const loot = this.settlement ?? (this.settlement = this.actions.settle());
        const rewarded = hasRewards(loot);
        const camps = rewarded ? this.actions.opened() : [];
        const extra = camps.length ? 76 : 0;
        const h = rewarded ? 636 + extra : 435;
        const y = (this.height - h) / 2;
        const confirm = () => this.actions.home(loot);
        const root = this.results = ui.overlay(this.root, '战斗结算', WIDTH, this.height, [22, y, 496, h], confirm);
        ui.panel(root, 'jade', 36, y + 15, 468, 81);
        label(root, '游戏结果', 270, y + 55, 420, 40, DARK, true, true);

        ui.panel(root, 'card', 39, y + 110, 462, 223);
        ui.panel(root, 'slot', 57, y + 126, 426, 191, '#8ddca6');
        if (!this.withdrawn) label(root, model.won ? '防守成功' : '基地失守', 74, y + 148, 185, 15, MINT, false, true);
        label(root, '最高回合 ' + Math.max(this.actions.bestWave(), cleared), 391, y + 148, 154, 15, AMBER, true, true);
        label(root, '回合', 270, y + 184, 112, 21, MINT, true, true);
        label(root, String(cleared), 270, y + 246, 318, 73, INK, true, true);

        if (!rewarded) {
            ui.action(root, '确认', 'jade', 179, y + 352, 182, 61, confirm, '确认', 24);
            return;
        }

        ui.panel(root, 'titleBar', 39, y + 348, 462, 40);
        label(root, '奖励', 270, y + 367, 220, 22, AMBER, true, true);
        const rewards: [ArtKey, number][] = [['coin', loot.gold], ['plan', loot.blueprints]];
        if (loot.tickets) rewards.push(['chip', loot.tickets]);
        rewards.forEach(([icon, value], i) => {
            const x = 60 + (i + 0.5) * 420 / rewards.length;
            ui.icon(root, icon, x, y + 436, 62);
            label(root, inventory(value), x, y + 487, 124, 22, INK, true, true);
        });
        if (camps.length) {
            const w = (432 - 8 * (camps.length - 1)) / camps.length;
            camps.forEach((key, i) => {
                const x = 54 + i * (w + 8);
                const face = ui.panel(root, 'card', x, y + 511, w, 64, '#acf2d4');
                ui.icon(root, key, x + w / 2 - 40, y + 543, 36);
                label(root, buildings[key].name, x + w / 2 + 16, y + 532, w - 50, 15, MINT, true, true);
                label(root, '前往建设', x + w / 2 + 16, y + 553, w - 50, 13, AMBER, true);
                button(root, '前往建设' + buildings[key].name, x, y + 511, w, 64, () => this.actions.inspectCamp(key), face);
            });
        }

        const footer = y + 533 + extra;
        const remaining = this.actions.bonusRemaining();
        const canDouble = loot.gold > 0 && remaining > 0;
        const double = ui.action(root, '×2', canDouble ? 'amber' : 'steel',
            67, footer, 183, 61, canDouble ? () => this.actions.claimGoldBonus(root, loot.gold, () => {
                this.actions.home({ ...loot, gold: loot.gold * 2 });
            }) : undefined, '广告金币翻倍', 24);
        double.node.setPosition(173, double.node.position.y);
        ui.icon(root, 'coin', 135, footer + 30, 25);
        ui.icon(root, 'video', 241, footer + 6, 21);
        label(root, '今日剩余 ' + remaining + '/3', 158, footer + 78, 183, 14, MUTED, true);
        ui.action(root, '确认', 'jade', 290, footer, 183, 61, confirm, '确认', 24);
    }

}
