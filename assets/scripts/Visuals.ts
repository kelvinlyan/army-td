import { Color, Graphics } from 'cc';
import type { BattleArt } from './BattleArt';
import { Defense, flameHalfAngle, Soldier, station, stationPoint, Upgrade } from './Defense';

const colors = new Map<string, Color>();

export function color(hex: string): Color {
    let value = colors.get(hex);
    if (!value) {
        value = new Color().fromHEX(hex);
        colors.set(hex, value);
    }
    return value;
}

export function box(g: Graphics, x: number, y: number, w: number, h: number, fill: string, radius = 0) {
    if (radius) g.roundRect(x, -y - h, w, h, radius);
    else g.rect(x, -y - h, w, h);
    g.fillColor = color(fill);
    g.fill();
}

export function outline(g: Graphics, x: number, y: number, w: number, h: number, stroke: string, radius = 0, width = 1) {
    if (radius) g.roundRect(x, -y - h, w, h, radius);
    else g.rect(x, -y - h, w, h);
    g.strokeColor = color(stroke);
    g.lineWidth = width;
    g.stroke();
}

export function disk(g: Graphics, x: number, y: number, r: number, fill: string) {
    g.circle(x, -y, r);
    g.fillColor = color(fill);
    g.fill();
}

export function ring(g: Graphics, x: number, y: number, r: number, stroke: string, width = 1) {
    g.circle(x, -y, r);
    g.strokeColor = color(stroke);
    g.lineWidth = width;
    g.stroke();
}

export type Point = [number, number];

export function poly(g: Graphics, points: Point[], fill: string, border?: string, width = 1) {
    g.moveTo(points[0][0], -points[0][1]);
    for (const [x, y] of points.slice(1)) g.lineTo(x, -y);
    g.close();
    g.fillColor = color(fill);
    g.fill();
    if (border) {
        g.moveTo(points[0][0], -points[0][1]);
        for (const [x, y] of points.slice(1)) g.lineTo(x, -y);
        g.close();
        g.strokeColor = color(border);
        g.lineWidth = width;
        g.stroke();
    }
}

export function line(g: Graphics, points: Point[], stroke: string, width = 1) {
    g.moveTo(points[0][0], -points[0][1]);
    for (const [x, y] of points.slice(1)) g.lineTo(x, -y);
    g.strokeColor = color(stroke);
    g.lineWidth = width;
    g.stroke();
}

function radial(x: number, y: number, radius: number, sides: number, turn = Math.PI / 8): Point[] {
    return Array.from({ length: sides }, (_, index) => {
        const angle = turn + index / sides * Math.PI * 2;
        return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    });
}

