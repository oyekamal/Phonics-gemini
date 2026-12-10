import React, { useMemo, useState } from 'react';
import {
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  Volume2,
  BookOpen,
} from 'lucide-react';
import {
  CATEGORY_META,
  PHONEMES,
  Phoneme,
  PhonemeCategory,
} from '../data/phonemes';
import {
  AudioEngineConfig,
  PhonicsAudioEngine,
  hasActiveProKey,
} from '../audio/PhonicsAudioEngine';
import { playWoodClick } from '../audio/uiSounds';

interface SoundboardExplorerProps {
  config: AudioEngineConfig;
  customTtsMap: Record<string, string>;
  onUpdateCustomTts: (phonemeId: string, value: string) => void;
  onOpenSettings: () => void;
  onStatusMessage: (msg: string, isError?: boolean) => void;
}

type FilterOption = 'all' | PhonemeCategory;

export const SoundboardExplorer: React.FC<SoundboardExplorerProps> = ({
  config,
  customTtsMap,
  onUpdateCustomTts,
  onOpenSettings,
  onStatusMessage,
}) => {
  const [filter, setFilter] = useState<FilterOption>('all');
  const [selectedId, setSelectedId] = useState<string>(PHONEMES[0].id);
  const [poppingId, setPoppingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const selectedPhoneme = useMemo(
    () => PHONEMES.find((p) => p.id === selectedId) || PHONEMES[0],
    [selectedId]
  );

  const filteredPhonemes = useMemo(() => {
    if (filter === 'all') return PHONEMES;
    return PHONEMES.filter((p) => p.category === filter);
  }, [filter]);

  const filterButtons: { id: FilterOption; label: string; count: number; color?: string }[] = [
    { id: 'all', label: 'All 46', count: PHONEMES.length },
    {
      id: 'short-vowel',
      label: 'Short Vowels',
      count: PHONEMES.filter((p) => p.category === 'short-vowel').length,
      color: CATEGORY_META['short-vowel'].color,
    },
    {
      id: 'long-vowel',
      label: 'Long Vowels',
      count: PHONEMES.filter((p) => p.category === 'long-vowel').length,
      color: CATEGORY_META['long-vowel'].color,
    },
    {
      id: 'r-controlled',
      label: 'R-Controlled',
      count: PHONEMES.filter((p) => p.category === 'r-controlled').length,
      color: CATEGORY_META['r-controlled'].color,
    },
    {
      id: 'stretchy',
      label: 'Stretchy',
      count: PHONEMES.filter((p) => p.category === 'stretchy').length,
      color: CATEGORY_META.stretchy.color,
    },
    {
      id: 'bouncy',
      label: 'Bouncy',
      count: PHONEMES.filter((p) => p.category === 'bouncy').length,
      color: CATEGORY_META.bouncy.color,
    },
    {
      id: 'digraph',
      label: 'Digraphs',
      count: PHONEMES.filter((p) => p.category === 'digraph').length,
      color: CATEGORY_META.digraph.color,
    },
  ];

  const handleTilePress = async (phoneme: Phoneme) => {
    playWoodClick(config.uiSoundsMuted);
    setSelectedId(phoneme.id);
    setPoppingId(phoneme.id);
    setTimeout(() => {
      setPoppingId((prev) => (prev === phoneme.id ? null : prev));
    }, 280);

    const customTts = customTtsMap[phoneme.id];
    const res = await PhonicsAudioEngine.speakPhoneme(phoneme, config, customTts);
    if (res.error) {
      onStatusMessage(res.error, true);
    }
  };

  const handlePlayPure = async () => {
    playWoodClick(config.uiSoundsMuted);
    const customTts = customTtsMap[selectedPhoneme.id];
    const res = await PhonicsAudioEngine.speakPhoneme(selectedPhoneme, config, customTts);
    if (res.error) {
      onStatusMessage(res.error, true);
    }
  };

  const handlePlayWord = async () => {
    playWoodClick(config.uiSoundsMuted);
    await PhonicsAudioEngine.speakWord(selectedPhoneme.exampleWord, config);
  };

  const handleDownloadMp3 = async (phoneme: Phoneme) => {
    if (config.provider === 'browser' || !hasActiveProKey(config)) {
      onStatusMessage(
        'Add an ElevenLabs, Azure, or Google Cloud TTS key in Audio Settings to download studio MP3 files.'
      );
      onOpenSettings();
      return;
    }
    setDownloadingId(phoneme.id);
    try {
      const customTts = customTtsMap[phoneme.id];
      const blob = await PhonicsAudioEngine.synthesizeProMp3(phoneme, config, customTts);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = phoneme.tileText.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
      a.href = url;
      a.download = `phoneme_${String(phoneme.number).padStart(2, '0')}_${safeName || phoneme.id}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onStatusMessage(`Downloaded MP3 for "${phoneme.grapheme}".`);
    } catch (err) {
      onStatusMessage(
        err instanceof Error ? err.message : 'Failed to generate MP3.',
        true
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const meta = CATEGORY_META[selectedPhoneme.category];
  const currentTtsValue =
    customTtsMap[selectedPhoneme.id] ?? selectedPhoneme.ttsRespelling;
  const isCustomModified =
    customTtsMap[selectedPhoneme.id] !== undefined &&
    customTtsMap[selectedPhoneme.id] !== selectedPhoneme.ttsRespelling;

  return (
    <div className="space-y-6">
      {/* Focused Spotlight Bar */}
      <section
        aria-label="Selected phoneme spotlight"
        className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-[0_6px_0_rgba(15,23,42,0.05)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          {/* Large Tactile Tile Preview */}
          <button
            type="button"
            onClick={handlePlayPure}
            style={{
              backgroundColor: meta.softBg,
              borderColor: meta.color,
              boxShadow: `0 6px 0 ${meta.color}`,
            }}
            className="phonics-tile group relative flex h-36 w-full lg:w-44 shrink-0 flex-col items-center justify-center rounded-2xl border-2 px-4 text-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
            aria-label={`Play pure sound for ${selectedPhoneme.grapheme}`}
          >
            <span className="text-4xl mb-1" aria-hidden="true">
              {selectedPhoneme.emoji}
            </span>
            <span
              className="font-display text-4xl font-bold tracking-tight"
              style={{ color: meta.text }}
            >
              {selectedPhoneme.tileText}
            </span>
            {selectedPhoneme.badgeText && (
              <span
                className="mt-1 text-xs font-extrabold tracking-wide"
                style={{ color: meta.text }}
              >
                {selectedPhoneme.badgeText}
              </span>
            )}
          </button>

          {/* Phoneme Details & Mouth Tip */}
          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span
                className="font-extrabold"
                style={{ color: meta.text }}
              >
                {meta.articulationBadge}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <span className="font-mono font-semibold text-slate-700">
                IPA /{selectedPhoneme.ipa}/
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-semibold text-slate-600">
                Example: <strong className="text-slate-900">{selectedPhoneme.exampleWord}</strong>{' '}
                {selectedPhoneme.emoji}
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              {selectedPhoneme.grapheme}
            </h2>

            <p className="text-base font-semibold text-slate-700 leading-relaxed max-w-2xl">
              <span className="text-slate-900 font-extrabold">Mouth Tip: </span>
              {selectedPhoneme.mouthTip}
            </p>

            {/* Primary Sound Controls */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handlePlayPure}
                style={{ backgroundColor: meta.color, backgroundImage: 'linear-gradient(rgba(15,23,42,0.45), rgba(15,23,42,0.45))' }}
                className="phonics-tile inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_4px_0_rgba(15,23,42,0.18)] hover:brightness-105 whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-4 w-4" />
                Play Pure Sound
              </button>

              <button
                type="button"
                onClick={handlePlayWord}
                className="phonics-tile inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-[0_3px_0_rgba(15,23,42,0.08)] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-4 w-4 text-slate-600" />
                Speak &ldquo;{selectedPhoneme.exampleWord}&rdquo;
              </button>

              <button
                type="button"
                onClick={() => handleDownloadMp3(selectedPhoneme)}
                disabled={downloadingId === selectedPhoneme.id}
                className="phonics-tile inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-700 shadow-[0_3px_0_rgba(15,23,42,0.06)] hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {downloadingId === selectedPhoneme.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4 text-slate-600" />
                )}
                Download MP3
              </button>
            </div>
          </div>

          {/* Live Custom TTS Respelling Tester */}
          <div className="w-full lg:w-72 shrink-0 rounded-2xl border border-slate-200 bg-[#FAF8F4] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="spotlight-tts-input"
                className="text-xs font-extrabold text-slate-700"
              >
                Test Custom TTS Spelling
              </label>
              {isCustomModified && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCustomTts(selectedPhoneme.id, selectedPhoneme.ttsRespelling)
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                id="spotlight-tts-input"
                type="text"
                value={currentTtsValue}
                onChange={(e) => onUpdateCustomTts(selectedPhoneme.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePlayPure();
                }}
                placeholder={selectedPhoneme.ttsRespelling}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handlePlayPure}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 min-h-11 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Test
              </button>
            </div>
            <p className="text-xs leading-snug text-slate-600">
              Default: <code className="font-mono font-semibold">{selectedPhoneme.ttsRespelling}</code>.
              Tweak letters to fine-tune how your browser voice pronounces this phoneme.
            </p>
          </div>
        </div>
      </section>

      {/* Filter Segmented Bar */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Filter phonemes by articulation type"
      >
        {filterButtons.map((btn) => {
          const active = filter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                playWoodClick(config.uiSoundsMuted);
                setFilter(btn.id);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-[0_3px_0_rgba(15,23,42,0.2)]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {btn.color && (
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: btn.color }}
                  aria-hidden="true"
                />
              )}
              <span>{btn.label}</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  active ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {btn.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Soundboard Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
        {filteredPhonemes.map((phoneme) => {
          const catMeta = CATEGORY_META[phoneme.category];
          const isSelected = phoneme.id === selectedPhoneme.id;
          const isPopping = poppingId === phoneme.id;
          const showArticulationTag =
            phoneme.category === 'stretchy' || phoneme.category === 'bouncy';

          return (
            <button
              key={phoneme.id}
              type="button"
              onClick={() => handleTilePress(phoneme)}
              style={{
                borderColor: isSelected ? catMeta.color : '#E2E8F0',
                backgroundColor: isSelected ? catMeta.softBg : '#FFFFFF',
                boxShadow: isSelected
                  ? `0 5px 0 ${catMeta.color}`
                  : '0 4px 0 rgba(15, 23, 42, 0.07)',
              }}
              className={`phonics-tile group relative flex min-h-[144px] flex-col justify-between rounded-2xl border-2 p-3.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
                isPopping ? 'animate-tile-pop' : ''
              }`}
            >
              {/* Top Row: Emoji + IPA */}
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="text-2xl leading-none" aria-hidden="true">
                  {phoneme.emoji}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  /{phoneme.ipa}/
                </span>
              </div>

              {/* Center: Grapheme */}
              <div className="my-1.5 flex items-baseline gap-1.5">
                <span
                  className="font-display text-3xl font-bold tracking-tight leading-none"
                  style={{ color: isSelected ? catMeta.text : '#0F172A' }}
                >
                  {phoneme.tileText}
                </span>
                {phoneme.badgeText && (
                  <span className="text-xs font-bold text-slate-600">
                    ({phoneme.badgeText})
                  </span>
                )}
              </div>

              {/* Bottom Row: Example Word + Articulation Type */}
              <div className="w-full space-y-0.5">
                <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-700">
                  <span className="truncate">{phoneme.exampleWord}</span>
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: catMeta.color }}
                    aria-hidden="true"
                  />
                </div>
                {showArticulationTag && (
                  <div
                    className="text-xs font-extrabold leading-tight"
                    style={{ color: catMeta.text }}
                  >
                    {catMeta.articulationBadge}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
