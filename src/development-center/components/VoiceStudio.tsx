import React, { useEffect, useRef, useState } from 'react';
import { Mic, Play, Save, Square, Volume2 } from 'lucide-react';
import { getPlotweaverLanguages, getPlotweaverVoices } from '../../plotweaverClient.js';
import { synthesizeSpeech, transcribeSpeech, voiceProviderLabel } from '../../voiceClient.js';
import { SoundAsset } from '../types/scratch';
import { generateWaveform } from '../utils/audio';

interface VoiceStudioProps {
  onAddSound: (sound: SoundAsset) => void;
}

const FALLBACK_LANGUAGES = [
  { code: 'yo', name: 'Yorùbá' },
  { code: 'ig', name: 'Igbo' },
  { code: 'ha', name: 'Hausa' },
  { code: 'pcm', name: 'Nigerian Pidgin' },
  { code: 'sw', name: 'Kiswahili' },
  { code: 'en', name: 'Nigerian English' },
];

const MAX_PHRASE = 1_000;

/**
 * The Development Centre's window on the voice service: say a line in a
 * Nigerian language, turn your own recording into text, and keep either as a
 * sprite sound the code blocks can play.
 */
export const VoiceStudio: React.FC<VoiceStudioProps> = ({ onAddSound }) => {
  const [phrase, setPhrase] = useState('Ẹ káàárọ̀, ẹ káàsán.');
  const [language, setLanguage] = useState('yo');
  const [languages, setLanguages] = useState(FALLBACK_LANGUAGES);
  const [voiceId, setVoiceId] = useState('');
  const [voices, setVoices] = useState<Array<{ voice_id: string; name: string }>>([]);
  const [status, setStatus] = useState('Type a line, then listen. Recordings are transcribed on demand.');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ url: string; seconds: number } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  // A clip handed to a sprite sound must outlive this panel, so only unsaved
  // clips are revoked.
  const savedUrlsRef = useRef<Set<string>>(new Set());

  const releaseClip = (url: string | undefined) => {
    if (url && !savedUrlsRef.current.has(url)) URL.revokeObjectURL(url);
  };

  useEffect(() => {
    let active = true;
    getPlotweaverLanguages('tts')
      .then((list: Array<{ code: string; name: string }>) => {
        if (!active || !Array.isArray(list) || !list.length) return;
        setLanguages(list.map(({ code, name }) => ({ code, name })));
        if (!list.some(({ code }) => code === 'yo')) setLanguage(list[0].code);
      })
      .catch(() => {
        if (active) setStatus('Studio languages could not be loaded. The six core languages stay available.');
      });
    getPlotweaverVoices({ type: 'builtin' })
      .then((list: Array<{ voice_id: string; name: string }>) => {
        if (active) setVoices(list.slice(0, 40));
      })
      .catch(() => {
        // The language's own recommended voice is used when the library is closed.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => () => {
    audioRef.current?.pause();
  }, []);

  useEffect(() => () => {
    releaseClip(clip?.url);
  }, [clip]);

  const stopClip = () => {
    audioRef.current?.pause();
    audioRef.current = null;
  };

  const handleSpeak = async () => {
    const text = phrase.trim();
    if (!text) {
      setStatus('Type a line before asking Idilewa to speak.');
      return;
    }
    setBusy(true);
    setStatus('Generating audio…');
    try {
      stopClip();
      const blob = await synthesizeSpeech({ text, language, voiceId: voiceId || undefined });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      const seconds = await new Promise<number>((resolve) => {
        audio.addEventListener('loadedmetadata', () => {
          resolve(Number.isFinite(audio.duration) ? audio.duration : 1);
        }, { once: true });
        audio.addEventListener('error', () => resolve(1), { once: true });
      });
      await audio.play();
      releaseClip(clip?.url);
      setClip({ url, seconds });
      setStatus(`Playing with ${voiceProviderLabel(blob.provider)}. Save it to use it in your code.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The voice could not speak that line.');
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };

  const handleRecord = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia
      || typeof MediaRecorder === 'undefined') {
      setStatus('This browser cannot record audio. Type your line instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      });
      const finished = new Promise<Blob>((resolve) => {
        recorder.addEventListener('stop', () => {
          stream.getTracks().forEach((track) => track.stop());
          resolve(new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }));
        }, { once: true });
      });
      recorder.start();
      setRecording(true);
      setStatus('Recording… tap Stop when you have finished the line.');
      const audio = await finished;
      setRecording(false);
      if (!audio.size) {
        setStatus('That recording was empty. Try again a little closer to the microphone.');
        return;
      }
      setBusy(true);
      setStatus('Writing down what you said…');
      const { text, provider } = await transcribeSpeech(audio, language);
      setPhrase(text.slice(0, MAX_PHRASE));
      setStatus(`Heard: “${text}” · transcribed by ${voiceProviderLabel(provider)}.`);
    } catch (error) {
      setRecording(false);
      setStatus(error instanceof Error ? error.message : 'That recording could not be transcribed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () => {
    if (!clip) {
      setStatus('Generate audio first, then save it as a sprite sound.');
      return;
    }
    const name = phrase.trim().split(/\s+/).slice(0, 4).join(' ') || 'Idilewa voice';
    savedUrlsRef.current.add(clip.url);
    onAddSound({
      id: `voice-${Date.now()}`,
      name: name.slice(0, 32),
      preset: 'voice',
      src: clip.url,
      duration: Math.max(0.2, Math.round(clip.seconds * 100) / 100),
      speedMultiplier: 1,
      volumeMultiplier: 1,
      reversed: false,
      robot: false,
      muted: false,
      fadeIn: false,
      fadeOut: false,
      waveform: generateWaveform('space'),
    });
    setStatus(`Saved “${name}” to this sprite's sounds. Use the play sound block to hear it.`);
  };

  return (
    <section className="border-t border-[#E6EFE8] bg-[#FAFBF9] p-4" aria-label="Idilewa voice studio">
      <header className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-full bg-[#16A34A]/15 text-[#15803D] flex items-center justify-center">
          <Volume2 className="w-4 h-4" />
        </span>
        <h3 className="text-[13px] font-extrabold text-[#1F3A2B]">Idilewa voice</h3>
        <span className="text-[11px] text-[#6B8273]">Speak, listen and transcribe in Nigerian languages</span>
      </header>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="sr-only" htmlFor="dev-voice-phrase">Line to speak</label>
        <textarea
          id="dev-voice-phrase"
          value={phrase}
          onChange={(event) => setPhrase(event.target.value.slice(0, MAX_PHRASE))}
          rows={2}
          maxLength={MAX_PHRASE}
          className="w-full min-h-[48px] rounded-xl border border-[#CFE2D3] bg-white px-3 py-2 text-[16px] text-[#1F3A2B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/40"
          placeholder="Type a line to hear it spoken…"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="dev-voice-language">Language</label>
          <select
            id="dev-voice-language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            className="h-11 rounded-xl border border-[#CFE2D3] bg-white px-2 text-[14px] font-bold text-[#1F3A2B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/40"
          >
            {languages.map(({ code, name }) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
          {voices.length > 0 && (
            <>
              <label className="sr-only" htmlFor="dev-voice-voice">Voice</label>
              <select
                id="dev-voice-voice"
                value={voiceId}
                onChange={(event) => setVoiceId(event.target.value)}
                className="h-11 max-w-[190px] rounded-xl border border-[#CFE2D3] bg-white px-2 text-[14px] font-bold text-[#1F3A2B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/40"
              >
                <option value="">Recommended voice</option>
                {voices.map((voice) => (
                  <option key={voice.voice_id} value={voice.voice_id}>{voice.name}</option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <button
          type="button"
          onClick={handleSpeak}
          disabled={busy}
          className="h-11 px-4 rounded-full bg-[#14532D] hover:bg-[#0E3F21] text-white text-[13px] font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Play className="w-4 h-4 fill-white" /> Speak it
        </button>
        <button
          type="button"
          onClick={handleRecord}
          className={`h-11 px-4 rounded-full border text-[13px] font-bold inline-flex items-center gap-2 ${
            recording
              ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
              : 'bg-white border-[#CFE2D3] text-[#1F3A2B] hover:bg-[#E8F3EB]'
          }`}
        >
          {recording ? <Square className="w-4 h-4 fill-white" /> : <Mic className="w-4 h-4" />}
          {recording ? 'Stop and transcribe' : 'Record and transcribe'}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!clip}
          className="h-11 px-4 rounded-full border border-[#CFE2D3] bg-white text-[13px] font-bold text-[#1F3A2B] inline-flex items-center gap-2 hover:bg-[#E8F3EB] disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> Save as sprite sound
        </button>
      </div>

      <p className="mt-2 text-[12px] text-[#4B6355]" role="status" aria-live="polite">{status}</p>
    </section>
  );
};
