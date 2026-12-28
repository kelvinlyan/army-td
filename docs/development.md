# 开发指南

[项目首页与启动步骤](../README.md) · [玩法与数值](gameplay.md) · [会话交接](session-context.md)

## 从功能定位代码

项目由 [Outpost.scene](../assets/scenes/Outpost.scene) 启动。大部分界面由 TypeScript 在运行时创建。排查按钮位置或交互时，先查对应的界面脚本。

| 要查的内容 | 文件与入口 |
| --- | --- |
| 启动、首页、内页、建筑、导航、存档 | [Outpost.ts](../assets/scripts/Outpost.ts) 中的 `start`、`layout`、`makeHome`、`navigate`、`startBattle` |
| 昵称、头像、账号等级 | [PlayerIdentity.ts](../assets/scripts/PlayerIdentity.ts) 负责数据规则，[PlayerPanel.ts](../assets/scripts/PlayerPanel.ts) 负责简介和改名 |
| 永久建筑、图纸费用、离线产量 | [Buildings.ts](../assets/scripts/Buildings.ts) 的 `buildingUpgrade`、`supportEffects`、`offlineProduction` |
| 商品、任务、成就、通行证、领取记录 | [Rewards.ts](../assets/scripts/Rewards.ts)、[DailyTasks.ts](../assets/scripts/DailyTasks.ts)、[PassPanel.ts](../assets/scripts/PassPanel.ts) |
| 局外奖励弹窗 | [RewardPanel.ts](../assets/scripts/RewardPanel.ts) 的 `hasRewards` 和 `showReward` |
| 研究、雇佣、解锁条件和费用 | [Defense.ts](../assets/scripts/Defense.ts) 的 `researchOptions`、`gate`、`cost`、`buy`、`upgradeUnit`，局内外列表共用 [UpgradeList.ts](../assets/scripts/UpgradeList.ts) |
| 战场界面、暂停、结算、任务卡 | [BattleScreen.ts](../assets/scripts/BattleScreen.ts) 的 `makeHeader`、`makeConsole`、`makePausePanel`、`showResults` 和 [BattlePanels.ts](../assets/scripts/BattlePanels.ts) |
| 回合、出怪、首领 | [Waves.ts](../assets/scripts/Waves.ts) 的 `planWave` 和 `enemyAt`，以及 `Defense.startWave`、`completeWave` |
| 技能说明、伤害与状态、详情 | [UnitSkills.ts](../assets/scripts/UnitSkills.ts)、[UnitCombat.ts](../assets/scripts/UnitCombat.ts)、[UnitDetails.ts](../assets/scripts/UnitDetails.ts) |
| 战场绘制、图集、通用控件、数字格式 | [BattleArt.ts](../assets/scripts/BattleArt.ts)、[SpriteSheet.ts](../assets/scripts/SpriteSheet.ts)、[Visuals.ts](../assets/scripts/Visuals.ts) |
| 背景音乐、音效、伤害数字偏好 | [Feedback.ts](../assets/scripts/Feedback.ts)，音乐随 `Outpost.layout` 切换 |

## 一局游戏的数据流

1. `Outpost.loadProfile` 加载局外档案。局外的 `profile` 和战斗中的 `model` 都使用 `Defense` 类。**同名的 `ore` 字段在局外代表金币，在局内代表金矿。**
2. `Outpost.startBattle` 创建新的 `Defense`，调用 `applyPermanentUpgrades(profile)` 复制永久进度并发放建筑开局奖励。战斗中临时解锁的营地、基地等级等只写入本局模型。
3. `BattleScreen.update` 按倍速传入战斗时间。`Defense.advance` 累积时间，以 1/60 秒固定步长调用 `step`。`roundRemaining` 控制回合，`timer` 控制出怪。跨回合存活的敌人用自己的出生回合处理攻击规则和首领奖励。
4. `BattleScreen.collectObjective` 检查任务是否达标，自动调用 `claimObjective`。`Outpost.recordBattleProgress` 按增量更新每日进度、累计回合和最高回合。
5. `showResults` 缓存首次结算结果，避免界面重建时重复入账。`Outpost.startBattle` 提供的 `settle`、`claimGoldBonus` 和 `home` 回调分别处理基础入账、额外金币和返回首页。

## 存档与兼容

存储位置为 Cocos 的 `sys.localStorage`，键为 `border-outpost.upgrades.v1`。外层数据由 `Outpost.loadProfile` 和 `saveProfile` 管理，每 15 秒及关键操作时保存。切到后台记录离开时间，返回时计算离线收益。

| 字段 | 内容 |
| --- | --- |
| `research` | `profile.serialize()` 生成的 JSON 字符串，包含永久研究、建筑和金币等。内部格式当前为 11，`Defense.restore` 处理 1～11 版。读取旧档时忽略局外石油字段 |
| `units`、`blueprints` | 各兵种永久等级和设计图纸余额 |
| `identity`、`clearedWaves`、`bestClearedWave` | 头像和昵称、累计回合、单局最高回合。旧档缺少累计值时以最高回合为起点 |
| `daily`、`shop`、`settlementAds` | 每日任务、商店库存和钻石、结算翻倍使用记录，均按设备本地日期刷新 |
| `achievements`、`passClaims` | 成就和通行证领取记录。通行证免费与广告分开记录 |
| `offlineTime`、`offlineCredit`、`lastActiveAt` | 离线累计时长、按当时产率累计的收益和上次活动时间 |
| `preferences` | 背景音乐、游戏音效、伤害数字开关 |

