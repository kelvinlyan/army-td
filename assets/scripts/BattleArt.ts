import { Color, Label, Node, Sprite, UIOpacity } from 'cc';
import { battlefieldWidth as WIDTH, Defense, Effect, flameHalfAngle, station, stationPoint } from './Defense';
import { invasionFrames, UnitKey, unitFrames } from './SpriteSheet';
import { wingPosition } from './UnitCombat';
import { skillTuning } from './UnitSkills';
import { AMBER, ArtKey, color, INK, label, nodeAt, Visuals } from './Visuals';

const opacity = Array.from({ length: 33 }, (_, i) => new Color(255, 255, 255, Math.round(i * 255 / 32)));
const fade = (value: number) => opacity[Math.min(32, Math.max(0, Math.round(value * 32)))];
const hurt = color('#ff9784');
const shade = color('#28162a74');

// Pool by draw layer rather than by unit id. A wave never has to allocate sprites for every shot.
class Layer {
    private sprites: Sprite[] = [];
    private used = 0;
    constructor(private root: Node, private ui: Visuals) {}

    put(key: ArtKey, x: number, y: number, w: number, h: number, angle = 0, tint: Readonly<Color> = Color.WHITE) {
        const sprite = this.sprites[this.used] ?? (this.sprites[this.used] = this.ui.picture(this.root, key, 0, 0, 1, 1));
        this.used++;
        const frame = this.ui.frame(key);
        if (sprite.spriteFrame !== frame) sprite.spriteFrame = frame;
        const node = sprite.node;
        node.active = true;
        if (node.scale.x !== w || node.scale.y !== h) node.setScale(w, h, 1);
        if (node.position.x !== x || node.position.y !== -y) node.setPosition(x, -y);
        if (node.angle !== angle) node.angle = angle;
        sprite.color = tint;
    }

    finish() {
        for (let i = this.used; i < this.sprites.length && this.sprites[i].node.active; i++) {
            this.sprites[i].node.active = false;
        }
        this.used = 0;
    }
}

export class BattleArt {
    private shadows: Layer;
    private groundEffects: Layer;
    private units: Layer;
    private effects: Layer;
    private health: Layer;
    private numbers: Node;
    private damageLabels: { text: Label; fade: UIOpacity }[] = [];
    private cx = WIDTH / 2;

    constructor(root: Node, ui: Visuals, private cy: number, private top: number, private bottom: number) {
        const h = Math.max(WIDTH * 1.5, bottom - top);
        ui.picture(root, 'basin', 0, cy - h / 2, WIDTH, h, '#e7e2e8');
        // The ring occupies 89% of the sprite. The four edge markers lie just outside it.
        const diameter = station.outer * 2 / 0.89;
        ui.picture(root, 'perimeter', this.cx - diameter / 2, cy - diameter / 2, diameter, diameter, '#ffffff70');
        ui.icon(root, 'pad', this.cx, cy + 20, 111);
        this.shadows = new Layer(nodeAt(root, '驻扎与阴影', 0, 0, WIDTH, bottom), ui);
        this.groundEffects = new Layer(nodeAt(root, '范围伤害与残迹', 0, 0, WIDTH, bottom), ui);
        this.units = new Layer(nodeAt(root, '作战单位', 0, 0, WIDTH, bottom), ui);
        this.effects = new Layer(nodeAt(root, '战斗特效', 0, 0, WIDTH, bottom), ui);
        this.health = new Layer(nodeAt(root, '敌方生命', 0, 0, WIDTH, bottom), ui);
        this.numbers = nodeAt(root, '伤害数字', 0, 0, WIDTH, bottom);
    }

    private unit(key: UnitKey, x: number, y: number, left: boolean, scale = 1, hit = false) {
        const [, , w, h, width] = unitFrames[key];
        const size = width * scale;
        this.units.put(key, x, y, left ? -size : size, size * h / w, 0, hit ? hurt : Color.WHITE);
    }

