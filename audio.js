// Load independently of Three.js so a gesture during loading can unlock audio.
window.birthdayMusic = (function musicBox() {
  const phrase = [
    [67, 0], [67, .5], [69, 1], [67, 2], [72, 3], [71, 4],
    [67, 6], [67, 6.5], [69, 7], [67, 8], [74, 9], [72, 10],
    [67, 12], [67, 12.5], [79, 13], [76, 14], [72, 15], [71, 16], [69, 17],
    [77, 18.5], [77, 19], [76, 19.5], [72, 20.5], [74, 21.5], [72, 22.5],
  ];
  const beat = .46;
  const Audio = window.AudioContext || window.webkitAudioContext;
  const sound = document.getElementById('sound');
  const hint = document.getElementById('sound-hint');
  const gestures = ['pointerdown', 'touchend', 'click', 'keydown'];
  let context, master, index = 0, offset = 0, timer = 0;
  let enabled = true, unlocked = false, pageHidden = false, closed = false;
  let firstSoundPress = null;

  function stopListening() {
    for (const type of gestures) document.removeEventListener(type, unlock, true);
  }

  function onRunning() {
    if (closed || context.state !== 'running') return;
    if (document.hidden || pageHidden) {
      pause();
      return;
    }
    if (!unlocked) {
      unlocked = true;
      offset = context.currentTime + .05;
      hint.classList.add('dismissed');
      stopListening();
    }
    if (!timer) {
      update();
      timer = setInterval(update, 50);
    }
  }

  function ensure() {
    if (!Audio || closed) return null;
    try {
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = enabled ? .72 : 0;
        master.connect(context.destination);
      }
      if (context.state === 'running') onRunning();
      else context.resume().then(onRunning, () => {});
      return context;
    } catch {
      return null;
    }
  }

  function isActivationKey(event) {
    return event.key === 'Enter' || event.key === ' ';
  }

  function unlock(event) {
    if (sound.contains(event.target) && (event.type !== 'keydown' || isActivationKey(event))) {
      firstSoundPress = event;
    }
    ensure();
  }

  function soundPress(event) {
    // Discard a previous press that never produced a click (e.g. a drag off).
    if (event !== firstSoundPress) firstSoundPress = null;
  }

  // Each bell has a soft fundamental and two faster-decaying overtones.
  function bell(note, at, volume = 1) {
    const hz = 440 * Math.pow(2, (note - 69) / 12);
    for (const [ratio, peak, decay] of [[1, .095, .85], [2, .027, .40], [3.01, .012, .23]]) {
      const osc = context.createOscillator();
      const env = context.createGain();
      osc.frequency.value = hz * ratio;
      env.gain.setValueAtTime(.0001, at);
      env.gain.exponentialRampToValueAtTime(peak * volume, at + .014);
      env.gain.exponentialRampToValueAtTime(.0001, at + decay);
      osc.connect(env);
      env.connect(master);
      osc.start(at);
      osc.stop(at + decay + .01);
      osc.onended = () => { osc.disconnect(); env.disconnect(); };
    }
  }

  function update() {
    if (context.state !== 'running') return;
    const now = context.currentTime;
    // Reschedule after an interruption rather than stacking overdue notes.
    if (offset + phrase[index][1] * beat < now) offset = now + .05 - phrase[index][1] * beat;
    while (offset + phrase[index][1] * beat < now + .12) {
      const [note, start] = phrase[index];
      if (enabled) bell(note, offset + start * beat);
      if (++index === phrase.length) {
        offset += 28 * beat;
        index = 0;
      }
    }
  }

  function stopScheduling() {
    clearInterval(timer);
    timer = 0;
  }

  function pause() {
    firstSoundPress = null;
    stopScheduling();
    if (context?.state === 'running') context.suspend().catch(() => {});
  }

  function syncVisibility() {
    if (document.hidden || pageHidden) pause();
    else if (unlocked && enabled) ensure();
  }

  function close() {
    if (closed) return;
    closed = true;
    stopListening();
    stopScheduling();
    sound.disabled = true;
    hint.classList.add('dismissed');
    if (context) context.close().catch(() => {});
  }

  if (!Audio) {
    sound.hidden = hint.hidden = true;
  } else {
    for (const type of gestures) document.addEventListener(type, unlock, true);
    sound.addEventListener('pointerdown', soundPress);
    sound.addEventListener('pointercancel', soundPress);
    sound.addEventListener('keydown', (event) => { if (isActivationKey(event)) soundPress(event); });
    sound.addEventListener('click', () => {
      // Capture may have unlocked audio before this same click reached the button.
      const firstPress = !unlocked || firstSoundPress !== null;
      firstSoundPress = null;
      if (firstPress && enabled) return;
      enabled = !enabled;
      if (enabled) ensure();
      if (context) master.gain.setTargetAtTime(enabled ? .72 : 0, context.currentTime, .025);
      sound.setAttribute('aria-pressed', String(enabled));
      hint.classList.add('dismissed');
    });
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', (event) => {
      pageHidden = true;
      if (event.persisted) pause();
      else close();
    });
    window.addEventListener('pageshow', () => { pageHidden = false; syncVisibility(); });
  }

  return {
    ensure,
    celebrate() {
      if (!context || context.state !== 'running' || !enabled) return;
      [72, 79, 84].forEach((note, i) => bell(note, context.currentTime + .1 + i * .085, .72));
    },
    close,
  };
}());
