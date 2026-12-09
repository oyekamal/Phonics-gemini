import React, { useEffect, useState } from 'react';
import { PHONEMES } from '../data/phonemes';
import {
  AudioEngineConfig,
  PhonicsAudioEngine,
  SgAccent,
  getSgPick,
  setSgPick,
  sgClipUrl,
} from '../audio/PhonicsAudioEngine';

interface Take {
  n: number;
  voice: string;
  text: string;
  kind: string;
}
type Manifest = { accents: Record<SgAccent, Record<string, Take[]>> };
type Mark = { verdict?: 'right' | 'wrong'; note?: string; spelling?: string };

const MARKS_KEY = 'sg_voice_marks_v2';

function loadMarks(): Record<string, Mark> {
  try {
    return JSON.parse(localStorage.getItem(MARKS_KEY) || '{}');
  } catch {
    return {};
  }
}

/** "bf_emma" -> Kokoro, "ref:kokoro bf_emma" -> Chatterbox, "parler-slow" -> Parler */
export function describeTake(t: Take): { model: string; voice: string } {
  if (t.voice.startsWith('ref:')) return { model: 'Chatterbox', voice: `tone of ${t.voice.split(' ').pop()}` };
  if (t.voice.startsWith('parler')) return { model: 'Parler-TTS', voice: t.voice.replace('parler-', '') + ' voice' };
  return { model: 'Kokoro', voice: t.voice };
}