    draw(model: Defense, showNumbers = true) {
        const { cx, cy } = this;
        const time = model.time;
        const critical = model.hp < model.maxHp * 0.3;
        this.unit('base', cx, cy - 6, false, 1, critical && Math.sin(time * 7) > 0);
        for (const enemy of model.enemies) {
            const x = cx + enemy.x, y = cy + enemy.y;
            const margin = enemy.boss ? 46 : 25;
            if (x < -margin || x > WIDTH + margin || y < this.top - margin || y > this.bottom + margin) continue;
            const size = enemy.boss ? 2.15 : enemy.hatchling ? 0.76 : enemy.enlarged ? 1.5 : 1;
            const height = size * (enemy.airborne ? 16 : enemy.kind === 'brute' ? 12 : 9);
            const bob = Math.sin(time * (enemy.airborne ? 5 : 13) + enemy.id) * (enemy.airborne ? 2 : 0.75);
            this.shadows.put('shadow', x, y + height, height * 2.4, height * 0.78, 0, shade);
            if (enemy.boss) {
                const [, , w, h] = invasionFrames[enemy.boss];
                this.units.put(enemy.boss, x, y + bob, enemy.x > 0 ? -76 : 76, 76 * h / w, 0,
                    enemy.hit > 0.07 ? hurt : Color.WHITE);
                const healthy = enemy.hp > enemy.maxHp / 2;
                if (enemy.boss === 'bulwark' && healthy || enemy.boss === 'reaper' && !healthy || enemy.boss === 'brood') {
                    this.health.put(enemy.boss === 'bulwark' ? 'carapace' : enemy.boss === 'reaper' ? 'frenzy' : 'hatch',
                        x - 29, y - height - 3, 17, 17);
                }
            } else this.unit(enemy.airborne ? 'flyer' : enemy.kind, x, y + bob, enemy.x > 0, size, enemy.hit > 0.07);
            if (!enemy.boss && enemy.hp < enemy.maxHp && enemy.hp > 0) {
                const remaining = Math.max(1, 20 * enemy.hp / enemy.maxHp);
                this.health.put('track', x, y - height - 6, 23, 5);
                this.health.put('danger', x - 10 + remaining / 2, y - height - 6, remaining, 2.4);
            }
            const status = model.combat.status(enemy);
            if (status?.burn) {
                this.effects.put('igniteFX', x + height * 0.65, y + 3, 10, 14 + 2 * Math.sin(18 * time + enemy.id));
            }
            if (status?.slow && status.slow.until > time) {
                this.health.put('slowFX', x - 15, y - height - 6, 9, 9);
            }
            if (status?.exposedUntil && status.exposedUntil > time) {
                this.health.put('skill_elite_50', x + 15, y - height - 6, 10, 11);
            }
        }
        for (const soldier of model.squad) {
            const x = cx + soldier.x, y = cy + soldier.y;
            const flying = soldier.kind === 'fighter' || soldier.kind === 'fighter2' || soldier.kind === 'carrier';
            const width = unitFrames[soldier.kind][4];
            const post = stationPoint(soldier.postAngle);
            if (Math.abs(post.x - soldier.x) + Math.abs(post.y - soldier.y) > 24) {
                this.shadows.put('compass', cx + post.x, cy + post.y, 12, 7, 0, fade(0.54));
            }
            const hover = flying ? 2 * Math.sin(time * 3 + soldier.postAngle) : 0;
            this.shadows.put('shadow', x, y + (flying ? 20 : width * 0.37), width * 0.88, width * 0.25, 0, shade);
            this.unit(soldier.kind, x, y + hover, Math.cos(soldier.facing) < 0);
            if (soldier.kind === 'carrier') {
                const rank = model.unitSkillRank('carrier');
                const count = rank >= 2 ? skillTuning.carrier.wings : rank;
                for (let i = 0; i < count; i++) {
                    const wing = wingPosition(soldier, i, time);
                    const left = Math.sin(time * 1.85 + soldier.postAngle + i * Math.PI) > 0;
                    this.units.put('wingFX', cx + wing.x, cy + wing.y, left ? -21 : 21, 13.5);
                }
            } else if (soldier.kind === 'tank3' || soldier.kind === 'tank') {
                const state = model.combat.state(soldier);
                if (state?.heat) {
                    this.effects.put('igniteFX', x, y - 23, 5 + state.heat, 7 + 1.4 * state.heat);
                }
                if (state?.charge) {
                    const stored = Math.floor((state.charge + 1e-8) / skillTuning.tank.chargeTime);
                    for (let i = 0; i < stored; i++) {
                        this.effects.put('rocket', x + (i + 0.5 - stored / 2) * 6, y - 18, 10, 4, 90);
                    }
                }
            }
        }
        const hasAd = !!model.adReward;
        let count = 0;
        for (const fx of model.effects) {
            this.effect(fx, time);
            if (!showNumbers || !fx.damage || count >= 24) continue;
            if (this.showDamage(fx, count, hasAd)) count++;
        }
        for (; count < this.damageLabels.length; count++) this.damageLabels[count].text.node.active = false;
        this.shadows.finish();
        this.groundEffects.finish();
        this.units.finish();
        this.effects.finish();
        this.health.finish();
    }

