export type TransitionConfig<S, C> = {
    target: S;
    cond?: (context: C) => boolean;
    actions?: (context: C) => void;
};

export type MachineConfig<S extends string, E extends string, C = object> = {
    initial: S;
    context?: C;
    states: {
        [State in S]: {
            on?: {
                [Event in E]?: S | TransitionConfig<S, C>;
            } & { "*"?: S | TransitionConfig<S, C> };
            entry?: ((context: C) => void)[];
            exit?: ((context: C) => void)[];
        };
    };
};

export class Machine<S extends string, E extends string, C = object> {
    private _state: S;
    private _context: C;
    private _config: MachineConfig<S, E, C>;
    private _listeners: Set<(state: S, context: C) => void> = new Set();
    private _inspectors: Set<(event: E, state: S, context: C) => void> = new Set();

    constructor(config: MachineConfig<S, E, C>) {
        this._config = config;
        this._state = config.initial;
        this._context = config.context || ({} as C);

        this._executeActions(this._config.states[this._state].entry);
    }

    get value(): S {
        return this._state;
    }

    get context(): C {
        return this._context;
    }

    inspect(callback: (event: E, state: S, context: C) => void): () => void {
        this._inspectors.add(callback);
        return () => this._inspectors.delete(callback);
    }

    send(event: E): void {
        this._inspectors.forEach(fn => fn(event, this._state, this._context));

        const currentStateNode = this._config.states[this._state];
        const transitions = currentStateNode.on;

        if (!transitions) return;

        let transition = transitions[event];
        if (!transition && '*' in transitions) {
            transition = (transitions as any)['*'];
        }

        if (!transition) return;

        const config: TransitionConfig<S, C> = typeof transition === 'string'
            ? { target: transition as S }
            : (transition as TransitionConfig<S, C>);

        if (config.cond && !config.cond(this._context)) return;

        const targetState = config.target;

        if (this._state !== targetState) {
            this._executeActions(currentStateNode.exit);

            if (config.actions) config.actions(this._context);

            this._state = targetState;

            this._executeActions(this._config.states[targetState].entry);

            this._notify();
        } else {
            this._executeActions(currentStateNode.exit);
            if (config.actions) config.actions(this._context);
            this._executeActions(this._config.states[targetState].entry);
            this._notify();
        }
    }

    can(event: E): boolean {
        const transitions = this._config.states[this._state].on;
        if (!transitions) return false;

        let transition = transitions[event];
        if (!transition && '*' in transitions) {
            transition = (transitions as any)['*'];
        }

        if (!transition) return false;

        const config: TransitionConfig<S, C> = typeof transition === 'string'
            ? { target: transition as S }
            : (transition as TransitionConfig<S, C>);

        if (config.cond && !config.cond(this._context)) return false;

        return true;
    }

    subscribe(callback: (state: S, context: C) => void): () => void {
        this._listeners.add(callback);
        return () => {
            this._listeners.delete(callback);
        };
    }

    private _executeActions(actions?: ((context: C) => void)[]) {
        if (actions) {
            actions.forEach(fn => fn(this._context));
        }
    }

    private _notify() {
        this._listeners.forEach((listener) => listener(this._state, this._context));
    }
}

export function createMachine<S extends string, E extends string, C = object>(
    config: MachineConfig<S, E, C>
) {
    return new Machine<S, E, C>(config);
}
