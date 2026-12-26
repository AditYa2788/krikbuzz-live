const MAX_MS = 10_000;
const CHECK_MS = 60;
const WARM_UP_MS = 2500; // Bluetooth headsets send pure silence at first, while they switch to microphone mode.
const MIN_SPEECH_MS = 300; // A mouse click or a knock is shorter than this, so it does not count as speech.
const PAUSE_MS = 1300;   // This much quiet after speech means the question is finished.
const SPEAKING = 0.015;  // Loudness, from 0 to 1.
const SILENT = 0.004;    // Below this for the whole recording, the microphone is off or not the one in use.

export class SilentMicError extends Error {}
export interface Recording { done: Promise<{ audio: Blob; words: string }>; stop: () => void }
interface Listener {
  /** The microphone is really delivering sound now, so the fan can start talking. */
  onReady: () => void;
  onLevel: (level: number) => void;
  /** The words so far, while the fan is still talking. Only in browsers that support it. */
  onWords: (words: string) => void;
}

export const canRecord = Boolean(navigator.mediaDevices) && 'MediaRecorder' in window;

export async function microphones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  // Chrome also lists aliases for the default microphone. They would look like duplicates.
  return devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
}

/**
 * Shows words while the fan talks, using the browser's own speech recognition on the same sound.
 * It is only a preview: the server's transcript is more accurate and works in every browser.
 */
function startCaptions(track: MediaStreamTrack, onWords: (words: string) => void): () => void {
  const browser = window as any;
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  // Phones cannot run this and a recording at the same time, so only desktop Chrome and Edge try it.
  const device = (navigator as any).userAgentData;
  if (!Recognition || !device || device.mobile) return () => {};
  try {
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event: any) => {
      const words = [...event.results].map((result: any) => result[0].transcript.trim()).join(' ').trim();
      if (words) onWords(words);
    };
    recognition.start(track);
    return () => recognition.abort();
  } catch { return () => {}; }
}

/** Records one question. It stops by itself after a pause, and reports the loudness while it listens. */
export async function record(deviceId: string, { onReady, onLevel, onWords }: Listener): Promise<Recording> {
  // The sound meter can take a second to start, so start it while the microphone is opening.
  const audio = new AudioContext();
  const [stream] = await Promise.all([
    navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true }),
    audio.resume(),
  ]).catch((err) => { void audio.close(); throw err; });
  const analyser = audio.createAnalyser();
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  recorder.start(); // At once, so that words spoken early are kept.
  const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };

  const openedAt = Date.now();
  let readyAt = 0;
  let lastLoud = 0;
  let loudMs = 0;
  let loudest = 0;
  let words = '';
  const markReady = () => { if (!readyAt) { readyAt = Date.now(); onReady(); } };
  const stopCaptions = startCaptions(stream.getAudioTracks()[0]!, (text) => {
    words = text;
    // Recognised words are proof of speech, even if the sound meter missed it.
    lastLoud = Date.now();
    loudMs = MIN_SPEECH_MS;
    markReady();
    onWords(text);
  });

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const level = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
    if (!readyAt) {
      if (level === 0 && Date.now() - openedAt < WARM_UP_MS) return;
      markReady();
    }
    loudest = Math.max(loudest, level);
    if (level > SPEAKING) { lastLoud = Date.now(); loudMs += CHECK_MS; }
    onLevel(level);
    const paused = Date.now() - lastLoud > PAUSE_MS;
    const spoke = loudMs >= MIN_SPEECH_MS;
    if (paused && !spoke) loudMs = 0; // Only a short noise so far. Keep waiting for the question.
    if ((paused && spoke) || Date.now() - readyAt > MAX_MS) stop();
  }, CHECK_MS);

  const done = new Promise<{ audio: Blob; words: string }>((resolve, reject) => {
    recorder.onstop = () => {
      clearInterval(timer);
      stopCaptions();
      stream.getTracks().forEach((track) => track.stop());
      void audio.close();
      const label = stream.getAudioTracks()[0]?.label || 'Your microphone';
      if (loudest < SILENT && !words) reject(new SilentMicError(`No sound came from "${label}". Check that it is on, or choose another microphone below.`));
      else resolve({ audio: new Blob(parts, { type: recorder.mimeType }), words });
    };
  });
  return { done, stop };
}
