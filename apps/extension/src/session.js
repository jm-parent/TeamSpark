import { CaptureScheduler, captureDelay, isDuplicate } from './capture.js';
import { addEvent, addShot, createJournal, finalize, isFull, normalizeEvent, shotsFull } from './journal.js';

// Une visite en cours : transforme les événements du script d'enregistrement en journal et en captures.
export class RecordingSession {
  constructor({ target, grabFrame, notify = (_state) => {}, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    this.grabFrame = grabFrame;
    this.notify = notify;
    this.now = now;
    this.journal = createJournal(target, now());
    this.recording = true;
    this.lastUrl = this.journal.target;
    this.lastThumb = undefined;
    this.scheduler = new CaptureScheduler({ capture: () => this.capture(), now, setTimer, clearTimer });
  }

  get full() {
    return isFull(this.journal, this.now());
  }

  onEvent(raw) {
    if (!this.recording) return;
    const event = normalizeEvent(raw);
    if (!event) return;
    const added = addEvent(this.journal, event, this.now());
    if (!added) return;
    if (added.type === 'navigate') this.lastUrl = added.url;
    this.report();
    const delay = captureDelay(added);
    if (delay !== undefined) this.scheduler.request(delay);
  }

  async capture() {
    if (!this.recording || shotsFull(this.journal)) return;
    const frame = await this.grabFrame();
    if (!frame || !this.recording || isDuplicate(this.lastThumb, frame.thumb)) return;
    if (!addShot(this.journal, { url: this.lastUrl, ext: frame.ext, data: frame.data }, this.now())) return;
    this.lastThumb = frame.thumb;
    this.report();
  }

  report() {
    this.notify({ type: 'state', recording: this.recording, events: this.journal.events.length, shots: this.journal.shots.length });
  }

  stop() {
    this.recording = false;
    this.scheduler.stop();
    return finalize(this.journal, this.now());
  }
}