import {
    BlockInputEvents, Color, EventTouch, Label, Layers, Mask, Node, Rect, ScrollView, Size, Sprite,
    SpriteFrame, Texture2D, UITransform, Vec2, resources,
} from 'cc';
import type { UnitKey } from './SpriteSheet';
import { abilityFrames, commandFrames, invasionFrames, launchFrames, sentinelFrames, textures, unitFrames, waveEventFrames, workshopFrames } from './SpriteSheet';

export const INK = '#f6f8ff';
export const MUTED = '#b2c6dd';
export const MINT = '#74efc2';
export const AMBER = '#ffdb70';
export const BLUE = '#84e7ff';
export const RED = '#ff9380';
export const DARK = '#211b24';

const colors = new Map<string, Color>();
export function color(hex: string) {
    let value = colors.get(hex);
    if (!value) {
        value = new Color().fromHEX(hex);
        colors.set(hex, value);
    }
    return value;
}

const banners = ['armory', 'sortie', 'cargo', 'missions'] as const;
type Gauge = 'health' | 'wave' | 'progress';
export type ArtKey = keyof typeof commandFrames | keyof typeof abilityFrames | keyof typeof invasionFrames | keyof typeof waveEventFrames
    | keyof typeof sentinelFrames | keyof typeof workshopFrames | UnitKey | typeof banners[number]
    | 'frontier' | 'hangar' | 'basin' | 'diamond' | 'shade' | 'danger' | `${Gauge}Fill`;
const borders = {
    // Left & right, top & bottom, and the display scale of the protected corners.
    frame: [54, 42, 0.48], card: [17, 16, 0.55], slot: [14, 13, 0.5],
    titleBar: [39, 28, 0.55], deploy: [99, 47, 0.48],
    steel: [26, 20, 0.52], amber: [26, 20, 0.52], jade: [26, 20, 0.52],
    blue: [26, 20, 0.52], red: [21, 16, 0.6],
    track: [17, 12, 0.31], progress: [17, 12, 0.31],
    silverReward: [51, 51, 0.52], goldReward: [51, 51, 0.52],
    disabled: [17, 17, 0.55],
} as const;
export type Plate = keyof typeof borders;

export const statValue = (value: number) => Number(value.toFixed(2)).toString();

const amountSuffixes = ['k', 'M', 'B', 'T'];

export function amount(value: number) {
    if (Math.abs(value) <= 1000) return String(Math.floor(value));
    let scaled = Math.abs(value) / 1000;
    for (const suffix of amountSuffixes) {
        const rounded = Math.round(scaled * 10) / 10;
        if (rounded < 1000) return (value < 0 ? '-' : '') + rounded.toFixed(1) + suffix;
        scaled /= 1000;
    }
    return value.toExponential(1).replace('e+', 'e');
}

export const inventory = amount;

export function nodeAt(parent: Node, name: string, x: number, y: number, w: number, h: number, ax = 0, ay = 1) {
    const node = new Node(name);
    node.layer = Layers.Enum.UI_2D;
    parent.addChild(node);
    node.setPosition(x, -y);
    const transform = node.addComponent(UITransform);
    transform.setContentSize(w, h);
    transform.setAnchorPoint(ax, ay);
    return node;
}

export function label(parent: Node, content: string, x: number, y: number, w: number, size: number,
    tint = INK, center = false, bold = false, stroke = 0) {
    const node = nodeAt(parent, content ? '文字 · ' + content : '数值', x, y, w, size + 9, center ? 0.5 : 0, 0.5);
    const text = node.addComponent(Label);
    text.fontFamily = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Droid Sans Fallback", sans-serif';
    text.fontSize = size;
    text.lineHeight = size + 4;
    text.isBold = bold;
    text.horizontalAlign = center ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
    text.verticalAlign = Label.VerticalAlign.CENTER;
    text.overflow = Label.Overflow.SHRINK;
    text.enableWrapText = false;
    text.color = color(tint);
    if (stroke) {
        text.enableOutline = true;
        text.outlineColor = color('#0b1121');
        text.outlineWidth = stroke;
    }
    text.string = content;
    return text;
}