    private showDamage(fx: Effect, count: number, hasAd: boolean) {
        const x = Math.max(23, Math.min(WIDTH - 23, this.cx + fx.x));
        const age = 1 - fx.time / 0.22;
        const origin = this.cy + fx.y - 31 - age * 17;
        // Keep rapid volleys readable. Skip overflow above a cluster or under an action button.
        let y = origin;
        for (let i = 0; i < count; i++) {
            const pos = this.damageLabels[i].text.node.position;
            if (Math.abs(x - pos.x) < 35 && Math.abs(y + pos.y) < 18) {
                y = -pos.y - 19;
                if (y < origin - 41) return false;
                i = -1;
            }
        }
        if (y < Math.max(this.top + 11, 162) || y > this.bottom - 9 || (hasAd && x < 134 && y < 232)) return false;
        let entry = this.damageLabels[count];
        if (!entry) {
            const text = label(this.numbers, '', 0, 0, 62, 15, INK, true, true, 1.8);
            text.overflow = Label.Overflow.NONE;
            text.cacheMode = Label.CacheMode.CHAR;
            entry = { text, fade: text.node.addComponent(UIOpacity) };
            this.damageLabels.push(entry);
        }
        const { text, fade } = entry;
        text.node.active = true;
        text.node.setPosition(x, -y);
        const scale = 1 + 0.16 * Math.max(0, 1 - age * 3.5);
        text.node.setScale(scale, scale, 1);
        fade.opacity = Math.round(255 * Math.min(1, fx.time / 0.065));
        text.string = String(Math.max(1, Math.round(fx.damage!)));
        text.color = color(fx.radius ? AMBER : INK);
        return true;
    }

    private effect(fx: Effect, time: number) {
        const x = this.cx + fx.x, y = this.cy + fx.y;
        if (fx.type === 'warning') {
            const r = fx.radius!;
            this.groundEffects.put('warningFX', x, y, r * 2, r * 2, -time * 70, fade(0.57 + 0.22 * Math.cos(time * 22)));
        } else if (fx.type === 'orbital') {
            const strength = fade(Math.min(1, fx.time * 4));
            const width = fx.radius! * 2;
            const beam = Math.min(245, Math.max(0, y - this.top));
            this.groundEffects.put('pulseFX', x, y, width, width * 0.86, 0, strength);
            if (beam > 1) this.effects.put('orbitalFX', x, y - beam / 2, 59, beam, 0, strength);
        } else if (fx.type === 'detonate' || fx.type === 'aftershock') {
            const t = fx.time / 0.32;
            const width = fx.radius! * (2 - t * 0.7);
            this.groundEffects.put(fx.type === 'aftershock' ? 'impactFX' : 'explosion', x, y,
                width, width * 0.84, 0, fade(Math.min(0.85, t * 2)));
        } else if (fx.type === 'lockOn') {
            const width = 27 + 44 * fx.time;
            this.health.put('lockFX', x, y, width, width, 0, fade(fx.time * 5));
        } else if (fx.type === 'burst') {
            const t = fx.time / 0.32;
            this.groundEffects.put('splat', x, y + 4, 36 - 15 * t, 23 - 9 * t, 0, fade(t * 0.9));
        } else if (fx.type === 'strike') {
            this.effects.put('claws', x * 0.6 + this.cx * 0.4, y * 0.6 + this.cy * 0.4, 29, 26, 0, fade(fx.time / 0.16));
        } else if (fx.type === 'hit') {
            const t = fx.time / 0.22;
            const radius = fx.radius ? fx.radius * (1 - t * 0.55) : 9 + t * 4;
            const key = fx.radius ? (t > 0.65 ? 'blast' : 'explosion') : fx.style === 'shell' ? 'blast' : 'hit';
            const layer = fx.radius ? this.groundEffects : this.effects;
            layer.put(key, x, y, radius * 2, radius * 1.8, 0, fade(Math.min(1, t * 2)));
        } else {
            const dx = fx.toX - fx.x, dy = fx.toY - fx.y;
            const angle = -Math.atan2(dy, dx) * 180 / Math.PI;
            const range = Math.hypot(dx, dy);
            if (range < 1) return;
            if (fx.type === 'arc' || fx.type === 'pierce') {
                const arc = fx.type === 'arc';
                this.effects.put(arc ? 'arcFX' : 'tracer', x + dx / 2, y + dy / 2,
                    range, arc ? Math.min(18, range * 0.35) : 4, angle, fade(fx.time * 9));
                return;
            }
            const start = Math.min(14, range * 0.3) / range;
            if (fx.type === 'flame') {
                const mid = (1 + start) / 2;
                const spread = range * 2 * Math.sin(fx.halfAngle ?? flameHalfAngle);
                const phase = time * 12 + x * 0.047;
                this.groundEffects.put(Math.floor(phase) % 2 ? 'fireA' : 'fireB', x + dx * mid, y + dy * mid,
                    range * (1 - start), spread, angle, fade(0.64 + 0.05 * Math.sin(phase * 2)));
                this.effects.put('flash', x + dx * start, y + dy * start, 15, 10, angle, fade(0.88));
                return;
            }
            const t = Math.max(0, 1 - fx.time / 0.115);
            const key = fx.style === 'air' ? 'beam' : fx.style === 'shell' ? 'rocket' :
                fx.style === 'flame' ? 'fireball' : 'tracer';
            const w = Math.min(range * 0.55, key === 'beam' ? 44 : key === 'rocket' ? 25 : 31);
            const p = start + (1 - start) * t;
            this.effects.put(key, x + dx * p, y + dy * p, w, key === 'tracer' ? 5 : 10, angle);
            if (t < 0.63) this.effects.put('flash', x + dx * start, y + dy * start, 15, 10, angle);
        }
    }
}
