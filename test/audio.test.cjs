const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'audio.js'), 'utf8');

function target() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, func, capture) { listeners.set(type, { func, capture }); },
    removeEventListener(type, func, capture) {
      const entry = listeners.get(type);
      if (entry?.func === func && entry.capture === capture) listeners.delete(type);
    },
    dispatch(type, event = {}) { listeners.get(type)?.func(event); },
  };
}

function setup() {
  const notes = [], gainValues = [];
  const timers = new Map();
  let nextTimer = 0, allowResume = false, audio;
  const sound = {
    ...target(),
    contains: (node) => node === sound || node === icon,
    setAttribute(name, value) { this[name] = value; },
    'aria-pressed': 'true',
  };
  const icon = {};
  const hint = { classList: new Set() };
  const gain = {
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime(value) { gainValues.push(value); },
  };
  const document = {
    ...target(),
    hidden: false,
    getElementById: (id) => id === 'sound' ? sound : hint,
  };
  const window = {
    ...target(),
    AudioContext: class {
      constructor() {
        this.currentTime = 0;
        this.state = 'suspended';
        audio = this;
      }
      resume() {
        if (!allowResume) return Promise.reject(new Error('No activation yet'));
        this.state = 'running';
        return Promise.resolve();
      }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
      close() { this.state = 'closed'; return Promise.resolve(); }
      createGain() { return { gain, connect() {} }; }
      createOscillator() {
        return {
          frequency: {},
          connect() {},
          start(at) { notes.push({ at, hz: this.frequency.value }); },
          stop() {},
        };
      }
    },
  };
  runInNewContext(source, {
    document, window,
    setInterval(fn) { timers.set(++nextTimer, fn); return nextTimer; },
    clearInterval(id) { timers.delete(id); },
  });
  return {
    document, window, sound, icon, hint, notes, gainValues, timers,
    get audio() { return audio; },
    allowAudio() { allowResume = true; },
    async gesture(type, target = document, key) {
      const event = { type, target, key };
      document.dispatch(type, event);
      if (sound.contains(target)) sound.dispatch(type, event);
    },
  };
}

test('a gesture during loading unlocks music at the first note, even after a failed attempt', async () => {
  const page = setup();
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(page.document.listeners.get(type).capture, true);
  }
  assert.equal(page.audio, undefined);
  await page.gesture('pointerdown');
  assert.equal(page.hint.classList.has('dismissed'), false);
  assert.equal(page.notes.length, 0);
  page.audio.currentTime = 60;
  page.allowAudio();
  await page.gesture('touchend');
  assert.equal(page.hint.classList.has('dismissed'), true);
  assert.equal(page.notes.length, 3); // The first bell's fundamental and two overtones.
  assert.ok(page.notes.every(({ at }) => at === 60.05));
  assert.ok(Math.abs(page.notes[0].hz - 392) < .01);
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(page.document.listeners.has(type), false);
  }
  await page.gesture('click', page.sound);
  assert.equal(page.sound['aria-pressed'], 'false');
  assert.equal(page.gainValues.at(-1), 0);
});

test('the first touch on the sound icon keeps music on; the next tap mutes', async () => {
  const page = setup();
  await page.gesture('pointerdown', page.icon);
  page.allowAudio();
  await page.gesture('touchend', page.icon);
  await page.gesture('click', page.icon);
  assert.equal(page.sound['aria-pressed'], 'true');
  await page.gesture('pointerdown', page.icon);
  await page.gesture('click', page.icon);
  assert.equal(page.sound['aria-pressed'], 'false');
});

test('pressing Space or clicking the sound button alone also keeps the first activation on', async () => {
  for (const key of [' ', null]) {
    const page = setup();
    page.allowAudio();
    if (key) await page.gesture('keydown', page.sound, key);
    await page.gesture('click', page.sound);
    assert.equal(page.sound['aria-pressed'], 'true');
    assert.equal(page.hint.classList.has('dismissed'), true);
    await page.gesture('click', page.sound);
    assert.equal(page.sound['aria-pressed'], 'false');
  }
});

test('visibility pause does not resume muted music, and pagehide disposes audio', async () => {
  const page = setup();
  page.allowAudio();
  await page.gesture('keydown');
  assert.equal(page.timers.size, 1);
  await page.gesture('click', page.sound);
  page.document.hidden = true;
  page.document.dispatch('visibilitychange');
  assert.equal(page.audio.state, 'suspended');
  assert.equal(page.timers.size, 0);
  page.document.hidden = false;
  page.document.dispatch('visibilitychange');
  assert.equal(page.audio.state, 'suspended');
  await page.gesture('click', page.sound);
  assert.equal(page.audio.state, 'running');
  assert.equal(page.gainValues.at(-1), .72);
  page.window.dispatch('pagehide', { persisted: false });
  assert.equal(page.audio.state, 'closed');
  assert.equal(page.timers.size, 0);
});