export function icon(g: Graphics, kind: Upgrade | 'ore' | 'oil' | 'pause' | 'play' | 'base' | 'target',
    x: number, y: number, size: number, tint: string) {
    const s = size / 24;
    const p = (points: Point[]) => points.map(([dx, dy]): Point => [x + dx * s, y + dy * s]);
    const stroke = (points: Point[]) => line(g, p(points), tint, 1.8 * s);
    const shape = (points: Point[], fill = tint) => poly(g, p(points), fill);
    switch (kind) {
        case 'ore':
            shape([[-8, 1], [-4, -7], [4, -9], [8, -2], [6, 7], [-3, 9]]);
            shape([[-4, -7], [4, -9], [2, 0], [-8, 1]], '#fff1b5');
            shape([[2, 0], [8, -2], [6, 7], [-3, 9]], '#ac7242');
            return;
        case 'oil':
            shape([[0, -9], [7, 1], [7, 5], [4, 8], [-4, 8], [-7, 5], [-7, 1]]);
            line(g, p([[-4, 2], [-4, 4], [-2, 6]]), '#fff3c1', 1.25 * s);
            return;
        case 'capacity':
            ring(g, x, y - 4 * s, 3.3 * s, tint, 1.7 * s);
            stroke([[-8, 8], [-8, 4], [-4, 1], [4, 1], [8, 4], [8, 8]]);
            return;
        case 'miner':
            stroke([[-7, 8], [4, -5]]);
            stroke([[-7, -6], [0, -8], [6, -5], [9, 0]]);
            return;
        case 'driller':
            stroke([[-8, 8], [0, -8], [8, 8], [-8, 8]]);
            stroke([[-5, 2], [5, 2]]);
            stroke([[0, -8], [0, 8]]);
            return;
        case 'elite':
        case 'rifle':
        case 'heavy':
            shape([[-9, -1], [1, -1], [1, -4], [5, -4], [5, -1], [10, -1], [10, 2], [1, 2],
                [-3, 6], [-6, 6], [-4, 2], [-9, 2]]);
            if (kind === 'heavy' || kind === 'elite') stroke([[-8, -6], [1, -6]]);
            return;
        case 'flamer':
            shape([[2, -10], [7, -2], [8, 3], [5, 8], [0, 10], [-5, 7], [-7, 2], [-4, -5], [-2, -1]]);
            shape([[0, 1], [4, 6], [1, 9], [-2, 7]], '#fff4cc');
            return;
        case 'tankCamp':
        case 'tankTech':
        case 'tank':
        case 'tank2':
        case 'tank3':
            box(g, x - 9 * s, y - 4 * s, 17 * s, 11 * s, tint, 2 * s);
            box(g, x - 4 * s, y - 8 * s, 8 * s, 7 * s, tint, s);
            stroke([[0, -6], [10, -6]]);
            stroke([[-8, 9], [7, 9]]);
            return;
        case 'airCamp':
        case 'airTech':
        case 'fighter':
            shape([[10, 0], [1, 2], [-5, 9], [-2, 2], [-9, 4], [-7, 0], [-9, -4], [-2, -2], [-5, -9], [1, -2]]);
            return;
        case 'fighter2':
            shape([[11, 0], [1, 3], [-7, 10], [-9, 6], [-5, 0], [-9, -6], [-7, -10], [1, -3]]);
            return;
        case 'carrier':
            shape([[10, 0], [5, 6], [-6, 6], [-10, 4], [-10, -4], [-6, -6], [5, -6]]);
            line(g, p([[-7, 0], [6, 0]]), '#24393d', 1.5 * s);
            return;
        case 'infantryTech':
        case 'mechanicalTech':
        case 'flightTech':
        case 'carrierTech': {
            const symbols = { infantryTech: 'flamer', mechanicalTech: 'tank', flightTech: 'fighter', carrierTech: 'carrier' } as const;
            icon(g, symbols[kind], x, y, size, tint);
            return;
        }
        case 'oilUnlock':
        case 'waveOil':
            icon(g, 'oil', x, y, size, tint);
            return;
        case 'waveOre':
            icon(g, 'ore', x, y, size, tint);
            return;
        case 'barracks':
        case 'armor':
        case 'base':
            stroke([[0, -9], [8, -6], [7, 3], [4, 8], [0, 10], [-4, 8], [-7, 3], [-8, -6], [0, -9]]);
            stroke([[0, -4], [0, 5]]);
            stroke([[-4, 0], [4, 0]]);
            return;
        case 'repair':
            stroke([[-9, 1], [-5, 1], [-2, -6], [2, 7], [5, 1], [9, 1]]);
            return;
        case 'tankDamage':
        case 'airDamage':
        case 'damage':
            shape([[-8, 6], [4, -8], [8, -8], [8, -4], [-5, 9]]);
            stroke([[-8, 0], [0, 8]]);
            return;
        case 'tankRate':
        case 'airRate':
        case 'rate':
            shape([[2, -10], [-7, 2], [-1, 2], [-3, 10], [8, -3], [2, -3]]);
            return;
        case 'pause':
            box(g, x - 5 * s, y - 6 * s, 3 * s, 12 * s, tint, s);
            box(g, x + 2 * s, y - 6 * s, 3 * s, 12 * s, tint, s);
            return;
        case 'play':
            shape([[-4, -7], [7, 0], [-4, 7]]);
            return;
        case 'target':
            ring(g, x, y, 6 * s, tint, 1.5 * s);
            stroke([[-10, 0], [-4, 0]]);
            stroke([[4, 0], [10, 0]]);
            stroke([[0, -10], [0, -4]]);
            stroke([[0, 4], [0, 10]]);
    }
}