// Separate hit boxes keep the interactive area stable during press feedback and scrolling.
export function button(parent: Node, name: string, x: number, y: number, w: number, h: number,
    action: () => void, face?: Sprite) {
    const hit = nodeAt(parent, name, x, y, w, h);
    let finger: number | null | undefined;
    let scale = 1;
    const release = () => {
        finger = undefined;
        if (face?.isValid) face.node.setScale(scale, scale, 1);
    };
    hit.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        if (finger !== undefined) return;
        finger = e.getID();
        scale = face?.node.scale.x ?? 1;
        face?.node.setScale(scale * 0.96, scale * 0.96, 1);
    });
    hit.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
        if (finger === e.getID()) release();
    });
    hit.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        if (!hit.activeInHierarchy || finger !== e.getID()) return;
        release();
        action();
    });
    return hit;
}

type Bounds = readonly [x: number, y: number, width: number, height: number];

export function dismissOutside(parent: Node, [x, y, w, h]: Bounds, [px, py, pw, ph]: Bounds, dismiss: () => void) {
    const right = px + pw, bottom = py + ph;
    const areas: Bounds[] = [
        [x, y, w, py - y],
        [x, bottom, w, y + h - bottom],
        [x, py, px - x, ph],
        [right, py, x + w - right, ph],
    ];
    for (const [left, top, width, height] of areas) {
        if (width > 0 && height > 0) button(parent, '点击外侧关闭', left, top, width, height, dismiss);
    }
}

export function setFill(sprite: Sprite, progress: number) {
    sprite.fillRange = Math.min(1, Math.max(0, progress));
    sprite.node.active = progress > 0;
}

function cutFrame(texture: Texture2D, x: number, y: number, w: number, h: number) {
    const frame = new SpriteFrame();
    frame.reset({ texture, rect: new Rect(x, y, w, h), originalSize: new Size(w, h) });
    frame.packable = false;
    return frame;
}

function place(parent: Node, name: string, frame: SpriteFrame, x: number, y: number, w: number, h: number) {
    const node = nodeAt(parent, name, x + w / 2, y + h / 2, w, h, 0.5, 0.5);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    return sprite;
}

export function launchScreen(parent: Node, art: Texture2D | null, title: string, width: number, height: number,
    bottom: number, retry: () => void) {
    const root = nodeAt(parent, '启动', -width / 2, -height / 2, width, height);
    const frames: SpriteFrame[] = [];
    const cy = Math.min(height * 0.914, height - bottom - 96);
    let fill: Sprite | undefined;
    if (art) {
        const picture = (name: keyof typeof launchFrames, x: number, y: number, w: number, h: number) => {
            const [u, v, rw, rh] = launchFrames[name];
            const frame = cutFrame(art, u, v, rw, rh);
            frames.push(frame);
            return place(root, name, frame, x, y, w, h);
        };
        const w = Math.min(width * 1.35, height * 9 / 16);
        picture('poster', (width - w) / 2, 0, w, height);
        const track = picture('track', width / 2 - 231, cy - 11, 462, 22);
        track.spriteFrame!.insetLeft = track.spriteFrame!.insetRight = 17;
        track.type = Sprite.Type.SLICED;
        fill = picture('fill', width / 2 - 220, cy - 6, 440, 12);
        fill.type = Sprite.Type.FILLED;
        fill.fillType = Sprite.FillType.HORIZONTAL;
        fill.fillStart = 0;
    } else {
        label(root, title, width / 2, height / 2, width - 60, 48, AMBER, true, true);
    }
    const status = label(root, '', width / 2, cy + 40, width - 90, 22, INK, true, true, 2);
    const hit = button(root, '重试', width / 2 - 274, cy - 26, 548, 110, retry);
    const update = (value: number, failed: boolean) => {
        if (fill) setFill(fill, value);
        hit.active = failed;
        status.color = color(failed ? AMBER : INK);
        status.string = failed ? '资源加载失败，点击重试' : '正在部署基地  ' + Math.round(value * 100) + '%';
    };
    const destroy = () => {
        root.active = false;
        root.destroy();
        for (const frame of frames) frame.destroy();
    };
    return { update, destroy };
}

/** All screens and combat pools share these frames, including across resize and purchases. */
export class Visuals {
    private readonly frames = new Map<ArtKey, SpriteFrame>();

