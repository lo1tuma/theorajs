export const workerObserver = `
const send = self.postMessage.bind(self);
const schedule = self.setInterval.bind(self);
const cancel = self.clearInterval.bind(self);
const shutdown = self.close.bind(self);
const timers = new Set();
self.setInterval = (...args) => {
    const timer = schedule(...args);
    timers.add(timer);
    return timer;
};
self.clearInterval = timer => {
    timers.delete(timer);
    cancel(timer);
};
self.postMessage = (message, ...args) => {
    send(message, ...args);
    if (message.type === 'data') send({ type: 'observed-transfer', length: message.frame.byteLength });
};
self.close = () => {
    send({ type: 'observed-close', active: timers.size });
    shutdown();
};
importScripts('/worker.js');
self.addEventListener('message', event => {
    send({ type: 'observed-command', command: event.data.command, active: timers.size });
});
`;

const observation = `<div id="test"></div><div id="info"></div><script>
window.captureFrame = null;
window.report = {
    received: 0, drawn: 0, eos: false, width: 0, height: 0,
    errors: [], workerErrors: [], transfers: [], lengths: [], commands: [],
    closedActive: null, terminated: 0, unique: 0, stopped: 0, activeTimers: 0,
    stopDrawn: null, stopTimers: null, captureReady: null
};
const timers = new Set();
const schedule = window.setInterval.bind(window);
const cancel = window.clearInterval.bind(window);
window.setInterval = (...args) => {
    const timer = schedule(...args);
    timers.add(timer);
    report.activeTimers = timers.size;
    return timer;
};
window.clearInterval = timer => {
    timers.delete(timer);
    report.activeTimers = timers.size;
    cancel(timer);
};
const frames = new WeakSet();
const NativeWorker = Worker;
window.Worker = class extends NativeWorker {
    constructor(...args) {
        super(...args);
        window.decoderWorker = this;
        this.addEventListener('error', event => report.workerErrors.push(event.message || 'Worker failed'));
        this.addEventListener('message', event => {
            const message = event.data;
            if (message.type === 'success') Object.assign(report, message.data);
            if (message.type === 'data') {
                report.received++;
                report.lengths.push(message.frame.byteLength);
                if (!frames.has(message.frame)) report.unique++;
                frames.add(message.frame);
            }
            if (message.type === 'error') report.errors.push(message.message);
            if (message.type === 'eos') report.eos = true;
            if (message.type === 'observed-transfer') report.transfers.push(message.length);
            if (message.type === 'observed-command') report.commands.push(message);
            if (message.type === 'observed-close') report.closedActive = message.active;
        });
    }
    terminate() {
        report.terminated++;
        super.terminate();
    }
};
const draw = CanvasRenderingContext2D.prototype.putImageData;
CanvasRenderingContext2D.prototype.putImageData = function(...args) {
    report.drawn++;
    const result = draw.apply(this, args);
    if (window.captureFrame !== null && report.drawn === window.captureFrame + 1) {
        for (const timer of timers) window.clearInterval(timer);
        window.decoderWorker.terminate();
        report.captureReady = window.captureFrame;
    }
    return result;
};
new MutationObserver(() => {
    if (document.querySelector('#info').textContent.startsWith('Elapsed time:')) {
        report.stopped++;
        report.stopDrawn = report.drawn;
        report.stopTimers = timers.size;
    }
}).observe(document.querySelector('#info'), { childList: true });
</script>`;

export const workerDocument = observation;
export const playerDocument = `${observation}<script src="/player.js"
    data-video-url="/fixture.ogg" data-worker-url="/observed-worker.js"></script>`;

export const VISUAL_FRAME_INDEX = 30;
export const visualDocument = `${observation}<style>
body { margin: 0; }
canvas { display: block; border: 1px solid red; }
</style>
<script>window.captureFrame = ${VISUAL_FRAME_INDEX};</script>
<script src="/player.js" data-video-url="/trailer.ogg" data-worker-url="/observed-worker.js"></script>`;