`Defense.serialize` 可以描述战斗状态，客户端写入 `research` 的对象是局外 `profile`。重新启动游戏后从主界面开新局，当前没有中途续战入口。底层还保留批量研究、兵种直升和伤害统计接口，相关测试覆盖模型行为，界面入口以 [会话交接](session-context.md) 为准。

## 资源与布局

设计分辨率为 720 × 1280。战斗和大部分界面以宽 540 的逻辑坐标布局，`Outpost.measureScreen` 计算可用高度和安全区，`layout` 缩放并重建界面。长屏增加可见高度。通用数字格式由 `Visuals.amount` 处理，1,000 以内取整数，超过后按 k、M、B、T 显示一位小数。

| 资源 | 用途 |
| --- | --- |
| `assets/launch.jpg` | 场景预加载图集，包含 720 × 1280 启动插画和独立进度条切片 |
| `assets/resources/army.png` | 兵种、基地与异虫立绘 |
| `assets/resources/abilities.png` | 30 枚兵种技能图标和 9 张战斗特效切片 |
| `assets/resources/invasion.png` | 3 个异虫首领、3 个阶段标志，以及历史界面图标和音效图标 |
| `assets/resources/command.png` | 标题、面板、资源图标、建筑、进度条、驻扎标记及战斗特效 |
| `assets/resources/frontier.jpg`、`basin.jpg`、`hangar.jpg` | 主界面、战场、建筑和内页背景 |
| `assets/resources/dispatches.jpg` | 升级、通行证、商店、任务横幅 |
| [diamond.png](../assets/resources/diamond.png)、[wave-events.png](../assets/resources/wave-events.png) | 钻石图标和随机事件图集 |
| [sentinels.png](../assets/resources/sentinels.png) | [哨兵](accessories.md)入口、装配和战场图标、场地与技能动画，共 68 张切片 |
| `assets/resources/sfx/*.wav` | 10 段原声音效，24 kHz 单声道 PCM，包含雇佣、升级、火力、预警、受击和结算 |
| `assets/resources/music/*.wav` | 主界面和战斗各一段原创循环配乐 |

`SpriteSheet.ts` 中的图集矩形以左上角为原点，前四项为 x、y、宽、高，兵种图集第五项为战场显示宽度。`Visuals.ts` 管理贴图加载和九宫格边距。启动图通过场景的 `launchArt` 属性加载，资源加载失败可点重试。音频由 `Feedback.ts` 独立加载，音乐和音效可分别开关。

## 检查与预览

在仓库根目录运行 `npm ci` 安装锁定的依赖，`npm test` 依次运行下表各项。Windows PowerShell 可使用 `npm.cmd`。离线检查无需打开 Creator。

| 单项命令 | 覆盖范围 |
| --- | --- |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run check:art` | 场景、脚本元数据、贴图引用、图集切片、音效与音乐 |
| `npm run check:skills` | 10 个兵种的 30 个技能、伤害和状态、倍速及混编战斗 |
| `npm run check:game` | 战斗节奏、研究、建筑、奖励、简介、旧存档和音频行为 |
| `npm run check:campaign` | 满级部队模拟 1,000 回合，核对出怪、首领、击杀、残敌和伤害统计 |
| `npm run check:journey` | 固定随机种子从新档模拟三局，依次完成 30、130、1,000 回合，覆盖建设与永久成长 |

在 Creator 中预览时可按以下路径复核界面与交互。

- 从首页打开简介，再打开改名框。连续点击弹窗外侧，先回简介，再回首页。检查输入框是否出现多余的默认文字。
- 在战斗中查看 5 秒准备、首名机枪兵、局内升级、石油解锁和跨回合残敌。切换倍速，查看兵种详情后返回，再切到后台检查暂停和音乐。
- 分别在零回合和完成一个回合后放弃，核对确认、翻倍、回首页、奖励弹窗和钱包变化。改变窗口尺寸后检查是否重复入账。
- 商店和结算翻倍使用 5 秒本地广告预览，通行证广告档和战场广告补给点击后直接领取。真实广告 SDK、正式经济配置、真机触控和高回合性能仍需发行前验证。

## 历史预览与美术资料

旧版静态图采用模拟数据离线排版，保留了作战手册、设置页、直升、旧结算等历史界面。当前操作路径以运行时界面和[玩法文档](gameplay.md)为准。原始美术生成记录见 [art-prompts.json](art-prompts.json)。

| 主题 | 历史预览 |
| --- | --- |
| 页面与弹窗 | [首页、战斗、升级](preview.jpg) · [研究、建筑、奖励](preview-more.jpg) · [启动、商店、暂停](preview-states.jpg) |
| 兵种 | [技能速查](unit-skills.jpg) · [技能特效](skills-preview.jpg) · [旧版直升](skill-upgrade.jpg) |
| 进度与奖励 | [首领与旧版战报](campaign.jpg) · [开荒与营地](progression.jpg) · [任务与通行证](rewards.jpg) |
