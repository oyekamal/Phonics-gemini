import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  HelpCircle,
  RotateCcw,
  Star,
  Volume2,
} from 'lucide-react';
import { CATEGORY_META, PHONEMES, Phoneme } from '../data/phonemes';
import { AudioEngineConfig, PhonicsAudioEngine } from '../audio/PhonicsAudioEngine';
import {
  playChimeSuccess,
  playGentleTryAgain,
  playWoodClick,
} from '../audio/uiSounds';

interface ListenAndFindGameProps {
  config: AudioEngineConfig;
  customTtsMap: Record<string, string>;
}

type QuizScope = 'all' | 'vowels' | 'consonants' | 'digraphs';

function pickRound(pool: Phoneme[], excludeId?: string): {
  target: Phoneme;
  choices: Phoneme[];
} {
  const candidates = pool.filter((p) => p.id !== excludeId);
  const source = candidates.length > 0 ? candidates : pool;
  const target = source[Math.floor(Math.random() * source.length)];

  const distractorsPool = pool
    .filter((p) => p.id !== target.id && p.tileText !== target.tileText)
    .sort(() => Math.random() - 0.5);

  const choices = [target, ...distractorsPool.slice(0, 3)].sort(
    () => Math.random() - 0.5
  );
  return { target, choices };
}

