import type { Arsenal, Weapon } from '../arsenal.ts';
import type { Difficulty, Hero } from '../options.ts';

export const REPLAY_FORMAT_VERSION = 1;
export const REPLAY_SIMULATION_VERSION = 'food-legends-fixed-60-v1';
export const MAX_REPLAY_EVENTS = 24_000;
export const MAX_REPLAY_TICKS = 108_000;

export type ReplayControlAction = 'left' | 'right' | 'jump' | 'fire';
export type ReplayDiscreteAction = 'blast' | 'drop';
export type ReplayOutcomeHint = 'boss_defeated' | 'chapter_complete' | 'player_lost' | 'abandoned';
export type ReplayStatus = 'recording' | 'completed' | 'aborted' | 'overflowed';

export interface ReplayRunConfig {
    mode: 'campaign';
    chapterIndex: number;
    hero: Hero;
    difficulty: Difficulty;
    weapon: Weapon;
    arsenal: Arsenal;
    startingHealth: number;
    initialAuto: boolean;
}

export type ReplayEvent =
    | { tick: number; sequence: number; type: 'control'; action: ReplayControlAction; down: boolean; source: string }
    | { tick: number; sequence: number; type: 'aim'; x: number; y: number }
    | { tick: number; sequence: number; type: 'auto'; enabled: boolean }
    | { tick: number; sequence: number; type: 'action'; action: ReplayDiscreteAction }
    | { tick: number; sequence: number; type: 'clear' };

export interface RunReplay {
    formatVersion: number;
    simulationVersion: string;
    runId: string;
    config: ReplayRunConfig;
    events: ReplayEvent[];
    status: ReplayStatus;
    endTick: number | null;
    outcomeHint: ReplayOutcomeHint | null;
}

export interface ReplayValidation {
    valid: boolean;
    errors: string[];
}

export interface ReplayInputState {
    held: Record<string, ReplayControlAction>;
    aim: { x: number; y: number } | null;
    auto: boolean;
}

export interface ReplayTickInput {
    state: ReplayInputState;
    actions: ReplayDiscreteAction[];
}

const heroes = new Set<Hero>(['burger', 'pizza', 'fries']);
const difficulties = new Set<Difficulty>(['story', 'arcade', 'hard']);
const weapons = new Set<Weapon>(['standard', 'spread', 'launcher']);
const controls = new Set<ReplayControlAction>(['left', 'right', 'jump', 'fire']);
const discreteActions = new Set<ReplayDiscreteAction>(['blast', 'drop']);
const sourcePattern = /^[A-Za-z0-9:_-]{1,32}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validTick(tick: number): boolean {
    return Number.isSafeInteger(tick) && tick >= 1 && tick <= MAX_REPLAY_TICKS;
}

function validSource(source: string): boolean {
    return sourcePattern.test(source) && source !== '__proto__';
}

function copyConfig(config: ReplayRunConfig): ReplayRunConfig {
    return {
        ...config,
        arsenal: {
            power: config.arsenal.power,
            speed: config.arsenal.speed,
            range: config.arsenal.range,
        },
    };
}

export function copyRunReplay(replay: RunReplay): RunReplay {
    return {
        ...replay,
        config: copyConfig(replay.config),
        events: replay.events.map((event) => ({ ...event })),
    };
}

export function createReplayInputState(initialAuto: boolean): ReplayInputState {
    return {
        held: Object.create(null) as Record<string, ReplayControlAction>,
        aim: null,
        auto: initialAuto,
    };
}

/**
 * Pure command reducer for a single simulation tick. The authoritative
 * gameplay simulator can consume this state without importing Pixi or DOM
 * code. All events passed here must belong to the same tick.
 */
export function applyReplayEventsForTick(
    previous: ReplayInputState,
    events: readonly ReplayEvent[],
): ReplayTickInput {
    const held = Object.assign(Object.create(null), previous.held) as Record<string, ReplayControlAction>;
    let aim = previous.aim ? { ...previous.aim } : null;
    let auto = previous.auto;
    const actions: ReplayDiscreteAction[] = [];
    const tick = events[0]?.tick;

    for (const event of events) {
        if (event.tick !== tick) {
            throw new RangeError('Replay input batch must contain one simulation tick.');
        }
        switch (event.type) {
            case 'control':
                if (!validSource(event.source)) {
                    throw new RangeError('Replay input contains an invalid source key.');
                }
                if (event.down) held[event.source] = event.action;
                else delete held[event.source];
                break;
            case 'aim':
                aim = { x: event.x, y: event.y };
                break;
            case 'auto':
                auto = event.enabled;
                break;
            case 'action':
                actions.push(event.action);
                break;
            case 'clear':
                for (const source of Object.keys(held)) delete held[source];
                aim = null;
                break;
        }
    }

    return { state: { held, aim, auto }, actions };
}

/**
 * Records only the inputs that reached the game control boundary. Run
 * configuration and outcome are client-reported metadata and must never be
 * treated by a server as proof of a valid achievement.
 */
