'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { API_URL, api, errorMessage, getToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type Language = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'mr' | 'bn';
type Message = { role: 'user' | 'assistant'; content: string };

const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'kn', label: 'ಕನ್ನಡ' },
  { value: 'ta', label: 'தமிழ்' },
  { value: 'te', label: 'తెలుగు' },
  { value: 'mr', label: 'मराठी' },
  { value: 'bn', label: 'বাংলা' },
];

function audioBufferToWav(buffer: AudioBuffer) {
  const sampleRate = 16_000;
  const sourceStep = buffer.sampleRate / sampleRate;
  const frameCount = Math.ceil(buffer.length / sourceStep);
  const output = new ArrayBuffer(44 + frameCount * 2);
  const view = new DataView(output);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + frameCount * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, frameCount * 2, true);

  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = Math.floor(frame * sourceStep);
    const end = Math.min(buffer.length, Math.max(start + 1, Math.floor((frame + 1) * sourceStep)));
    let total = 0;
    let count = 0;
    for (const channel of channels) {
      for (let sourceFrame = start; sourceFrame < end; sourceFrame += 1) {
        total += channel[sourceFrame];
        count += 1;
      }
    }
    const sample = Math.max(-1, Math.min(1, count ? total / count : 0));
    view.setInt16(44 + frame * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([output], { type: 'audio/wav' });
}

function audioBase64(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length))));
  }
  return btoa(binary);
}

function suggestions(pathname: string) {
  if (pathname.startsWith('/dashboard')) return ['Explain my energy trend', 'How do points work?', 'How can I explore solar?'];
  if (pathname.startsWith('/solar')) return ['Explain my roof area and solar estimate', 'What is in my cost estimate?', 'What affects payback?'];
  if (pathname.startsWith('/leaderboard')) return ['Explain my ranking', 'How are points earned?', 'Suggest an energy action'];
  if (pathname.startsWith('/learn')) return ['Suggest an energy-saving habit', 'How do points work?', 'Why is solar useful?'];
  if (pathname.startsWith('/outages')) return ['How do I report an outage?', 'Suggest an energy-saving habit'];
  if (pathname.startsWith('/marketplace')) return ['What should I ask an installer?', 'How can I explore solar?'];
  return ['How can I save energy?', 'How do points work?', 'How can I explore solar?'];
}

