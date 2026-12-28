import {
    _decorator, Component, Game, Label, Node, ResolutionPolicy, ScrollView, Texture2D, game, screen, sys, view,
} from 'cc';
import { AccessoryCollection, accessoryTicketPrice } from './AccessoryCollection';
import { accessoryPanel } from './AccessoryPanel';
import { BattleScreen } from './BattleScreen';
import { Building, buildings, buildingKeys, buildingUpgrade, camps, offlineProduction, openedCamps, supportEffects } from './Buildings';
import { Feedback } from './Feedback';
import { achievementPanel, dailyPanel } from './DailyTasks';
import { passCursor, passPanel } from './PassPanel';
import { defaultIdentity, planNicknameChange, PlayerIdentity, playerProgress, restoreIdentity } from './PlayerIdentity';
import { drawPlayerAvatar, PlayerPanel } from './PlayerPanel';
import { hasRewards, RewardAmounts, showReward } from './RewardPanel';
import { skillLevels } from './UnitSkills';
import {
    achievements, claimAchievement, claimPass, DailyKey, DailyShop, DailyTasks, localDate, passRewards, passSummary, passTracks, PassTrack, Prize,
    startingWallet,
} from './Rewards';
import { battlefieldWidth as WIDTH, Defense, designWidth as DESIGN_WIDTH, finalWave, isSoldierKind, SoldierKind, Upgrade, upgrades } from './Defense';
import { showUnitDetails } from './UnitDetails';
import { Tab, UpgradeList } from './UpgradeList';
import { AMBER, ArtKey, BLUE, button, color, DARK, INK, inventory, label, launchScreen, MINT, MUTED, nodeAt, Plate, setFill, Visuals } from './Visuals';

const { ccclass } = _decorator;
const DESIGN_HEIGHT = 1280;
const SCALE = DESIGN_WIDTH / WIDTH;
const GAME_NAME = '无限冲锋';
const NAV_HEIGHT = 95;
const HOME_NAV_HEIGHT = 110;
const offlineMinute = 60_000;
const profileCheckpointSeconds = 15;
const settlementAdLimit = 3;
const activateAccessoriesForTesting = true;
const homeTabs = [
    { title: '商店', icon: 'shop' },
    { title: '升级', icon: 'upgrade' },
    { title: '建筑', icon: 'build' },
    { title: '哨兵', icon: 'sentry_hub' },
] as const;
type HomeTab = typeof homeTabs[number]['title'];
const campEffects = [
    '开放攻击力和攻速研究',
    '自动激活兵种科技，开放上限 30 级的科技 I',
    '攻击力、攻速、移速 +20%',
    '第 2 项科技 · 兵种上限 50 级',
    '射程 +1',
];
const buildingEffects: Record<Building, readonly string[]> = {
    base: ['基地生命、回血与每回合金矿补给', '石油、石油工人与每回合石油补给', '暂无新增研究', '暂无新增研究', '允许建筑升至 Lv.5'],
    barracks: campEffects, tankCamp: campEffects, airCamp: campEffects,
    ...supportEffects,
};
const buildingIcons: Record<Building, ArtKey> = {
    base: 'hq', barracks: 'barracks', tankCamp: 'tankCamp', airCamp: 'airCamp',
    goldMine: 'miner', oilRefinery: 'driller', goldWorks: 'coin', bountyCenter: 'medal',
};
type Page = HomeTab | '任务' | '通行证' | '离线奖励';
const pageIcons: Record<Page, ArtKey> = {
    商店: 'shop', 升级: 'upgrade', 建筑: 'build', 哨兵: 'sentry_hub', 任务: 'daily', 通行证: 'pass', 离线奖励: 'chest',
};
const shopTabs = ['每日商店', '每周商店'] as const;
const weeklyShopEnabled = false;
type ShopOffer = { title: string; icon: ArtKey; value: string; action: string; skin: Plate; diamondPrice: boolean; tap?: () => void };