export function arenaGround(g: Graphics, top: number, bottom: number, cx: number, cy: number) {
    box(g, 0, top, 540, bottom - top, '#754938');
    const radius = Math.min(243, bottom - cy, cy - top);
    for (let band = 0; band < 7; band++) disk(g, cx, cy, radius * (1 - band / 8), '#ffaf7207');
    for (let i = 0; i < 230; i++) {
        const x = ((i * 167 + i * i * 23) % 1051) / 1051 * 535;
        const y = top + 6 + ((i * 131 + i * i * 39) % 733) / 733 * (bottom - top - 12);
        const near = Math.hypot(x - cx, y - cy);
        if (near < 52) continue;
        if (i % 17 === 0) {
            poly(g, [[x - 9, y + 4], [x - 7, y - 3], [x - 1, y - 6], [x + 7, y - 1], [x + 13, y + 3],
                [x + 5, y + 7]], '#482d25');
            poly(g, [[x - 8, y + 2], [x - 6, y - 4], [x - 1, y - 7], [x + 5, y - 3], [x + 7, y + 2],
                [x, y + 4]], i % 2 === 0 ? '#935d46' : '#684130');
            line(g, [[x - 6, y - 3], [x - 1, y - 6], [x + 4, y - 3]], '#ffc48d75');
        } else {
            disk(g, x, y, i % 5 === 0 ? 1.5 : 0.7, i % 3 === 0 ? '#70817448' : '#0c141640');
        }
    }
    const circle = radial(cx, cy, Math.min(radius, station.outer), 108);
    for (let i = 0; i < circle.length; i += 2) {
        line(g, [circle[i], circle[i + 1]], '#a6dded60', 1.2);
    }
    for (const x of [15, 525]) {
        for (const y of [top + 13, bottom - 13]) {
            line(g, [[x, y + (y < cy ? 17 : -17)], [x, y], [x + (x < cx ? 23 : -23), y]], '#8bada175', 1.4);
        }
    }
}

function outpost(g: Graphics, x: number, y: number, model: Defense) {
    const { time } = model;
    const damaged = model.hp < model.maxHp * 0.3;
    const pts = (pairs: Point[]) => pairs.map(([dx, dy]): Point => [x + dx, y + dy]);
    const part = (pairs: Point[], fill: string, edge?: string) => poly(g, pts(pairs), fill, edge);
    g.ellipse(x + 1, -y - 25, 54, 27);
    g.fillColor = color('#10191ac4');
    g.fill();
    part([[-43, 0], [-30, -23], [28, -23], [43, 0], [43, 18], [26, 34], [-26, 34], [-43, 18]], '#131e22', '#10171a');
    part([[-40, 0], [-25, -19], [25, -19], [40, 0], [27, 23], [-27, 23]], '#647571', '#182427');
    part([[-40, 2], [-28, 21], [28, 21], [40, 2], [40, 12], [25, 29], [-25, 29], [-40, 12]], '#3e5252', '#19292c');
    part([[-26, -2], [-15, -17], [15, -17], [27, -3], [17, 13], [-17, 13]], '#d18e43', '#212d2d');
    part([[-29, -3], [-29, -20], [-15, -35], [14, -35], [28, -20], [28, -3], [15, 10], [-15, 10]], '#415153', '#172329');
    part([[-29, -20], [-15, -35], [14, -35], [28, -20], [15, -7], [-15, -7]], '#869493', '#263436');
    part([[15, -7], [28, -20], [28, -3], [15, 10]], '#485e60');
    part([[-29, -20], [-15, -7], [-15, 10], [-29, -3]], '#526769');
    part([[-13, -6], [13, -6], [13, 10], [-13, 10]], '#27383b', '#17262b');
    box(g, x - 8, y - 3, 16, 12, '#557170', 2);
    box(g, x - 7, y, 14, 2, damaged ? '#ff8d72' : '#9cf5d2', 1);
    part([[-22, -21], [-15, -29], [-1, -29], [-7, -20], [-15, -16]], '#b3c3bd');
    part([[8, -30], [15, -30], [23, -21], [17, -17], [9, -24]], '#dfa85e');
    line(g, pts([[-32, 11], [-25, 18], [-17, 18]]), '#e6b36c', 2.5);
    line(g, pts([[32, 11], [25, 18], [17, 18]]), '#e6b36c', 2.5);
    for (const dx of [-34, 34]) disk(g, x + dx, y + 4, 2, '#a9f2d1');
    disk(g, x, y - 25, 10, '#213638');
    ring(g, x, y - 25, 9, '#9fb4aa');
    const sweep = time * 1.8;
    poly(g, [[x, y - 25], [x + Math.cos(sweep) * 8, y - 25 + Math.sin(sweep) * 8],
        [x + Math.cos(sweep - 0.7) * 8, y - 25 + Math.sin(sweep - 0.7) * 8]], '#95f4cf90');
    disk(g, x, y - 25, 1.7, '#95f4cf');
    for (let i = 1; i < model.levels.base; i++) {
        const offset = (i - 2) * 9;
        box(g, x + offset - 3, y + 17, 6, 3, '#9de6c5', 1);
    }
    line(g, pts([[20, -23], [24, -44], [29, -46]]), '#8fa69c', 1.5);
    disk(g, x + 29, y - 46, 2, Math.sin(time * 5) > 0 ? '#ffc377' : '#996c49');
}

