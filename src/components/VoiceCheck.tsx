import React, { useEffect, useState } from 'react';
import { PHONEMES } from '../data/phonemes';
import {
  AudioEngineConfig,
  PhonicsAudioEngine,
  REF_FILE,
  fetchLocalClip,
  REF_PREFIX,
  SgAccent,
  getSgPick,
  putCachedBlobInIDB,
  setSgPick,
  sgClipUrl,
} from '../audio/PhonicsAudioEngine';

interface Take {
  n: number;
  voice: string;
  text: string;
  kind: string;
  model?: string;
  g2p?: string;
  close?: number;
  top?: boolean;
}
type Manifest = { accents: Record<SgAccent, Record<string, Take[]>> };
type Mark = { verdict?: 'right' | 'wrong'; note?: string; spelling?: string };

const MARKS_KEY = 'sg_voice_marks_v3';
// Reference clips (REF_FILE) live in the audio engine; they stay in this browser or beside a local copy, never shipped.
const LOCAL_SOURCES: [string, string][] = [
  ['human', 'Human teacher'],
  ['jugnu', 'Jugnu now'],
];
const REF_NAMES =Array.from(new Set(Object.values(REF_FILE)));

function loadMarks(): Record<string, Mark> {
  try {
    return JSON.parse(localStorage.getItem(MARKS_KEY) || '{}');
  } catch {
    return {};
  }
}