export class ReplayRecorder {
    private readonly events: ReplayEvent[] = [];
    private sequence = 0;
    private status: ReplayStatus = 'recording';
    private endTick: number | null = null;
    private outcomeHint: ReplayOutcomeHint | null = null;
    private readonly aimEventByTick = new Map<number, number>();
    private readonly runId: string;
    private readonly config: ReplayRunConfig;

    constructor(runId: string, config: ReplayRunConfig) {
        this.runId = runId;
        this.config = copyConfig(config);
    }

    get isRecording(): boolean {
        return this.status === 'recording';
    }

    get eventCount(): number {
        return this.events.length;
    }

    private canRecord(tick: number): boolean {
        if (!this.isRecording || !validTick(tick)) {
            return false;
        }
        if (this.events.length >= MAX_REPLAY_EVENTS) {
            this.status = 'overflowed';
            return false;
        }
        return true;
    }

    private append<T extends ReplayEvent>(event: Omit<T, 'sequence'>): boolean {
        const tick = event.tick;
        if (!this.canRecord(tick)) {
            return false;
        }
        this.sequence += 1;
        this.events.push({ ...event, sequence: this.sequence } as T);
        return true;
    }

    recordControl(tick: number, action: ReplayControlAction, down: boolean, source: string): boolean {
        if (!this.isRecording || !validTick(tick) || !controls.has(action) || !validSource(source)) {
            return false;
        }
        const last = this.events.at(-1);
        if (
            last?.type === 'control'
            && last.tick === tick
            && last.action === action
            && last.down === down
            && last.source === source
        ) {
            return true;
        }
        if (!this.canRecord(tick)) return false;
        return this.append<Extract<ReplayEvent, { type: 'control' }>>({
            tick, type: 'control', action, down, source,
        });
    }

    recordAim(tick: number, x: number, y: number): boolean {
        if (
            !this.isRecording
            || !validTick(tick)
            || !Number.isFinite(x)
            || !Number.isFinite(y)
            || Math.abs(x) > 10_000
            || Math.abs(y) > 10_000
        ) {
            return false;
        }

        const previousIndex = this.aimEventByTick.get(tick);
        if (previousIndex !== undefined) {
            const previous = this.events[previousIndex];
            if (previous?.type === 'aim') {
                previous.x = x;
                previous.y = y;
                return true;
            }
        }

        if (!this.canRecord(tick)) return false;
        const added = this.append<Extract<ReplayEvent, { type: 'aim' }>>({
            tick, type: 'aim', x, y,
        });
        if (added) {
            this.aimEventByTick.set(tick, this.events.length - 1);
        }
        return added;
    }

    recordAuto(tick: number, enabled: boolean): boolean {
        return this.append<Extract<ReplayEvent, { type: 'auto' }>>({
            tick, type: 'auto', enabled,
        });
    }

    recordAction(tick: number, action: ReplayDiscreteAction): boolean {
        if (!discreteActions.has(action)) {
            return false;
        }
        return this.append<Extract<ReplayEvent, { type: 'action' }>>({
            tick, type: 'action', action,
        });
    }

    recordClear(tick: number): boolean {
        if (!this.isRecording || !validTick(tick)) {
            return false;
        }
        const last = this.events.at(-1);
        if (last?.type === 'clear' && last.tick === tick) {
            return true;
        }
        if (!this.canRecord(tick)) return false;
        return this.append<Extract<ReplayEvent, { type: 'clear' }>>({
            tick, type: 'clear',
        });
    }

    finish(tick: number, outcome: ReplayOutcomeHint): RunReplay {
        if (this.status === 'recording') {
            if (!Number.isSafeInteger(tick) || tick < 0 || tick > MAX_REPLAY_TICKS) {
                this.status = 'overflowed';
            } else {
                this.status = outcome === 'player_lost' || outcome === 'abandoned'
                    ? 'aborted'
                    : 'completed';
            }
        }
        this.endTick = Number.isSafeInteger(tick)
            ? Math.min(MAX_REPLAY_TICKS, Math.max(0, tick))
            : MAX_REPLAY_TICKS;
        this.outcomeHint = outcome;
        return this.snapshot();
    }

    snapshot(): RunReplay {
        return {
            formatVersion: REPLAY_FORMAT_VERSION,
            simulationVersion: REPLAY_SIMULATION_VERSION,
            runId: this.runId,
            config: copyConfig(this.config),
            events: this.events.map((event) => ({ ...event })),
            status: this.status,
            endTick: this.endTick,
            outcomeHint: this.outcomeHint,
        };
    }
}

/**
 * Validates replay structure only. Passing this check does not establish that
 * the input stream wins a boss fight or satisfies any achievement.
 */
