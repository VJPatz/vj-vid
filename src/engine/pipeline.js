// A fresh worker per job keeps WASM memory out of the document and makes
// cancellation immediate even during a synchronous CPU kernel.
import { Emitter } from '../core/events.js';
import { CODES, SMError } from '../core/errors.js';

export class Pipeline extends Emitter {
  async run(job) {
    if (this.running) throw Error('A render is already running.');
    this.running = true;
    this.cancelled = false;
    const execute = async () => {
      if (this.cancelled) throw new SMError(CODES.E_CANCELLED, 'Cancelled.');
      return this.phase(job);
    };
    try {
      if (!globalThis.navigator?.locks) return await execute();
      return await navigator.locks.request('vj-vid-render', { ifAvailable: true }, (lock) => {
        if (!lock) throw Error('Another tab is rendering. Wait for it to finish.');
        return execute();
      });
    } finally {
      this.running = false;
    }
  }
  phase(job) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' });
      let timer;
      const finish = (error, value) => {
        clearTimeout(timer);
        this.cancelJob = null;
        worker.terminate();
        if (error) reject(error);
        else resolve(value);
      };
      this.cancelJob = () => finish(new SMError(CODES.E_CANCELLED, 'Cancelled.'));
      const reset = () => {
        clearTimeout(timer);
        timer = setTimeout(
          () =>
            finish(
              Error('No progress for 3 minutes. Retry at a smaller size or close other GPU-heavy apps.'),
            ),
          180000,
        );
      };
      reset();
      worker.onerror = (e) => finish(Error(e.message || 'Worker stopped unexpectedly.'));
      worker.onmessageerror = () => finish(Error('Could not read the worker result.'));
      worker.onmessage = ({ data }) => {
        reset();
        if (data.error) finish(Error(data.error));
        else if (data.result) finish(null, data.result);
        else {
          this.emit('status', data);
        }
      };
      try {
        worker.postMessage({ ...job, base: document.baseURI });
      } catch (e) {
        finish(e);
      }
    });
  }
  cancel() {
    this.cancelled = true;
    this.cancelJob?.();
  }
}
