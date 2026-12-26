import { useRef, useState, type FormEvent } from 'react';
import { api, errorText, MATCH } from '../api';
import { ErrorNote, field, plainButton, primaryButton } from './ui';

const EXAMPLES = ['Who is the top scorer?', 'What is the run rate?', 'What happened in the last over?', 'How many sixes so far?'];
const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'en-IN';
  speechSynthesis.speak(words);
}

export function Ask() {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<any>(null);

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

  const listen = () => {
    if (listening) return recognition.current?.stop();
    if (!Recognition) return setError('This browser cannot listen to speech. Try Chrome, or type your question.');
    const session = new Recognition();
    recognition.current = session;
    session.lang = 'en-IN';
    session.onresult = (event: any) => { const text = event.results[0][0].transcript; setQuestion(text); void ask(text, true); };
    session.onerror = (event: any) => setError(event.error === 'not-allowed' ? 'Allow the microphone to ask by voice.' : 'I could not hear that. Please try again.');
    session.onend = () => setListening(false);
    setError(null); setListening(true);
    session.start();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-soft">Answers come only from this match's data.</p>
      <form className="flex flex-wrap gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(question); }}>
        <label className="sr-only" htmlFor="question">Question about the match</label>
        <input id="question" className={`${field} flex-[1_1_100%]`} value={question} maxLength={300} autoComplete="off" placeholder="Who is the top scorer?" onChange={(e) => setQuestion(e.target.value)} />
        <button className={`${primaryButton} flex-1`} disabled={busy || !question.trim()}>{busy ? 'Checking the scorebook' : 'Ask'}</button>
        <button type="button" className={plainButton} aria-pressed={listening} disabled={busy} onClick={listen}>{listening ? 'Listening, tap to stop' : 'Ask by voice'}</button>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex flex-wrap gap-2">{EXAMPLES.map((text) => <button key={text} disabled={busy} className="min-h-10 rounded border border-line bg-paper px-3 text-sm hover:border-pitch disabled:opacity-50" onClick={() => ask(text)}>{text}</button>)}</div>
      <ol aria-live="polite" className="space-y-3">{history.map((item, i) => (
        <li key={history.length - i} className="rounded border border-line bg-paper p-3"><p className="text-sm text-soft">{item.question}</p><p className="mt-1 font-semibold">{item.answer}</p></li>
      ))}</ol>
    </div>
  );
}
