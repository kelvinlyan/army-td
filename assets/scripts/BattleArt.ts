import { Color, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import type { Enemy, Soldier } from './Defense';

type ArtKey = Soldier['kind'] | Enemy['kind'] | 'flyer' | 'base' | 'miner';
// Padded atlas rectangles followed by width in battlefield units.
const regions: Record<ArtKey, [number, number, number, number, number]> = {
    rifle:    [52, 70, 255, 225, 26],
    flamer:   [352, 56, 251, 239, 28],
    heavy:    [638, 53, 277, 244, 31],
    elite:    [953, 41, 289, 255, 32],
    tank:     [13, 366, 293, 227, 40],
    tank2:    [318, 375, 291, 223, 41],
    tank3:    [645, 328, 289, 275, 46],
    base:     [940, 340, 303, 259, 85],
    fighter:  [31, 692, 272, 181, 40],
    fighter2: [321, 675, 295, 210, 44],
    carrier:  [631, 652, 304, 232, 50],
    miner:    [952, 687, 288, 190, 32],
    crawler:  [48, 1030, 226, 162, 23],
    runner:   [322, 998, 272, 195, 28],
    brute:    [632, 994, 297, 199, 37],
    flyer:    [955, 964, 268, 236, 32],
};

const hurt = new Color(255, 144, 119);

export class BattleArt {
    private frames = new Map<ArtKey, SpriteFrame>();
    private pool: Sprite[] = [];
    private used = 0;

    constructor(private parent: Node, texture: Texture2D) {
        for (const key of Object.keys(regions) as ArtKey[]) {
            const [x, y, w, h] = regions[key];
            const frame = new SpriteFrame();
            frame.reset({ texture, rect: new Rect(x, y, w, h), originalSize: new Size(w, h) });
            frame.packable = false;
            this.frames.set(key, frame);
        }
    }

    destroy() {
        for (const frame of this.frames.values()) frame.destroy();
    }

    private create(parent: Node) {
        const node = new Node('Unit');
        node.layer = parent.layer;
        parent.addChild(node);
        node.addComponent(UITransform);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        return sprite;
    }

    private setFrame(sprite: Sprite, key: ArtKey, width: number) {
        const frame = this.frames.get(key)!;
        sprite.spriteFrame = frame;
        sprite.node.getComponent(UITransform)!.setContentSize(width, width * frame.rect.height / frame.rect.width);
    }

    icon(parent: Node, key: string, x: number, y: number, width: number) {
        if (!this.frames.has(key as ArtKey)) return false;
        const sprite = this.create(parent);
        this.setFrame(sprite, key as ArtKey, width);
        sprite.node.setPosition(x, -y);
        return true;
    }

    draw(key: ArtKey, x: number, y: number, facing: number, scale = 1, hit = false) {
        const sprite = this.pool[this.used] ?? (this.pool[this.used] = this.create(this.parent));
        this.used++;
        const node = sprite.node;
        node.active = true;
        if (sprite.spriteFrame !== this.frames.get(key)) this.setFrame(sprite, key, regions[key][4]);
        const left = Math.cos(facing) < 0;
        const enemy = key === 'crawler' || key === 'runner' || key === 'brute' || key === 'flyer';
        node.angle = enemy ? (left ? 1 : -1) * Math.asin(Math.sin(facing)) * 20 : 0;
        node.setScale(left ? -scale : scale, scale, 1);
        node.setPosition(x, -y);
        sprite.color = hit ? hurt : Color.WHITE;
    }

    finish() {
        for (let i = this.used; i < this.pool.length && this.pool[i].node.active; i++) {
            this.pool[i].node.active = false;
        }
        this.used = 0;
    }
}