const unitTints: Record<Soldier['kind'], string> = {
    rifle: '#8de8c0', flamer: '#ff9972', heavy: '#eec578', elite: '#c4a7ee',
    tank: '#e6d893', tank2: '#e9a575', tank3: '#cdb3ff', fighter: '#9ddffc', fighter2: '#aebcff', carrier: '#bee6f6',
};

function drawUnit(g: Graphics, soldier: Soldier, x: number, y: number) {
    const { kind, facing } = soldier;
    const tint = unitTints[kind];
    const scale = kind === 'tank3' ? 1.24 : kind === 'tank2' || kind === 'fighter2' ? 1.1 : 1;
    const scaleX = Math.cos(facing) < 0 ? -scale : scale;
    const project = ([dx, dy]: Point): Point => [x + dx * scaleX, y + dy * scale];
    const shape = (points: Point[], fill: string) => poly(g, points.map(project), fill, '#172a2d');
    if (kind === 'tank' || kind === 'tank2' || kind === 'tank3') {
        disk(g, x, y + 4, 14 * scale, '#132125ab');
        shape([[-11, -9], [9, -9], [11, -6], [11, -3], [-11, -3]], '#172429');
        shape([[-11, 3], [11, 3], [11, 6], [9, 9], [-11, 9]], '#172429');
        shape([[-10, -6], [8, -6], [11, 0], [8, 6], [-10, 6]], '#748373');
        disk(g, x, y, 5.3 * scale, tint);
        line(g, [[x, y], project([kind === 'tank2' ? 19 : 16, 0])], tint, 3.4 * scale);
    } else if (kind === 'fighter' || kind === 'fighter2' || kind === 'carrier') {
        const carrier = kind === 'carrier';
        disk(g, x + 3, y + 8, carrier ? 16 : 11, '#13212582');
        shape(carrier
            ? [[19, 0], [12, 8], [5, 12], [-13, 12], [-17, 6], [-17, -6], [-13, -12], [5, -12], [12, -8]]
            : [[14, 0], [3, 2], [-5, 11], [-3, 3], [-10, 5], [-7, 0], [-10, -5], [-3, -3], [-5, -11], [3, -2]], tint);
        line(g, [project(carrier ? [-12, 0] : [-6, 0]), project(carrier ? [12, 0] : [6, 0])], '#447389', 2);
        for (const side of [-1, 1]) {
            const [tx, ty] = project([carrier ? -9 : -3, side * (carrier ? 8 : 3)]);
            disk(g, tx, ty, 1.5, '#e4faff');
        }
    } else {
        const heavy = kind === 'heavy';
        disk(g, x, y + 3, heavy ? 11 : 8, '#132125a0');
        disk(g, x, y, heavy ? 8.5 : 6.5, '#324f4c');
        ring(g, x, y, heavy ? 8.3 : 6.3, tint, 1.25);
        if (kind === 'flamer' || kind === 'elite') {
            const [px, py] = project([-5, 0]);
            disk(g, px, py, 3, '#ad5241');
        }
        line(g, [[x, y], project([12, 0])], tint, heavy ? 3.6 : 2.4);
        disk(g, x, y, heavy ? 4.5 : 3.6, tint);
        disk(g, x - 1, y - 1.7, 1.8, '#e8fff4');
    }
}

