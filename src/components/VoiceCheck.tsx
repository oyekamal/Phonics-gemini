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
type Mark = { verdict?: 'right' | 'wrong'; note?: string };

const MARKS_KEY = 'sg_voice_marks_v1';

function loadMarks(): Record<string, Mark> {
  try {
    return JSON.parse(localStorage.getItem(MARKS_KEY) || '{}');
  } catch {
    return {};
  }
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
  const [showSource, setShowSource] = useState(false);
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
      const pick = getSgPick(accent, p.id);
      const t = takesFor(p.id).find((x) => x.n === pick);
      const m = marks[`${accent}:${p.id}`] || {};
      lines.push(
        `${p.grapheme} /${p.ipa}/ ${p.exampleWord}: take ${pick} (${t?.voice ?? '?'}, "${t?.text ?? '?'}") ${
          m.verdict ? m.verdict.toUpperCase() : '-'
        }${m.note ? ' - ' + m.note : ''}`
      );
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
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showSource} onChange={(e) => setShowSource(e.target.checked)} />
          Show how each take was made
        </label>
        <button
          type="button"
          onClick={copyReview}
          className="ml-auto rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white min-h-11"
        >
          {copied ? 'Copied' : 'Copy my review'}
        </button>
      </div>
      <p className="text-sm text-slate-600">
        Play each take, press <b>Use</b> on the best one (the whole app then plays it), and mark it right or wrong.
        {` ${ready.length} sounds ready, ${missing.length} not made yet.`}
      </p>

      <ul className="space-y-3">
        {ready.map((p) => {
          const pick = getSgPick(accent, p.id);
          const key = `${accent}:${p.id}`;
          const m = marks[key] || {};
          return (
            <li key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-display text-3xl font-bold w-16">{p.grapheme}</span>
                <span className="text-slate-600">
                  /{p.ipa}/ as in {p.emoji} {p.exampleWord}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {takesFor(p.id).map((t) => (
                  <div
                    key={t.n}
                    className={`flex items-center rounded-xl border ${
                      t.n === pick ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => PhonicsAudioEngine.playUrl(sgClipUrl(accent, p.id, t.n))}
                      className="px-3 py-2 text-sm font-bold min-h-11"
                      title={showSource ? `${t.voice} · ${t.text}` : undefined}
                    >
                      ▶ {t.n}
                      {showSource && <span className="ml-1 font-normal text-slate-500">{t.voice} · {t.text}</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSgPick(accent, p.id, t.n);
                        bump((x) => x + 1);
                      }}
                      className="border-l border-slate-200 px-2 py-2 text-xs font-bold text-slate-600 min-h-11"
                      aria-pressed={t.n === pick}
                    >
                      {t.n === pick ? 'Using' : 'Use'}
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => saveMark(key, { verdict: 'right' })}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-bold min-h-11 ${
                    m.verdict === 'right' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200'
                  }`}
                >
                  Right
                </button>
                <button
                  type="button"
                  onClick={() => saveMark(key, { verdict: 'wrong' })}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-bold min-h-11 ${
                    m.verdict === 'wrong' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-200'
                  }`}
                >
                  Wrong
                </button>
                <input
                  value={m.note || ''}
                  onChange={(e) => saveMark(key, { note: e.target.value })}
                  placeholder="Note (what is wrong?)"
                  aria-label={`Note for ${p.grapheme}`}
                  className="flex-1 min-w-48 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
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