    static async load(onProgress: (fraction: number) => void) {
        let completed = 0;
        const loaded = await Promise.all(textures.map(name => new Promise<Texture2D>((resolve, reject) =>
            resources.load(name + '/texture', Texture2D, (error, texture) => {
                if (error) return reject(error);
                onProgress(++completed / textures.length);
                resolve(texture);
            }))));
        return new Visuals(loaded);
    }

    private constructor(private readonly sheets: Texture2D[]) {
        for (const texture of sheets) texture.addRef();
        const [army, command, frontier, basin, hangar, dispatches, abilities, invasion, diamond, events, sentinels, workshop] = sheets;
        const register = (key: ArtKey, texture: Texture2D, x = 0, y = 0, w = texture.width, h = texture.height) => {
            const frame = cutFrame(texture, x, y, w, h);
            if (key in borders) {
                const [horizontal, vertical] = borders[key as Plate];
                frame.insetLeft = frame.insetRight = horizontal;
                frame.insetTop = frame.insetBottom = vertical;
            }
            this.frames.set(key, frame);
        };
        for (const key of Object.keys(unitFrames) as UnitKey[]) {
            const [x, y, w, h] = unitFrames[key];
            register(key, army, x, y, w, h);
        }
        for (const key of Object.keys(commandFrames) as (keyof typeof commandFrames)[]) {
            const [x, y, w, h] = commandFrames[key];
            register(key, command, x, y, w, h);
        }
        for (const key of Object.keys(abilityFrames) as (keyof typeof abilityFrames)[]) {
            const [x, y, w, h] = abilityFrames[key];
            register(key, abilities, x, y, w, h);
        }
        for (const key of Object.keys(invasionFrames) as (keyof typeof invasionFrames)[]) {
            const [x, y, w, h] = invasionFrames[key];
            register(key, invasion, x, y, w, h);
        }
        for (const key of Object.keys(waveEventFrames) as (keyof typeof waveEventFrames)[]) {
            register(key, events, ...waveEventFrames[key]);
        }
        for (const key of Object.keys(sentinelFrames) as (keyof typeof sentinelFrames)[]) {
            register(key, sentinels, ...sentinelFrames[key]);
        }
        // Only clip the colored interior. The track keeps its steel end caps at every fill level.
        for (const key of ['health', 'wave', 'progress'] as const) {
            const [x, y, w, h] = commandFrames[key];
            register(`${key}Fill`, command, x + 17, y + 8, w - 34, h - 16);
        }
        // Solid inner texture for modal dimming, scroll stencils and the low-HP gauge.
        for (const [key, source] of [['shade', 'frame'], ['danger', 'red']] as const) {
            const [x, y, w, h] = commandFrames[source];
            register(key, command, x + Math.floor(w / 2) - 8, y + Math.floor(h / 2) - 8, 16, 16);
        }
        register('frontier', frontier);
        register('basin', basin);
        register('hangar', hangar);
        register('diamond', diamond);
        register('fabricator', workshop, ...workshopFrames.fabricator);
        register('chip', workshop, ...workshopFrames.chip);
        const height = dispatches.height / banners.length;
        banners.forEach((key, i) => register(key, dispatches, 0, i * height + 2, dispatches.width, height - 4));
    }

    destroy() {
        for (const frame of this.frames.values()) frame.destroy();
        this.frames.clear();
        for (const texture of this.sheets) texture.decRef();
    }

    frame(key: ArtKey) { return this.frames.get(key)!; }

    picture(parent: Node, key: ArtKey, x: number, y: number, w: number, h: number, tint?: string) {
        const sprite = place(parent, key, this.frame(key), x, y, w, h);
        if (tint) sprite.color = color(tint);
        return sprite;
    }

    icon(parent: Node, key: ArtKey, cx: number, cy: number, maxW: number, maxH = maxW, tint?: string) {
        const rect = this.frame(key).rect;
        const ratio = Math.min(maxW / rect.width, maxH / rect.height);
        const w = rect.width * ratio, h = rect.height * ratio;
        return this.picture(parent, key, cx - w / 2, cy - h / 2, w, h, tint);
    }

    panel(parent: Node, key: Plate, x: number, y: number, w: number, h: number, tint?: string) {
        const sprite = this.picture(parent, key, x, y, w, h, tint);
        sprite.type = Sprite.Type.SLICED;
        this.skin(sprite, key, w, h);
        return sprite;
    }

