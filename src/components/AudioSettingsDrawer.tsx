import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AudioEngineConfig,
  AudioProvider,
  PhonicsAudioEngine,
  SG_SOURCES,
  SgSource,
  clearAllCachedAudioBlobs,
  referenceClip,
  getAllCachedKeys,
  hasActiveProKey,
} from '../audio/PhonicsAudioEngine';
import { PHONEMES } from '../data/phonemes';

interface AudioSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  config: AudioEngineConfig;
  onChange: (next: AudioEngineConfig) => void;
  voices: SpeechSynthesisVoice[];
  onCacheCleared: () => void;
}

export const AudioSettingsDrawer: React.FC<AudioSettingsDrawerProps> = ({
  open,
  onClose,
  config,
  onChange,
  voices,
  onCacheCleared,
}) => {
  const [showKey, setShowKey] = useState(false);
  const [cacheCount, setCacheCount] = useState(0);
  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [testMsg, setTestMsg] = useState('');
  // Only offer comparison sources whose clips are on this computer (never on the public site).
  const [sources, setSources] = useState<[SgSource, string][]>([SG_SOURCES[0]]);
  useEffect(() => {
    if (!open) return;
    Promise.all(SG_SOURCES.map(async (s) => (s[0] === 'ours' || (await referenceClip(s[0], 'cons-m')) ? s : null))).then(
      (found) => setSources(found.filter(Boolean) as [SgSource, string][])
    );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    getAllCachedKeys().then((keys) => setCacheCount(keys.length));
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const updateField = <K extends keyof AudioEngineConfig>(
    key: K,
    value: AudioEngineConfig[K]
  ) => {
    onChange({ ...config, [key]: value });
  };

  const handleTestEngine = async () => {
    setTestState('testing');
    setTestMsg('');
    const samplePhoneme = PHONEMES[0]; // 'a' (/æ/)
    const res = await PhonicsAudioEngine.speakPhoneme(samplePhoneme, config);
    if (res.error) {
      setTestState('error');
      setTestMsg(res.error);
    } else {
      setTestState('ok');
      setTestMsg(
        res.usedPro
          ? 'Synthesized and cached studio MP3 via Pro SSML IPA!'
          : 'Played using browser speech synthesis.'
      );
      getAllCachedKeys().then((keys) => setCacheCount(keys.length));
    }
  };

  const handleClearCache = async () => {
    await clearAllCachedAudioBlobs();
    setCacheCount(0);
    onCacheCleared();
  };

  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const otherVoices = voices.filter((v) => !v.lang.toLowerCase().startsWith('en'));

  const providerTabs: { id: AudioProvider; label: string; sub: string }[] = [
    { id: 'soundgarden', label: 'Sound Garden Voices', sub: 'Recorded clips (default)' },
    { id: 'browser', label: 'Browser Voice', sub: 'Zero-config fallback' },
    { id: 'elevenlabs', label: 'ElevenLabs', sub: 'eleven_flash_v2' },
    { id: 'azure', label: 'Azure Speech', sub: 'W3C SSML IPA' },
    { id: 'google', label: 'Google Cloud', sub: 'Neural2 SSML' },
  ];

  const isProMode = config.provider !== 'browser' && config.provider !== 'soundgarden';
  const proReady = hasActiveProKey(config);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Teacher and Audio Export Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Teacher &amp; Audio Export Settings
            </h2>
            <p className="text-xs text-slate-600">
              Zero-config browser phonics works immediately; add a key for MP3 export.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Provider Selection */}
          <section>
            <label className="block text-sm font-bold text-slate-800 mb-2">
              Audio Synthesis Mode
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {providerTabs.map((tab) => {
                const active = config.provider === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      updateField('provider', tab.id);
                      setTestState('idle');
                      setTestMsg('');
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-400/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-sm font-bold text-slate-900">{tab.label}</span>
                    <span className="text-xs text-slate-600">{tab.sub}</span>
                  </button>
                );
              })}
            </div>
            {config.provider === 'soundgarden' && (
              <div className="mt-3 flex gap-2" role="group" aria-label="Sound Garden accent">
                {(['uk', 'us'] as const).map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => updateField('sgAccent', acc)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-sm font-bold ${
                      config.sgAccent === acc
                        ? 'border-amber-500 bg-amber-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {acc === 'uk' ? 'British woman' : 'American woman'}
                  </button>
                ))}
              </div>
            )}
            {config.provider === 'soundgarden' && sources.length < 2 && (
              <p className="mt-3 text-xs text-slate-600">
                To compare with ReadingCraft, human teacher or Jugnu sounds, load those clips once in Voice Check
                (they stay on your computer). Then pick them here.
              </p>
            )}
            {config.provider === 'soundgarden' && sources.length > 1 && (
              <div className="mt-3">
                <span className="text-xs font-bold text-slate-600">Sounds from (to compare in every tab)</span>
                <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="Sound source">
                  {sources.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateField('sgSource', id)}
                      className={`rounded-xl border px-3 py-2 text-sm font-bold min-h-11 ${
                        (config.sgSource || 'ours') === id
                          ? 'border-amber-500 bg-amber-50/70 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  If a source has no clip for a sound, our own voice plays it.
                </p>
              </div>
            )}
          </section>

          {/* Browser Voice & Rate Controls */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800">
                Browser Speech &amp; Sound Effects
              </span>
              <button
                type="button"
                onClick={() => updateField('uiSoundsMuted', !config.uiSoundsMuted)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                {config.uiSoundsMuted ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-600" />
                    UI Clicks Muted
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                    UI Clicks On
                  </>
                )}
              </button>
            </div>

            <div>
              <label
                htmlFor="browser-voice-select"
                className="block text-xs font-bold text-slate-600 mb-1.5"
              >
                Preferred Browser Voice ({voices.length} detected)
              </label>
              <select
                id="browser-voice-select"
                value={config.browserVoiceURI}
                onChange={(e) => updateField('browserVoiceURI', e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Auto-select best US English voice</option>
                {englishVoices.length > 0 && (
                  <optgroup label="English Voices">
                    {englishVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherVoices.length > 0 && (
                  <optgroup label="Other Voices">
                    {otherVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="speech-rate" className="text-xs font-bold text-slate-600">
                  Speaking Rate
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-700">
                  {config.speechRate.toFixed(2)}x
                </span>
              </div>
              <input
                id="speech-rate"
                type="range"
                min="0.65"
                max="1.20"
                step="0.05"
                value={config.speechRate}
                onChange={(e) => updateField('speechRate', parseFloat(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </section>

          {/* Pro Neural SSML API Key Settings */}
          {isProMode && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {config.provider === 'elevenlabs' && 'ElevenLabs SSML Configuration'}
                    {config.provider === 'azure' && 'Microsoft Azure Speech Configuration'}
                    {config.provider === 'google' && 'Google Cloud TTS Configuration'}
                  </h3>
                </div>
                <span
                  className={`text-xs font-bold ${
                    proReady ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {proReady ? 'Key configured' : 'Key required'}
                </span>
              </div>

              {config.provider === 'elevenlabs' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      ElevenLabs API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={config.elevenLabsApiKey}
                        onChange={(e) => updateField('elevenLabsApiKey', e.target.value)}
                        placeholder="sk_..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-10 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-700"
                        aria-label={showKey ? 'Hide key' : 'Show key'}
                      >
                        {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Voice ID (uses model <code className="font-mono">eleven_flash_v2</code>)
                    </label>
                    <input
                      type="text"
                      value={config.elevenLabsVoiceId}
                      onChange={(e) => updateField('elevenLabsVoiceId', e.target.value)}
                      placeholder="21m00Tcm4TlvDq8ikWAM"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {config.provider === 'azure' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Azure Speech Subscription Key
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={config.azureApiKey}
                        onChange={(e) => updateField('azureApiKey', e.target.value)}
                        placeholder="Enter Ocp-Apim-Subscription-Key"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-10 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-700"
                        aria-label={showKey ? 'Hide key' : 'Show key'}
                      >
                        {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Azure Region
                      </label>
                      <input
                        type="text"
                        value={config.azureRegion}
                        onChange={(e) => updateField('azureRegion', e.target.value)}
                        placeholder="eastus"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Neural Voice
                      </label>
                      <input
                        type="text"
                        value={config.azureVoiceName}
                        onChange={(e) => updateField('azureVoiceName', e.target.value)}
                        placeholder="en-US-AnaNeural"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {config.provider === 'google' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Google Cloud TTS API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={config.googleApiKey}
                        onChange={(e) => updateField('googleApiKey', e.target.value)}
                        placeholder="AIza..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-10 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-700"
                        aria-label={showKey ? 'Hide key' : 'Show key'}
                      >
                        {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Google Cloud Voice Name
                    </label>
                    <input
                      type="text"
                      value={config.googleVoiceName}
                      onChange={(e) => updateField('googleVoiceName', e.target.value)}
                      placeholder="en-US-Neural2-F"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-slate-900 p-3 text-xs font-mono text-slate-200 overflow-x-auto">
                <div className="text-slate-600 mb-1">Stop consonant SSML output example:</div>
                <code>
                  &lt;break time=&quot;120ms&quot;/&gt;&lt;phoneme alphabet=&quot;ipa&quot;
                  ph=&quot;b&quot;&gt;buh.&lt;/phoneme&gt;&lt;break time=&quot;120ms&quot;/&gt;
                </code>
              </div>

              <p className="text-xs text-slate-600">
                Keys stay only in this browser session and are sent directly to your chosen TTS
                provider to generate and cache MP3 files locally.
              </p>
            </section>
          )}

          {/* Cache & Test Bar */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Database className="h-4 w-4 text-slate-600" />
                <span className="tabular-nums">{cacheCount} MP3 files cached locally</span>
              </div>
              <button
                type="button"
                onClick={handleClearCache}
                disabled={cacheCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:text-red-600 hover:border-red-200 disabled:opacity-40 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Cache
              </button>
            </div>

            <button
              type="button"
              onClick={handleTestEngine}
              disabled={testState === 'testing'}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {testState === 'testing' ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              Test Active Voice (/æ/ &ldquo;a&rdquo;)
            </button>

            {testMsg && (
              <div
                className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
                  testState === 'error'
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                {testState === 'ok' && <Check className="h-4 w-4 shrink-0 mt-0.5" />}
                <span>{testMsg}</span>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
