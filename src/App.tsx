/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  AudioEngineConfig,
  DEFAULT_AUDIO_CONFIG,
  PhonicsAudioEngine,
  SG_SOURCES,
  SgSource,
  hasActiveProKey,
  stopAllSpeech,
} from './audio/PhonicsAudioEngine';
import { playWoodClick } from './audio/uiSounds';
import { SoundboardExplorer } from './components/SoundboardExplorer';
import { WordBlender } from './components/WordBlender';
import { ListenAndFindGame } from './components/ListenAndFindGame';
import { TeacherAudioLab } from './components/TeacherAudioLab';
import { AudioSettingsDrawer } from './components/AudioSettingsDrawer';
import { VoiceCheck } from './components/VoiceCheck';
import { SentenceCheck } from './components/SentenceCheck';

type AppTab = 'soundboard' | 'blender' | 'quiz' | 'lab' | 'voices' | 'sentences';

const CONFIG_STORAGE_KEY = 'phonics_studio_audio_config_v2';
const CUSTOM_TTS_STORAGE_KEY = 'phonics_studio_custom_tts_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('soundboard');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [cacheVersion, setCacheVersion] = useState(0);

  const [audioConfig, setAudioConfig] = useState<AudioEngineConfig>(() => {
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_AUDIO_CONFIG, ...JSON.parse(raw) };
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_AUDIO_CONFIG;
  });

  const [customTtsMap, setCustomTtsMap] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_TTS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore invalid storage
    }
    return {};
  });

  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);

  useEffect(() => {
    const unsubscribe = PhonicsAudioEngine.subscribeVoices((loaded) => {
      setVoices(loaded);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(audioConfig));
    } catch {
      // ignore quota
    }
  }, [audioConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_TTS_STORAGE_KEY, JSON.stringify(customTtsMap));
    } catch {
      // ignore quota
    }
  }, [customTtsMap]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4800);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleTabChange = (tab: AppTab) => {
    stopAllSpeech();
    playWoodClick(audioConfig.uiSoundsMuted);
    setActiveTab(tab);
  };

  const handleUpdateCustomTts = (phonemeId: string, value: string) => {
    setCustomTtsMap((prev) => ({
      ...prev,
      [phonemeId]: value,
    }));
  };

  const handleStatusMessage = (msg: string, isError = false) => {
    setToast({ msg, isError });
  };

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'soundboard', label: 'Soundboard' },
    { id: 'blender', label: 'Word Blender' },
    { id: 'quiz', label: 'Listen & Find' },
    { id: 'lab', label: 'Teacher Audio Lab' },
    { id: 'voices', label: 'Voice Check' },
    { id: 'sentences', label: 'Sentences' },
  ];

  const proActive = audioConfig.provider !== 'browser' && hasActiveProKey(audioConfig);

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-[#FAF8F4]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleTabChange('soundboard')}
            className="font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
          >
            Phonics Studio
          </button>

          {/* Zone 2: Desktop Navigation */}
          <nav
            className="hidden xl:flex items-center gap-6"
            aria-label="Learning modes"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  className={`relative inline-flex items-center min-h-11 py-1.5 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700">
              <span className="hidden sm:inline">Sounds</span>
              <select
                aria-label="Sounds from"
                value={audioConfig.provider === 'soundgarden' ? audioConfig.sgSource || 'ours' : 'ours'}
                onChange={(e) =>
                  setAudioConfig({ ...audioConfig, provider: 'soundgarden', sgSource: e.target.value as SgSource })
                }
                className="max-w-[8.5rem] sm:max-w-none rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs sm:text-sm font-bold text-slate-800 min-h-11"
              >
                {SG_SOURCES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                playWoodClick(audioConfig.uiSoundsMuted);
                setSettingsOpen(true);
              }}
              className="phonics-tile inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 sm:px-4 py-2 min-h-11 min-w-11 justify-center text-xs sm:text-sm font-bold text-slate-800 shadow-[0_3px_0_rgba(15,23,42,0.08)] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4 text-amber-600" />
              <span className="sr-only sm:not-sr-only">{proActive ? 'Audio Settings (Pro)' : 'Audio Settings'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Mode Switcher Row */}
        <div className="flex xl:hidden flex-wrap items-center gap-1.5 border-t border-slate-200/70 px-4 py-2">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`rounded-lg px-3 py-2 min-h-11 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'soundboard' && (
          <SoundboardExplorer
            config={audioConfig}
            customTtsMap={customTtsMap}
            onUpdateCustomTts={handleUpdateCustomTts}
            onOpenSettings={() => setSettingsOpen(true)}
            onStatusMessage={handleStatusMessage}
          />
        )}

        {activeTab === 'blender' && (
          <WordBlender
            config={audioConfig}
            customTtsMap={customTtsMap}
          />
        )}

        {activeTab === 'quiz' && (
          <ListenAndFindGame
            config={audioConfig}
            customTtsMap={customTtsMap}
          />
        )}

        {activeTab === 'lab' && (
          <TeacherAudioLab
            config={audioConfig}
            customTtsMap={customTtsMap}
            onUpdateCustomTts={handleUpdateCustomTts}
            onOpenSettings={() => setSettingsOpen(true)}
            onStatusMessage={handleStatusMessage}
            cacheVersion={cacheVersion}
          />
        )}
        {activeTab === 'sentences' && <SentenceCheck />}
        {activeTab === 'voices' && (
          <VoiceCheck
            config={audioConfig}
            onChangeAccent={(a) => setAudioConfig({ ...audioConfig, provider: 'soundgarden', sgAccent: a })}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-40 flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-bold shadow-lg ${
            toast.isError
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          <span className="flex-1">{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded-lg p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Collapsible Teacher / Audio Export Settings Drawer */}
      <AudioSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={audioConfig}
        onChange={setAudioConfig}
        voices={voices}
        onCacheCleared={() => {
          setCacheVersion((v) => v + 1);
          handleStatusMessage('Cleared locally cached MP3 files.');
        }}
      />
    </div>
  );
}
