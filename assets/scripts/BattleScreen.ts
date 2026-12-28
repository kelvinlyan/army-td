import { Label, Node, Sprite } from 'cc';
import { battleReport, WavePanel } from './BattlePanels';
import { Feedback } from './Feedback';
import { settings } from './FieldGuide';
import { BattleArt } from './BattleArt';
import { buildings, Camp } from './Buildings';
import { firstAirWave, openingWaves } from './Waves';
import {
    battlefieldWidth as WIDTH, Defense, designWidth, finalWave, researchQuantities, ResearchQuantity, SoldierKind, Upgrade, upgrades,
} from './Defense';
import { showUnitDetails } from './UnitDetails';
import { Tab, UpgradeList } from './UpgradeList';
import { AMBER, amount, ArtKey, BLUE, button, color, DARK, INK, inventory, label, MINT, MUTED, nodeAt, RED, setFill, Visuals } from './Visuals';

const CONSOLE_HEIGHT = 386;
const TOP = 78;
const SCALE = designWidth / WIDTH;
type Settlement = { gold: number; blueprints: number; oil: number };
type Actions = {
    home: () => void;
    restart: () => void;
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
    private tab: Tab = 'recruit';
    private lists?: Record<Tab, UpgradeList>;
    private tabs!: Record<Tab, { face: Sprite; text: Label; icon: Sprite }>;
    private quantity: ResearchQuantity = 1;
    private batchControl!: Node;
    private batchText!: Label;
    private speed = 1;
    private paused = false;
    private inspected?: SoldierKind;
    private leaving = false;
    private withdrawn = false;
    private settlement?: Settlement;
    private results?: Node;
    private uiClock = 0;
    private message = '';
    private messageTime = 0;
    private wave!: Label;
    private waveStatus!: Label;
    private waveBar!: Sprite;
    private speedText!: Label;
    private pauseIcon!: Sprite;
    private pausePanel!: Node;
    private forecast!: WavePanel;
    private panel?: 'report' | 'settings';
    private announced = 0;
    private ready = false;
    private objectiveIcon!: Sprite;
    private objectiveTitle!: Label;
    private objectiveProgress!: Label;
    private objectiveBar!: Sprite;
    private objectiveFace!: Sprite;
    private objectiveReward!: Label;
    private adButton!: Node;
    private adAmount!: Label;
    private baseHealth!: Label;
    private healthBar!: Sprite;
    private population!: Label;
    private ore!: Label;
    private oil?: Label;
    private oreIncome!: Label;
    private oilIncome?: Label;
    private notice!: Label;
    private noticeIcon!: Sprite;

    constructor(private ui: Visuals, readonly model: Defense, private actions: Actions, private feedback: Feedback,
        private savePreferences: () => void) {}

    mount(root: Node, height: number) {
        this.root = root;
        this.height = height;
        this.results = undefined;
        this.fieldBottom = height - CONSOLE_HEIGHT;
        this.centerY = (TOP + this.fieldBottom) / 2;
        this.art = new BattleArt(root, this.ui, this.centerY, TOP, this.fieldBottom);
        this.makePausePanel();
        this.makeHeader();
        this.makeConsole();
        this.art.draw(this.model, this.feedback.prefs.numbers);
        this.switchTab(this.tab);
        if (this.panel) this.openPanel(this.panel);
        else if (this.leaving) this.confirmExit();
        else if (this.inspected) this.inspect(this.inspected);
    }

    pauseForBackground() {
        if (this.paused || this.results || this.model.finished) return;
        this.paused = true;
        this.refresh();
    }

    update(delta: number) {
        if (this.results || this.leaving || this.inspected || this.panel) return;
        const dt = Math.min(delta, 0.12);
        if (!this.paused && !this.model.finished) {
            const m = this.model;
            if (m.preparing && m.wave > 0 && this.feedback.prefs.skipQuiet && !m.forecast.boss
                && m.forecast.formation !== 'air' && !m.needsAirDefense
                && m.wave !== openingWaves.through && m.forecast.wave !== firstAirWave) {
                m.timer = Math.min(m.timer, 1);
            }
            this.model.advance(dt * this.speed, WIDTH / 2, this.centerY - TOP, this.fieldBottom - this.centerY);
            this.feedback.combat(m);
            if (!m.finished && m.forecast.wave !== this.announced) {
                this.announced = m.forecast.wave;
                if (m.forecast.boss || m.forecast.formation === 'air' || m.needsAirDefense) this.feedback.play('notice');
            }
            this.art.draw(this.model, this.feedback.prefs.numbers);
        }
        this.messageTime = Math.max(0, this.messageTime - dt);
        this.uiClock += dt;
        if (this.uiClock >= 0.1 || this.model.finished) {
            this.uiClock = 0;
            this.refresh();
        }
    }

    private notify(message: string) {
        this.message = message;
        this.messageTime = 2.3;
    }

    private makeHeader() {
        const ui = this.ui;
        const root = nodeAt(this.root, '战场状态', 0, 0, WIDTH, TOP);
        ui.picture(root, 'shade', 0, -150, WIDTH, TOP + 150);
        ui.panel(root, 'card', -5, -5, WIDTH + 10, TOP + 6, '#bccae0');
        ui.icon(root, 'logo', 69, 38, 118);
        this.wave = label(root, '', 219, 20, 174, 19, INK, true, true);
        this.waveStatus = label(root, '', 219, 43, 170, 14, AMBER, true, true);
        this.waveBar = ui.meter(root, 'wave', 139, 55, 160, 12);
        ui.panel(root, 'slot', 332, 17, 115, 42);
        this.speedText = label(root, '', 389, 38, 44, 19, AMBER, true, true);
        ui.control(root, 'minus', '降低战斗速度', 342, 38, 42, () => {
            this.speed = Math.max(1, this.speed - 1);
            this.refresh();
        });
        ui.control(root, 'plus', '提高战斗速度', 436, 38, 42, () => {
            this.speed = Math.min(3, this.speed + 1);
            this.refresh();
        });
        this.pauseIcon = ui.control(root, 'pause', '暂停或继续', 499, 38, 49, () => {
            this.paused = !this.paused;
            this.refresh();
        });

        this.forecast = new WavePanel(ui, root, this.model, () => {
            if (!this.paused && this.model.callNextWave()) {
                this.feedback.play('deploy');
                this.refresh();
            }
        });
        ui.panel(root, 'card', 256, 87, 274, 65, '#fffffff5');
        this.objectiveIcon = ui.icon(root, 'target', 281, 115, 31);
        this.objectiveTitle = label(root, '', 303, 104, 108, 15, INK, false, true);
        this.objectiveProgress = label(root, '', 303, 123, 103, 14, BLUE, false, true);
        this.objectiveBar = ui.meter(root, 'progress', 301, 134, 101, 9);
        this.objectiveFace = ui.panel(root, 'steel', 409, 96, 111, 47);
        this.objectiveReward = label(root, '', 464, 119, 97, 14, AMBER, true, true);
        button(root, '领取任务奖励', 406, 92, 117, 54, () => {
            const kind = this.model.objective.kind;
            const reward = this.model.claimObjective();
            if (!reward) return;
            this.actions.claimed(kind, reward);
            this.feedback.play('reward');
            this.notify('任务奖励  ·  金矿 +' + reward);
            this.refresh();
        }, this.objectiveFace);

        this.adButton = nodeAt(root, '广告奖励', 10, 160, 105, 62);
        const ad = ui.panel(this.adButton, 'card', 0, 0, 105, 62);
        ui.icon(this.adButton, 'video', 24, 20, 25);
        label(this.adButton, '广告补给', 40, 20, 59, 13, INK, false, true);
        this.adAmount = label(this.adButton, '', 52, 43, 91, 15, AMBER, true, true);
        button(this.adButton, '领取广告奖励', 0, 0, 105, 62, () => {
            const reward = this.model.claimAdReward();
            if (!reward) return;
            this.feedback.play('reward');
            this.notify((reward.kind === 'ore' ? '金矿 +' : '人口上限 +') + reward.amount);
            this.refresh();
        }, ad);
    }

    private makePausePanel() {
        // Leave the economy console usable while the player plans the next deployment.
        const { ui, centerY } = this;
        const panel = this.pausePanel = nodeAt(this.root, '暂停操作', 0, 0, WIDTH, this.fieldBottom);
        ui.picture(panel, 'shade', 0, TOP, WIDTH, this.fieldBottom - TOP, '#5e698a97');
        const y = centerY - 104;
        ui.panel(panel, 'frame', 63, y, 414, 249);
        label(panel, '战斗暂停', 270, y + 37, 300, 24, INK, true, true);
        label(panel, '暂停期间可以雇佣部队和研究升级', 270, y + 73, 361, 15, MUTED, true);
        ui.action(panel, '本局战报', 'blue', 85, y + 97, 180, 55, () => this.openPanel('report'), '本局战报', 17);
        ui.action(panel, '游戏设置', 'steel', 275, y + 97, 180, 55, () => this.openPanel('settings'), '游戏设置', 17);
        ui.action(panel, '退出本局', 'steel', 85, y + 165, 180, 55, () => this.confirmExit(), '退出本局', 17);
        ui.action(panel, '继续战斗', 'amber', 275, y + 165, 180, 55, () => {
            this.paused = false;
            this.refresh();
        }, '继续战斗', 19);
    }

    private openPanel(kind: 'report' | 'settings') {
        this.panel = kind;
        const close = () => {
            this.panel = undefined;
            if (kind === 'settings') this.actions.layout();
        };
        if (kind === 'report') battleReport(this.ui, this.root, this.height, this.model, close);
        else settings(this.ui, this.root, this.height, this.feedback, close, () => {
            this.savePreferences();
            this.actions.layout();
        });
    }

    private makeConsole() {
        const { ui, model } = this;
        const root = nodeAt(this.root, '战斗控制台', 0, this.fieldBottom, WIDTH, CONSOLE_HEIGHT);
        ui.picture(root, 'shade', 0, 0, WIDTH, CONSOLE_HEIGHT + 150);
        ui.panel(root, 'frame', -4, -3, WIDTH + 8, CONSOLE_HEIGHT + 12);
        ui.panel(root, 'card', 13, 10, 182, 63);
        ui.icon(root, 'armor', 34, 32, 25);
        label(root, '基地 Lv.' + model.levels.base, 52, 31, 69, 14, INK, false, true);
        this.baseHealth = label(root, '', 151, 31, 72, 15, MINT, true, true);
        this.healthBar = ui.meter(root, 'health', 24, 47, 160, 15);
        ui.panel(root, 'card', 197, 10, 91, 63);
        ui.icon(root, 'capacity', 221, 31, 25);
        label(root, '人口', 240, 31, 41, 14, MUTED, false, true);
        this.population = label(root, '', 242, 53, 76, 16, MINT, true, true);
        const stock = (key: 'ore' | 'oil', x: number, w: number) => {
            ui.panel(root, 'card', x, 10, w, 63);
            ui.icon(root, key, x + 23, 31, 25, 25);
            const total = label(root, '', x + 41, 31, w - 48, 17, key === 'ore' ? AMBER : BLUE, false, true);
            const rate = label(root, '', x + w / 2, 53, w - 13, 14, MUTED, true);
            return [total, rate];
        };
        [this.ore, this.oreIncome] = stock('ore', 290, model.oilUnlocked ? 117 : 237);
        if (model.oilUnlocked) [this.oil, this.oilIncome] = stock('oil', 409, 118);
        this.noticeIcon = ui.icon(root, 'beacon', 31, 88, 20);
        this.notice = label(root, '', 50, 89, 471, 14, AMBER, false, true);
        const recruits: Upgrade[] = ['capacity', 'miner'];
        if (model.oilUnlocked) recruits.push('driller');
        recruits.push(...model.unitOptions);
        const list = (tab: Tab, keys: Upgrade[]) => new UpgradeList(ui, root, model, tab, false,
            keys, 102, 206, this.lists?.[tab].scroll.getScrollOffset().y ?? 0, SCALE,
            key => this.purchase(key), key => this.inspect(key));
        this.lists = { recruit: list('recruit', recruits), research: list('research', model.researchOptions) };

        const tab = (key: Tab, title: string, icon: ArtKey, x: number) => {
            const face = ui.panel(root, 'steel', x, 315, 253, 58);
            const picture = ui.icon(root, icon, x + 90, 343, 35);
            const text = label(root, title, x + 151, 343, 82, 22, INK, true, true);
            button(root, title + '页卡', x, 312, 253, 65, () => this.switchTab(key), face);
            return { face, text, icon: picture };
        };
        this.tabs = { research: tab('research', '研究', 'research', 13), recruit: tab('recruit', '雇佣', 'rifle', 274) };
        this.batchControl = nodeAt(root, '研究批量', 151, 321, 105, 46);
        const mode = ui.panel(this.batchControl, 'blue', 0, 0, 105, 46);
        this.batchText = label(this.batchControl, '', 43, 22, 70, 19, INK, true, true);
        ui.icon(this.batchControl, 'arrow', 82, 22, 15);
        button(this.batchControl, '切换研究数量', -3, -6, 111, 58, () => {
            if (model.canBatchResearch) {
                this.quantity = researchQuantities[(researchQuantities.indexOf(this.quantity) + 1) % researchQuantities.length];
                this.notify('每次研究 ' + this.quantity + ' 级，免费研究和一次性科技仍单独购买');
            } else this.notify('免费研究事件期间，每次研究 1 级');
            this.feedback.play('tap');
            this.refresh();
        }, mode);
    }

    private inspect(key: SoldierKind) {
        if (this.model.finished || this.leaving) return;
        this.inspected = key;
        showUnitDetails(this.ui, this.root, this.height, this.model, key, {
            close: () => { this.inspected = undefined; },
        });
    }

    private switchTab(tab: Tab) {
        this.tab = tab;
        const research = tab === 'research';
        this.batchControl.active = research;
        this.tabs.research.icon.node.setPosition(research ? 54 : 103, -343);
        this.tabs.research.text.node.setPosition(research ? 108 : 164, -343);
        for (const name of ['research', 'recruit'] as const) {
            const active = tab === name;
            this.lists![name].container.active = active;
            this.ui.skin(this.tabs[name].face, active ? 'amber' : 'steel', 253, 58);
            this.tabs[name].text.color = color(active ? DARK : INK);
        }
        this.refresh();
    }

    private purchase(key: Upgrade) {
        const steps = this.model.researchSteps(key, this.quantity);
        const failure = this.model.buy(key, steps);
        const success = steps > 1 ? '已升 ' + steps + ' 级' : this.tab === 'research' || key === 'capacity' ? '升级完成' : '已雇佣';
        const bonus = this.model.purchaseBonus;
        this.notify(failure || upgrades[key].title + ' · ' + success + (bonus ? ' · ' + bonus : ''));
        if (!failure) {
            this.feedback.play(this.tab === 'research' ? 'upgrade' : 'deploy', 165);
            if (this.model.researchComplete(key)) {
                this.actions.layout();
                return;
            }
            this.art.draw(this.model, this.feedback.prefs.numbers);
        }
        this.refresh();
    }

    private refresh() {
        const { model, ui } = this;
        const upcoming = model.wave + (model.preparing && !model.finished ? 1 : 0);
        this.wave.string = `第 ${model.wave === 0 ? 0 : upcoming} / ${finalWave} 波`;
        this.waveStatus.string = model.won ? '已通关' : this.paused ? '已暂停' : model.preparing
            ? (model.wave > 0 ? '下波来袭  ' : '来袭倒计时  ') + Math.max(0, Math.ceil(model.timer)) + ' 秒'
            : '剩余敌人  ' + (model.enemies.length + model.remaining);
        this.waveBar.spriteFrame = ui.frame(model.preparing ? 'waveFill' : 'progressFill');
        setFill(this.waveBar, model.waveProgress);
        this.forecast.refresh(this.paused);
        this.speedText.string = this.speed + '×';
        this.pauseIcon.spriteFrame = ui.frame(this.paused ? 'play' : 'pause');
        this.pausePanel.active = this.paused && !model.finished && !this.withdrawn;
        this.population.string = `${model.population} / ${model.capacity}`;
        this.population.color = color(model.population >= model.capacity ? AMBER : MINT);
        this.baseHealth.string = `${Math.ceil(model.hp)} / ${model.maxHp}`;
        const hp = model.hp / model.maxHp;
        this.baseHealth.color = color(hp < 0.3 ? RED : MINT);
        this.healthBar.spriteFrame = ui.frame(hp < 0.3 ? 'danger' : 'healthFill');
        setFill(this.healthBar, hp);
        this.ore.string = inventory(model.ore);
        this.oreIncome.string = `金矿 +${Number(model.oreRate.toFixed(1))} / 秒`;
        if (this.oil && this.oilIncome) {
            this.oil.string = inventory(model.oil);
            this.oilIncome.string = `石油 +${Number(model.oilRate.toFixed(1))} / 秒`;
        }
        const ad = model.adReward;
        this.adButton.active = !!ad;
        if (ad) this.adAmount.string = '+' + ad.amount + (ad.kind === 'ore' ? ' 金矿' : ' 人口');
        const task = model.objective;
        if (task.ready && !this.ready) this.feedback.play('notice');
        this.ready = task.ready;
        const seconds = Math.ceil(task.cooldown);
        this.objectiveIcon.spriteFrame = ui.frame(seconds ? 'clock' : 'target');
        this.objectiveTitle.string = seconds ? '下个任务' : task.label;
        this.objectiveProgress.string = seconds
            ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
            : amount(task.progress) + ' / ' + amount(task.goal);
        this.objectiveReward.string = task.ready ? '领取 +' + amount(task.ore) :
            seconds ? '已领 +' + amount(task.ore) : '+' + amount(task.ore) + ' 金矿';
        this.objectiveReward.color = color(task.ready ? DARK : seconds ? MINT : AMBER);
        const face = task.ready ? 'amber' : 'steel';
        if (this.objectiveFace.spriteFrame !== ui.frame(face)) ui.skin(this.objectiveFace, face, 111, 47);
        this.objectiveBar.spriteFrame = ui.frame(seconds ? 'waveFill' : 'progressFill');
        setFill(this.objectiveBar, seconds ? 1 - task.cooldown / task.cooldownLength : task.progress / task.goal);
        const notice = this.messageTime > 0;
        const supply = model.wave > 0 && model.preparing && !model.finished && model.timer <= 4;
        this.noticeIcon.spriteFrame = ui.frame(notice ? 'drone' : supply ? 'supplies' : 'beacon');
        this.notice.color = color(notice ? INK : supply ? MINT : AMBER);
        if (notice) this.notice.string = this.message;
        else if (model.needsAirDefense) {
            this.noticeIcon.spriteFrame = ui.frame('flyer');
            this.notice.color = color(RED);
            this.notice.string = '有飞行怪  ·  请雇佣喷火兵、防空战车或飞机';
        } else if (model.forecast.boss && (model.preparing || model.boss)) {
            this.notice.string = model.forecast.name + '  ·  ' + model.forecast.hint;
        } else if (model.preparing && model.wave === 0 && !this.paused) {
            this.notice.string = '先雇佣机枪兵，人口满后点击购买人口扩充队伍';
        } else if (model.preparing && model.wave > 10 && model.forecast.formation !== 'standard') {
            this.notice.string = model.forecast.name + '  ·  ' + model.forecast.hint;
        } else if (supply) {
            const { ore, oil } = model.waveSupply(upcoming);
            this.notice.string = '下波补给  ·  金矿 +' + amount(ore) + (model.oilUnlocked ? '    石油 +' + amount(oil) : '');
        } else this.notice.string = '随机事件  ·  ' + model.eventDescription;
        if (!model.canBatchResearch) this.quantity = 1;
        this.batchText.string = '×' + this.quantity;
        this.lists![this.tab].refresh(this.quantity);
        if ((model.finished || this.withdrawn) && !this.results) this.showResults();
    }

    private confirmExit() {
        this.leaving = true;
        const root = this.ui.overlay(this.root, '退出确认', WIDTH, this.height);
        const cleared = this.model.clearedWaves;
        const h = cleared ? 420 : 296;
        const y = (this.height - h) / 2;
        this.ui.panel(root, 'frame', 39, y, 462, h);
        this.ui.icon(root, 'beacon', 270, y + 59, 61);
        label(root, '确认退出本局？', 270, y + 120, 400, 25, INK, true, true);
        label(root, cleared ? '已守住 ' + cleared + ' 波，下次从第 0 波重新开始' : '本局不会结算奖励，下次战斗将从第 0 波开始。',
            270, y + 166, 404, 16, MUTED, true);
        if (cleared) {
            const reward = this.model.settlement;
            const summary = '金币 +' + inventory(reward.gold) + '    图纸 +' + inventory(reward.blueprints)
                + (reward.oil ? '    石油 +' + inventory(reward.oil) : '');
            label(root, summary, 270, y + 210, 414, 17, AMBER, true, true);
            this.ui.action(root, '结束并结算', 'amber', 66, y + 241, 408, 62, () => {
                if (this.settlement || !this.leaving) return;
                this.leaving = false;
                this.withdrawn = true;
                root.active = false;
                root.destroy();
                this.refresh();
            });
        }
        this.ui.action(root, cleared ? '放弃奖励退出' : '退出本局', 'red', 66, y + h - 90, 193, 59, this.actions.home, '确认退出');
        this.ui.action(root, '留在战场', 'jade', 281, y + h - 90, 193, 59, () => {
            this.leaving = false;
            root.active = false;
            root.destroy();
        });
    }

    private showResults() {
        const { ui, model } = this;
        const cleared = model.clearedWaves;
        if (!this.settlement) this.feedback.play(model.won || this.withdrawn ? 'clear' : 'lost');
        const loot = this.settlement ?? (this.settlement = this.actions.settle());
        const root = this.results = ui.overlay(this.root, '战斗结算', WIDTH, this.height);
        const camps = this.actions.opened();
        const extra = camps.length ? 84 : 0;
        const y = (this.height - 652 - extra) / 2;
        ui.panel(root, 'frame', 28, y, 484, 652 + extra);
        ui.icon(root, model.won ? 'rank' : this.withdrawn ? 'medal' : 'skull', 270, y + 67, 154, 87);
        label(root, model.won ? '防守成功' : this.withdrawn ? '本局已结算' : '基地失守',
            270, y + 141, 420, 33, model.won || this.withdrawn ? AMBER : INK, true, true);
        label(root, `通关 ${cleared} 波     ·     击退 ${model.kills} 个敌人`, 270, y + 186, 420, 18, MUTED, true);
        ui.panel(root, 'card', 57, y + 222, 426, 122);
        const rewards: [ArtKey, number, string][] = [['coin', loot.gold, '金币'], ['plan', loot.blueprints, '图纸']];
        if (model.oilUnlocked) rewards.push(['oil', loot.oil, '石油']);
        rewards.forEach(([key, value, title], i) => {
            const x = 60 + (i + 0.5) * 420 / rewards.length;
            ui.icon(root, key, x, y + 263, 48);
            label(root, title + ' +' + amount(value), x, y + 312, 128, 16, AMBER, true, true);
        });
        const leader = model.combat.breakdown[0];
        const title = leader ? '伤害最高  ·  ' + upgrades[leader.kind].title.split(' · ')[1] + '  ' + inventory(Math.round(leader.damage))
            : '本局未造成伤害';
        label(root, title, 270, y + 373, 420, 17, BLUE, true, true);
        if (camps.length) {
            const w = (432 - 8 * (camps.length - 1)) / camps.length;
            camps.forEach((key, i) => {
                const x = 54 + i * (w + 8);
                const face = ui.panel(root, 'card', x, y + 398, w, 74, '#acf2d4');
                const textX = x + w / 2 + 21;
                ui.icon(root, key, x + w / 2 - 43, y + 434, 45);
                label(root, buildings[key].name, textX, y + 421, w - 55, 17, MINT, true, true);
                label(root, '前往建设', textX, y + 447, w - 55, 14, AMBER, true, true);
                button(root, '前往建设' + buildings[key].name, x, y + 398, w, 74, () => this.actions.inspectCamp(key), face);
            });
        }
        const top = y + extra;
        ui.action(root, '查看本局战报', 'blue', 92, top + 401, 356, 58, () => this.openPanel('report'), '本局战报');
        ui.action(root, '重新部署', 'amber', 92, top + 474, 356, 67, this.actions.restart, '重新部署', 22);
        ui.action(root, '返回主界面', 'steel', 92, top + 552, 356, 58, this.actions.home);
    }
}