export function arenaActors(g: Graphics, model: Defense, cx: number, cy: number, top: number, bottom: number,
    shadows: Graphics, art?: BattleArt) {
    g.clear();
    shadows.clear();
    const shadow = (x: number, y: number, radius: number) => {
        shadows.ellipse(x, -y, radius, radius * 0.36);
        shadows.fillColor = color('#28171580');
        shadows.fill();
    };
    const ping = (model.time % 3.6) / 3.6;
    ring(g, cx, cy, 50 + ping * 110, '#92f8ca' + Math.round(48 * (1 - ping)).toString(16).padStart(2, '0'));
    for (let i = 0; i < 18; i++) {
        const x = (i * 91 + model.time * (5 + i % 3)) % 526 + 7;
        const y = top + ((i * 137 + i * i * 7) % 379) / 379 * (bottom - top);
        disk(g, x, y, i % 5 === 0 ? 1.6 : 0.8, i % 3 === 0 ? '#e4bd7b8a' : '#addaca65');
    }
    if (art) {
        shadow(cx, cy + 26, 43);
        art.draw('base', cx, cy - 4, 0);
    }
    for (const enemy of model.enemies) {
        const x = cx + enemy.x;
        const y = cy + enemy.y;
        if (x < -15 || x > 555 || y < top - 10 || y > bottom + 10) continue;
        const angle = Math.atan2(-enemy.y, -enemy.x);
        if (art) {
            const size = enemy.enlarged ? 1.5 : 1;
            const height = size * (enemy.airborne ? 15 : enemy.kind === 'brute' ? 12 : 9);
            const bob = Math.sin(model.time * (enemy.airborne ? 5 : 13) + enemy.id) * (enemy.airborne ? 2 : 0.75);
            shadow(x, y + height, height);
            art.draw(enemy.airborne ? 'flyer' : enemy.kind, x, y + bob, angle, size, enemy.hit > 0.07);
            if (enemy.hp < enemy.maxHp) {
                box(g, x - 9, y - height - 6, 18, 3, '#281519', 1);
                box(g, x - 9, y - height - 6, 18 * enemy.hp / enemy.maxHp, 3, '#ff6652', 1);
            }
            continue;
        }
        const scale = (enemy.kind === 'brute' ? 1.45 : enemy.kind === 'runner' ? 0.8 : 1) * (enemy.enlarged ? 1.5 : 1);
        const project = (dx: number, dy: number): Point => [
            x + (dx * Math.cos(angle) - dy * Math.sin(angle)) * scale,
            y + (dx * Math.sin(angle) + dy * Math.cos(angle)) * scale,
        ];
        disk(g, x + 2, y + 4, 10 * scale, '#141b20ae');
        for (const side of [-1, 1]) {
            if (enemy.airborne) {
                poly(g, [project(5, 0), project(-3, side * 14), project(-8, side * 11), project(-5, 0)],
                    '#96c3ed', '#354764');
                continue;
            }
            for (const offset of [-5, 0, 5]) {
                const stride = Math.sin(model.time * enemy.speed * 0.34 + offset + enemy.id) * 2;
                line(g, [project(offset, 4 * side), project(offset - 2, 8 * side), project(offset + stride - 4, 10 * side)],
                    '#c47963', 1.6 * scale);
            }
        }
        poly(g, [project(-10, 0), project(-5, -6), project(4, -6), project(10, -3), project(10, 3),
            project(4, 6), project(-5, 6)], enemy.hit > 0 ? '#ffcfac'
            : enemy.airborne ? '#6988bd' : enemy.kind === 'runner' ? '#e79364' : '#ad5a53', '#34272a');
        line(g, [project(-6, -4), project(2, -3), project(6, -1)], '#ffb088', scale);
        const [eyeX, eyeY] = project(7, 0);
        disk(g, eyeX, eyeY, 1.65 * scale, '#ffe2aa');
        if (enemy.hp < enemy.maxHp) {
            box(g, x - 9, y - 15 * scale, 18, 2.5, '#172225', 1);
            box(g, x - 9, y - 15 * scale, 18 * enemy.hp / enemy.maxHp, 2.5, '#f88e76', 1);
        }
    }
    if (!art) outpost(g, cx, cy, model);
    for (const soldier of model.squad) {
        const post = stationPoint(soldier.postAngle);
        ring(g, cx + post.x, cy + post.y, 3.5, unitTints[soldier.kind] + '96');
    }
    for (const soldier of model.squad) {
        const x = cx + soldier.x;
        const y = cy + soldier.y;
        if (art) {
            const flying = soldier.kind === 'fighter' || soldier.kind === 'fighter2' || soldier.kind === 'carrier';
            if (soldier.kind === 'tank3') shadow(x, y + 19, 18);
            else shadow(x, y + (flying ? 19 : 10), flying ? 17 : 12);
            const hover = flying ? 2 * Math.sin(model.time * 3 + soldier.postAngle) : 0;
            art.draw(soldier.kind, x, y + hover, soldier.facing);
        } else drawUnit(g, soldier, x, y);
    }
    art?.finish();
    for (const effect of model.effects) {
        const x = cx + effect.x;
        const y = cy + effect.y;
        const tint = effect.style === 'air' ? '#acebff' : effect.style ? '#ffd388' : '#adffda';
        if (effect.type === 'flame') {
            const dx = effect.toX - effect.x;
            const dy = effect.toY - effect.y;
            const angle = Math.atan2(dy, dx);
            const range = Math.hypot(dx, dy);
            const sector: Point[] = [[x, y]];
            for (let i = 0; i <= 8; i++) {
                const edge = angle + flameHalfAngle * (i / 4 - 1);
                sector.push([x + Math.cos(edge) * range, y + Math.sin(edge) * range]);
            }
            poly(g, sector, '#f98b5260');
            for (let i = 0; i < 9; i++) {
                const progress = (model.time * 3 + i / 9) % 1;
                const spread = angle + flameHalfAngle * Math.sin(i * 4.2) * 0.82;
                disk(g, x + Math.cos(spread) * range * progress, y + Math.sin(spread) * range * progress,
                    2 + progress * 5, progress < 0.4 ? '#ffd388bc' : '#ff824b95');
            }
        } else if (effect.type === 'shot' || effect.type === 'strike') {
            const end: Point = [cx + effect.toX, cy + effect.toY];
            const dx = end[0] - x;
            const dy = end[1] - y;
            const angle = Math.atan2(dy, dx);
            const start = Math.min(14, Math.hypot(dx, dy) * 0.42);
            const muzzle: Point = [x + Math.cos(angle) * start, y + Math.sin(angle) * start];
            if (effect.style === 'flame') {
                const t = 1 - effect.time / 0.115;
                const px = muzzle[0] + (end[0] - muzzle[0]) * t;
                const py = muzzle[1] + (end[1] - muzzle[1]) * t;
                line(g, [[px - Math.cos(angle) * 12, py - Math.sin(angle) * 12], [px, py]], '#ff721a', 4);
                disk(g, px, py, 4.5, '#ff9724');
                disk(g, px, py, 2.7, '#fff5a2');
                continue;
            }
            line(g, [muzzle, end], effect.type === 'strike' ? '#ff8b64' : tint, effect.style ? 2.5 : 1.15);
            disk(g, muzzle[0], muzzle[1], 2.6, tint);
        } else {
            const burst = effect.type === 'burst';
            const progress = 1 - effect.time / (burst ? 0.32 : 0.22);
            const radius = 4 + progress * ((effect.radius ?? 17) - 4);
            ring(g, x, y, radius, burst ? '#f9af796d' : tint, burst ? 1.3 : 1);
            if (burst || effect.radius) {
                for (const [dx, dy] of radial(x, y, radius * 0.75, 6)) {
                    disk(g, dx, dy, 1.7 - progress, '#ffba88');
                }
            }
        }
    }
}
