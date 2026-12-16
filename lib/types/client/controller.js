/** Staged browser state over the shared Host timeout catalog operations. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { parseTimeoutDraft } from "../timeout.js";
function stateFromSnapshot(snapshot) {
    return {
        id: snapshot.id,
        kind: snapshot.kind,
        group: snapshot.group,
        ...(snapshot.detail === undefined ? {} : { detail: snapshot.detail }),
        unit: snapshot.unit,
        defaultValue: snapshot.defaultValue,
        minValue: snapshot.minValue,
        maxValue: snapshot.maxValue,
        allowUnlimited: snapshot.allowUnlimited === true,
        available: snapshot.available,
        ...(snapshot.unavailableReason === undefined ? {} : { unavailableReason: snapshot.unavailableReason }),
        value: snapshot.value,
        draft: String(snapshot.value),
        saving: false,
        saved: false,
        resetStaged: false,
        saveError: undefined,
        confirmationIssue: undefined,
    };
}
/** Own pending calls and staged state for one Client plugin lifetime. */
export class PlanReviewTimeoutController {
    remote;
    store = createSnapshotStore({
        load: { kind: 'loading' },
        order: [],
        settings: {},
    });
    lifetime = new AbortController();
    pending = new Set();
    readGeneration = 0;
    disposed = false;
    constructor(remote) {
        this.remote = remote;
    }
    /** Bind state and actions without exposing the Remote service to the component. */
    inject() {
        return {
            hooks: { planReviewTimeout: this.store },
            edit: (id, text) => { this.edit(id, text); },
            reset: (id) => { this.reset(id); },
            save: (id) => this.save(id),
            retry: (id) => id === undefined ? this.load() : this.refresh(id),
        };
    }
    /** Start the initial authoritative read; the card shows loading until it settles. */
    async load() {
        if (this.disposed)
            return;
        const generation = ++this.readGeneration;
        this.store.update(state => {
            state.load = { kind: 'loading' };
            state.order = [];
            state.settings = {};
        });
        const task = this.remote.get(this.lifetime.signal);
        this.track(task);
        let result;
        try {
            result = await task;
        }
        catch (error) {
            if (!this.disposed && generation === this.readGeneration) {
                const message = error instanceof Error ? error.message : String(error);
                this.store.update(state => { state.load = { kind: 'error', message }; });
            }
            return;
        }
        if (this.disposed || generation !== this.readGeneration)
            return;
        if (!result.ok) {
            this.store.update(state => { state.load = { kind: 'error', message: result.error.message }; });
            return;
        }
        this.store.update(state => {
            const settings = {};
            const order = [];
            for (const snapshot of result.value.settings) {
                settings[snapshot.id] = stateFromSnapshot(snapshot);
                order.push(snapshot.id);
            }
            state.load = { kind: 'ready' };
            state.order = order;
            state.settings = settings;
        });
    }
    /** Re-read one setting after an unconfirmed or unknown write without discarding other drafts. */
    async refresh(id) {
        if (this.disposed)
            return;
        const generation = ++this.readGeneration;
        const task = this.remote.get(this.lifetime.signal);
        this.track(task);
        let result;
        try {
            result = await task;
        }
        catch (error) {
            if (!this.disposed && generation === this.readGeneration) {
                const message = error instanceof Error ? error.message : String(error);
                this.store.update(state => {
                    const setting = state.settings[id];
                    if (setting !== undefined)
                        setting.saveError = message;
                });
            }
            return;
        }
        if (this.disposed || generation !== this.readGeneration)
            return;
        if (!result.ok) {
            this.store.update(state => {
                const setting = state.settings[id];
                if (setting !== undefined)
                    setting.saveError = result.error.message;
            });
            return;
        }
        const snapshot = result.value.settings.find(candidate => candidate.id === id);
        this.store.update(state => {
            if (snapshot === undefined)
                return;
            state.settings[id] = stateFromSnapshot(snapshot);
        });
    }
    /** Cancel pending Remote calls and wait for their settlement before unmounting the namespace. */
    async dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        this.lifetime.abort();
        await Promise.allSettled([...this.pending]);
    }
    edit(id, text) {
        if (this.disposed)
            return;
        this.store.update(state => {
            const setting = state.settings[id];
            if (setting === undefined || setting.saving)
                return;
            setting.draft = text;
            setting.saved = false;
            setting.resetStaged = false;
            setting.saveError = undefined;
        });
    }
    reset(id) {
        if (this.disposed)
            return;
        this.store.update(state => {
            const setting = state.settings[id];
            if (setting === undefined || setting.saving)
                return;
            setting.draft = String(setting.defaultValue);
            setting.saved = false;
            setting.resetStaged = setting.value !== setting.defaultValue;
            setting.saveError = undefined;
        });
    }
    async save(id) {
        const snapshot = this.store.getSnapshot();
        const setting = snapshot.settings[id];
        if (this.disposed || setting === undefined || setting.saving
            || setting.confirmationIssue !== undefined || !setting.available)
            return;
        const value = parseTimeoutDraft(setting.kind, setting.draft);
        if (value === undefined || setting.draft === String(setting.value))
            return;
        this.store.update(state => {
            const current = state.settings[id];
            if (current === undefined)
                return;
            current.saving = true;
            current.saved = false;
            current.resetStaged = false;
            current.saveError = undefined;
        });
        const task = this.remote.set({ id, value }, this.lifetime.signal);
        this.track(task);
        let result;
        try {
            result = await task;
        }
        catch (error) {
            if (!this.disposed) {
                this.store.update(state => {
                    const current = state.settings[id];
                    if (current === undefined)
                        return;
                    current.saving = false;
                    current.saveError = error instanceof Error ? error.message : String(error);
                    current.confirmationIssue = { kind: 'unknown', value };
                });
            }
            return;
        }
        if (this.disposed)
            return;
        if (!result.ok) {
            const businessFailure = result.error.code === 'timeoutSettings/invalid'
                || result.error.code === 'timeoutSettings/unavailable'
                || result.error.code === 'timeoutSettings/save-failed';
            this.store.update(state => {
                const current = state.settings[id];
                if (current === undefined)
                    return;
                current.saving = false;
                current.saveError = result.error.message;
                current.confirmationIssue = businessFailure ? undefined : { kind: 'unknown', value };
            });
            return;
        }
        const view = result.value;
        this.store.update(state => {
            const current = state.settings[id];
            if (current === undefined)
                return;
            current.available = view.available;
            if (view.detail !== undefined)
                current.detail = view.detail;
            current.value = view.value;
            current.draft = String(view.value);
            current.defaultValue = view.defaultValue;
            current.minValue = view.minValue;
            current.maxValue = view.maxValue;
            current.allowUnlimited = view.allowUnlimited === true;
            current.saving = false;
            current.saved = view.confirmation === 'confirmed';
            current.resetStaged = false;
            current.saveError = view.confirmationError;
            current.confirmationIssue = view.confirmation === 'unconfirmed'
                ? { kind: 'unconfirmed', value: view.value }
                : undefined;
        });
    }
    track(task) {
        this.pending.add(task);
        void Promise.allSettled([task]).then(() => { this.pending.delete(task); });
    }
}
//# sourceMappingURL=controller.js.map