import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  Copy,
  Download,
  Loader2,
  PackageCheck,
  Search,
  Settings2,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  PHONEMES,
  Phoneme,
  buildSsmlTag,
} from '../data/phonemes';
import {
  AudioEngineConfig,
  PhonicsAudioEngine,
  getAllCachedKeys,
  getCacheKeyForPhoneme,
  hasActiveProKey,
} from '../audio/PhonicsAudioEngine';
import { playWoodClick } from '../audio/uiSounds';

interface TeacherAudioLabProps {
  config: AudioEngineConfig;
  customTtsMap: Record<string, string>;
  onUpdateCustomTts: (phonemeId: string, value: string) => void;
  onOpenSettings: () => void;
  onStatusMessage: (msg: string, isError?: boolean) => void;
  cacheVersion: number;
}

export const TeacherAudioLab: React.FC<TeacherAudioLabProps> = ({
  config,
  customTtsMap,
  onUpdateCustomTts,
  onOpenSettings,
  onStatusMessage,
  cacheVersion,
}) => {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [cachedKeys, setCachedKeys] = useState<Set<string>>(new Set());

  // Batch export state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);
  const batchCancelRef = useRef(false);

  const refreshCacheKeys = () => {
    getAllCachedKeys().then((keys) => setCachedKeys(new Set(keys)));
  };

  useEffect(() => {
    refreshCacheKeys();
  }, [cacheVersion, config.provider, config.elevenLabsVoiceId, config.azureVoiceName, config.googleVoiceName]);

  const filteredPhonemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PHONEMES;
    return PHONEMES.filter(
      (p) =>
        p.grapheme.toLowerCase().includes(q) ||
        p.exampleWord.toLowerCase().includes(q) ||
        p.ipa.toLowerCase().includes(q) ||
        p.ttsRespelling.toLowerCase().includes(q) ||
        CATEGORY_META[p.category].label.toLowerCase().includes(q)
    );
  }, [search]);

  const handleCopySsml = async (phoneme: Phoneme) => {
    const ssml = buildSsmlTag(phoneme, customTtsMap[phoneme.id]);
    try {
      await navigator.clipboard.writeText(ssml);
      setCopiedId(phoneme.id);
      setTimeout(() => setCopiedId((prev) => (prev === phoneme.id ? null : prev)), 1500);
    } catch {
      onStatusMessage('Clipboard permission blocked in this browser.', true);
    }
  };

  const handlePlay = async (phoneme: Phoneme) => {
    playWoodClick(config.uiSoundsMuted);
    const res = await PhonicsAudioEngine.speakPhoneme(
      phoneme,
      config,
      customTtsMap[phoneme.id]
    );
    if (res.usedPro) {
      refreshCacheKeys();
    }
    if (res.error) {
      onStatusMessage(res.error, true);
    }
  };

  const handleDownloadOne = async (phoneme: Phoneme) => {
    if (config.provider === 'browser' || !hasActiveProKey(config)) {
      onStatusMessage(
        'Please select ElevenLabs, Azure Speech, or Google Cloud TTS and add an API key in Audio Settings to download MP3 files.'
      );
      onOpenSettings();
      return;
    }
    setDownloadingId(phoneme.id);
    try {
      const blob = await PhonicsAudioEngine.synthesizeProMp3(
        phoneme,
        config,
        customTtsMap[phoneme.id]
      );
      refreshCacheKeys();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = phoneme.tileText.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
      a.href = url;
      a.download = `${String(phoneme.number).padStart(2, '0')}_${safeName || phoneme.id}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onStatusMessage(`Downloaded MP3 for "${phoneme.grapheme}".`);
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : 'Download failed.', true);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleBatchDownloadAll = async () => {
    if (config.provider === 'browser' || !hasActiveProKey(config)) {
      onStatusMessage(
        'Add an ElevenLabs, Azure Speech, or Google Cloud TTS API key in Audio Settings to batch export all phoneme MP3s.'
      );
      onOpenSettings();
      return;
    }

    batchCancelRef.current = false;
    setBatchRunning(true);
    setBatchProgress(0);

    const zip = new JSZip();
    const manifestRows: string[] = [
      'number,id,grapheme,category,example_word,ipa,tts_respelling,ssml_tag,filename',
    ];

    try {
      for (let i = 0; i < PHONEMES.length; i += 1) {
        if (batchCancelRef.current) {
          onStatusMessage('Batch export cancelled.');
          setBatchRunning(false);
          return;
        }
        const phoneme = PHONEMES[i];
        const customTts = customTtsMap[phoneme.id];
        const blob = await PhonicsAudioEngine.synthesizeProMp3(
          phoneme,
          config,
          customTts
        );
        const safeName =
          phoneme.tileText.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') ||
          phoneme.id;
        const filename = `${String(phoneme.number).padStart(2, '0')}_${safeName}_${phoneme.exampleWord}.mp3`;
        zip.file(filename, blob);

        const ssml = buildSsmlTag(phoneme, customTts).replace(/"/g, '""');
        manifestRows.push(
          `${phoneme.number},"${phoneme.id}","${phoneme.grapheme}","${CATEGORY_META[phoneme.category].label}","${phoneme.exampleWord}","${phoneme.ipa}","${(customTts ?? phoneme.ttsRespelling).replace(/"/g, '""')}","${ssml}","${filename}"`
        );
        setBatchProgress(i + 1);
      }

      zip.file('phonemes_manifest.csv', manifestRows.join('\n'));
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `english_phonemes_studio_${config.provider}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      refreshCacheKeys();
      onStatusMessage(
        `Exported all ${PHONEMES.length} phoneme MP3 files + CSV manifest (.zip)!`
      );
    } catch (err) {
      onStatusMessage(
        err instanceof Error ? err.message : 'Batch export encountered an error.',
        true
      );
    } finally {
      setBatchRunning(false);
    }
  };

  const proActive = config.provider !== 'browser' && hasActiveProKey(config);

  return (
    <div className="space-y-5">
      {/* Lab Action Bar */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-[0_4px_0_rgba(15,23,42,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Teacher Audio Lab &amp; SSML Reference
            </h2>
            <p className="text-sm text-slate-600">
              Fine-tune browser respellings, copy W3C{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                &lt;phoneme alphabet=&quot;ipa&quot;&gt;
              </code>{' '}
              SSML tags, or export studio MP3s.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Settings2 className="h-4 w-4 text-slate-600" />
              {proActive
                ? `Engine: ${config.provider.toUpperCase()}`
                : 'Configure Pro TTS Key'}
            </button>

            {batchRunning ? (
              <button
                type="button"
                onClick={() => {
                  batchCancelRef.current = true;
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
              >
                <XCircle className="h-4 w-4" />
                Cancel ({batchProgress}/{PHONEMES.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={handleBatchDownloadAll}
                className="phonics-tile inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-[0_4px_0_rgba(15,23,42,0.2)] hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <PackageCheck className="h-4 w-4 text-amber-400" />
                Download All 44 Phonemes (.zip)
              </button>
            )}
          </div>
        </div>

        {/* Batch Progress Bar */}
        {batchRunning && (
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>Synthesizing studio MP3 audio files...</span>
              <span className="font-mono tabular-nums">
                {batchProgress} / {PHONEMES.length}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${(batchProgress / PHONEMES.length) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Search Filter */}
        <div className="mt-5 relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter sounds" placeholder="Filter by grapheme, word, IPA, or category..."
            className="w-full rounded-xl border border-slate-300 bg-[#FAF8F4] py-2.5 pl-10 pr-4 text-sm font-semibold text-slate-800 placeholder:text-slate-600 focus:border-amber-500 focus:bg-white focus:outline-none"
          />
        </div>
      </section>

      {/* Complete Phonemes Data Table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_4px_0_rgba(15,23,42,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-extrabold text-slate-600">
                <th className="py-3.5 pl-5 pr-3 tabular-nums">#</th>
                <th className="py-3.5 px-3">Grapheme &amp; Word</th>
                <th className="py-3.5 px-3">Category</th>
                <th className="py-3.5 px-3">IPA</th>
                <th className="py-3.5 px-3">W3C SSML Tag</th>
                <th className="py-3.5 px-3">TTS Respelling</th>
                <th className="py-3.5 pl-3 pr-5 text-right">Audio Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPhonemes.map((phoneme) => {
                const meta = CATEGORY_META[phoneme.category];
                const customVal = customTtsMap[phoneme.id] ?? phoneme.ttsRespelling;
                const ssml = buildSsmlTag(phoneme, customVal);
                const cacheKey = getCacheKeyForPhoneme(phoneme, config, customVal);
                const isCached = proActive && cachedKeys.has(cacheKey);
                const isCopied = copiedId === phoneme.id;

                return (
                  <tr
                    key={phoneme.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3 font-mono text-xs font-semibold tabular-nums text-slate-600">
                      {String(phoneme.number).padStart(2, '0')}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border font-display text-lg font-bold"
                          style={{
                            backgroundColor: meta.softBg,
                            borderColor: meta.border,
                            color: meta.text,
                          }}
                        >
                          {phoneme.tileText}
                        </span>
                        <div>
                          <div className="font-bold text-slate-900">
                            {phoneme.grapheme}
                          </div>
                          <div className="text-xs font-semibold text-slate-600">
                            {phoneme.emoji} {phoneme.exampleWord}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className="text-xs font-extrabold"
                        style={{ color: meta.text }}
                      >
                        {meta.shortLabel}
                      </span>
                      {phoneme.isStop && (
                        <div className="text-xs text-slate-600">
                          120ms stop pad
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono text-sm font-bold text-slate-800 whitespace-nowrap">
                      /{phoneme.ipa}/
                    </td>

                    <td className="py-3 px-3 max-w-xs">
                      <div className="flex items-center gap-2">
                        <code className="block truncate rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700 max-w-[260px]">
                          {ssml}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopySsml(phoneme)}
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                          title="Copy SSML XML"
                          aria-label={`Copy SSML for ${phoneme.grapheme}`}
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <input
                        type="text"
                        value={customVal}
                        onChange={(e) => onUpdateCustomTts(phoneme.id, e.target.value)}
                        aria-label={`TTS respelling for ${phoneme.grapheme}`}
                        className="w-24 rounded-lg border border-slate-200 bg-[#FAF8F4] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none"
                      />
                    </td>

                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {isCached && (
                          <span className="text-xs font-extrabold text-emerald-700">
                            Cached
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePlay(phoneme)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 min-h-11 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadOne(phoneme)}
                          disabled={downloadingId === phoneme.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2.5 min-h-11 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {downloadingId === phoneme.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          MP3
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPhonemes.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm font-semibold text-slate-600">
                    No phonemes matched &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