/** "bf_emma" -> Kokoro, "ref:kokoro bf_emma" -> Chatterbox, "parler-slow" -> Parler */
export function describeTake(t: Take): { model: string; voice: string } {
  if (t.model) return { model: t.model, voice: t.voice };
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
  const [modelFilter, setModelFilter] = useState('all');
  const [closestFirst, setClosestFirst] = useState(true);
  const [refs, setRefs] = useState<Record<string, Blob>>({});
  const [localRefs, setLocalRefs] = useState<Record<string, Blob>>({});

  useEffect(() => {
    // Saved in this browser (loaded below), or served beside a local copy in rc/.
    const load = async (names: string[]) =>
      Object.fromEntries(
        (await Promise.all(names.map(async (n) => [n, await fetchLocalClip(n)] as const))).filter(([, b]) => b)
      ) as Record<string, Blob>;
    load(REF_NAMES).then(setRefs);
    load(LOCAL_SOURCES.flatMap(([key]) => Object.keys(REF_FILE).map((id) => `${key}-${id}`))).then(setLocalRefs);
  }, []);

  const loadRefs = async (files: FileList | null) => {
    if (!files) return;
    const next: Record<string, Blob> = { ...refs };
    const nextLocal: Record<string, Blob> = { ...localRefs };
    for (const f of Array.from(files)) {
      const name = f.name.replace(/\.[^.]+$/, '');
      const isRef = REF_NAMES.includes(name);
      if (!isRef && !/^(human|jugnu)-/.test(name)) continue;
      if (isRef) next[name] = f;
      else nextLocal[name] = f;
      await putCachedBlobInIDB(REF_PREFIX + name, f); // human-word-* too: the word player reads it from here
    }
    setRefs(next);
    setLocalRefs(nextLocal);
  };

  const refCount = Object.keys(refs).length;
  const localCount = Object.keys(localRefs).length;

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
  const models = Array.from(
    new Set(Object.values(manifest?.accents[accent] ?? {}).flat().map((t) => describeTake(t).model))
  ).sort();
  const shownTakes = (id: string) =>
    takesFor(id)
      .filter((t) => modelFilter === 'all' || describeTake(t).model === modelFilter)
      // newest rounds (n >= 101: fixes, n >= 201: sentence takes) stay on top so a review starts with them
      .sort(
        (a, b) =>
          Number(b.n > 100) - Number(a.n > 100) ||
          (closestFirst ? (b.close ?? -1) - (a.close ?? -1) : a.n - b.n)
      );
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
  if (!manifest) return <p className="text-slate-600">Loading voices…</p>;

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
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
          Model
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm min-h-11"
          >
            <option value="all">All models</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 min-h-11 text-sm font-bold text-slate-700">
          <input type="checkbox" className="h-5 w-5" checked={closestFirst} onChange={(e) => setClosestFirst(e.target.checked)} />
          Closest to ReadingCraft first
        </label>
        <button
          type="button"
          onClick={copyReview}
          className="ml-auto rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white min-h-11"
        >
          {copied ? 'Copied' : 'Copy my review'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold min-h-11 inline-flex items-center">
          {refCount + localCount ? 'Reload comparison clips' : 'Load comparison clips from my computer'}
          <input
            type="file"
            accept="audio/*"
            multiple
            className="sr-only"
            onChange={(e) => loadRefs(e.target.files)}
          />
        </label>
        <span className="text-slate-600">
          {refCount
            ? `${refCount} ReadingCraft and ${localCount} human/Jugnu clips loaded. They stay in this browser only and are not part of this site. Pick a source in Audio Settings to use them in every tab.`
            : 'Open your comparison folder (rc), select all the .mp3 files (Ctrl+A) and open them. ReadingCraft, human teacher and Jugnu clips all work. They stay on your computer.'}
        </span>
      </div>
      <p className="text-sm text-slate-600">
        Each take shows the model, the voice and the spelling it was given. Mark it right or wrong, say what is wrong,
        and type a better spelling to try. A spelling between slashes, like <code>/ææ/</code>, means the sound was typed in directly instead of letters. <b>Use</b> makes the whole app play that take.
        {` ${ready.length} sounds ready, ${missing.length} not made yet.`}
        {' '}
        <b className="text-emerald-700">Closest</b> marks the 3 takes per sound that a computer measure found most like the
        ReadingCraft clip (length, loudness shape and sound colour). It is a hint to save time, not a verdict: trust your ear.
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
                {refs[REF_FILE[p.id]] && (
                  <button
                    type="button"
                    onClick={() => PhonicsAudioEngine.playBlob(refs[REF_FILE[p.id]])}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 min-h-11"
                  >
                    ▶ ReadingCraft (reference)
                  </button>
                )}
                {LOCAL_SOURCES.map(([key, label]) =>
                  localRefs[`${key}-${p.id}`] ? (
                    <button
                      key={key}
                      type="button"
                      onClick={() => PhonicsAudioEngine.playBlob(localRefs[`${key}-${p.id}`])}
                      className="rounded-xl border-2 border-slate-400 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 min-h-11"
                    >
                      ▶ {label}
                    </button>
                  ) : null
                )}
              </div>
              <div className="mt-3 space-y-2">
                {shownTakes(p.id).map((t) => {
                  const key = `${sKey}:${t.n}`;
                  const m = marks[key] || {};
                  const d = describeTake(t);
                  const using = t.n === pick;
                  return (
                    <div
                      key={t.n}
                      className={`grid gap-2 rounded-xl border p-2 lg:grid-cols-[auto_minmax(12rem,1fr)_auto_minmax(10rem,1.2fr)_minmax(8rem,0.8fr)] items-center ${
                        using ? 'border-amber-500 bg-amber-50/70' : t.top ? 'border-emerald-400' : 'border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => PhonicsAudioEngine.playUrl(sgClipUrl(accent, p.id, t.n))}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold min-h-11 min-w-11"
                        aria-label={`Play take ${t.n}`}
                      >
                        ▶ {t.n}
                      </button>
                      <div className="text-sm leading-tight">
                        <div className="font-bold text-slate-900">
                          {d.model}
                          {t.n > 100 && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                              {t.n > 200 ? 'In a sentence' : 'New fix'}
                            </span>
                          )}
                          {t.top && (
                            <span className="ml-2 rounded-full border border-emerald-500 px-2 py-0.5 text-xs font-bold text-emerald-700">
                              Closest
                            </span>
                          )}
                          {t.close !== undefined && (
                            <span className="ml-2 text-xs font-normal text-slate-600">match {t.close}</span>
                          )}
                        </div>
                        <div className="text-slate-600">
                          {d.voice} · spelling <code className="rounded bg-slate-100 px-1 text-slate-900">{t.text}</code>
                          {t.g2p && <span className="ml-1 text-xs text-slate-600">(model heard: {t.g2p})</span>}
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
                        className="w-full min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm min-h-11"
                      />
                      <input
                        value={m.spelling || ''}
                        onChange={(e) => saveMark(key, { spelling: e.target.value })}
                        placeholder={`Better spelling than "${t.text}"`}
                        aria-label={`Better spelling for take ${t.n} of ${p.grapheme}`}
                        className="w-full min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm min-h-11"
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
        <p className="text-sm text-slate-600">
          Not made yet (these play the browser voice): {missing.map((p) => p.grapheme).join(', ')}
        </p>
      )}
    </div>
  );
}
