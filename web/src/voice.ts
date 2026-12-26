const MAX_MS = 10_000;
const CHECK_MS = 60;
const MIN_SPEECH_MS = 300; // A mouse click or a knock is shorter than this, so it does not count as speech.
const PAUSE_MS = 1300;   // This much quiet after speech means the question is finished.
const SPEAKING = 0.015;  // Loudness, from 0 to 1.
const SILENT = 0.004;    // Below this for the whole recording, the microphone is off or not the one in use.

export class SilentMicError extends Error {}
export interface Recording { done: Promise<Blob>; stop: () => void }

export const canRecord = Boolean(navigator.mediaDevices) && 'MediaRecorder' in window;

export async function microphones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  // Chrome also lists aliases for the default microphone. They would look like duplicates.
  return devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
}

/** Records one question. It stops by itself after a pause, and reports the loudness while it listens. */
export async function record(deviceId: string, onLevel: (level: number) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
  const audio = new AudioContext();
  void audio.resume();
  const analyser = audio.createAnalyser();
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };

  const startedAt = Date.now();
  let lastLoud = 0;
  let loudMs = 0;
  let loudest = 0;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const level = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
    loudest = Math.max(loudest, level);
    if (level > SPEAKING) { lastLoud = Date.now(); loudMs += CHECK_MS; }
    onLevel(level);
    const paused = Date.now() - lastLoud > PAUSE_MS;
    const spoke = loudMs >= MIN_SPEECH_MS;
    if (paused && !spoke) loudMs = 0; // Only a short noise so far. Keep waiting for the question.
    if ((paused && spoke) || Date.now() - startedAt > MAX_MS) stop();
  }, CHECK_MS);

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      void audio.close();
      const label = stream.getAudioTracks()[0]?.label || 'Your microphone';
      if (loudest < SILENT) reject(new SilentMicError(`No sound came from "${label}". Check that it is on, or choose another microphone below.`));
      else resolve(new Blob(parts, { type: recorder.mimeType }));
    };
  });
  recorder.start();
  return { done, stop };
}