    skin(sprite: Sprite, key: Plate, w: number, h: number) {
        const scale = borders[key][2];
        sprite.spriteFrame = this.frame(key);
        sprite.node.getComponent(UITransform)!.setContentSize(w / scale, h / scale);
        sprite.node.setScale(scale, scale, 1);
    }

    action(parent: Node, title: string, key: Plate, x: number, y: number, w: number, h: number,
        action?: () => void, name = title, size = 19) {
        const face = this.panel(parent, key, x, y, w, h, action ? undefined : '#bbc3d4');
        const bright = key === 'jade' || key === 'amber' || key === 'deploy';
        const caption = label(parent, title, x + w / 2, y + h / 2 - 1, w - 21, size,
            action ? (bright ? DARK : INK) : MUTED, true, true);
        if (action) button(parent, name, x, y, w, h, action, face);
        return caption;
    }

    control(parent: Node, key: ArtKey, name: string, x: number, y: number, size: number, action: () => void) {
        const face = this.icon(parent, key, x, y, size);
        const touch = Math.max(46, size + 4);
        button(parent, name, x - touch / 2, y - touch / 2, touch, touch, action, face);
        return face;
    }

    meter(parent: Node, key: Gauge, x: number, y: number, w: number, h: number) {
        this.panel(parent, 'track', x, y, w, h);
        const fill = this.picture(parent, `${key}Fill`, x + 4, y + 3, w - 8, h - 6);
        fill.type = Sprite.Type.FILLED;
        fill.fillType = Sprite.FillType.HORIZONTAL;
        fill.fillStart = 0;
        fill.fillRange = 1;
        return fill;
    }

    overlay(parent: Node, name: string, w: number, h: number, panel: Bounds, dismiss?: () => void) {
        const root = nodeAt(parent, name, 0, 0, w, h);
        root.addComponent(BlockInputEvents);
        this.picture(root, 'shade', -80, -160, w + 160, h + 320, '#555a83d9');
        if (dismiss) dismissOutside(root, [-80, -160, w + 160, h + 320], panel, () => {
            root.active = false;
            root.destroy();
            dismiss();
        });
        this.panel(root, 'frame', ...panel);
        return root;
    }

    scroll(parent: Node, name: string, x: number, y: number, w: number, h: number, total: number,
        offset: number, scale: number) {
        const view = nodeAt(parent, name, x, y, w, h);
        // Configure the sprite stencil before onLoad so Creator never constructs a graphics mask.
        view.active = false;
        const mask = view.addComponent(Mask);
        mask.type = Mask.Type.SPRITE_STENCIL;
        const stencil = mask.subComp as Sprite;
        stencil.sizeMode = Sprite.SizeMode.CUSTOM;
        stencil.spriteFrame = this.frame('shade');
        view.active = true;
        const content = nodeAt(view, '滚动内容', 0, 0, w, Math.max(total, h));
        const scroll = view.addComponent(ScrollView);
        scroll.horizontal = false;
        scroll.vertical = total > h;
        scroll.elastic = false;
        scroll.cancelInnerEvents = true;
        scroll.content = content;
        if (total > h) {
            const length = Math.max(28, h * h / total);
            const travel = h - length;
            const max = total - h;
            const cx = x + w - 4;
            const rail = nodeAt(parent, name + ' · 滚动条', cx, y + h / 2, 30, h, 0.5, 0.5);
            this.panel(rail, 'track', -h / 2, -4, h, 8).node.angle = -90;
            const thumb = this.panel(rail, 'progress', -length / 2, -4, length, 8);
            thumb.node.angle = -90;
            const sync = () => {
                const ratio = Math.min(1, Math.max(0, scroll.getScrollOffset().y / max));
                thumb.node.setPosition(0, travel * (0.5 - ratio));
            };
            content.on(Node.EventType.TRANSFORM_CHANGED, sync);
            rail.on(Node.EventType.TOUCH_START, () => scroll.stopAutoScroll());
            rail.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
                const next = scroll.getScrollOffset().y - e.getUIDelta().y / scale * max / travel;
                scroll.scrollToOffset(new Vec2(0, Math.min(max, Math.max(0, next))));
                sync();
            });
            if (offset > 0) scroll.scrollToOffset(new Vec2(0, Math.min(max, offset)));
            sync();
        }
        return { scroll, content };
    }
}
