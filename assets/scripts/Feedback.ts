import { AudioClip, AudioSource, Node, resources } from 'cc';
import type { Defense, Effect } from './Defense';

const levels = {
    tap: 0.22, deploy: 0.66, upgrade: 0.48, reward: 0.72, burst: 0.16,
    impact: 0.18, notice: 0.57, damage: 0.28, clear: 0.55, lost: 0.5,
};
type Cue = keyof typeof levels;
export type Preferences = { sound: boolean; numbers: boolean; skipQuiet: boolean };

export class Feedback {
    readonly prefs: Preferences = { sound: true, numbers: true, skipQuiet: false };
    private source?: AudioSource;
    private clips = new Map<Cue, AudioClip>();
    private last = new Map<Cue, number>();
    private seen = new WeakSet<Effect>();

    restore(data?: Partial<Preferences>) {
        if (!data) return;
        for (const key of Object.keys(this.prefs) as (keyof Preferences)[]) {
            const value = data[key];
            if (typeof value === 'boolean') this.prefs[key] = value;
        }
    }

    load(root: Node) {
        this.source = root.addComponent(AudioSource);
        this.source.playOnAwake = false;
        // Optional one-shots load independently. A missing audio device never prevents startup.
        for (const key of Object.keys(levels) as Cue[]) {
            resources.load('sfx/' + key, AudioClip, (error, clip) => {
                if (error || !clip || !this.source?.isValid) return;
                clip.addRef();
                this.clips.set(key, clip);
            });
        }
    }

    destroy() {
        this.source = undefined;
        for (const clip of this.clips.values()) clip.decRef();
        this.clips.clear();
    }

    play(key: Cue, gap = 80) {
        const clip = this.clips.get(key);
        if (!this.prefs.sound || !this.source?.isValid || !clip) return;
        const now = Date.now();
        if (now - (this.last.get(key) ?? -Infinity) < gap) return;
        this.last.set(key, now);
        this.source.playOneShot(clip, levels[key]);
    }

    /** Rate limits use wall time so a faster battle never triples the number of simultaneous sounds. */
    combat(model: Defense) {
        if (!this.prefs.sound || !this.source || model.finished) return;
        let damage = false, impact = false, fire = false;
        for (const effect of model.effects) {
            if (this.seen.has(effect)) continue;
            this.seen.add(effect);
            switch (effect.type) {
                case 'strike': damage = true; break;
                case 'detonate': case 'aftershock': case 'orbital': impact = true; break;
                case 'shot': case 'flame': fire = true; break;
            }
        }
        if (damage) this.play('damage', 1100);
        else if (impact) this.play('impact', 600);
        else if (fire) this.play('burst', 380);
    }
}
