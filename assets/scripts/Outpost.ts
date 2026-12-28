import {
    _decorator, Component, Game, Label, Node, ResolutionPolicy, ScrollView, Texture2D, game, screen, sys, view,
} from 'cc';
import { BattleScreen } from './BattleScreen';
import { Building, buildings, buildingKeys, buildingUpgrade, openedCamps } from './Buildings';
import { Feedback } from './Feedback';
import { settings, guide } from './FieldGuide';
import { achievementPanel, dailyPanel } from './DailyTasks';
import { passCursor, passPanel } from './PassPanel';
import { skillLevels } from './UnitSkills';
import {
    achievements, claimAchievement, claimPass, DailyKey, DailyTasks, passRewards, passSummary, passTracks, PassTrack, Prize,
    startingWallet,
} from './Rewards';
import { battlefieldWidth as WIDTH, Defense, designWidth as DESIGN_WIDTH, finalWave, isSoldierKind, SoldierKind, Upgrade, upgrades } from './Defense';
import { showUnitDetails } from './UnitDetails';
import { Tab, UpgradeList } from './UpgradeList';
import { AMBER, ArtKey, BLUE, button, color, DARK, INK, inventory, label, launchScreen, MINT, MUTED, nodeAt, setFill, Visuals } from './Visuals';

const { ccclass } = _decorator;
const DESIGN_HEIGHT = 1280;
const SCALE = DESIGN_WIDTH / WIDTH;
const GAME_NAME = '无限冲锋';
const NAV_HEIGHT = 95;
const offlineMinute = 60_000;
const offlineLimit = 8 * 60 * offlineMinute;
const profileCheckpointSeconds = 15;
const homeTabs = [
    { title: '商店', icon: 'shop' },
    { title: '升级', icon: 'upgrade' },
    { title: '建筑', icon: 'build' },
] as const;
type HomeTab = typeof homeTabs[number]['title'];
const campEffects = [
    '开放攻击力和攻速研究',
    '自动激活兵种科技，开放上限 30 级的科技 I',
    '攻击力、攻速、移速 +20%',
    '第 2 项科技 · 兵种上限 50 级',
    '射程 +1',
];
type Page = HomeTab | '任务' | '通行证' | '离线奖励';

@ccclass('Outpost')
export class Outpost extends Component {
    @_decorator.property(Texture2D)
    private launchArt: Texture2D | null = null;
    private loading?: ReturnType<typeof launchScreen>;
    private loadProgress = 0;
    private loadFailed = false;
    private ui!: Visuals;
    private surface!: Node;
    private height = DESIGN_HEIGHT / SCALE;
    private top = 0;
    private bottom = 0;
    private lastSize = '';
    private homeTab?: Page;
    private fromShop = false;
    private battle?: BattleScreen;
    private feedback = new Feedback();
    private homePanel?: 'settings' | 'guide';
    private daily = new DailyTasks();
    private achievementClaims = new Set<number>();
    private taskScroll?: ScrollView;
    private lastKills = 0;
    private lastCleared = 0;
    private offlineTime = 0;
    private hiddenAt?: number;
    private checkpointClock = 0;
    private taskTab: '每日任务' | '成就' = '每日任务';
    private upgradeTab: Tab = 'research';
    private selectedUnit?: SoldierKind;
    private upgradeView?: { list: UpgradeList; message: Label };
    private balances: { coin?: Label; oil?: Label } = {};
    private profile = new Defense(() => 0);
    private upgradeMessage = '';
    private blueprints = startingWallet.blueprints;
    private selectedBuilding?: Building;
    private buildingMessage = '';
    private bestClearedWave = 0;
    private passClaims = new Set<string>();
    private passScroll?: ScrollView;
    private pageNotice = '';
    private glint?: Node;
    private markers: { node: Node; y: number }[] = [];
    private idleTime = 0;

    start() {
        if (typeof document !== 'undefined') document.title = GAME_NAME;
        this.loadProfile();
        this.feedback.load(this.node);
        this.saveProfile();
        game.on(Game.EVENT_HIDE, this.onGameHide, this);
        game.on(Game.EVENT_SHOW, this.onGameShow, this);
        screen.on('window-resize', this.onResize, this);
        this.loadArt();
    }

    private showLaunch() {
        const total = this.measureScreen();
        this.loading?.destroy();
        this.loading = launchScreen(this.node, this.launchArt, GAME_NAME, DESIGN_WIDTH, total * SCALE,
            this.bottom * SCALE, () => this.loadArt());
        this.loading.update(this.loadProgress, this.loadFailed);
    }

    private async loadArt() {
        this.loadProgress = 0;
        this.loadFailed = false;
        this.showLaunch();
        let finished = false;
        try {
            this.ui = await Visuals.load(progress => {
                if (!finished && this.isValid) {
                    this.loadProgress = progress;
                    this.loading?.update(progress, false);
                }
            });
        } catch (error) {
            if (!this.isValid) return;
            console.error('美术资源加载失败', error);
            this.loadFailed = true;
            this.loading?.update(this.loadProgress, true);
            return;
        } finally {
            finished = true;
        }
        if (!this.isValid) {
            this.ui.destroy();
            return;
        }
        this.loading?.destroy();
        this.loading = undefined;
        this.layout();
    }

