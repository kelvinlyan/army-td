import { Graphics, Label, Node } from 'cc';
import type { Defense } from './Defense';
import { AMBER, amount, BLUE, color, INK, inventory, label, nodeAt, Visuals } from './Visuals';

export class BattleObjectivePanel {
    private readonly active: Node;
    private readonly success: Node;
    private readonly cooldown: Node;
    private readonly reward: Node;
    private readonly rewardValue: Label;
    private readonly title: Label;
    private readonly progress: Label;
    private readonly percentage: Label;
    private readonly ring: Graphics;
    private readonly countdown: Label;
    private percent = -1;

    constructor(ui: Visuals, parent: Node, top: number) {
        const height = 52;
        const middle = height / 2;
        const root = nodeAt(parent, '战场任务', 335, top, 195, height);
        ui.panel(root, 'slot', 0, 0, 195, height, '#a1b9e4dc');
        const content = nodeAt(root, '任务内容', 5, 0, 186, height);
        this.active = nodeAt(content, '任务进度', 0, 0, 128, height);
        this.ring = nodeAt(this.active, '进度圆环', 17, middle, 34, 34, 0.5, 0.5).addComponent(Graphics);
        this.percentage = label(this.active, '', 17, middle, 29, 10, AMBER, true, true, 1);
        this.title = label(this.active, '', 39, middle - 11, 89, 14, AMBER, false, true, 2);
        this.progress = label(this.active, '', 39, middle + 11, 89, 14, INK, false, true, 2);

        this.success = nodeAt(content, '任务成功', 0, 0, 128, height);
        ui.icon(this.success, 'spark', 14, middle, 15);
        label(this.success, '任务成功！', 75, middle, 103, 17, AMBER, true, true, 2);

        this.reward = nodeAt(content, '任务金矿奖励', 132, 0, 54, height);
        ui.icon(this.reward, 'ore', 8, middle, 16);
        this.rewardValue = label(this.reward, '', 19, middle, 35, 14, INK, false, true, 2);

        this.cooldown = nodeAt(content, '下一任务倒计时', 17, 0, 152, height);
        label(this.cooldown, '下个任务剩余', 0, middle, 82, 13, BLUE, false, true, 2);
        ui.icon(this.cooldown, 'clock', 93, middle, 14);
        this.countdown = label(this.cooldown, '', 105, middle, 47, 14, INK, false, true, 2);
    }

    refresh(task: Defense['objective'], flash: boolean) {
        const seconds = Math.ceil(task.cooldown);
        this.active.active = !flash && seconds === 0;
        this.success.active = flash;
        this.cooldown.active = !flash && seconds > 0;
        this.reward.active = !this.cooldown.active;
        if (this.cooldown.active) {
            this.countdown.string = [Math.floor(seconds / 60), seconds % 60]
                .map(value => String(value).padStart(2, '0')).join(':');
            return;
        }
        this.rewardValue.string = inventory(task.ore);
        this.rewardValue.color = color(flash ? AMBER : INK);
        if (flash) return;
        this.title.string = task.label;
        this.progress.string = amount(task.progress) + '/' + amount(task.goal);
        const percent = Math.min(100, Math.floor(task.progress / task.goal * 100));
        if (percent === this.percent) return;
        this.percent = percent;
        this.percentage.string = percent + '%';
        const ring = this.ring;
        ring.clear();
        ring.lineWidth = 2;
        ring.strokeColor = color('#65728a');
        ring.circle(0, 0, 15);
        ring.stroke();
        if (percent > 0) {
            ring.strokeColor = color(AMBER);
            ring.arc(0, 0, 15, Math.PI / 2, Math.PI / 2 + percent / 100 * Math.PI * 2, false);
            ring.stroke();
        }
    }
}
