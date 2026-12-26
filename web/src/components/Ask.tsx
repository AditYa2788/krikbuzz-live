import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText, MATCH } from '../api';
import { canRecord, microphones, record, SilentMicError, type Recording } from '../voice';
import { ErrorNote, field, plainButton, primaryButton } from './ui';

const EXAMPLES = ['Who is the top scorer?', 'What is the run rate?', 'What happened in the last over?', 'How many sixes so far?'];

function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'en-IN';
  speechSynthesis.speak(words);
}

class UnclearSpeechError extends Error {}

function micErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError') return 'The microphone is blocked. Click the icon next to the site address, allow the microphone, and try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Connect one, or type your question.';
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it and try again.';
  return errorText(err);
}

export function Ask() {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [ready, setReady] = useState(false);
  const [level, setLevel] = useState(0);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState('');
  const recording = useRef<Recording | null>(null);
  useEffect(() => () => recording.current?.stop(), []);

  const ask = async (text: string, aloud = false) => {
    if (!text.trim()) return;
    setBusy(true); setError(null);
    try {
      const { answer } = await api<{ answer: string }>(`${MATCH}/ask`, { question: text });
      setHistory((list) => [{ question: text, answer }, ...list].slice(0, 10));
      setQuestion('');
      if (aloud) speak(answer);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  const listen = async () => {
    if (listening) return recording.current?.stop();
    if (!canRecord) return setError('This browser cannot record sound. Please type your question.');
    setError(null); setQuestion(''); setReady(false); setListening(true);
    try {
      recording.current = await record(mic, { onReady: () => setReady(true), onLevel: setLevel, onWords: setQuestion });
      const { audio, words } = await recording.current.done;
      setListening(false); setBusy(true);
      const heard = await api<{ question: string }>(`${MATCH}/ask/voice`, audio)
        .then((reply) => reply.question || words)
        .catch((err) => { if (words) return words; throw err; });
      if (!heard) throw new UnclearSpeechError('I could not make out a question. Speak a little closer to the microphone, choose another one below, or type your question.');
      setQuestion(heard);
      await ask(heard, true);
    } catch (err) {
      if (err instanceof SilentMicError || err instanceof UnclearSpeechError) setMics(await microphones());
      setError(micErrorText(err));
    } finally { setListening(false); setBusy(false); setLevel(0); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-soft">Answers come only from this match's data.</p>
      <form className="flex flex-wrap gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(question); }}>
        <label className="sr-only" htmlFor="question">Question about the match</label>
        <input id="question" className={`${field} flex-[1_1_100%]`} value={question} maxLength={300} readOnly={listening} autoComplete="off" placeholder={listening ? 'Your words appear here' : 'Who is the top scorer?'} onChange={(e) => setQuestion(e.target.value)} />
        <button className={`${primaryButton} flex-1`} disabled={busy || listening || !question.trim()}>{busy ? 'Checking the scorebook' : 'Ask'}</button>
        <button type="button" className={plainButton} aria-pressed={listening} disabled={busy} onClick={listen}>{listening ? 'Listening, tap to stop' : 'Ask by voice'}</button>
      </form>
      {listening && (
        <div className="space-y-1" role="status">
          <p className={ready ? 'font-semibold text-pitch' : 'text-sm text-soft'}>{ready ? 'Speak now. Pause when you are done.' : 'Opening the microphone. Wait a moment.'}</p>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded bg-line"><div className="h-full bg-pitch" style={{ width: `${Math.min(100, level * 700)}%` }} /></div>
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {mics.length > 1 && (
        <label className="block text-sm">Microphone
          <select className={`${field} mt-1 w-full`} value={mic} onChange={(e) => setMic(e.target.value)}>
            <option value="">Browser default</option>
            {mics.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">{EXAMPLES.map((text) => <button key={text} disabled={busy} className="min-h-10 rounded border border-line bg-paper px-3 text-sm hover:border-pitch disabled:opacity-50" onClick={() => ask(text)}>{text}</button>)}</div>
      <ol aria-live="polite" className="space-y-3">{history.map((item, i) => (
        <li key={history.length - i} className="rounded border border-line bg-paper p-3"><p className="text-sm text-soft">{item.question}</p><p className="mt-1 font-semibold">{item.answer}</p></li>
      ))}</ol>
    </div>
  );
}