    private loadProfile() {
        this.profile.ore = startingWallet.gold;
        this.profile.oil = startingWallet.oil;
        try {
            const raw = sys.localStorage.getItem('border-outpost.upgrades.v1');
            if (!raw) return;
            const data = JSON.parse(raw);
            this.feedback.restore(data.preferences);
            if (typeof data.research === 'string') this.profile.restore(data.research);
            this.daily.restore(data.daily);
            if (Number.isSafeInteger(data.offlineTime) && data.offlineTime >= 0) {
                this.offlineTime = Math.min(offlineLimit, data.offlineTime);
            }
            if (Number.isSafeInteger(data.lastActiveAt) && data.lastActiveAt > 0) {
                this.accrueOfflineTime(data.lastActiveAt);
            }
            if (Number.isSafeInteger(data.blueprints) && data.blueprints >= 0) this.blueprints = data.blueprints;
            if (Number.isSafeInteger(data.bestClearedWave) && data.bestClearedWave >= 0 && data.bestClearedWave <= finalWave) {
                this.bestClearedWave = data.bestClearedWave;
            }
            if (Array.isArray(data.achievements)) {
                this.achievementClaims = new Set(achievements.map(row => row.wave).filter(wave => data.achievements.includes(wave)));
            }
            if (Array.isArray(data.passClaims)) {
                const validClaims = passRewards.flatMap(reward => passTracks.map(track => `${reward.wave}:${track}`));
                this.passClaims = new Set(validClaims.filter(key => data.passClaims.includes(key)));
            }
            for (const key of Object.keys(upgrades) as Upgrade[]) {
                if (!isSoldierKind(key)) continue;
                const level = data.units?.[key];
                if (Number.isSafeInteger(level) && level > 0) {
                    this.profile.unitUpgrades[key] = Math.min(level, skillLevels[skillLevels.length - 1]);
                }
            }
        } catch { /* Use the available profile when local storage is unavailable. */ }
    }

    private saveProfile() {
        try {
            sys.localStorage.setItem('border-outpost.upgrades.v1', JSON.stringify({
                research: this.profile.serialize(), units: this.profile.unitUpgrades, daily: this.daily.save, achievements: [...this.achievementClaims],
                preferences: this.feedback.prefs,
                blueprints: this.blueprints, bestClearedWave: this.bestClearedWave, passClaims: [...this.passClaims],
                offlineTime: this.offlineTime, lastActiveAt: this.hiddenAt ?? Date.now(),
            }));
        } catch { /* Keep upgrades available for the current session. */ }
    }

    onDestroy() {
        game.off(Game.EVENT_HIDE, this.onGameHide, this);
        game.off(Game.EVENT_SHOW, this.onGameShow, this);
        screen.off('window-resize', this.onResize, this);
        this.saveProfile();
        this.loading?.destroy();
        this.ui?.destroy();
        this.feedback.destroy();
    }

    update(delta: number) {
        if (this.hiddenAt !== undefined) return;
        this.checkpointClock += delta;
        if (this.checkpointClock >= profileCheckpointSeconds) {
            this.checkpointClock = 0;
            if (this.daily.refresh() && !this.battle && this.ui) { this.pageNotice = ''; this.layout(); }
            this.saveProfile();
        }
        if (!this.battle) {
            this.idleTime += delta;
            if (this.glint) {
                const t = Math.min(1, (this.idleTime % 4) / 0.8);
                const size = 0.01 + Math.sin(t * Math.PI);
                this.glint.setScale(size, size, 1);
                this.glint.angle = t * 90;
            }
            for (const { node, y } of this.markers) node.setPosition(node.position.x, y + 2 * Math.sin(this.idleTime * 4));
            return;
        }
        this.battle.update(delta);
        if (this.recordBattleProgress(this.battle.model)) this.saveProfile();
    }

    private recordBattleProgress(model: Defense) {
        const cleared = model.clearedWaves;
        this.daily.advance(model.kills - this.lastKills, cleared - this.lastCleared);
        this.lastKills = model.kills;
        this.lastCleared = cleared;
        if (cleared <= this.bestClearedWave) return false;
        this.bestClearedWave = cleared;
        return true;
    }

    private accrueOfflineTime(since: number, now = Date.now()) {
        this.offlineTime = Math.min(offlineLimit, this.offlineTime + Math.max(0, now - since));
    }

    private onGameHide() {
        if (this.hiddenAt !== undefined) return;
        this.hiddenAt = Date.now();
        this.battle?.pauseForBackground();
        this.saveProfile();
    }

    private onGameShow() {
        if (this.hiddenAt === undefined) return;
        this.accrueOfflineTime(this.hiddenAt);
        this.hiddenAt = undefined;
        if (this.daily.refresh()) this.pageNotice = '';
        this.saveProfile();
        if (!this.battle && this.ui) this.layout();
    }

