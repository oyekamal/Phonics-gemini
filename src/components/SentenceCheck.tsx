import React, { useEffect, useState } from 'react';
import { PHONEMES } from '../data/phonemes';
import { PhonicsAudioEngine, SgAccent } from '../audio/PhonicsAudioEngine';

// Whole carrier sentences ("The sound of this letter is mmm.") from every model, before the sound was cut out.
// Review only: play, right/wrong, comment. Files: public/sentences/<accent>/<sound>/<id>.mp3
interface Sentence {
  id: string;
  model: string;
  text: string;
  tpl: string;
  spell: string;
}
type Manifest = { accents: Record<SgAccent, Record<string, Sentence[]>> };
type Mark = { verdict?: 'right' | 'wrong'; note?: string };

const MARKS_KEY = 'sg_sentence_marks_v1';
const base = import.meta.env.BASE_URL;

export const SentenceCheck: React.FC = () => {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [accent, setAccent] = useState<SgAccent>('uk');
  const [model, setModel] = useState('all');
  const [sound, setSound] = useState('all');
  const [marks, setMarks] = useState<Record<string, Mark>>(() => {
    try {
      return JSON.parse(localStorage.getItem(MARKS_KEY) || '{}');
    } catch {
      return {};
    }
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${base}sentences/manifest.json`)
      .then((r) => r.json())
      .then(setManifest)
      .catch(() => setManifest({ accents: { uk: {}, us: {} } }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
    } catch {
      // storage full: marks last for this visit
    }
  }, [marks]);

  const sounds = manifest?.accents[accent] ?? {};
  const models = Array.from(new Set(Object.values(sounds).flat().map((s) => s.model))).sort();
  const phonemes = PHONEMES.filter((p) => sounds[p.id]?.length && (sound === 'all' || sound === p.id));
  const shown = (id: string) => (sounds[id] ?? []).filter((s) => model === 'all' || s.model === model);
  const total = Object.values(sounds).flat().length;
  const key = (s: Sentence) => `${accent}:${s.id}`;
  const setMark = (s: Sentence, m: Mark) => setMarks((prev) => ({ ...prev, [key(s)]: { ...prev[key(s)], ...m } }));

  const copyReview = async () => {
    const lines = [`Sound Garden sentence check (${accent === 'uk' ? 'British' : 'American'} woman)`];
    for (const p of PHONEMES) {
      for (const s of sounds[p.id] ?? []) {
        const m = marks[key(s)];
        if (!m?.verdict && !m?.note) continue;
        lines.push(
          `${p.grapheme} [${s.model}] "${s.text}": ${m.verdict ? m.verdict.toUpperCase() : '-'}${m.note ? ` - ${m.note}` : ''}`
        );
      }
    }
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Sentences</h1>
        <p className="mt-1 text-sm text-slate-600">
          Each sound said at the end of a sentence, like &ldquo;The sound of this letter is mmm.&rdquo;, by every
          model. Listen to the whole sentence: is the last sound right? {total} sentences.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {(['uk', 'us'] as const).map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => setAccent(a)}
            className={`rounded-xl border px-4 py-2 text-sm font-bold min-h-11 ${
              accent === a ? 'border-amber-500 bg-amber-50 text-slate-900' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {a === 'uk' ? 'British woman' : 'American woman'}
          </button>
        ))}
        <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-700">
          Model
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2 py-2 min-h-11"
          >
            <option value="all">All models</option>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-700">
          Sound
          <select
            value={sound}
            onChange={(e) => setSound(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2 py-2 min-h-11"
          >
            <option value="all">All sounds</option>
            {PHONEMES.filter((p) => sounds[p.id]?.length).map((p) => (
              <option key={p.id} value={p.id}>
                {p.grapheme} /{p.ipa}/
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={copyReview}
          className="ml-auto rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white min-h-11"
        >
          {copied ? 'Copied' : 'Copy my review'}
        </button>
      </div>

      {!manifest && <p className="text-sm text-slate-500">Loading…</p>}
      {phonemes.map((p) => (
        <section key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-bold text-slate-900">
            {p.grapheme}{' '}
            <span className="text-sm font-normal text-slate-600">
              /{p.ipa}/ as in {p.emoji} {p.exampleWord}
            </span>
          </h2>
          <ul className="mt-3 space-y-2">
            {shown(p.id).map((s) => {
              const m = marks[key(s)] ?? {};
              return (
                <li
                  key={s.id}
                  className={`flex flex-wrap items-center gap-2 rounded-xl border p-2 ${
                    m.verdict === 'right'
                      ? 'border-emerald-400 bg-emerald-50/50'
                      : m.verdict === 'wrong'
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Play: ${s.text}`}
                    onClick={() => PhonicsAudioEngine.playUrl(`${base}sentences/${accent}/${p.id}/${s.id}.mp3`)}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white min-h-11 min-w-11"
                  >
                    ▶
                  </button>
                  <div className="min-w-0 flex-1 text-sm leading-tight">
                    <div className="font-bold text-slate-900">{s.model}</div>
                    <div className="text-slate-700">&ldquo;{s.text}&rdquo;</div>
                  </div>
                  {(['right', 'wrong'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={m.verdict === v}
                      onClick={() => setMark(s, { verdict: m.verdict === v ? undefined : v })}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold min-h-11 ${
                        m.verdict === v
                          ? v === 'right'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {v === 'right' ? 'Right' : 'Wrong'}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={m.note ?? ''}
                    onChange={(e) => setMark(s, { note: e.target.value })}
                    placeholder="Comment"
                    aria-label={`Comment on ${s.model}: ${s.text}`}
                    className="w-full sm:w-56 rounded-lg border border-slate-300 px-2 py-2 text-sm min-h-11"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};