export function VoiceCheck({
  config,
  onChangeAccent,
}: {
  config: AudioEngineConfig;
  onChangeAccent: (a: SgAccent) => void;
}) {
  const accent = config.sgAccent || 'uk';
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState('');
  const [marks, setMarks] = useState<Record<string, Mark>>(loadMarks);
  const [, bump] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}voices/manifest.json`)
      .then((r) => r.json())
      .then(setManifest)
      .catch(() => setError('Could not load the voice list.'));
  }, []);

  const saveMark = (key: string, m: Mark) => {
    const next = { ...marks, [key]: { ...marks[key], ...m } };
    setMarks(next);
    try {
      localStorage.setItem(MARKS_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable: marks last for this visit only
    }
  };

  const takesFor = (id: string) => manifest?.accents[accent]?.[id] ?? [];
  const ready = PHONEMES.filter((p) => takesFor(p.id).length > 0);
  const missing = PHONEMES.filter((p) => takesFor(p.id).length === 0);

  const copyReview = async () => {
    const lines = [`Sound Garden voice check (${accent === 'uk' ? 'British' : 'American'} woman)`];
    for (const p of ready) {
      const sKey = `${accent}:${p.id}`;
      const out: string[] = [];
      for (const t of takesFor(p.id)) {
        const m = marks[`${sKey}:${t.n}`] || {};
        if (!m.verdict && !m.note && !m.spelling) continue;
        const d = describeTake(t);
        out.push(
          `  take ${t.n} [${d.model} ${d.voice}, spelling "${t.text}"]: ${m.verdict ? m.verdict.toUpperCase() : '-'}${
            m.note ? ' - ' + m.note : ''
          }${m.spelling ? ` | try spelling: "${m.spelling}"` : ''}`
        );
      }
      const s = marks[sKey] || {};
      if (s.spelling) out.push(`  new spelling to try: "${s.spelling}"`);
      if (out.length) lines.push(`${p.grapheme} /${p.ipa}/ ${p.exampleWord} (using take ${getSgPick(accent, p.id)})`, ...out);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed; select the text manually.');
    }
  };

  if (error) return <p className="text-red-700 font-bold">{error}</p>;
  if (!manifest) return <p className="text-slate-500">Loading voices…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold">Voice Check</h1>
        <div className="flex gap-2" role="group" aria-label="Accent">
          {(['uk', 'us'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChangeAccent(a)}
              className={`rounded-xl border px-4 py-2 text-sm font-bold min-h-11 ${
                accent === a ? 'border-amber-500 bg-amber-50 text-slate-900' : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {a === 'uk' ? 'British woman' : 'American woman'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={copyReview}
          className="ml-auto rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white min-h-11"
        >
          {copied ? 'Copied' : 'Copy my review'}
        </button>
      </div>
      <p className="text-sm text-slate-600">
        Each take shows the model, the voice and the spelling it was given. Mark it right or wrong, say what is wrong,
        and type a better spelling to try. A spelling between slashes, like <code>/ææ/</code>, means the sound was typed in directly instead of letters. <b>Use</b> makes the whole app play that take.
        {` ${ready.length} sounds ready, ${missing.length} not made yet.`}
      </p>

      <ul className="space-y-4">
        {ready.map((p) => {
          const pick = getSgPick(accent, p.id);
          const sKey = `${accent}:${p.id}`;
          return (
            <li key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-display text-3xl font-bold w-16">{p.grapheme}</span>
                <span className="text-slate-600">
                  /{p.ipa}/ as in {p.emoji} {p.exampleWord}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {takesFor(p.id).map((t) => {
                  const key = `${sKey}:${t.n}`;
                  const m = marks[key] || {};
                  const d = describeTake(t);
                  const using = t.n === pick;
                  return (
                    <div
                      key={t.n}
                      className={`grid gap-2 rounded-xl border p-2 sm:grid-cols-[auto_minmax(12rem,1fr)_auto_minmax(10rem,1.2fr)_minmax(8rem,0.8fr)] items-center ${
                        using ? 'border-emerald-500 bg-emerald-50/60' : 'border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => PhonicsAudioEngine.playUrl(sgClipUrl(accent, p.id, t.n))}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold min-h-11"
                        aria-label={`Play take ${t.n}`}
                      >
                        ▶ {t.n}
                      </button>
                      <div className="text-sm leading-tight">
                        <div className="font-bold text-slate-900">{d.model}</div>
                        <div className="text-slate-500">
                          {d.voice} · spelling <code className="rounded bg-slate-100 px-1 text-slate-900">{t.text}</code>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => saveMark(key, { verdict: 'right' })}
                          className={`rounded-lg border px-3 py-2 text-sm font-bold min-h-11 ${
                            m.verdict === 'right' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white'
                          }`}
                        >
                          Right
                        </button>
                        <button
                          type="button"
                          onClick={() => saveMark(key, { verdict: 'wrong' })}
                          className={`rounded-lg border px-3 py-2 text-sm font-bold min-h-11 ${
                            m.verdict === 'wrong' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-200 bg-white'
                          }`}
                        >
                          Wrong
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSgPick(accent, p.id, t.n);
                            bump((x) => x + 1);
                          }}
                          aria-pressed={using}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 min-h-11"
                        >
                          {using ? 'Using' : 'Use'}
                        </button>
                      </div>
                      <input
                        value={m.note || ''}
                        onChange={(e) => saveMark(key, { note: e.target.value })}
                        placeholder="Comment (what is wrong?)"
                        aria-label={`Comment on take ${t.n} of ${p.grapheme}`}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm min-h-11"
                      />
                      <input
                        value={m.spelling || ''}
                        onChange={(e) => saveMark(key, { spelling: e.target.value })}
                        placeholder={`Better spelling than "${t.text}"`}
                        aria-label={`Better spelling for take ${t.n} of ${p.grapheme}`}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm min-h-11"
                      />
                    </div>
                  );
                })}
              </div>
              <input
                value={marks[sKey]?.spelling || ''}
                onChange={(e) => saveMark(sKey, { spelling: e.target.value })}
                placeholder="New spelling to try for this sound (any model)"
                aria-label={`New spelling to try for ${p.grapheme}`}
                className="mt-3 w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm min-h-11"
              />
            </li>
          );
        })}
      </ul>

      {missing.length > 0 && (
        <p className="text-sm text-slate-500">
          Not made yet (these play the browser voice): {missing.map((p) => p.grapheme).join(', ')}
        </p>
      )}
    </div>
  );
}