    private get offlineGold() {
        return Math.floor(this.offlineTime / offlineMinute);
    }

    private claimOfflineReward() {
        const gold = this.offlineGold;
        if (!gold) return;
        this.offlineTime -= gold * offlineMinute;
        this.profile.ore += gold;
        this.feedback.play('reward');
        this.pageNotice = '已领取 ' + gold + ' 金币';
        this.saveProfile();
        this.layout();
    }

    private onResize() {
        const { width, height } = screen.windowSize;
        if (!width || !height || this.lastSize === width + 'x' + height) return;
        if (this.ui) this.layout();
        else if (this.loading) this.showLaunch();
    }

    private measureScreen() {
        const { width, height } = screen.windowSize;
        const size = width + 'x' + height;
        const total = Math.round(Math.max(DESIGN_HEIGHT / SCALE, WIDTH * height / Math.max(1, width)));
        if (size !== this.lastSize) {
            this.lastSize = size;
            view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT,
                total > DESIGN_HEIGHT / SCALE ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.SHOW_ALL);
        }
        const safe = sys.getSafeAreaRect(false);
        const spare = Math.max(0, total - 890);
        this.top = Math.min(spare * 0.62, Math.max(0, Math.round(total - (safe.y + safe.height) / SCALE)));
        this.bottom = Math.min(spare - this.top, Math.max(0, Math.round(safe.y / SCALE)));
        this.height = total - this.top - this.bottom;
        return total;
    }

    private layout(reset = false) {
        const passPosition = !reset && this.homeTab === '通行证' && this.passScroll
            ? passCursor(this.height - NAV_HEIGHT, this.passScroll.getScrollOffset().y) : undefined;
        const upgradeOffset = !reset && this.homeTab === '升级' ? this.upgradeView?.list.scroll.getScrollOffset().y ?? 0 : 0;
        const taskOffset = !reset && this.homeTab === '任务' ? this.taskScroll?.getScrollOffset().y : undefined;
        this.taskScroll = this.passScroll = this.upgradeView = undefined;
        this.balances = {};
        const total = this.measureScreen();
        const previous = this.surface;
        if (previous) previous.active = false;
        this.glint = undefined;
        this.markers.length = 0;
        this.surface = nodeAt(this.node, this.battle ? '战斗界面' : '主界面',
            -DESIGN_WIDTH / 2, (-total / 2 + this.top) * SCALE, WIDTH, this.height);
        this.surface.setScale(SCALE, SCALE, 1);
        if (this.battle) this.battle.mount(this.surface, this.height);
        else this.makeHome(passPosition, upgradeOffset, taskOffset);
        previous?.destroy();
    }

    private navigate(page?: Page, building?: Building) {
        this.homePanel = undefined;
        this.feedback.play('tap');
        this.fromShop = this.homeTab === '商店' && (page === '通行证' || page === '离线奖励');
        this.homeTab = page;
        this.selectedUnit = undefined;
        this.selectedBuilding = building;
        this.upgradeMessage = this.buildingMessage = this.pageNotice = '';
        if (page === '任务') this.taskTab = this.hasAchievement && !this.hasDaily ? '成就' : '每日任务';
        this.layout(true);
    }

    private back() {
        this.navigate(this.fromShop ? '商店' : undefined);
    }

    private startBattle() {
        this.homePanel = undefined;
        this.feedback.play('deploy');
        this.lastCleared = this.lastKills = 0;
        const model = new Defense();
        model.applyPermanentUpgrades(this.profile);
        const bestBefore = this.bestClearedWave;
        this.homeTab = undefined;
        this.battle = new BattleScreen(this.ui, model, {
            home: () => {
                this.saveProfile();
                this.battle = undefined;
                this.navigate();
            },
            restart: () => this.startBattle(),
            opened: () => openedCamps(this.profile.levels, bestBefore, model.clearedWaves),
            inspectCamp: key => {
                this.battle = undefined;
                this.navigate('建筑', key);
            },
            layout: () => this.layout(),
            claimed: (kind, ore) => {
                this.daily.record(kind, ore);
                this.saveProfile();
            },
            settle: () => {
                const { gold, oil, blueprints } = model.settlement;
                this.recordBattleProgress(model);
                this.profile.ore += gold;
                this.profile.oil += oil;
                this.blueprints += blueprints;
                this.saveProfile();
                return { gold, oil, blueprints };
            },
        }, this.feedback, () => this.saveProfile());
        this.layout(true);
    }

    private get hasDaily() { return this.daily.missions.some(row => row.ready); }
    private get hasAchievement() {
        return achievements.some(row => row.wave <= this.bestClearedWave && !this.achievementClaims.has(row.wave));
    }
    private get readyRewardIndex() {
        return passSummary(this.bestClearedWave, this.passClaims).first;
    }

    private makeHome(passPosition: number | undefined, upgradeOffset: number, taskOffset: number | undefined) {
        if (this.daily.refresh()) this.pageNotice = '';
        const { ui, surface: root } = this;
        const offline = this.homeTab === '离线奖励';
        const page = offline ? (this.fromShop ? '商店' : undefined) : this.homeTab;
        const navTop = this.height - NAV_HEIGHT;
        const fullHeight = this.height + this.top + this.bottom;
        if (!page) {
            // Keep the outpost, road and foreground troops aligned with the controls on tall screens.
            const w = Math.max(WIDTH, fullHeight * 9 / 16);
            ui.picture(root, 'frontier', (WIDTH - w) / 2, -this.top, w, fullHeight);
            this.makeLanding(root, fullHeight, navTop);
        } else {
            ui.picture(root, 'hangar', 0, -this.top, WIDTH, fullHeight);
            this.makePageHeader(root, page);
            switch (page) {
                case '商店': this.makeShop(root, navTop); break;
                case '任务': this.makeTaskPanel(root, navTop, taskOffset); break;
                case '升级': this.makeUpgradePanel(root, navTop, upgradeOffset); break;
                case '建筑': this.makeBuildingMap(root, navTop); break;
                case '通行证': this.makePassPanel(root, navTop, passPosition); break;
            }
        }
        this.makeNavigation(root, navTop);
        if (offline) this.makeOfflinePanel(root);
        if (page === '建筑' && this.selectedBuilding) this.makeBuildingDetails(root, this.selectedBuilding);
        if (page === '升级' && this.selectedUnit) this.makeUnitDetails(root, this.selectedUnit);
        if (this.homePanel) {
            const close = () => { this.homePanel = undefined; this.layout(); };
            if (this.homePanel === 'guide') guide(ui, root, this.height, this.profile, this.bestClearedWave, close);
            else settings(ui, root, this.height, this.feedback, close, () => { this.saveProfile(); this.layout(); });
        }
    }

    private wallet(root: Node, x: number, y: number, w: number, icon: ArtKey, value: string, tint: string) {
        this.ui.panel(root, 'slot', x, y, w, 40, '#ffffffef');
        this.ui.icon(root, icon, x + 20, y + 19, 32, 32);
        const text = label(root, value, x + w / 2 + 15, y + 20, w - 42, 17, tint, true, true);
        if (icon === 'coin' || icon === 'oil') this.balances[icon] = text;
    }

    private makeLanding(root: Node, fullHeight: number, navTop: number) {
        const ui = this.ui;
        const oil = this.profile.oilUnlocked;
        this.wallet(root, 16, 17, oil ? 129 : 175, 'trophy', '第 ' + this.bestClearedWave + ' 波', INK);
        this.wallet(root, oil ? 150 : 198, 17, oil ? 125 : 159, 'coin', inventory(this.profile.ore), AMBER);
        if (oil) this.wallet(root, 280, 17, 120, 'oil', inventory(this.profile.oil), MINT);
        this.wallet(root, oil ? 405 : 364, 17, oil ? 119 : 160, 'plan', inventory(this.blueprints), BLUE);
        const titleY = Math.max(151, fullHeight * 0.165 - this.top);
        ui.icon(root, 'logo', 270, titleY, 351);
        this.glint = ui.icon(root, 'spark', 417, titleY - 45, 24).node;
        for (const [key, icon, title, x] of [['guide', 'manual', '作战手册', 48], ['settings', 'gear', '游戏设置', 492]] as const) {
            ui.panel(root, 'slot', x - 27, titleY - 26, 54, 54, '#ffffffbf');
            ui.control(root, icon, title, x, titleY, 43, () => {
                this.homePanel = key;
                this.feedback.play('tap');
                this.layout();
            });
        }
        const y = fullHeight * 0.567 - this.top;
        const deploy = ui.panel(root, 'deploy', 126, y - 38, 288, 76);
        label(root, '战 斗', 270, y - 2, 169, 34, INK, true, true, 3);
        button(root, '战斗', 126, y - 38, 288, 76, () => this.startBattle(), deploy);

        const links = [
            { title: '任务', icon: 'daily', ready: this.hasDaily || this.hasAchievement },
            { title: '通行证', icon: 'pass', ready: this.readyRewardIndex >= 0 },
            { title: '离线奖励', icon: 'chest', ready: this.offlineGold > 0 },
        ] as const;
        links.forEach(({ title, icon, ready }, index) => {
            const x = 100 + index * 170, cy = navTop - 50;
            const face = ui.panel(root, 'card', x - 78, cy - 27, 156, 54, '#fffffff5');
            ui.icon(root, icon, x - 46, cy - 5, 57, 55);
            label(root, title, x + 23, cy, 90, 17, ready ? AMBER : INK, true, true);
            if (ready) this.markers.push({ node: ui.icon(root, 'alert', x + 68, cy - 21, 24).node, y: 21 - cy });
            button(root, title, x - 78, cy - 34, 156, 64, () => this.navigate(title), face);
        });
    }

    private makeNavigation(root: Node, y: number) {
        const ui = this.ui;
        ui.picture(root, 'shade', 0, y + 6, WIDTH, NAV_HEIGHT + this.bottom);
        ui.panel(root, 'card', -8, y, WIDTH + 16, NAV_HEIGHT + 10 + this.bottom, '#8b9fbe');
        for (const [i, tab] of homeTabs.entries()) {
            const x = 13 + i * 174;
            const active = this.homeTab === tab.title || (this.fromShop && tab.title === '商店');
            const face = ui.panel(root, active ? 'amber' : 'steel', x, y + 13, 166, 67);
            ui.icon(root, tab.icon, x + 44, y + 44, 46, 46);
            label(root, tab.title, x + 108, y + 45, 73, 21, active ? DARK : INK, true, true);
            const hasCamp = tab.title === '建筑' && openedCamps(this.profile.levels, 0, this.bestClearedWave)
                .some(key => !this.buildingOffer(key).reason);
            if (hasCamp || tab.title === '商店' && this.daily.available('free')) ui.icon(root, 'alert', x + 150, y + 22, 22);
            button(root, tab.title, x, y + 10, 166, 74, () => this.navigate(active ? undefined : tab.title), face);
        }
    }

    private makePageHeader(root: Node, page: Page) {
        const { ui, profile } = this;
        ui.picture(root, 'shade', 0, -this.top, WIDTH, 73 + this.top, '#fffffff5');
        ui.control(root, 'back', '返回', 37, 37, 47, () => this.back());
        label(root, page, 77, 37, 125, 25, INK, false, true);
        if (page === '升级' && profile.oilUnlocked) {
            this.wallet(root, 184, 17, 114, 'coin', inventory(profile.ore), AMBER);
            this.wallet(root, 301, 17, 109, 'oil', inventory(profile.oil), MINT);
            this.wallet(root, 413, 17, 113, 'plan', inventory(this.blueprints), BLUE);
        } else {
            this.wallet(root, 223, 17, 148, 'coin', inventory(profile.ore), AMBER);
            this.wallet(root, 378, 17, 148, 'plan', inventory(this.blueprints), BLUE);
        }
    }

    private banner(root: Node, key: 'armory' | 'sortie' | 'cargo' | 'missions', title: string, subtitle: string) {
        this.ui.picture(root, key, 0, 73, WIDTH, 133);
        label(root, title, 28, 122, 264, 26, INK, false, true, 1.6);
        label(root, subtitle, 29, 163, 249, 16, AMBER, false, true, 1.1);
    }

    private pair(root: Node, titles: readonly string[], icons: readonly ArtKey[], selected: number,
        onSelect: (index: number) => void) {
        titles.forEach((title, i) => {
            const x = 14 + 260 * i;
            const current = selected === i;
            const face = this.ui.panel(root, current ? 'amber' : 'steel', x, 219, 252, 57);
            this.ui.icon(root, icons[i], x + 80, 246, 34);
            label(root, title, x + 150, 246, 95, 20, current ? DARK : INK, true, true);
            button(root, title, x, 216, 252, 62, () => { if (!current) onSelect(i); }, face);
        });
    }

    private makeShop(root: Node, navTop: number) {
        const { ui, offlineGold, bestClearedWave: best } = this;
        const { free, ad: ads, next } = passSummary(best, this.passClaims);
        const available = free + ads + Number(offlineGold > 0);
        this.banner(root, 'cargo', '前线补给站', this.pageNotice || '每日 0 点刷新补给');
        const gap = 10;
        const cardH = Math.min(217, Math.floor((navTop - 454) / 2));
        const top = navTop - 16 - cardH * 2 - gap;
        const supplyY = 219, supplyH = top - 44 - supplyY;
        ui.panel(root, 'frame', 18, supplyY, 504, supplyH);
        const cy = supplyY + supplyH * 0.48;
        ui.icon(root, 'pad', 98, cy + 44, 126, 61);
        ui.icon(root, 'supplies', 98, cy - 11, 117, 104);
        label(root, '每日补给', 171, cy - 48, 179, 21, INK, false, true);
        label(root, this.daily.available('free') || this.daily.available('ad') ? '今日限定' : '明日再来',
            443, cy - 48, 112, 15, BLUE, true, true);
        passTracks.forEach((track, i) => {
            const x = 167 + i * 171;
            const ready = this.daily.available(track), ad = track === 'ad';
            ui.icon(root, 'coin', x + 47, cy - 7, 27);
            label(root, ad ? '+150' : '+50', x + 101, cy - 7, 85, 17, ready ? AMBER : MUTED, true, true);
            const title = ad ? '广告领取' : '免费领取';
            ui.action(root, ready ? title : '已领取', !ready ? 'steel' : ad ? 'amber' : 'jade', x, cy + 15, 156, 51,
                ready ? () => this.creditPrize(this.daily.supply(track)) : undefined, '每日补给' + title, 17);
        });
        label(root, available ? '有 ' + available + ' 份补给可领' : '离线奖励与通行证', 270, top - 27, 360, 15, MINT, true, true);
        const offers = [
            {
                title: '离线奖励', icon: 'chest', ready: offlineGold > 0,
                line: offlineGold ? '可领取 ' + offlineGold + ' 金币' : '离线每分钟积累 1 金币',
                progress: this.offlineTime / offlineLimit, status: offlineGold + ' / ' + offlineLimit / offlineMinute + ' 金币',
            },
            {
                title: '通行证', icon: 'pass', ready: free + ads > 0,
                line: free + ads ? '免费 ' + free + ' 份  ·  广告 ' + ads + ' 份'
                    : next ? '通关第 ' + next + ' 波解锁下一档' : '已领取全部通关奖励',
                progress: next ? best / next : 1, status: next ? best + ' / ' + next + ' 波' : '已解锁所有档位',
            },
        ] as const;
        offers.forEach((offer, i) => {
            const { title, icon, ready, line, progress, status } = offer;
            const y = top + (cardH + gap) * i;
            ui.panel(root, 'frame', 18, y, 504, cardH);
            const middle = y + cardH * 0.41;
            ui.icon(root, icon, 93, middle, 108, 93);
            label(root, title, 161, middle - 22, 167, 22, INK, false, true);
            label(root, line, 161, middle + 18, 214, 15, ready ? MINT : MUTED);
            const face = ui.panel(root, ready ? 'amber' : 'steel', 382, middle - 27, 115, 54);
            label(root, ready ? '去领取' : '查看', 439, middle - 1, 94, 17, ready ? DARK : INK, true, true);
            setFill(ui.meter(root, i ? 'progress' : 'wave', 45, y + cardH - 44, 300, 17), progress);
            label(root, status, 421, y + cardH - 36, 153, 15, i ? BLUE : AMBER, true, true);
            button(root, title, 18, y, 504, cardH, () => this.navigate(title), face);
        });
    }

    private creditPrize(prize?: Prize) {
        if (!prize) return;
        if (prize.kind === 'gold') this.profile.ore += prize.amount;
        else this.blueprints += prize.amount;
        this.feedback.play('reward');
        this.pageNotice = '已领取  ·  ' + (prize.kind === 'gold' ? '金币' : '设计图纸') + ' +' + inventory(prize.amount);
        this.saveProfile();
        this.layout();
    }

    private claimDaily(key: DailyKey) {
        if (this.daily.refresh()) {
            this.pageNotice = '新一天的任务已刷新';
            this.layout();
            return;
        }
        this.creditPrize(this.daily.claim(key));
    }

    private makeTaskPanel(root: Node, navTop: number, offset: number | undefined) {
        const { ui, taskTab, bestClearedWave: best } = this;
        this.banner(root, 'missions', '任务中心', '最高通关  ' + best + ' 波');
        const daily = taskTab === '每日任务';
        this.pair(root, ['每日任务', '成就'], ['daily', 'trophy'], daily ? 0 : 1, i => {
            this.taskTab = i === 0 ? '每日任务' : '成就';
            this.pageNotice = '';
            this.layout(true);
        });
        if (this.hasDaily) ui.icon(root, 'alert', 243, 228, 23);
        if (this.hasAchievement) ui.icon(root, 'alert', 502, 228, 23);
        if (daily) dailyPanel(ui, root, navTop, this.daily, this.pageNotice, key => this.claimDaily(key), () => this.startBattle());
        else this.taskScroll = achievementPanel(ui, root, navTop, best, this.achievementClaims, this.pageNotice,
            offset, SCALE, wave => this.creditPrize(claimAchievement(best, this.achievementClaims, wave)));
    }

    private makeOfflinePanel(parent: Node) {
        const { ui, height, offlineGold: gold } = this;
        const root = ui.overlay(parent, '离线奖励详情', WIDTH, height);
        const y = (height - 527) / 2;
        ui.panel(root, 'frame', 32, y, 476, 527);
        label(root, '离线奖励', 270, y + 51, 298, 26, INK, true, true);
        ui.control(root, 'close', '关闭离线奖励', 465, y + 45, 43, () => this.back());
        ui.icon(root, 'chest', 270, y + 165, 191, 162);
        ui.icon(root, 'coin', 214, y + 276, 35);
        label(root, '× ' + gold, 247, y + 276, 157, 27, AMBER, false, true);
        setFill(ui.meter(root, 'wave', 89, y + 313, 362, 19), this.offlineTime / offlineLimit);
        label(root, `已累计 ${Math.floor(gold / 60)} 小时 ${gold % 60} 分钟`, 270, y + 354, 431, 16, INK, true);
        label(root, this.pageNotice || '每离线 1 分钟获得 1 金币，最多累计 8 小时', 270, y + 387,
            420, 15, this.pageNotice ? MINT : MUTED, true);
        ui.action(root, gold ? '领取奖励' : this.pageNotice ? '已领取' : '暂无可领取奖励', gold ? 'amber' : 'steel',
            90, y + 424, 360, 64, gold ? () => this.claimOfflineReward() : undefined, '领取离线奖励', 20);
    }

    private claimPassReward(wave: number | 'allFree', track: PassTrack) {
        const result = claimPass(this.bestClearedWave, this.passClaims, wave, track);
        if (!result) return;
        this.feedback.play('reward');
        this.profile.ore += result.gold;
        this.blueprints += result.blueprints;
        this.pageNotice = '已领取 ' + result.count + ' 份' + (result.gold ? '   金币 +' + inventory(result.gold) : '')
            + (result.blueprints ? '   图纸 +' + inventory(result.blueprints) : '');
        this.saveProfile();
        this.layout();
    }

    private makePassPanel(root: Node, navTop: number, cursor: number | undefined) {
        this.banner(root, 'sortie', '通关奖励', '最高通关 ' + this.bestClearedWave + ' 波   ·   每 5 波一档');
        this.passScroll = passPanel(this.ui, root, navTop, SCALE, cursor, this.bestClearedWave,
            this.passClaims, this.pageNotice, (wave, track) => this.claimPassReward(wave, track));
    }

    private buildingOffer(key: Building) {
        return buildingUpgrade(key, this.profile.levels, this.bestClearedWave, this.blueprints);
    }

    private upgradeBuilding(key: Building) {
        const { cost, reason } = this.buildingOffer(key);
        if (reason || cost === undefined) return;
        this.blueprints -= cost;
        this.feedback.play('upgrade');
        this.profile.levels[key]++;
        this.buildingMessage = `${buildings[key].name}已升至 Lv.${this.profile.levels[key]}`;
        this.saveProfile();
        this.layout();
    }

    private makeBuildingMap(root: Node, navTop: number) {
        const ui = this.ui;
        const y1 = 218, y3 = navTop - 162;
        const y2 = (y1 + y3) / 2;
        const sites = { base: [270, y1], barracks: [138, y2], tankCamp: [402, y2], airCamp: [270, y3] };
        ui.panel(root, 'slot', 160, 83, 220, 36);
        label(root, '最高通关  ' + this.bestClearedWave + ' 波', 270, 101, 207, 16, AMBER, true, true);
        for (const key of buildingKeys) {
            const [x, y] = sites[key];
            const { name, requiredWave } = buildings[key];
            const level = this.profile.levels[key];
            const locked = requiredWave > this.bestClearedWave;
            const canUpgrade = !this.buildingOffer(key).reason;
            const isHQ = key === 'base';
            const scale = isHQ ? 1.11 : 1;
            ui.icon(root, 'pad', x, y + 27, 187 * scale, 91 * scale, locked ? '#a3afc9' : undefined);
            const building = ui.icon(root, isHQ ? 'hq' : key, x, y - 21, 152 * scale, 120 * scale,
                locked ? '#a7b7d2' : undefined);
            building.grayscale = locked;
            ui.panel(root, 'slot', x - 100, y + 63, 200, 43);
            if (locked) {
                ui.icon(root, 'lock', x - 79, y + 84, 21);
                label(root, name + ' · 通关 ' + requiredWave + ' 波', x + 13, y + 84, 156, 15, INK, true, true);
            } else {
                const caption = level ? name + '  Lv.' + level : name + '  待建设';
                label(root, caption, x - (canUpgrade ? 12 : 0), y + 84, 153, 17, level ? BLUE : AMBER, true, true);
                if (canUpgrade) this.markers.push({ node: ui.icon(root, 'upgrade', x + 73, y + 84, 24).node, y: -y - 84 });
            }
            button(root, name, x - 105, y - 92, 210, 200, () => {
                this.selectedBuilding = key;
                this.buildingMessage = '';
                this.layout();
            }, building);
        }
        label(root, '点击建筑查看升级效果', 270, navTop - 25, 420, 16, INK, true, true, 1);
    }

    private makeBuildingDetails(parent: Node, key: Building) {
        const { ui, height } = this;
        const root = ui.overlay(parent, '建筑详情', WIDTH, height);
        const level = this.profile.levels[key];
        const { cost, reason } = this.buildingOffer(key);
        const { name } = buildings[key];
        const base = key === 'base';
        const y = (height - 746) / 2;
        ui.panel(root, 'frame', 23, y, 494, 746);
        label(root, name + '  Lv.' + level, 53, y + 49, 200, 23, INK, false, true);
        this.wallet(root, 270, y + 29, 156, 'plan', inventory(this.blueprints), BLUE);
        ui.control(root, 'close', '离开', 469, y + 48, 44, () => {
            this.selectedBuilding = undefined;
            this.buildingMessage = '';
            this.layout();
        });
        ui.icon(root, 'pad', 270, y + 211, 237);
        ui.icon(root, base ? 'hq' : key, 270, y + 155, 194, 155);
        label(root, this.buildingMessage || (level ? '建筑升级效果' : '建成后可解锁以下效果'), 270, y + 292,
            422, 18, this.buildingMessage ? MINT : BLUE, true, true);
        const effects = base
            ? ['基地生命、回血与每回合金矿补给', '石油、石油工人与每回合石油补给', '暂无新增研究', '暂无新增研究', '允许营地升至 Lv.5']
            : campEffects;
        effects.forEach((effect, index) => {
            const done = level > index;
            const next = level === index;
            const cy = y + 345 + index * 51;
            ui.panel(root, next ? 'card' : 'slot', 45, cy - 23, 450, 47, next ? '#b7efef' : undefined);
            ui.icon(root, done ? 'check' : next ? 'arrow' : 'lock', 69, cy, 18);
            label(root, 'Lv.' + (index + 1), 88, cy, 48, 15, done ? MINT : next ? AMBER : MUTED, false, true);
            label(root, effect, 142, cy, 339, 15, done || next ? INK : MUTED);
        });
        label(root, reason || (base ? '升级基地可提高营地等级上限' : '营地等级不能超过基地等级'),
            270, y + 610, 444, 16, reason && cost !== undefined ? AMBER : MUTED, true);
        const title = cost === undefined ? '已完成' : (level ? '升级' : '建设') + '  ·  ' + cost + ' 张设计图纸';
        ui.action(root, title, reason ? 'steel' : 'amber', 71, y + 648, 398, 65,
            reason ? undefined : () => this.upgradeBuilding(key), '升级建筑', 20);
    }

    private makeUpgradePanel(root: Node, navTop: number, offset: number) {
        const research = this.upgradeTab === 'research';
        const model = this.profile;
        const keys = research ? model.permanentResearchOptions : model.unlockedUnits;
        this.banner(root, 'armory', research ? '常驻研究' : '兵种升级', '升级效果在每场战斗中生效');
        this.pair(root, ['研究', '雇佣'], ['research', 'rifle'], research ? 0 : 1, i => {
            this.upgradeTab = i === 0 ? 'research' : 'recruit';
            this.upgradeMessage = '';
            this.layout(true);
        });
        const list = new UpgradeList(this.ui, root, model, this.upgradeTab, true, keys, 290, navTop - 351,
            offset, SCALE, key => {
                if (isSoldierKind(key)) {
                    this.selectedUnit = key;
                    this.upgradeMessage = '';
                    this.makeUnitDetails(root, key);
                } else this.purchasePermanent(key);
            });
        const space = navTop - 351 - list.rowsHeight;
        if (space > 172) {
            const cy = 290 + list.rowsHeight + space / 2;
            const next = buildingKeys.find(key => key !== 'base' && !model.levels[key]);
            this.ui.icon(root, next ?? 'drone', 270, cy - 23, 114, 99);
            const hint = next ? (this.bestClearedWave >= buildings[next].requiredWave
                ? '已开放建设，前往「建筑」建造' + buildings[next].name
                : `通关第 ${buildings[next].requiredWave} 波后可建造${buildings[next].name}`)
                : research ? '升级营地可开放更多研究' : '提升攻击力与攻速，解锁更多兵种';
            label(root, hint, 270, cy + 59, 458, 16, INK, true, true, 1);
        }
        this.ui.panel(root, 'slot', 25, navTop - 53, 490, 42);
        const tip = research ? '使用金币或石油研究，建筑等级决定研究项目' : '点开兵种查看技能，升至 10、30、50 级自动激活';
        const message = label(root, this.upgradeMessage || tip, 270, navTop - 32, 463, 15,
            this.upgradeMessage ? AMBER : MUTED, true);
        this.upgradeView = { list, message };
    }

    private makeUnitDetails(parent: Node, key: SoldierKind) {
        showUnitDetails(this.ui, parent, this.height, this.profile, key, {
            close: () => {
                this.selectedUnit = undefined;
                this.upgradeMessage = '';
            },
            upgrade: target => this.purchasePermanent(key, target),
        });
    }

    private purchasePermanent(key: Upgrade, target?: number) {
        if (isSoldierKind(key)) {
            const failure = this.profile.upgradeUnit(key, target);
            this.upgradeMessage = failure || `${upgrades[key].title} · 升级完成`;
            if (!failure) {
                this.feedback.play('upgrade', 170);
                this.saveProfile();
            }
        } else {
            const failure = this.profile.buy(key);
            this.upgradeMessage = failure.replace('金矿', '金币') || `${upgrades[key].title} · 研究完成`;
            if (!failure) {
                this.feedback.play('upgrade', 170);
                this.saveProfile();
            }
            if (!failure && this.profile.researchComplete(key)) {
                this.layout();
                return;
            }
            if (this.upgradeView) {
                this.upgradeView.message.string = this.upgradeMessage;
                this.upgradeView.message.color = color(AMBER);
            }
        }
        if (this.balances.coin) this.balances.coin.string = inventory(this.profile.ore);
        if (this.balances.oil) this.balances.oil.string = inventory(this.profile.oil);
        this.upgradeView?.list.refresh();
    }
}
