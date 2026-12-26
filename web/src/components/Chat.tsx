import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText, MATCH } from '../api';
import type { ChatMessage, User } from '../types';
import { Empty, ErrorNote, field, primaryButton, Skeleton } from './ui';

export function Chat({ messages, user, onLogin }: { messages: ChatMessage[] | null; user: User | null; onLogin: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  // Follow new messages, but not while the fan is reading older ones.
  useEffect(() => { if (atBottom.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await api(`${MATCH}/chat`, { text });
      setText(''); atBottom.current = true;
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      {!messages ? <Skeleton rows={5} label="Loading the chat" /> : (
        <div ref={list} role="log" aria-label="Chat messages" tabIndex={0} className="h-80 overflow-y-auto rounded border border-line bg-paper p-3"
          onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
          {messages.length === 0 && <Empty>No messages yet. Say something about the match.</Empty>}
          <ol className="space-y-2">
            {messages.map((m) => (
            <li key={m.id} className={`w-fit max-w-[85%] rounded px-3 py-2 wrap-anywhere ${m.userId === user?.id ? 'ml-auto bg-pitch text-white' : 'bg-card'}`}>
              <span className="block text-xs opacity-80">{m.name}</span>{m.text}
            </li>
          ))}
          </ol>
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {user ? (
        <form onSubmit={send} className="flex gap-2">
          <label className="sr-only" htmlFor="chat-text">Message</label>
          <input id="chat-text" className={field} value={text} maxLength={280} autoComplete="off" placeholder="Message the other fans" onChange={(e) => setText(e.target.value)} />
          <button className={primaryButton} disabled={busy || !text.trim()}>Send</button>
        </form>
      ) : <button className={primaryButton} onClick={onLogin}>Log in to chat</button>}
    </div>
  );
}