export const ListenAndFindGame: React.FC<ListenAndFindGameProps> = ({
  config,
  customTtsMap,
}) => {
  const [scope, setScope] = useState<QuizScope>('all');
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('phonics_best_streak');
      return saved ? parseInt(saved, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const pool = useMemo(() => {
    if (scope === 'vowels') {
      return PHONEMES.filter(
        (p) =>
          p.category === 'short-vowel' ||
          p.category === 'long-vowel' ||
          p.category === 'r-controlled'
      );
    }
    if (scope === 'consonants') {
      return PHONEMES.filter(
        (p) => p.category === 'stretchy' || p.category === 'bouncy'
      );
    }
    if (scope === 'digraphs') {
      return PHONEMES.filter((p) => p.category === 'digraph');
    }
    return PHONEMES;
  }, [scope]);

  const [round, setRound] = useState<{ target: Phoneme; choices: Phoneme[] }>(() =>
    pickRound(PHONEMES)
  );
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [showMouthHint, setShowMouthHint] = useState(false);
  const [hasStartedAudio, setHasStartedAudio] = useState(false);

  const playTargetSound = useCallback(
    (phoneme: Phoneme) => {
      PhonicsAudioEngine.speakPhoneme(
        phoneme,
        config,
        customTtsMap[phoneme.id]
      );
    },
    [config, customTtsMap]
  );

  const startNextRound = useCallback(
    (nextPool: Phoneme[], autoSpeak = true) => {
      const next = pickRound(nextPool, round.target.id);
      setRound(next);
      setWrongIds([]);
      setShakingId(null);
      setSolved(false);
      setShowMouthHint(false);
      if (autoSpeak) {
        setHasStartedAudio(true);
        setTimeout(() => playTargetSound(next.target), 120);
      }
    },
    [playTargetSound, round.target.id]
  );

  useEffect(() => {
    // When scope changes, generate a fresh round from that pool
    const next = pickRound(pool);
    setRound(next);
    setWrongIds([]);
    setShakingId(null);
    setSolved(false);
    setShowMouthHint(false);
  }, [pool]);

  const handleReplay = () => {
    playWoodClick(config.uiSoundsMuted);
    setHasStartedAudio(true);
    playTargetSound(round.target);
  };

  const handleChoice = (choice: Phoneme) => {
    if (solved || wrongIds.includes(choice.id)) return;
    setHasStartedAudio(true);

    if (choice.id === round.target.id) {
      playChimeSuccess(config.uiSoundsMuted);
      setSolved(true);
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > bestStreak) {
        setBestStreak(nextStreak);
        try {
          localStorage.setItem('phonics_best_streak', String(nextStreak));
        } catch {
          // ignore storage quota
        }
      }
      setTimeout(() => {
        PhonicsAudioEngine.speakWord(round.target.exampleWord, config);
      }, 280);
    } else {
      playGentleTryAgain(config.uiSoundsMuted);
      setStreak(0);
      setWrongIds((prev) => [...prev, choice.id]);
      setShakingId(choice.id);
      setShowMouthHint(true);
      setTimeout(() => {
        setShakingId((prev) => (prev === choice.id ? null : prev));
      }, 380);
      // Replay target sound gently after a short beat so the child hears it again
      setTimeout(() => playTargetSound(round.target), 420);
    }
  };

  const scopeButtons: { id: QuizScope; label: string }[] = [
    { id: 'all', label: 'All 46 Sounds' },
    { id: 'vowels', label: 'Vowels Only' },
    { id: 'consonants', label: 'Consonants' },
    { id: 'digraphs', label: 'Digraphs & Extras' },
  ];

  const targetMeta = CATEGORY_META[round.target.category];

  return (
    <div className="space-y-6">
      {/* Top Game Bar: Scope Filters & Streak Score */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {scopeButtons.map((btn) => {
            const active = scope === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  playWoodClick(config.uiSoundsMuted);
                  setScope(btn.id);
                }}
                className={`rounded-xl border px-3.5 py-2 text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white shadow-[0_3px_0_rgba(15,23,42,0.2)]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-5 text-sm font-bold">
          <div className="flex items-center gap-1.5 text-amber-700">
            <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
            <span>Streak:</span>
            <span className="font-mono text-base font-extrabold tabular-nums text-slate-900">
              {streak}
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <div className="flex items-center gap-1.5 text-slate-600">
            <Award className="h-4 w-4 text-slate-500" />
            <span>Best:</span>
            <span className="font-mono text-base font-extrabold tabular-nums text-slate-900">
              {bestStreak}
            </span>
          </div>
        </div>
      </div>

      {/* Main Quiz Stage */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-10 shadow-[0_6px_0_rgba(15,23,42,0.05)]">
        <div className="mx-auto max-w-2xl text-center space-y-6">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Listen closely and tap the matching sound tile!
            </h2>
            <p className="text-sm font-semibold text-slate-500">
              {hasStartedAudio
                ? 'Tap Replay Sound anytime if you want to hear it again.'
                : 'Tap the big blue button to hear your first sound.'}
            </p>
          </div>

          {/* Big Replay Sound CTA */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleReplay}
              className="phonics-tile inline-flex items-center gap-3 rounded-2xl bg-blue-500 px-7 py-4 font-display text-xl font-bold text-white shadow-[0_6px_0_#1D4ED8] hover:bg-blue-600 whitespace-nowrap"
            >
              <Volume2 className="h-6 w-6" />
              {hasStartedAudio ? 'Replay Sound' : 'Play Sound'}
            </button>

            <button
              type="button"
              onClick={() => {
                playWoodClick(config.uiSoundsMuted);
                setShowMouthHint((h) => !h);
              }}
              className="phonics-tile inline-flex items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-4 text-sm font-bold text-slate-700 shadow-[0_4px_0_rgba(15,23,42,0.06)] hover:bg-slate-50 whitespace-nowrap"
            >
              <HelpCircle className="h-4 w-4 text-amber-500" />
              {showMouthHint ? 'Hide Mouth Tip' : 'Mouth Tip'}
            </button>
          </div>

          {/* Mouth Tip Hint Callout */}
          {(showMouthHint || wrongIds.length > 0) && !solved && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm font-semibold text-amber-950">
              <span className="font-extrabold">Mouth Tip: </span>
              {round.target.mouthTip}
            </div>
          )}

          {/* 4 Colorful Grapheme Choice Tiles */}
          <div className="grid grid-cols-2 gap-4 pt-2">
            {round.choices.map((choice) => {
              const meta = CATEGORY_META[choice.category];
              const isWrong = wrongIds.includes(choice.id);
              const isShaking = shakingId === choice.id;
              const isCorrectSolved = solved && choice.id === round.target.id;

              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={isWrong || solved}
                  onClick={() => handleChoice(choice)}
                  style={{
                    backgroundColor: isCorrectSolved
                      ? '#ECFDF5'
                      : isWrong
                        ? '#F8FAFC'
                        : meta.softBg,
                    borderColor: isCorrectSolved
                      ? '#10B981'
                      : isWrong
                        ? '#E2E8F0'
                        : meta.color,
                    boxShadow: isWrong
                      ? 'none'
                      : isCorrectSolved
                        ? '0 6px 0 #10B981'
                        : `0 6px 0 ${meta.color}`,
                  }}
                  className={`phonics-tile flex min-h-[140px] flex-col items-center justify-center rounded-2xl border-2 p-5 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 ${
                    isShaking ? 'animate-gentle-shake' : ''
                  } ${isWrong ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <span
                    className="font-display text-4xl sm:text-5xl font-bold leading-none"
                    style={{
                      color: isWrong
                        ? '#94A3B8'
                        : isCorrectSolved
                          ? '#047857'
                          : meta.text,
                    }}
                  >
                    {choice.tileText}
                  </span>
                  {choice.badgeText && (
                    <span className="mt-1.5 text-xs font-bold text-slate-500">
                      ({choice.badgeText})
                    </span>
                  )}
                  <span className="mt-2 text-xs font-extrabold text-slate-500">
                    {meta.articulationBadge}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Solved Celebration & Next Round Button */}
          {solved && (
            <div className="animate-tile-pop flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5 text-left">
              <div className="flex items-center gap-4">
                <span className="text-5xl" aria-hidden="true">
                  {round.target.emoji}
                </span>
                <div>
                  <div className="text-xs font-extrabold text-emerald-700">
                    Great ear! You found /{round.target.ipa}/
                  </div>
                  <div className="font-display text-2xl font-bold text-slate-900">
                    {round.target.grapheme} as in &ldquo;{round.target.exampleWord}&rdquo;
                  </div>
                  <div className="text-xs font-semibold text-slate-600">
                    {targetMeta.articulationBadge} · {round.target.mouthTip}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playWoodClick(config.uiSoundsMuted);
                  startNextRound(pool, true);
                }}
                className="phonics-tile inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 font-display text-base font-bold text-white shadow-[0_4px_0_#065F46] hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                Next Sound
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {!solved && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => {
                  playWoodClick(config.uiSoundsMuted);
                  startNextRound(pool, true);
                }}
                className="inline-flex items-center gap-1.5 min-h-11 px-3 text-xs font-bold text-slate-600 hover:text-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Skip to another sound
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