export function validateReplayShape(value: unknown): ReplayValidation {
    const errors: string[] = [];
    const fail = (message: string) => {
        if (errors.length < 24) errors.push(message);
    };

    if (!isRecord(value)) {
        return { valid: false, errors: ['Replay must be an object.'] };
    }

    if (value.formatVersion !== REPLAY_FORMAT_VERSION) fail('Unsupported replay format version.');
    if (value.simulationVersion !== REPLAY_SIMULATION_VERSION) fail('Unsupported simulation version.');
    if (typeof value.runId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(value.runId)) fail('Invalid run ID.');

    const config = value.config;
    if (!isRecord(config)) {
        fail('Missing run configuration.');
    } else {
        if (config.mode !== 'campaign') fail('Unsupported replay mode.');
        if (!Number.isInteger(config.chapterIndex) || (config.chapterIndex as number) < 0 || (config.chapterIndex as number) > 5) {
            fail('Invalid campaign chapter.');
        }
        if (typeof config.hero !== 'string' || !heroes.has(config.hero as Hero)) fail('Invalid hero.');
        if (typeof config.difficulty !== 'string' || !difficulties.has(config.difficulty as Difficulty)) fail('Invalid difficulty.');
        if (typeof config.weapon !== 'string' || !weapons.has(config.weapon as Weapon)) fail('Invalid weapon.');
        if (!Number.isInteger(config.startingHealth) || (config.startingHealth as number) < 1 || (config.startingHealth as number) > 125) {
            fail('Invalid starting health.');
        }
        if (typeof config.initialAuto !== 'boolean') fail('Invalid initial autofire state.');
        if (!isRecord(config.arsenal)) {
            fail('Invalid starting arsenal.');
        } else {
            for (const upgrade of ['power', 'speed', 'range'] as const) {
                const level = config.arsenal[upgrade];
                if (!Number.isInteger(level) || (level as number) < 0 || (level as number) > 3) {
                    fail('Invalid starting arsenal level.');
                    break;
                }
            }
        }
    }

    if (value.status !== 'completed' && value.status !== 'aborted') {
        fail('Replay is not a finalized, complete recording.');
    }
    if (!Number.isSafeInteger(value.endTick) || (value.endTick as number) < 0 || (value.endTick as number) > MAX_REPLAY_TICKS) {
        fail('Invalid replay end tick.');
    }
    if (
        value.outcomeHint !== 'boss_defeated'
        && value.outcomeHint !== 'chapter_complete'
        && value.outcomeHint !== 'player_lost'
        && value.outcomeHint !== 'abandoned'
    ) {
        fail('Invalid client-reported outcome hint.');
    } else if (
        (value.status === 'completed' && value.outcomeHint !== 'boss_defeated' && value.outcomeHint !== 'chapter_complete')
        || (value.status === 'aborted' && value.outcomeHint !== 'player_lost' && value.outcomeHint !== 'abandoned')
    ) {
        fail('Replay status conflicts with its client-reported outcome hint.');
    }

    if (!Array.isArray(value.events) || value.events.length > MAX_REPLAY_EVENTS) {
        fail('Replay event list is missing or exceeds its limit.');
        return { valid: false, errors };
    }

    let previousTick = 0;
    let previousSequence = 0;
    const endTick = Number.isSafeInteger(value.endTick) ? value.endTick as number : MAX_REPLAY_TICKS;
    for (const rawEvent of value.events) {
        if (!isRecord(rawEvent)) {
            fail('Replay contains a malformed event.');
            break;
        }
        const tick = rawEvent.tick;
        const sequence = rawEvent.sequence;
        if (!Number.isSafeInteger(tick) || (tick as number) < 1 || (tick as number) > endTick) {
            fail('Replay event has an invalid tick.');
            break;
        }
        if ((tick as number) < previousTick) {
            fail('Replay events are not ordered by tick.');
            break;
        }
        if (!Number.isSafeInteger(sequence) || (sequence as number) <= previousSequence) {
            fail('Replay event sequence is not strictly increasing.');
            break;
        }
        previousTick = tick as number;
        previousSequence = sequence as number;

        if (rawEvent.type === 'control') {
            if (typeof rawEvent.action !== 'string' || !controls.has(rawEvent.action as ReplayControlAction)) {
                fail('Replay contains an unsupported control action.');
                break;
            }
            if (typeof rawEvent.down !== 'boolean' || typeof rawEvent.source !== 'string' || !validSource(rawEvent.source)) {
                fail('Replay contains an invalid control state or source.');
                break;
            }
        } else if (rawEvent.type === 'aim') {
            if (
                typeof rawEvent.x !== 'number' || !Number.isFinite(rawEvent.x) || Math.abs(rawEvent.x) > 10_000
                || typeof rawEvent.y !== 'number' || !Number.isFinite(rawEvent.y) || Math.abs(rawEvent.y) > 10_000
            ) {
                fail('Replay contains invalid aim coordinates.');
                break;
            }
        } else if (rawEvent.type === 'auto') {
            if (typeof rawEvent.enabled !== 'boolean') {
                fail('Replay contains an invalid autofire state.');
                break;
            }
        } else if (rawEvent.type === 'action') {
            if (typeof rawEvent.action !== 'string' || !discreteActions.has(rawEvent.action as ReplayDiscreteAction)) {
                fail('Replay contains an unsupported discrete action.');
                break;
            }
        } else if (rawEvent.type !== 'clear') {
            fail('Replay contains an unknown event type.');
            break;
        }
    }

    return { valid: errors.length === 0, errors };
}