function dailyResetCountdown(now: Date) {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const seconds = Math.ceil((next.getTime() - now.getTime()) / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => String(part).padStart(2, '0')).join(':');
}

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
    private battle?: BattleScreen;
    private feedback = new Feedback();
    private playerPanel?: PlayerPanel;
    private identity: PlayerIdentity = { ...defaultIdentity };
    private clearedWaves = 0;
    private daily = new DailyTasks();
    private shop = new DailyShop();
    private settlementAds?: { date: number; used: number };
    private achievementClaims = new Set<number>();
    private taskScroll?: ScrollView;
    private shopTab: typeof shopTabs[number] = '每日商店';
    private shopScroll?: ScrollView;
    private shopCountdown?: Label;
    private shopSecond = -1;
    private lastKills = 0;
    private lastCleared = 0;
    private offlineTime = 0;
    private offlineCredit = 0;
    private hiddenAt?: number;
    private checkpointClock = 0;
    private taskTab: '每日任务' | '成就' = '每日任务';
    private upgradeTab: Tab = 'research';
    private selectedUnit?: SoldierKind;
    private upgradeList?: UpgradeList;
    private coinBalance?: Label;
    private profile = new Defense(() => 0);
    private accessories = new AccessoryCollection();
    private crafting = false;
    private craftDate = 0;
    private blueprints = startingWallet.blueprints;
    private selectedBuilding?: Building;
    private bestClearedWave = 0;
    private passClaims = new Set<string>();
    private passScroll?: ScrollView;
    private reward?: RewardAmounts;
    private markers: { node: Node; y: number }[] = [];
    private idleTime = 0;

    start() {
        if (typeof document !== 'undefined') document.title = GAME_NAME;
        this.loadProfile();
        if (activateAccessoriesForTesting) this.accessories.activateAllForTesting();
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
        try {
            const raw = sys.localStorage.getItem('border-outpost.upgrades.v1');
            if (!raw) return;
            const data = JSON.parse(raw);
            this.feedback.restore(data.preferences);
            if (typeof data.research === 'string') this.profile.restore(data.research);
            this.accessories.restore(data.accessories);
            this.daily.restore(data.daily);
            this.shop.restore(data.shop, this.daily.save.supplies);
            const ads = data.settlementAds;
            if (ads?.date === localDate(new Date()) && Number.isInteger(ads.used) && ads.used >= 0 && ads.used <= settlementAdLimit) {
                this.settlementAds = { date: ads.date, used: ads.used };
            }
            if (Number.isSafeInteger(data.offlineTime) && data.offlineTime >= 0) {
                this.offlineTime = Math.min(this.offlineLimit, data.offlineTime);
            }
            this.offlineCredit = Number.isFinite(data.offlineCredit) && data.offlineCredit >= 0
                ? Math.min(this.offlineTime * 3 + offlineMinute, data.offlineCredit) : this.offlineTime;
            if (Number.isSafeInteger(data.lastActiveAt) && data.lastActiveAt > 0) {
                this.accrueOfflineTime(data.lastActiveAt);
            }
            if (Number.isSafeInteger(data.blueprints) && data.blueprints >= 0) this.blueprints = data.blueprints;
            if (Number.isSafeInteger(data.bestClearedWave) && data.bestClearedWave >= 0 && data.bestClearedWave <= finalWave) {
                this.bestClearedWave = data.bestClearedWave;
            }
            this.identity = restoreIdentity(data.identity);
            this.clearedWaves = Number.isSafeInteger(data.clearedWaves) && data.clearedWaves >= this.bestClearedWave
                ? data.clearedWaves : this.bestClearedWave;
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

    private saveProfile(identity = this.identity, shop = this.shop.save) {
        try {
            sys.localStorage.setItem('border-outpost.upgrades.v1', JSON.stringify({
                research: this.profile.serialize(), units: this.profile.unitUpgrades, daily: this.daily.save, shop,
                accessories: this.accessories.save, settlementAds: this.settlementAds,
                identity, clearedWaves: this.clearedWaves,
                achievements: [...this.achievementClaims],
                preferences: this.feedback.prefs,
                blueprints: this.blueprints, bestClearedWave: this.bestClearedWave, passClaims: [...this.passClaims],
                offlineTime: this.offlineTime, offlineCredit: this.offlineCredit, lastActiveAt: this.hiddenAt ?? Date.now(),
            }));
            return true;
        } catch {
            return false;
        }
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
            if (this.daily.refresh() && !this.battle && this.ui) this.layout();
            this.saveProfile();
        }
        if (!this.battle) {
            if (this.homeTab === '哨兵' && this.crafting && this.craftDate !== localDate(new Date())) this.layout();
            if (this.shopCountdown) {
                const now = Date.now();
                const second = Math.floor(now / 1000);
                if (second !== this.shopSecond) {
                    this.shopSecond = second;
                    const date = new Date(now);
                    if (this.shop.refresh(date)) {
                        this.saveProfile();
                        this.layout();
                    } else this.shopCountdown.string = dailyResetCountdown(date);
                }
            }
            this.idleTime += delta;
            for (const { node, y } of this.markers) node.setPosition(node.position.x, y + 2 * Math.sin(this.idleTime * 4));
            return;
        }
        this.battle.update(delta);
        if (this.recordBattleProgress(this.battle.model)) this.saveProfile();
    }

    private recordBattleProgress(model: Defense) {
        const cleared = model.clearedWaves;
        const newWaves = Math.max(0, cleared - this.lastCleared);
        this.daily.advance(model.kills - this.lastKills, newWaves);
        this.lastKills = model.kills;
        this.lastCleared = cleared;
        this.clearedWaves += newWaves;
        this.bestClearedWave = Math.max(this.bestClearedWave, cleared);
        return newWaves > 0;
    }

    private accrueOfflineTime(since: number, now = Date.now()) {
        const duration = Math.min(Math.max(0, this.offlineLimit - this.offlineTime), Math.max(0, now - since));
        this.offlineTime += duration;
        this.offlineCredit += duration * this.offlineOutput.goldPerHour / 60;
    }

    private onGameHide() {
        if (this.hiddenAt !== undefined) return;
        this.hiddenAt = Date.now();
        this.feedback.suspendMusic(true);
        this.battle?.pauseForBackground();
        this.saveProfile();
    }

    private onGameShow() {
        if (this.hiddenAt === undefined) return;
        this.accrueOfflineTime(this.hiddenAt);
        this.hiddenAt = undefined;
        this.feedback.suspendMusic(false);
        this.daily.refresh();
        this.shop.refresh();
        this.saveProfile();
        if (!this.battle && this.ui) this.layout();
    }

    private get offlineOutput() { return offlineProduction(this.profile.levels.goldWorks); }

    private get offlineLimit() { return this.offlineOutput.hours * 60 * offlineMinute; }

    private get offlineGold() { return Math.floor(this.offlineCredit / offlineMinute); }

    private claimOfflineReward() {
        const gold = this.offlineGold;
        if (!gold) return;
        this.offlineTime = 0;
        this.offlineCredit -= gold * offlineMinute;
        this.profile.ore += gold;
        this.presentReward({ gold });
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
        const upgradeOffset = !reset && this.homeTab === '升级' ? this.upgradeList?.scroll.getScrollOffset().y ?? 0 : 0;
        const taskOffset = !reset && this.homeTab === '任务' ? this.taskScroll?.getScrollOffset().y : undefined;
        const shopOffset = !reset ? this.shopScroll?.getScrollOffset().y ?? 0 : 0;
        this.taskScroll = this.passScroll = undefined;
        this.upgradeList = undefined;
        this.shopScroll = this.shopCountdown = undefined;
        this.coinBalance = undefined;
        const total = this.measureScreen();
        const previous = this.surface;
        if (previous) previous.active = false;
        this.markers.length = 0;
        this.surface = nodeAt(this.node, this.battle ? '战斗界面' : this.homeTab ?? '主界面',
            -DESIGN_WIDTH / 2, (-total / 2 + this.top) * SCALE, WIDTH, this.height);
        this.surface.setScale(SCALE, SCALE, 1);
        this.feedback.setMusicScene(this.battle ? 'battle' : 'home');
        if (this.battle) this.battle.mount(this.surface, this.height);
        else this.makeHome(passPosition, upgradeOffset, taskOffset, shopOffset);
        previous?.destroy();
    }

    private navigate(page?: Page, building?: Building, reward?: RewardAmounts) {
        this.playerPanel = undefined;
        this.reward = reward;
        this.feedback.play(reward ? 'reward' : 'tap');
        this.homeTab = page;
        this.crafting = false;
        this.selectedUnit = undefined;
        this.selectedBuilding = building;
        if (page === '任务') this.taskTab = this.hasAchievement && !this.hasDaily ? '成就' : '每日任务';
        this.layout(true);
    }

    private back() {
        this.navigate();
    }

    private startBattle() {
        this.playerPanel = undefined;
        this.reward = undefined;
        this.feedback.play('deploy');
        this.lastCleared = this.lastKills = 0;
        const model = new Defense();
        model.applyPermanentUpgrades(this.profile, this.accessories.loadout, this.accessories.levels);
        const bestBefore = this.bestClearedWave;
        this.homeTab = undefined;
        this.battle = new BattleScreen(this.ui, model, {
            home: loot => {
                this.saveProfile();
                this.battle = undefined;
                this.navigate(undefined, undefined, hasRewards(loot) ? loot : undefined);
            },
            bestWave: () => this.bestClearedWave,
            bonusRemaining: () => this.settlementAdsRemaining(),
            claimGoldBonus: (parent, gold, credited) => {
                const battle = this.battle;
                if (!battle || this.settlementAdsRemaining() === 0) return;
                this.showRewardAd(parent, () => {
                    if (this.battle !== battle) return;
                    const date = localDate(new Date());
                    const remaining = this.settlementAdsRemaining();
                    if (remaining === 0) return;
                    const previous = this.settlementAds;
                    this.settlementAds = { date, used: settlementAdLimit - remaining + 1 };
                    const previousGold = this.profile.ore;
                    this.profile.ore += gold;
                    if (!this.saveProfile()) {
                        this.settlementAds = previous;
                        this.profile.ore = previousGold;
                        return;
                    }
                    credited();
                });
            },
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
                const loot = model.settlement;
                this.recordBattleProgress(model);
                this.profile.ore += loot.gold;
                this.blueprints += loot.blueprints;
                this.accessories.tickets += loot.tickets ?? 0;
                this.saveProfile();
                return loot;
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

    private makeHome(passPosition: number | undefined, upgradeOffset: number, taskOffset: number | undefined, shopOffset: number) {
        this.daily.refresh();
        this.shop.refresh();
        const { ui, surface: root } = this;
        const page = this.homeTab;
        const navTop = this.height - NAV_HEIGHT;
        const fullHeight = this.height + this.top + this.bottom;
        if (!page) {
            // Keep the outpost, road and foreground troops aligned with the controls on tall screens.
            const w = Math.max(WIDTH, fullHeight * 9 / 16);
            ui.picture(root, 'frontier', (WIDTH - w) / 2, -this.top, w, fullHeight);
            const homeNavTop = this.height - HOME_NAV_HEIGHT;
            this.makeLanding(root, fullHeight, homeNavTop);
            this.makeNavigation(root, homeNavTop);
        } else {
            ui.picture(root, 'hangar', 0, -this.top, WIDTH, fullHeight, page === '商店' ? '#667b99' : undefined);
            if (page !== '哨兵') this.makePageHeader(root, page);
            switch (page) {
                case '商店': this.makeShop(root, navTop, shopOffset); break;
                case '任务': this.makeTaskPanel(root, navTop, taskOffset); break;
                case '升级': this.makeUpgradePanel(root, navTop, upgradeOffset); break;
                case '建筑': this.makeBuildingMap(root, navTop); break;
                case '哨兵':
                    this.craftDate = localDate(new Date());
                    accessoryPanel(ui, root, this.height, navTop, this.accessories,
                        (change, sound) => this.changeAccessories(change, sound), this.crafting,
                        crafting => { this.crafting = crafting; this.feedback.play('tap'); this.layout(); },
                        receive => this.showRewardAd(root, receive));
                    break;
                case '通行证': this.makePassPanel(root, navTop, passPosition); break;
                case '离线奖励': this.makeOfflinePage(root, navTop); break;
            }
            this.makePageFooter(root, navTop, page);
        }
        if (page === '建筑' && this.selectedBuilding) this.makeBuildingDetails(root, this.selectedBuilding);
        if (page === '升级' && this.selectedUnit) this.makeUnitDetails(root, this.selectedUnit);
        if (!page) this.playerPanel?.mount(root, this.height);
        if (this.reward) showReward(ui, root, this.height, this.reward, () => { this.reward = undefined; });
    }

    private openPlayerPanel() {
        if (this.playerPanel) return;
        this.feedback.play('tap');
        this.playerPanel = new PlayerPanel(this.ui, {
            read: () => ({
                identity: this.identity,
            }),
            saveAvatar: avatar => this.savePlayerAvatar(avatar),
            rename: nickname => this.renamePlayer(nickname),
            refresh: () => this.layout(),
            close: () => { this.playerPanel = undefined; },
            after: (callback, seconds) => this.scheduleOnce(callback, seconds),
        });
        this.playerPanel.mount(this.surface, this.height);
    }

    private savePlayerAvatar(avatar: SoldierKind) {
        const identity = { ...this.identity, avatar };
        if (!this.saveProfile(identity)) return false;
        this.identity = identity;
        return true;
    }

    private changeAccessories(change: () => boolean, sound: 'tap' | 'upgrade' | 'reward' = 'tap') {
        const previous = this.accessories.save;
        if (!change()) return false;
        if (!this.saveProfile()) {
            this.accessories.restore(previous);
            return false;
        }
        this.feedback.play(sound);
        return true;
    }

    private renamePlayer(nickname: string) {
        const offer = planNicknameChange(nickname, this.identity.nickname, this.shop.diamonds);
        if (offer.error !== undefined) return offer.error;
        if (offer.cost === 0) return '';
        const identity = { ...this.identity, nickname: offer.nickname };
        const shop = this.shop.save;
        shop.diamonds -= offer.cost;
        if (!this.saveProfile(identity, shop)) return '保存失败，请重试';
        this.identity = identity;
        this.shop.restore(shop);
        return '';
    }

    private wallet(root: Node, x: number, y: number, w: number, icon: ArtKey, value: string, tint: string) {
        this.ui.panel(root, 'slot', x, y, w, 40, '#ffffffef');
        this.ui.icon(root, icon, x + 20, y + 19, 32, 32);
        const text = label(root, value, x + w / 2 + 15, y + 20, w - 42, 17, tint, true, true);
        if (icon === 'coin') this.coinBalance = text;
    }

    private makeLanding(root: Node, fullHeight: number, navTop: number) {
        const ui = this.ui;
        const avatarSize = 102, avatarX = 16, avatarY = 8;
        const avatarCenter = avatarX + avatarSize / 2;
        drawPlayerAvatar(ui, root, this.identity.avatar, avatarCenter, avatarY + avatarSize / 2, avatarSize);
        label(root, `Lv. ${playerProgress(this.clearedWaves).level}`, avatarCenter, avatarY + avatarSize + 11,
            avatarSize, 16, INK, true, true, 2);
        button(root, '查看玩家简介', avatarX, avatarY, avatarSize, avatarSize + 22, () => this.openPlayerPanel());
        this.wallet(root, 220, 22, 148, 'coin', inventory(this.profile.ore), AMBER);
        this.wallet(root, 376, 22, 148, 'diamond', inventory(this.shop.diamonds), MINT);

        const shortcutY = Math.max(151, fullHeight * 0.165 - this.top);
        const y = Math.min(navTop - 63, fullHeight * 0.64 - this.top);
        const bestY = y - 65;
        ui.panel(root, 'slot', 146, bestY - 22, 248, 44);
        ui.icon(root, 'trophy', 174, bestY, 30);
        label(root, `最高回合 ${this.bestClearedWave}`, 284, bestY, 193, 19, INK, true, true);
        const deploy = ui.panel(root, 'deploy', 126, y - 38, 288, 76);
        label(root, '战 斗', 270, y - 2, 169, 34, INK, true, true, 3);
        button(root, '战斗', 126, y - 38, 288, 76, () => this.startBattle(), deploy);

        const links = [
            { title: '任务', icon: 'daily', ready: this.hasDaily || this.hasAchievement },
            { title: '通行证', icon: 'pass', ready: this.readyRewardIndex >= 0 },
            { title: '离线奖励', icon: 'chest', ready: this.offlineGold > 0 },
        ] as const;
        const shortcutSize = 81;
        const shortcutHalf = shortcutSize / 2;
        links.forEach(({ title, icon, ready }, index) => {
            const x = WIDTH - shortcutHalf - 6, cy = shortcutY + index * 94;
            const left = x - shortcutHalf, top = cy - shortcutHalf;
            const face = ui.panel(root, 'slot', left, top, shortcutSize, shortcutSize, '#ffffffbf');
            ui.icon(root, icon, x, cy, 64.5);
            if (ready) this.markers.push({ node: ui.icon(root, 'alert', x + 24, cy - 24, 33).node, y: 24 - cy });
            button(root, title, left, top, shortcutSize, shortcutSize, () => this.navigate(title), face);
        });
    }

    private makeNavigation(root: Node, y: number) {
        const ui = this.ui;
        ui.picture(root, 'shade', 0, y + 6, WIDTH, HOME_NAV_HEIGHT + this.bottom);
        ui.panel(root, 'card', -8, y, WIDTH + 16, HOME_NAV_HEIGHT + 10 + this.bottom, '#8b9fbe');
        const tabWidth = 86, gap = 10;
        for (const [i, tab] of homeTabs.entries()) {
            const x = 13 + i * (tabWidth + gap);
            const face = ui.panel(root, 'steel', x, y + 9, tabWidth, 92);
            ui.icon(root, tab.icon, x + tabWidth / 2, y + 41, 52.5);
            label(root, tab.title, x + tabWidth / 2, y + 83, tabWidth - 10, 15, INK, true, true);
            const hasBuilding = tab.title === '建筑' && buildingKeys.some(key =>
                this.profile.levels[key] === 0 && !this.buildingOffer(key).reason);
            if (hasBuilding || tab.title === '商店' && this.shop.freeGoldAvailable) ui.icon(root, 'alert', x + tabWidth - 17, y + 24, 33);
            button(root, tab.title, x, y + 7, tabWidth, 96, () => this.navigate(tab.title), face);
        }
    }

    private makePageFooter(root: Node, y: number, page: Page) {
        const ui = this.ui;
        ui.panel(root, 'card', -8, y, WIDTH + 16, NAV_HEIGHT + 10 + this.bottom, '#8b9fbe');
        ui.action(root, '返回', 'steel', 15, y + 17, 148, 58, () => this.back(), '返回主界面', 20);
        const nameWidth = page.length * 25;
        const right = WIDTH - 25;
        ui.icon(root, pageIcons[page], right - nameWidth - 27, y + 45, 42);
        label(root, page, right - nameWidth / 2, y + 45, nameWidth + 12, 25, INK, true, true);
    }

    private makePageHeader(root: Node, page: Page) {
        const { ui, profile } = this;
        ui.picture(root, 'shade', 0, -this.top, WIDTH, 73 + this.top, page === '商店' ? '#657b9b' : '#fffffff5');
        if (page === '商店') {
            this.wallet(root, 159, 17, 116, 'coin', inventory(profile.ore), AMBER);
            this.wallet(root, 282, 17, 116, 'plan', inventory(this.blueprints), BLUE);
            this.wallet(root, 405, 17, 121, 'diamond', inventory(this.shop.diamonds), MINT);
        } else if (page === '升级') {
            this.wallet(root, 378, 17, 148, 'coin', inventory(profile.ore), AMBER);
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

    private makeShop(root: Node, navTop: number, offset: number) {
        const { ui, shop } = this;
        const activeTab = weeklyShopEnabled ? this.shopTab : '每日商店';

        const offers: ShopOffer[] = shop.offers.map(offer => {
            const gold = offer.kind === 'gold';
            const title = gold ? '金币' : '设计图纸';
            const diamondPrice = !offer.sold && offer.payment === 'diamonds';
            const action = offer.sold ? (offer.price ? '已购买' : '已领取') : offer.payment === 'free' ? '免费领取'
                : offer.payment === 'ad' ? '广告领取' : inventory(offer.price);
            const available = !offer.sold && shop.diamonds >= offer.price;
            const skin = !available ? 'steel'
                : offer.payment === 'free' ? 'amber' : offer.payment === 'ad' ? 'blue' : 'jade';
            const receive = () => {
                const prize = shop.purchase(offer.id, offer.payment);
                if (prize) this.creditPrize(prize);
                else this.layout();
            };
            return {
                title, icon: gold ? 'coin' : 'plan', value: inventory(offer.amount),
                action, skin, diamondPrice,
                tap: !available ? undefined : offer.payment === 'ad' ? () => this.showRewardAd(root, receive) : receive,
            };
        });

        const tabsY = weeklyShopEnabled ? navTop - 59 : navTop;
        const frameY = 88;
        const frameH = tabsY - frameY - 14;
        ui.panel(root, 'frame', 14, frameY, 512, frameH);
        if (activeTab === '每日商店') {
            const viewHeight = frameH - 30;
            const total = 54 + 2 * 213 + 68;
            const { content, scroll } = ui.scroll(root, '每日商店货架', 29, frameY + 15, 482, viewHeight, total, offset, SCALE);
            this.shopScroll = scroll;
            this.makeDailyShelf(content, total > viewHeight ? 468 : 482, offers);
        } else {
            label(root, '每周商店', 270, frameY + 38, 180, 20, INK, true, true);
            label(root, '暂无商品', 270, frameY + frameH / 2, 180, 17, MUTED, true);
        }

        if (weeklyShopEnabled) shopTabs.forEach((title, i) => {
            const x = 15 + i * 258;
            if (activeTab === title) {
                ui.panel(root, 'amber', x, tabsY, 252, 50);
                label(root, title, x + 126, tabsY + 24, 230, 18, DARK, true, true);
                return;
            }
            ui.action(root, title, 'steel', x, tabsY, 252, 50, () => {
                this.feedback.play('tap');
                this.shopTab = title;
                this.layout(true);
            }, '商店分类 ' + title, 18);
        });
    }

    private buyAccessoryTicket() {
        const shop = this.shop.save;
        if (shop.diamonds < accessoryTicketPrice) return;
        shop.diamonds -= accessoryTicketPrice;
        this.accessories.tickets++;
        if (!this.saveProfile(this.identity, shop)) {
            this.accessories.tickets--;
            return;
        }
        this.shop.restore(shop);
        this.presentReward({ tickets: 1 });
    }

    private makeDailyShelf(parent: Node, width: number, offers: readonly ShopOffer[]) {
        const ui = this.ui;
        const used = this.shop.resetUsed;
        ui.panel(parent, 'slot', 0, 0, width, 42, '#adc4e6');
        ui.action(parent, used ? '已重置' : '重置 1/1', used ? 'steel' : 'blue', 7, 4, 108, 33, used ? undefined : () => {
            if (!this.shop.reset()) return;
            this.feedback.play('tap');
            this.saveProfile();
            this.layout();
        }, '重置每日商店', 15);
        label(parent, '每日限定', width / 2, 20, 162, 20, INK, true, true);
        ui.icon(parent, 'clock', width - 106, 20, 20);
        this.shopCountdown = label(parent, dailyResetCountdown(new Date()), width - 53, 21, 78, 15, BLUE, true, true);
        const ticketY = 54;
        ui.panel(parent, 'slot', 0, ticketY, width, 57);
        ui.icon(parent, 'chip', 29, ticketY + 28, 32);
        label(parent, '芯片 ×1', 55, ticketY + 28, 174, 18, INK, false, true);
        const canBuy = this.shop.diamonds >= accessoryTicketPrice;
        const ticketPrice = ui.action(parent, String(accessoryTicketPrice), canBuy ? 'jade' : 'steel',
            width - 118, ticketY + 7, 107, 43, canBuy ? () => this.buyAccessoryTicket() : undefined, '购买芯片', 16);
        ticketPrice.node.setPosition(width - 56, ticketPrice.node.position.y);
        ui.icon(parent, 'diamond', width - 92, ticketY + 29, 21);
        const gap = 10;
        const cardWidth = (width - gap * 2) / 3;
        const buttonWidth = 108, buttonHeight = 44, buttonY = 152;
        offers.forEach(({ title, icon, value, action, skin, diamondPrice, tap }, i) => {
            const x = (cardWidth + gap) * (i % 3);
            const y = 122 + 213 * Math.floor(i / 3);
            const card = nodeAt(parent, title, x, y, cardWidth, 202);
            const center = cardWidth / 2;
            ui.panel(card, 'card', 0, 0, cardWidth, 202, '#9bb2d3');
            label(card, title, center, 25, cardWidth - 14, 17, BLUE, true, true);
            ui.panel(card, 'slot', center - 44, 46, 88, 85, '#cbddf9');
            ui.icon(card, icon, center, 86, 61, 58);
            label(card, value, center, 139, cardWidth - 16, 16, INK, true, true);
            const caption = ui.action(card, action, skin, center - buttonWidth / 2, buttonY, buttonWidth, buttonHeight, tap,
                title + ' ' + action + (diamondPrice ? ' 钻石' : ''), 15);
            if (diamondPrice) {
                caption.node.setPosition(center + 11, caption.node.position.y);
                ui.icon(card, 'diamond', center - 17, buttonY + buttonHeight / 2, 23);
            }
        });
    }

    private settlementAdsRemaining() {
        const ads = this.settlementAds;
        return ads && ads.date === localDate(new Date()) ? settlementAdLimit - ads.used : settlementAdLimit;
    }

    private showRewardAd(parent: Node, receive: () => void) {
        const { ui, height } = this;
        const y = (height - 302) / 2;
        const root = ui.overlay(parent, '广告预览', WIDTH, height, [38, y, 464, 302], () => this.unschedule(finish));
        label(root, '广告预览', 270, y + 38, 365, 22, INK, true, true);
        ui.picture(root, 'cargo', 58, y + 65, 424, 137);
        const status = label(root, '模拟广告播放中，5 秒后可领取', 270, y + 247, 392, 16, MUTED, true);
        const finish = () => {
            if (!root.isValid || !root.activeInHierarchy) return;
            status.node.active = false;
            ui.action(root, '领取奖励', 'amber', 124, y + 223, 292, 51, () => {
                root.active = false;
                root.destroy();
                receive();
            }, '领取广告奖励', 19);
        };
        this.scheduleOnce(finish, 5);
    }

    private creditPrize(prize?: Prize) {
        if (!prize) return;
        if (prize.kind === 'gold') this.profile.ore += prize.amount;
        else this.blueprints += prize.amount;
        this.presentReward({ [prize.kind]: prize.amount });
    }

    private presentReward(rewards: RewardAmounts) {
        this.reward = rewards;
        this.feedback.play('reward');
        this.saveProfile();
        this.layout();
    }

    private claimDaily(key: DailyKey) {
        if (this.daily.refresh()) {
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
            this.layout(true);
        });
        if (this.hasDaily) ui.icon(root, 'alert', 243, 228, 23);
        if (this.hasAchievement) ui.icon(root, 'alert', 502, 228, 23);
        if (daily) dailyPanel(ui, root, navTop, this.daily, key => this.claimDaily(key), () => this.startBattle());
        else this.taskScroll = achievementPanel(ui, root, navTop, best, this.achievementClaims,
            offset, SCALE, wave => this.creditPrize(claimAchievement(best, this.achievementClaims, wave)));
    }

    private makeOfflinePage(root: Node, navTop: number) {
        const { ui, offlineGold: gold, offlineOutput } = this;
        const y = (73 + navTop - 527) / 2;
        ui.panel(root, 'frame', 32, y, 476, 527);
        label(root, '累计收益', 270, y + 51, 298, 26, INK, true, true);
        ui.icon(root, 'chest', 270, y + 165, 191, 162);
        ui.icon(root, 'coin', 214, y + 276, 35);
        label(root, '× ' + inventory(gold), 247, y + 276, 157, 27, AMBER, false, true);
        setFill(ui.meter(root, 'wave', 89, y + 313, 362, 19), this.offlineTime / this.offlineLimit);
        const minutes = Math.floor(this.offlineTime / offlineMinute);
        label(root, `已累计 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`, 270, y + 354, 431, 16, INK, true);
        label(root, `每小时 ${offlineOutput.goldPerHour} 金币，最多累计 ${offlineOutput.hours} 小时`, 270, y + 387, 420, 15, MUTED, true);
        ui.action(root, gold ? '领取奖励' : '暂无可领取奖励', gold ? 'amber' : 'steel',
            90, y + 424, 360, 64, gold ? () => this.claimOfflineReward() : undefined, '领取离线奖励', 20);
    }

    private claimPassReward(wave: number | 'allFree', track: PassTrack) {
        const result = claimPass(this.bestClearedWave, this.passClaims, wave, track);
        if (!result) return;
        this.profile.ore += result.gold;
        this.blueprints += result.blueprints;
        this.presentReward({ gold: result.gold, blueprints: result.blueprints });
    }

    private makePassPanel(root: Node, navTop: number, cursor: number | undefined) {
        this.banner(root, 'sortie', '通关奖励', '最高通关 ' + this.bestClearedWave + ' 波   ·   每 5 波一档');
        this.passScroll = passPanel(this.ui, root, navTop, SCALE, cursor, this.bestClearedWave,
            this.passClaims, (wave, track) => this.claimPassReward(wave, track));
    }

    private buildingOffer(key: Building) {
        return buildingUpgrade(key, this.profile.levels, this.bestClearedWave, this.blueprints);
    }

    private upgradeBuilding(key: Building) {
        const { cost, reason } = this.buildingOffer(key);
        if (reason || cost === undefined) return;
        this.blueprints -= cost;
        this.profile.levels[key]++;
        if (!this.saveProfile()) {
            this.profile.levels[key]--;
            this.blueprints += cost;
            return;
        }
        this.feedback.play('upgrade');
        this.layout();
    }

    private makeBuildingMap(root: Node, navTop: number) {
        const ui = this.ui;
        const top = 128;
        const pitch = (navTop - top - 46) / Math.ceil(buildingKeys.length / 2);
        ui.panel(root, 'slot', 160, 83, 220, 36);
        label(root, '最高通关  ' + this.bestClearedWave + ' 波', 270, 101, 207, 16, AMBER, true, true);
        for (const [index, key] of buildingKeys.entries()) {
            const x = index % 2 === 0 ? 138 : 402;
            const rowTop = top + Math.floor(index / 2) * pitch;
            const y = rowTop + pitch / 2 - 15;
            const captionY = rowTop + pitch - 27;
            const { name, requiredWave } = buildings[key];
            const level = this.profile.levels[key];
            const locked = requiredWave > this.bestClearedWave;
            const canUpgrade = !this.buildingOffer(key).reason;
            ui.icon(root, 'pad', x, y + 19, 166, 65, locked ? '#a3afc9' : undefined);
            const building = ui.icon(root, buildingIcons[key], x, y - 10, 134, 80,
                locked ? '#a7b7d2' : undefined);
            building.grayscale = locked;
            ui.panel(root, 'slot', x - 109, captionY - 18, 218, 36);
            if (locked) {
                ui.icon(root, 'lock', x - 85, captionY, 19);
                label(root, name + ' · 通关 ' + requiredWave + ' 波', x + 13, captionY, 170, 15, INK, true, true);
            } else {
                const caption = level ? name + '  Lv.' + level : name + '  待建设';
                label(root, caption, x - (canUpgrade ? 12 : 0), captionY, 174, 17, level ? BLUE : AMBER, true, true);
                if (canUpgrade) this.markers.push({ node: ui.icon(root, 'upgrade', x + 87, captionY, 22).node, y: -captionY });
            }
            button(root, name, x - 109, rowTop, 218, pitch - 5, () => {
                this.selectedBuilding = key;
                this.layout();
            }, building);
        }
        label(root, '点击建筑查看升级效果', 270, navTop - 25, 420, 16, INK, true, true, 1);
    }

    private makeBuildingDetails(parent: Node, key: Building) {
        const { ui, height } = this;
        const level = this.profile.levels[key];
        const { cost, reason } = this.buildingOffer(key);
        const { name } = buildings[key];
        const base = key === 'base';
        const y = (height - 746) / 2;
        const root = ui.overlay(parent, '建筑详情', WIDTH, height, [23, y, 494, 746], () => {
            this.selectedBuilding = undefined;
        });
        label(root, name + '  Lv.' + level, 53, y + 49, 200, 23, INK, false, true);
        this.wallet(root, 270, y + 29, 156, 'plan', inventory(this.blueprints), BLUE);
        ui.icon(root, 'pad', 270, y + 211, 237);
        ui.icon(root, buildingIcons[key], 270, y + 155, 194, 155);
        label(root, level ? '建筑升级效果' : '建成后可解锁以下效果', 270, y + 292, 422, 18, BLUE, true, true);
        const effects = buildingEffects[key];
        effects.forEach((effect, index) => {
            const done = level > index;
            const next = level === index;
            const cy = y + 345 + index * 51;
            ui.panel(root, next ? 'card' : 'slot', 45, cy - 23, 450, 47, next ? '#b7efef' : undefined);
            ui.icon(root, done ? 'check' : next ? 'arrow' : 'lock', 69, cy, 18);
            label(root, 'Lv.' + (index + 1), 88, cy, 48, 15, done ? MINT : next ? AMBER : MUTED, false, true);
            label(root, effect, 142, cy, 339, 15, done || next ? INK : MUTED);
        });
        label(root, reason || (base ? '升级基地可提高建筑等级上限' : '建筑等级不能超过基地等级'),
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
            this.layout(true);
        });
        const listHeight = navTop - 307;
        const list = new UpgradeList(this.ui, root, model, this.upgradeTab, true, keys, 290, listHeight,
            offset, SCALE, key => this.purchasePermanent(key), key => {
                this.selectedUnit = key;
                this.makeUnitDetails(root, key);
            });
        const space = listHeight - list.rowsHeight;
        if (space > 172) {
            const cy = 290 + list.rowsHeight + space / 2;
            const next = camps.find(key => !model.levels[key]);
            this.ui.icon(root, next ?? 'drone', 270, cy - 23, 114, 99);
            const hint = next ? (this.bestClearedWave >= buildings[next].requiredWave
                ? '已开放建设，前往「建筑」建造' + buildings[next].name
                : `通关第 ${buildings[next].requiredWave} 波后可建造${buildings[next].name}`)
                : research ? '升级营地可开放更多研究' : '提升攻击力与攻速，解锁更多兵种';
            label(root, hint, 270, cy + 59, 458, 16, INK, true, true, 1);
        }
        this.upgradeList = list;
    }

    private makeUnitDetails(parent: Node, key: SoldierKind) {
        showUnitDetails(this.ui, parent, this.height, this.profile, key, {
            close: () => { this.selectedUnit = undefined; },
        });
    }

    private purchasePermanent(key: Upgrade) {
        const unit = isSoldierKind(key);
        const failure = unit ? this.profile.upgradeUnit(key) : this.profile.buy(key);
        if (failure) return;
        this.feedback.play('upgrade', 170);
        this.saveProfile();
        if (!unit && this.profile.researchComplete(key)) {
            this.layout();
            return;
        }
        if (this.coinBalance) this.coinBalance.string = inventory(this.profile.ore);
        this.upgradeList?.refresh();
    }
}
