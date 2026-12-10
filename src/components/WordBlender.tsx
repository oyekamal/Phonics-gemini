import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  BLEND_WORDS,
  BlendWordPreset,
  BlendWordSlot,
  CATEGORY_META,
  PHONEMES,
  PHONEME_MAP,
  Phoneme,
} from '../data/phonemes';
import { AudioEngineConfig, PhonicsAudioEngine } from '../audio/PhonicsAudioEngine';
import { playChimeSuccess, playWoodClick } from '../audio/uiSounds';

interface WordBlenderProps {
  config: AudioEngineConfig;
  customTtsMap: Record<string, string>;
}

type BlenderTab = 1 | 2 | 3 | 'custom';

export const WordBlender: React.FC<WordBlenderProps> = ({
  config,
  customTtsMap,
}) => {
  const [activeLevel, setActiveLevel] = useState<BlenderTab>(1);
  const [selectedPreset, setSelectedPreset] = useState<BlendWordPreset>(BLEND_WORDS[0]);

  // Custom word builder state
  const [customSlots, setCustomSlots] = useState<BlendWordSlot[]>([
    { display: 'm', phonemeId: 'cons-m' },
    { display: 'a', phonemeId: 'short-a' },
    { display: 'p', phonemeId: 'stop-p' },
  ]);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number>(0);

  // Blending sweep state
  const [isBlending, setIsBlending] = useState(false);
  const [sweepingIndex, setSweepingIndex] = useState<number | null>(null);
  const [wordRevealed, setWordRevealed] = useState(false);
  const abortBlendRef = useRef(false);

  useEffect(() => {
    return () => {
      abortBlendRef.current = true;
    };
  }, []);

  const levelWords = useMemo(() => {
    if (activeLevel === 'custom') return [];
    return BLEND_WORDS.filter((w) => w.level === activeLevel);
  }, [activeLevel]);

  const currentSlots =
    activeLevel === 'custom' ? customSlots : selectedPreset.slots;
  const currentWord =
    activeLevel === 'custom'
      ? customSlots.map((s) => s.display.split('/')[0].trim()).join('')
      : selectedPreset.word;

  const handleSelectLevel = (lvl: BlenderTab) => {
    abortBlendRef.current = true;
    setIsBlending(false);
    setSweepingIndex(null);
    setWordRevealed(false);
    playWoodClick(config.uiSoundsMuted);
    setActiveLevel(lvl);
    if (lvl !== 'custom') {
      const first = BLEND_WORDS.find((w) => w.level === lvl);
      if (first) setSelectedPreset(first);
    }
  };

  const handleSelectPreset = (preset: BlendWordPreset) => {
    abortBlendRef.current = true;
    setIsBlending(false);
    setSweepingIndex(null);
    setWordRevealed(false);
    playWoodClick(config.uiSoundsMuted);
    setSelectedPreset(preset);
  };

  const handleTapTile = async (slot: BlendWordSlot, idx: number) => {
    if (isBlending) return;
    playWoodClick(config.uiSoundsMuted);
    if (activeLevel === 'custom') {
      setActiveSlotIndex(idx);
    }
    setSweepingIndex(idx);
    const phoneme = PHONEME_MAP[slot.phonemeId];
    if (phoneme) {
      await PhonicsAudioEngine.speakPhoneme(
        phoneme,
        config,
        customTtsMap[phoneme.id]
      );
    }
    setSweepingIndex((prev) => (prev === idx ? null : prev));
  };

  const handleBlendTogether = async () => {
    if (isBlending) return;
    abortBlendRef.current = false;
    setIsBlending(true);
    setWordRevealed(false);

    for (let i = 0; i < currentSlots.length; i += 1) {
      if (abortBlendRef.current) return;
      setSweepingIndex(i);
      const phoneme = PHONEME_MAP[currentSlots[i].phonemeId];
      if (phoneme) {
        await PhonicsAudioEngine.speakPhoneme(
          phoneme,
          config,
          customTtsMap[phoneme.id]
        );
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (abortBlendRef.current) return;
    setSweepingIndex(null);

    // Smooth blend sweep across all tiles
    for (let i = 0; i < currentSlots.length; i += 1) {
      if (abortBlendRef.current) return;
      setSweepingIndex(i);
      await new Promise((r) => setTimeout(r, 110));
    }
    setSweepingIndex(null);

    await PhonicsAudioEngine.speakWord(currentWord, config);
    if (abortBlendRef.current) return;

    setWordRevealed(true);
    playChimeSuccess(config.uiSoundsMuted);
    setIsBlending(false);
  };

  const handleAssignCustomPhoneme = (phoneme: Phoneme) => {
    playWoodClick(config.uiSoundsMuted);
    const cleanDisplay = phoneme.tileText.split('/')[0].trim();
    setCustomSlots((prev) => {
      const next = [...prev];
      next[activeSlotIndex] = { display: cleanDisplay, phonemeId: phoneme.id };
      return next;
    });
    setWordRevealed(false);
    PhonicsAudioEngine.speakPhoneme(phoneme, config, customTtsMap[phoneme.id]);
    if (activeSlotIndex < customSlots.length - 1) {
      setActiveSlotIndex(activeSlotIndex + 1);
    }
  };

  const handleToggleSlotCount = () => {
    playWoodClick(config.uiSoundsMuted);
    setWordRevealed(false);
    if (customSlots.length === 3) {
      setCustomSlots((prev) => [...prev, { display: 's', phonemeId: 'cons-s' }]);
    } else {
      setCustomSlots((prev) => prev.slice(0, 3));
      setActiveSlotIndex((idx) => Math.min(idx, 2));
    }
  };

  const levelTabs: { id: BlenderTab; label: string }[] = [
    { id: 1, label: 'Level 1: CVC Short Vowels' },
    { id: 2, label: 'Level 2: Digraphs & Blends' },
    { id: 3, label: 'Level 3: Long Vowels & R' },
    { id: 'custom', label: 'Build Your Own' },
  ];

  // Picker groups for Build Your Own
  const customPickerGroups = useMemo(
    () => [
      {
        label: 'Short & Long Vowels',
        items: PHONEMES.filter(
          (p) => p.category === 'short-vowel' || p.category === 'long-vowel' || p.category === 'r-controlled'
        ),
      },
      {
        label: 'Consonants & Digraphs',
        items: PHONEMES.filter(
          (p) => p.category === 'stretchy' || p.category === 'bouncy' || p.category === 'digraph'
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Level Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {levelTabs.map((tab) => {
          const active = activeLevel === tab.id;
          return (
            <button
              key={String(tab.id)}
              type="button"
              onClick={() => handleSelectLevel(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-[0_3px_0_rgba(15,23,42,0.2)]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.id === 'custom' ? (
                <Wand2 className="h-4 w-4 text-amber-400" />
              ) : (
                <Layers className="h-4 w-4 opacity-70" />
              )}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Preset Word Selector Strip */}
      {activeLevel !== 'custom' && (
        <div className="flex flex-wrap items-center gap-2.5">
          {levelWords.map((preset) => {
            const active = selectedPreset.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`phonics-tile inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2 font-display text-lg font-semibold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-[0_4px_0_#F59E0B]'
                    : 'border-slate-200 bg-white text-slate-700 shadow-[0_3px_0_rgba(15,23,42,0.06)] hover:border-slate-300'
                }`}
              >
                <span>{preset.word}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Blending Machine Stage */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-[0_6px_0_rgba(15,23,42,0.05)]">
        <div className="flex flex-col items-center text-center space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {activeLevel === 'custom'
                ? 'Tap a slot, pick sounds, and blend!'
                : 'Tap each sound tile, then blend them together!'}
            </h2>
            <p className="text-sm font-semibold text-slate-600">
              Hearing each pure phoneme first makes reading new words effortless.
            </p>
          </div>

          {/* Interactive Phonics Tile Slots */}
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 py-2">
            {currentSlots.map((slot, idx) => {
              const phoneme = PHONEME_MAP[slot.phonemeId];
              const meta = phoneme
                ? CATEGORY_META[phoneme.category]
                : CATEGORY_META['short-vowel'];
              const isHighlighted = sweepingIndex === idx;
              const isCustomFocused =
                activeLevel === 'custom' && activeSlotIndex === idx;

              return (
                <React.Fragment key={`${slot.phonemeId}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleTapTile(slot, idx)}
                    style={{
                      backgroundColor: isHighlighted ? meta.color : meta.softBg,
                      backgroundImage: isHighlighted ? 'linear-gradient(rgba(15,23,42,0.45), rgba(15,23,42,0.45))' : undefined,
                      borderColor:
                        isHighlighted || isCustomFocused ? meta.color : meta.border,
                      boxShadow: isHighlighted
                        ? `0 8px 0 rgba(15,23,42,0.2)`
                        : `0 6px 0 ${meta.color}`,
                      transform: isHighlighted ? 'translateY(-6px) scale(1.06)' : undefined,
                    }}
                    className={`phonics-tile relative flex h-32 w-24 sm:h-40 sm:w-32 flex-col items-center justify-center rounded-2xl border-2 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
                      isCustomFocused && !isHighlighted
                        ? 'ring-4 ring-amber-300/70'
                        : ''
                    }`}
                    aria-label={`Play phoneme ${slot.display}`}
                  >
                    {isCustomFocused && (
                      <span className="absolute -top-2.5 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        Slot {idx + 1}
                      </span>
                    )}
                    <span
                      className="font-display text-4xl sm:text-5xl font-bold leading-none"
                      style={{ color: isHighlighted ? '#FFFFFF' : meta.text }}
                    >
                      {slot.display}
                    </span>
                    {phoneme && (
                      <span
                        className="mt-2 font-mono text-xs font-semibold"
                        style={{
                          color: isHighlighted ? '#FFFFFF' : '#475569',
                        }}
                      >
                        /{phoneme.ipa}/
                      </span>
                    )}
                    <Volume2
                      className="mt-1.5 h-4 w-4 opacity-70"
                      style={{ color: isHighlighted ? '#FFFFFF' : meta.text }}
                    />
                  </button>
                  {idx < currentSlots.length - 1 && (
                    <span
                      className="font-display text-2xl font-bold text-slate-300 select-none"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Blending Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleBlendTogether}
              disabled={isBlending}
              className="phonics-tile inline-flex items-center gap-2.5 rounded-2xl bg-emerald-700 px-8 py-4 font-display text-xl font-bold text-white shadow-[0_6px_0_#047857] hover:bg-emerald-600 disabled:opacity-70 whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" />
              {isBlending ? 'Blending Sounds...' : 'Blend It Together!'}
            </button>

            {activeLevel === 'custom' && (
              <button
                type="button"
                onClick={handleToggleSlotCount}
                className="phonics-tile inline-flex items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-4 text-sm font-bold text-slate-700 shadow-[0_4px_0_rgba(15,23,42,0.07)] hover:bg-slate-50 whitespace-nowrap"
              >
                {customSlots.length === 3 ? (
                  <>
                    <Plus className="h-4 w-4" />
                    Add 4th Tile
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Use 3 Tiles
                  </>
                )}
              </button>
            )}

            {wordRevealed && (
              <button
                type="button"
                onClick={() => {
                  setWordRevealed(false);
                  PhonicsAudioEngine.speakWord(currentWord, config);
                }}
                className="phonics-tile inline-flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-900 shadow-[0_4px_0_#F59E0B] hover:bg-amber-100 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                Hear &ldquo;{currentWord}&rdquo; Again
              </button>
            )}
          </div>

          {/* Revealed Word Celebration Box */}
          {wordRevealed && (
            <div className="animate-tile-pop flex items-center gap-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-6 py-4">
              <span className="text-5xl" aria-hidden="true">
                {activeLevel === 'custom' ? '✨' : selectedPreset.emoji}
              </span>
              <div className="text-left">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Blended Word!
                </div>
                <div className="font-display text-3xl font-bold text-slate-900">
                  {currentWord}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Build Your Own Tile Picker */}
      {activeLevel === 'custom' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Pick a sound for Slot {activeSlotIndex + 1}
            </h3>
            <span className="text-xs font-bold text-slate-600">
              Click any sound tile below to place it into the highlighted slot
            </span>
          </div>

          {customPickerGroups.map((group) => (
            <div key={group.label} className="space-y-2">
              <div className="text-xs font-extrabold text-slate-600">
                {group.label}
              </div>
              <div className="flex flex-wrap gap-2">
                {group.items.map((p) => {
                  const meta = CATEGORY_META[p.category];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAssignCustomPhoneme(p)}
                      style={{
                        borderColor: meta.border,
                        backgroundColor: meta.softBg,
                        color: meta.text,
                      }}
                      className="phonics-tile rounded-xl border px-3.5 py-2 font-display text-lg font-bold hover:brightness-95"
                    >
                      {p.tileText}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
