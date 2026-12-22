import {clamp, GEAR_TOP} from './state.js';

export const VIBE_PEDAL_DEADZONE = .02;
export const VIBE_MIN_CONFIDENCE = .25;
const MIN_SPEED = 30, MAX_SPEED = 90;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

// Owns only the ordinary cruise target. It never starts the engine, selects a gear,
// changes the physics timestep, or steers. The driver's existing cruise switch is
// the permission to move; pedal and collision cancellation need a fresh opt-in.
export function createVibeDrive({onChange = () => {}} = {}) {
  let beatVisuals = false, tempoCruise = false, active = false;
  let status = 'off', message = 'Tempo cruise off', lastState = null, previous = null;
  let savedTarget = null, target = null, desired = null, phrase = null, previousMediaTime = null;
  let source = null, trackId = null;
  let frame = {}, published = '', authored = null;

  function diagnostics() {
    return {
      beatVisuals, tempoCruise, active, status, message,
      bpm: finite(frame.bpm), confidence: clamp(finite(frame.confidence), 0, 1),
      targetSpeed: active ? target : null, desiredSpeed: active ? desired : null,
      beat: beatVisuals && frame.playing ? clamp(finite(frame.beat), 0, 1) : 0,
      energy: beatVisuals && frame.playing ? clamp(finite(frame.energy), 0, 1) : 0,
      trackId,
      authoredProfile:active?authored?.profile??null:null,
    };
  }
  function publish() {
    const signature = [beatVisuals, tempoCruise, active, status].join(':');
    if(signature !== published) { published = signature; onChange(diagnostics()); }
  }
  function setStatus(next, text) { status = next; message = text; }
  function snapshot(state) {
    previous = {ignition: state.ignition, parked: state.parked, gear: state.gear, cruise: state.cruise};
  }
  function release(state, restoreTarget = true) {
    if(active && state && restoreTarget && Number.isFinite(savedTarget)) state.targetSpeed = savedTarget;
    active = false; savedTarget = target = desired = phrase = previousMediaTime = null;
  }
  function cancel(state, reason, text, {stopCruise = false, restoreTarget = true} = {}) {
    release(state, restoreTarget);
    if(stopCruise && state) state.cruise = false;
    tempoCruise = false;
    setStatus(reason, text);
    if(state) snapshot(state);
    publish();
  }
  function setBeatVisuals(value) { beatVisuals = !!value; publish(); }
  function setTempoCruise(value, state = lastState) {
    lastState = state || lastState;
    if(!value) {
      release(state);
      tempoCruise = false;
      setStatus('off', 'Tempo cruise off');
    } else if(!tempoCruise) {
      tempoCruise = true;
      source = state ? `${state.source}:${state.tapeIndex}` : null;
      trackId = frame.trackId ?? null;
      setStatus('armed', 'Play tape and engage Cruise to follow the song');
    }
    if(state) snapshot(state);
    publish();
  }

  // Call after action(state,id), so a refused shift or cruise SET does not cancel
  // anything. A successful manual SET retains the new target selected by the driver.
  function manualControl(id, state) {
    lastState = state;
    if(!tempoCruise) return;
    if(id === 'cruiseUp' || id === 'cruiseDown' || (id === 'cruiseSet' && state.ignition && state.speed >= 30 && state.cruise)) {
      cancel(state, 'manual-control', 'Manual cruise set · re-enable Tempo cruise to follow music', {restoreTarget: false});
    } else if(id === 'cruiseCancel' || (id === 'cruise' && state.ignition && !state.cruise)) {
      cancel(state, 'manual-control', 'Cruise cancelled · re-enable Tempo cruise when ready');
    } else if(id === 'park' && state.parked) {
      cancel(state, 'manual-control', 'Parked · re-enable Tempo cruise when ready');
    } else if(id === 'ignition' && !state.ignition) {
      cancel(state, 'manual-control', 'Ignition off · re-enable Tempo cruise when ready');
    } else if(id.startsWith('gear') && previous && state.gear !== previous.gear) {
      cancel(state, 'manual-control', 'Gear changed · re-enable Tempo cruise when ready');
    }
    snapshot(state);
  }

  function musicReady() {
    // The authored cassette has a measured cue sheet, so it can direct pace
    // while the generic beat analysis is still loading. Playback is required.
    if(authored&&frame.playing)return null;
    if(frame.status === 'analyzing') return ['analyzing', 'Analyzing the song · ordinary cruise available'];
    if(!frame.playing) return ['paused', 'Play the loaded tape to follow the song'];
    if(frame.status !== 'ready') return ['unavailable', 'Song analysis unavailable · ordinary cruise available'];
    if(!(finite(frame.bpm) > 0) || finite(frame.confidence) < VIBE_MIN_CONFIDENCE) {
      return ['waiting-for-confidence', 'No reliable tempo · ordinary cruise available'];
    }
    return null;
  }
  function phraseSpeed(energy, bpm, limit) {
    // Tempo supplies the overall pace; phrase energy supplies a smaller lift.
    return clamp(34 + clamp((bpm - 70) / 100, 0, 1) * 46 + energy * 10, MIN_SPEED, limit);
  }
  function update(state, dt, input = {}, nextFrame = {}) {
    lastState = state;
    frame = nextFrame || {};
    authored=state.songDrive?.active&&state.songDrive.profile==='nsane-redux'&&
      state.source==='tape'&&(frame.cassetteId?frame.cassetteId==='nsane-redux':frame.trackId===0)&&
      Number.isFinite(state.songDrive.targetSpeed)?state.songDrive:null;
    const nextSource = `${state.source}:${state.tapeIndex}`;
    const nextTrack = frame.trackId ?? null;
    const changedSource = source !== null && source !== nextSource;
    const changedTrack = trackId !== null && nextTrack !== null && trackId !== nextTrack;
    source = nextSource; trackId = nextTrack;
    if(!tempoCruise) { snapshot(state); return diagnostics(); }

    if(Math.abs(finite(input.throttle)) > VIBE_PEDAL_DEADZONE) {
      cancel(state, 'pedal-override', 'Pedals override · re-enable Tempo cruise when ready', {stopCruise: active});
      return diagnostics();
    }
    if(changedSource || changedTrack) {
      cancel(state, 'source-changed', 'Song source changed · re-enable Tempo cruise when ready');
      return diagnostics();
    }
    if(state.bumped) {
      cancel(state, 'collision', 'Contact stopped cruise · re-enable Tempo cruise when clear', {stopCruise: true});
      return diagnostics();
    }
    if((active && (!state.cruise || !state.ignition || state.parked || state.gear !== 'D')) ||
      (previous && ((previous.cruise && !state.cruise) || (previous.ignition && !state.ignition) || (!previous.parked && state.parked)))) {
      cancel(state, 'manual-control', 'Driving control changed · re-enable Tempo cruise when ready');
      return diagnostics();
    }

    const unavailable = musicReady();
    if(unavailable) {
      release(state);
      setStatus(...unavailable);
    } else if(!state.ignition || state.parked || state.gear !== 'D') {
      release(state);
      setStatus('waiting-for-drive', 'Start night drive or select D and engage Cruise');
    } else if(!state.cruise) {
      release(state);
      setStatus('waiting-for-cruise', 'Engage Cruise to follow the song');
    } else {
      const seconds = clamp(finite(dt), 0, .05), limit = Math.min(authored?95:MAX_SPEED, GEAR_TOP[state.gear]);
      const energy = clamp(finite(frame.energy), 0, 1);
      // Eight bars at 4/4. Use media time so pauses and seeks do not drift away
      // from the song; target interpolation remains tied to the physics clock.
      const phraseLength = clamp(32 * 60 / finite(frame.bpm,95), 8, 32);
      const mediaTime = Math.max(0, finite(frame.time)),nextPhrase = Math.floor(mediaTime / phraseLength);
      const mediaDelta = previousMediaTime === null ? 0 : mediaTime - previousMediaTime;
      const seekOrRepeat = mediaDelta < -.05 || mediaDelta > Math.max(.35, seconds * 4 + .05);
      if(!active) {
        savedTarget = finite(state.targetSpeed, 55);
        target = clamp(savedTarget, MIN_SPEED, limit);
        desired = authored?clamp(authored.targetSpeed,MIN_SPEED,limit):phraseSpeed(energy, frame.bpm, limit);
        phrase = nextPhrase; active = true;
      } else if(authored||nextPhrase !== phrase || seekOrRepeat) {
        // The audio envelope is already smoothed. Read this section's energy,
        // including after a seek/repeat, rather than delaying it by a phrase.
        desired = authored?clamp(authored.targetSpeed,MIN_SPEED,limit):phraseSpeed(energy, frame.bpm, limit);
        phrase = nextPhrase;
      }
      previousMediaTime = mediaTime;
      const change = (desired - target) * (1 - Math.exp(-seconds / (authored?3.5:4.5)));
      const step=seconds*2.5;
      target = clamp(target + clamp(change, -step, step), MIN_SPEED, limit);
      state.targetSpeed = target;
      setStatus('active', authored?'NSANE passage pace · route limits and pedals override':'Tempo cruise following the song · pedals override');
    }
    snapshot(state);
    publish();
    return diagnostics();
  }
  function afterTick(state) {
    lastState = state;
    if(tempoCruise && state.bumped) {
      cancel(state, 'collision', 'Contact stopped cruise · re-enable Tempo cruise when clear', {stopCruise: true});
    } else if(active && !state.cruise) {
      cancel(state, 'manual-control', 'Cruise stopped · re-enable Tempo cruise when ready');
    }
    snapshot(state);
  }
  return {setBeatVisuals, setTempoCruise, manualControl, update, afterTick, diagnostics};
}