export function UrjaAssistant() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'Hi, I’m Urja — your energy companion. Ask me about this section, your energy, bills, points, or solar.' },
  ]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingStream = useRef<MediaStream | null>(null);
  const recordingChunks = useRef<Blob[]>([]);
  const recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingFailed = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);
  const scrollArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('urja_language');
      if (LANGUAGE_OPTIONS.some((option) => option.value === saved)) setLanguage(saved as Language);
    } catch {
      setError('Language preference could not be saved in this browser.');
    }
  }, []);

  useEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    function handleCompose(event: Event) {
      const detail = (event as CustomEvent<{ message?: unknown }>).detail;
      if (typeof detail?.message !== 'string' || !detail.message.trim()) return;
      setDraft(detail.message.slice(0, 2000));
      setOpen(true);
      setError('');
    }
    window.addEventListener('urja:compose', handleCompose);
    return () => window.removeEventListener('urja:compose', handleCompose);
  }, []);

  useEffect(() => () => {
    if (recordingTimer.current) clearTimeout(recordingTimer.current);
    if (recorder.current && recorder.current.state !== 'inactive') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    recordingStream.current?.getTracks().forEach((track) => track.stop());
    audio.current?.pause();
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
  }, []);

  async function sendMessage(content: string) {
    const text = content.trim();
    if (!text || busy) return;
    const previousMessages = messages;
    const nextMessages: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const result = await api<{ reply: string; provider: 'gemini' | 'local'; notice?: string }>('/assistant/chat', {
        method: 'POST',
        json: {
          message: text,
          language,
          pageContext: pathname,
          history: previousMessages.slice(-8),
        },
      });
      setMessages((current) => [...current, { role: 'assistant', content: result.notice ? `${result.reply}\n\n${result.notice}` : result.reply }]);
    } catch (reason) {
      setMessages(nextMessages);
      setError(errorMessage(reason, 'Urja could not reply right now. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function sendVoice(blob: Blob) {
    setBusy(true);
    setError('');
    setVoiceStatus('Sending your recording to Gemini for transcription…');
    const previousMessages = messages;
    try {
      const context = new AudioContext();
      let wav: Blob;
      try {
        wav = audioBufferToWav(await context.decodeAudioData(await blob.arrayBuffer()));
      } finally {
        await context.close();
      }
      if (wav.size > 4 * 1024 * 1024) throw new Error('That recording is too large. Try a shorter voice message.');
      const encoded = audioBase64(await wav.arrayBuffer());
      const result = await api<{ transcription: string; reply: string }>('/assistant/voice', {
        method: 'POST',
        json: {
          mimeType: 'audio/wav',
          fileBase64: encoded,
          language,
          pageContext: pathname,
          history: previousMessages.slice(-8),
        },
      });
      setMessages((current) => [
        ...current,
        { role: 'user', content: result.transcription },
        { role: 'assistant', content: result.reply },
      ]);
      setVoiceStatus('Gemini transcribed your message.');
      void speak(result.reply);
    } catch (reason) {
      setError(errorMessage(reason, 'Gemini could not process that recording. Please try again.'));
      setVoiceStatus('');
    } finally {
      setBusy(false);
    }
  }

  async function startListening() {
    if (!user) {
      setError('Sign in to use Gemini voice input and spoken replies.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser does not support microphone recording. You can still type to Urja.');
      return;
    }
    setError('');
    setVoiceStatus('Allow microphone access. Your recording is sent to Gemini when you stop.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStream.current = stream;
      recordingChunks.current = [];
      recordingFailed.current = false;
      const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const instance = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      instance.ondataavailable = (event) => {
        if (event.data.size) recordingChunks.current.push(event.data);
      };
      instance.onerror = () => {
        recordingFailed.current = true;
        setError('Microphone recording failed. Check permission and try again.');
        setVoiceStatus('');
        setListening(false);
        if (recordingTimer.current) clearTimeout(recordingTimer.current);
        stream.getTracks().forEach((track) => track.stop());
      };
      instance.onstop = () => {
        if (recordingTimer.current) clearTimeout(recordingTimer.current);
        setListening(false);
        stream.getTracks().forEach((track) => track.stop());
        recordingStream.current = null;
        if (recordingFailed.current) return;
        const recording = new Blob(recordingChunks.current, { type: instance.mimeType });
        recordingChunks.current = [];
        if (!recording.size) {
          setError('No audio was recorded. Try again and speak after recording starts.');
          setVoiceStatus('');
          return;
        }
        void sendVoice(recording);
      };
      recorder.current = instance;
      instance.start();
      setListening(true);
      setVoiceStatus('Recording… press the microphone button again to send your voice to Gemini (30-second limit).');
      recordingTimer.current = setTimeout(() => {
        if (recorder.current?.state === 'recording') {
          setVoiceStatus('30-second limit reached. Sending your recording to Gemini…');
          recorder.current.stop();
        }
      }, 30_000);
    } catch (reason) {
      recordingStream.current?.getTracks().forEach((track) => track.stop());
      recordingStream.current = null;
      setListening(false);
      setVoiceStatus('');
      setError(reason instanceof DOMException && reason.name === 'NotAllowedError'
        ? 'Microphone access was denied. Allow it in your browser settings to use voice input.'
        : 'Could not start microphone recording. Check your device and try again.');
    }
  }

  async function speak(content: string) {
    if (!user) {
      setError('Sign in to listen to Gemini voice replies.');
      return;
    }
    setError('');
    setVoiceStatus('Generating speech with Gemini…');
    audio.current?.pause();
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    const token = getToken();
    try {
      const response = await fetch(`${API_URL}/api/assistant/speak`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: content.slice(0, 1200), language }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? 'Gemini speech is unavailable. Check your API configuration and quota.');
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error('Gemini returned empty audio.');
      const url = URL.createObjectURL(blob);
      audioUrl.current = url;
      const player = new Audio(url);
      audio.current = player;
      player.onended = () => {
        URL.revokeObjectURL(url);
        if (audioUrl.current === url) audioUrl.current = null;
      };
      await player.play();
      setVoiceStatus('Playing Gemini speech.');
    } catch (reason) {
      audio.current?.pause();
      audio.current = null;
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = null;
      setVoiceStatus('');
      setError(errorMessage(reason, 'Gemini could not generate speech. Please try again.'));
    }
  }

  function changeLanguage(value: Language) {
    setLanguage(value);
    try {
      window.localStorage.setItem('urja_language', value);
    } catch {
      setError('Language preference could not be saved in this browser.');
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  return (
    <>
      {open && (
        <section
          aria-label="Urja energy assistant"
          className="fixed inset-x-0 bottom-0 z-[60] flex h-[min(82dvh,44rem)] flex-col overflow-hidden rounded-t-3xl border border-emerald-100 bg-white shadow-2xl shadow-slate-950/20 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(690px,calc(100dvh-3rem))] sm:w-[min(410px,calc(100vw-2rem))] sm:rounded-3xl"
        >
          <div className="flex items-center justify-between bg-slate-950 px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-400/15 text-xl text-emerald-300" aria-hidden>☀</span>
              <div><p className="font-black">Urja</p><p className="text-xs text-slate-300">{user ? `Here with you in ${pathname.replaceAll('/', ' ') || 'EnergiaHub'}` : 'Your EnergiaHub energy companion'}</p></div>
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="urja-language">Assistant language</label>
              <select id="urja-language" value={language} onChange={(event) => changeLanguage(event.target.value as Language)} className="max-w-28 rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-400">
                {LANGUAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close Urja assistant" className="grid h-9 w-9 place-items-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white">×</button>
            </div>
          </div>

          <div ref={scrollArea} className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/80 px-4 py-4" aria-live="polite">
            {messages.map((message, index) => (
              <div key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'rounded-br-md bg-emerald-700 text-white' : 'rounded-bl-md border border-slate-100 bg-white text-slate-700 shadow-sm'}`}>
                  <p className="whitespace-pre-wrap">{message.content}</p>
                  {message.role === 'assistant' && index > 0 && (
                    <button type="button" disabled={!user || busy || listening} onClick={() => void speak(message.content)} className="mt-2 text-xs font-bold text-emerald-700 hover:text-emerald-900 disabled:opacity-50">{user ? 'Listen with Gemini' : 'Sign in for voice'}</button>
                  )}
                </div>
              </div>
            ))}
            {busy && <p className="w-fit rounded-2xl bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">Urja is thinking…</p>}
          </div>

          <div className="border-t border-slate-100 bg-white p-4">
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {suggestions(pathname).map((suggestion) => (
                <button key={suggestion} type="button" disabled={busy || listening} onClick={() => void sendMessage(suggestion)} className="shrink-0 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">{suggestion}</button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="flex items-end gap-2">
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy || listening} maxLength={2000} rows={1} placeholder="Ask Urja anything…" aria-label="Message Urja" className="max-h-28 min-h-11 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50" />
              <button type="button" disabled={!user || busy} onClick={() => listening ? recorder.current?.stop() : void startListening()} aria-label={listening ? 'Stop recording and send to Gemini' : 'Start Gemini voice input'} className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border text-lg ${listening ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'} disabled:cursor-not-allowed disabled:opacity-45`}>{listening ? '■' : '🎙'}</button>
              <button type="submit" disabled={busy || listening || !draft.trim()} className="h-11 shrink-0 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45">Send</button>
            </form>
            {error && <p role="alert" className="mt-2 text-xs leading-5 text-red-700">{error}</p>}
            {voiceStatus && <p role="status" aria-live="polite" className="mt-2 text-xs leading-5 text-slate-500">{voiceStatus}</p>}
            <p className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
              <span>Gemini handles voice. Sign in; mic clips are sent to Google.</span>
              <Link href="/solar" onClick={() => setOpen(false)} className="shrink-0 font-bold text-emerald-700 hover:underline">Explore solar →</Link>
            </p>
          </div>
        </section>
      )}

      <button type="button" onClick={() => setOpen((current) => !current)} aria-label={open ? 'Close Urja assistant' : 'Chat with Urja'} aria-expanded={open} className="fixed bottom-5 right-5 z-[55] flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-3 text-sm font-extrabold text-white shadow-xl shadow-emerald-950/20 transition hover:-translate-y-0.5 hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-200 sm:bottom-6 sm:right-6">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-base" aria-hidden>{open ? '×' : '☀'}</span>
        <span>{open ? 'Close Urja' : 'Ask Urja'}</span>
      </button>
    </>
  );
}
