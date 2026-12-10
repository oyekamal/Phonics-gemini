import {
  Phoneme,
  buildFullSsmlDocument,
  buildSsmlTag,
} from '../data/phonemes';

export type AudioProvider = 'soundgarden' | 'browser' | 'elevenlabs' | 'azure' | 'google';
export type SgAccent = 'uk' | 'us';

export interface AudioEngineConfig {
  provider: AudioProvider;
  sgAccent: SgAccent;
  sgSource?: SgSource;
  browserVoiceURI: string;
  speechRate: number;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  azureApiKey: string;
  azureRegion: string;
  azureVoiceName: string;
  googleApiKey: string;
  googleVoiceName: string;
  uiSoundsMuted: boolean;
}

export const DEFAULT_AUDIO_CONFIG: AudioEngineConfig = {
  provider: 'soundgarden',
  sgAccent: 'uk',
  sgSource: 'ours',
  browserVoiceURI: '',
  speechRate: 0.9,
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM', // Rachel (natural US English)
  azureApiKey: '',
  azureRegion: 'eastus',
  azureVoiceName: 'en-US-AnaNeural', // Child-friendly US English neural voice
  googleApiKey: '',
  googleVoiceName: 'en-US-Neural2-F',
  uiSoundsMuted: false,
};

// Sound Garden recorded voices: public/voices/<accent>/<phonemeId>/<take>.mp3
export const SG_PICKS_KEY = 'sg_voice_picks_v2';

export function getSgPick(accent: SgAccent, phonemeId: string): number {
  try {
    const picks = JSON.parse(localStorage.getItem(SG_PICKS_KEY) || '{}');
    return picks?.[accent]?.[phonemeId] ?? 1;
  } catch {
    return 1;
  }
}

export function setSgPick(accent: SgAccent, phonemeId: string, take: number): void {
  try {
    const picks = JSON.parse(localStorage.getItem(SG_PICKS_KEY) || '{}');
    picks[accent] = { ...(picks[accent] || {}), [phonemeId]: take };
    localStorage.setItem(SG_PICKS_KEY, JSON.stringify(picks));
  } catch {
    // storage unavailable: pick lasts for this visit only
  }
}

export function sgClipUrl(accent: SgAccent, phonemeId: string, take: number): string {
  return `${import.meta.env.BASE_URL}voices/${accent}/${phonemeId}/${take}.mp3`;
}

// Comparison sources. Their clips are never shipped with the site: ReadingCraft clips come from this
// browser (loaded in Voice Check) or rc/<name>.mp3 beside a local copy; human/jugnu from rc/<source>-<id>.mp3.
export type SgSource = 'ours' | 'readingcraft' | 'human' | 'jugnu';
export const SG_SOURCES: [SgSource, string][] = [
  ['ours', 'Our voices'],
  ['readingcraft', 'ReadingCraft'],
  ['human', 'Human teacher'],
  ['jugnu', 'Jugnu now'],
];
export const REF_PREFIX = 'ref:';
export const REF_FILE: Record<string, string> = {
  'short-a': 'a-short', 'short-e': 'e-short', 'short-i': 'i-short', 'short-o': 'o-short', 'short-u': 'u-short',
  schwa: 'schwa', 'long-a': 'a-long', 'long-e': 'e-long', 'long-i': 'i-long', 'long-o': 'o-long',
  'long-oo': 'oo-long', 'short-oo': 'oo-short', 'ow-ou': 'ow', 'oi-oy': 'oi', 'r-ar': 'ar', 'r-or': 'or',
  'r-er': 'er', 'r-ear': 'ear', 'r-air': 'air', 'cons-f': 'f', 'cons-h': 'h', 'cons-l': 'l', 'cons-m': 'm',
  'cons-n': 'n', 'cons-r': 'r', 'cons-s': 's', 'cons-v': 'v', 'cons-w': 'w', 'cons-y': 'y', 'cons-z': 'z',
  'stop-b': 'b', 'stop-ck': 'k', 'stop-d': 'd', 'stop-g': 'g', 'stop-j': 'j', 'stop-p': 'p', 'stop-t': 't',
  'digraph-ch': 'ch', 'digraph-sh': 'sh', 'digraph-th-quiet': 'th', 'digraph-th-voiced': 'th_v',
  'digraph-ng': 'ng', 'digraph-zh': 'zh', 'extra-qu': 'qu', 'extra-x': 'x',
};

const localClipCache = new Map<string, Blob>();
// rc/index.json lists the shipped human-* and jugnu-* clips, so a missing one is not requested (no 404s).
let rcIndex: Promise<Set<string> | null> | null = null;
function shippedClips(): Promise<Set<string> | null> {
  rcIndex ??= fetch(`${import.meta.env.BASE_URL}rc/index.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((list) => (Array.isArray(list) ? new Set<string>(list) : null))
    .catch(() => null);
  return rcIndex;
}
// A comparison clip: loaded into this browser (Voice Check "Load comparison clips"), or rc/<name>.mp3 beside a
// local copy. A dev server or Pages may answer a missing file with index.html, so check the type.
export async function fetchLocalClip(name: string): Promise<Blob | null> {
  const hit = localClipCache.get(name);
  if (hit) return hit;
  let blob = await getCachedBlobFromIDB(REF_PREFIX + name);
  // Reference-course clips are never hosted, so only probe for them beside a local copy (no 404s on the live site).
  const isShipped = /^(human|jugnu)-/.test(name);
  const isLocalHost = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname);
  const known = isShipped ? await shippedClips() : null;
  if (!blob && ((isShipped && (!known || known.has(name) || isLocalHost)) || (!isShipped && isLocalHost))) {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}rc/${name}.mp3`);
      if (r.ok && (r.headers.get('content-type') || '').includes('audio')) blob = await r.blob();
    } catch {
      blob = null;
    }
  }
  if (blob) localClipCache.set(name, blob); // ponytail: misses are not cached, so clips loaded later are found
  return blob;
}

export async function referenceClip(source: SgSource, phonemeId: string): Promise<Blob | null> {
  if (source === 'ours') return null;
  if (source === 'readingcraft') {
    const n = REF_FILE[phonemeId];
    return n ? fetchLocalClip(n) : null;
  }
  return fetchLocalClip(`${source}-${phonemeId}`);
}

const DB_NAME = 'PhonicsStudioAudioDB';
const DB_VERSION = 1;
const STORE_NAME = 'mp3_cache';

const PREFERRED_VOICE_PATTERNS = [
  /google us english/i,
  /samantha/i,
  /\bava\b/i,
  /allison/i,
  /microsoft aria/i,
  /microsoft jenny/i,
  /microsoft zira/i,
  /karen/i,
  /en[-_]us/i,
];

function openAudioDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedBlobFromIDB(key: string): Promise<Blob | null> {
  const db = await openAudioDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putCachedBlobInIDB(key: string, blob: Blob): Promise<void> {
  const db = await openAudioDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllCachedAudioBlobs(): Promise<void> {
  memoryBlobCache.clear();
  const db = await openAudioDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getAllCachedKeys(): Promise<string[]> {
  const db = await openAudioDB();
  if (!db) return Array.from(memoryBlobCache.keys());
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result as string[]) || []);
      req.onerror = () => resolve(Array.from(memoryBlobCache.keys()));
    } catch {
      resolve(Array.from(memoryBlobCache.keys()));
    }
  });
}

const memoryBlobCache = new Map<string, Blob>();
let currentAudioElement: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;

function stopActiveAudioElement(): void {
  if (currentAudioElement) {
    currentAudioElement.pause();
    currentAudioElement.currentTime = 0;
    currentAudioElement = null;
  }
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
}

export function stopAllSpeech(): void {
  stopActiveAudioElement();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function getCacheKeyForPhoneme(
  phoneme: Phoneme,
  config: AudioEngineConfig,
  customTts?: string
): string {
  const ssml = buildSsmlTag(phoneme, customTts);
  if (config.provider === 'elevenlabs') {
    return `elevenlabs:${config.elevenLabsVoiceId}:${phoneme.id}:${ssml}`;
  }
  if (config.provider === 'azure') {
    return `azure:${config.azureRegion}:${config.azureVoiceName}:${phoneme.id}:${ssml}`;
  }
  if (config.provider === 'google') {
    return `google:${config.googleVoiceName}:${phoneme.id}:${ssml}`;
  }
  return `browser:${phoneme.id}:${ssml}`;
}

export function hasActiveProKey(config: AudioEngineConfig): boolean {
  if (config.provider === 'elevenlabs') return config.elevenLabsApiKey.trim().length > 0;
  if (config.provider === 'azure') {
    return config.azureApiKey.trim().length > 0 && config.azureRegion.trim().length > 0;
  }
  if (config.provider === 'google') return config.googleApiKey.trim().length > 0;
  return false;
}

class PhonicsAudioEngineImpl {
  private voices: SpeechSynthesisVoice[] = [];
  private listeners = new Set<(voices: SpeechSynthesisVoice[]) => void>();
  private initialized = false;

  init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;
    if ('speechSynthesis' in window) {
      const refresh = () => {
        const loaded = window.speechSynthesis.getVoices();
        if (loaded.length > 0) {
          this.voices = loaded;
          this.listeners.forEach((cb) => cb(loaded));
        }
      };
      refresh();
      window.speechSynthesis.onvoiceschanged = refresh;
      // Fallback poll in case browser populates voices asynchronously right after load
      setTimeout(refresh, 250);
      setTimeout(refresh, 1000);
    }
  }

  getVoices(): SpeechSynthesisVoice[] {
    this.init();
    if (this.voices.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.voices = window.speechSynthesis.getVoices();
    }
    return this.voices;
  }

  subscribeVoices(cb: (voices: SpeechSynthesisVoice[]) => void): () => void {
    this.init();
    this.listeners.add(cb);
    if (this.voices.length > 0) cb(this.voices);
    return () => {
      this.listeners.delete(cb);
    };
  }

  pickBestVoice(preferredURI?: string): SpeechSynthesisVoice | null {
    const voices = this.getVoices();
    if (voices.length === 0) return null;

    if (preferredURI) {
      const exact = voices.find((v) => v.voiceURI === preferredURI);
      if (exact) return exact;
    }

    for (const pattern of PREFERRED_VOICE_PATTERNS) {
      const match = voices.find((v) => pattern.test(v.name) || pattern.test(v.lang));
      if (match) return match;
    }

    const english = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    return english || voices[0];
  }

  speakWithBrowserTTS(
    text: string,
    options?: {
      voiceURI?: string;
      rate?: number;
      pitch?: number;
    }
  ): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      stopAllSpeech();

      const utterance = new SpeechSynthesisUtterance(text);
      const voice = this.pickBestVoice(options?.voiceURI);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || 'en-US';
      } else {
        utterance.lang = 'en-US';
      }
      utterance.rate = options?.rate ?? 0.9;
      utterance.pitch = options?.pitch ?? 1.05;
      utterance.volume = 1;

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      utterance.onend = done;
      utterance.onerror = done;

      // Safety timeout so sequences never hang if browser synthesis stalls
      const safety = setTimeout(done, 2500);
      utterance.onend = () => {
        clearTimeout(safety);
        done();
      };
      utterance.onerror = () => {
        clearTimeout(safety);
        done();
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  async synthesizeProMp3(
    phoneme: Phoneme,
    config: AudioEngineConfig,
    customTts?: string
  ): Promise<Blob> {
    const cacheKey = getCacheKeyForPhoneme(phoneme, config, customTts);
    const memHit = memoryBlobCache.get(cacheKey);
    if (memHit) return memHit;

    const idbHit = await getCachedBlobFromIDB(cacheKey);
    if (idbHit) {
      memoryBlobCache.set(cacheKey, idbHit);
      return idbHit;
    }

    let blob: Blob;

    if (config.provider === 'elevenlabs') {
      if (!config.elevenLabsApiKey.trim()) {
        throw new Error('Please add your ElevenLabs API key in Audio Settings.');
      }
      const voiceId = config.elevenLabsVoiceId.trim() || '21m00Tcm4TlvDq8ikWAM';
      const ssmlText = buildSsmlTag(phoneme, customTts);
      const resp = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': config.elevenLabsApiKey.trim(),
          },
          body: JSON.stringify({
            text: ssmlText,
            model_id: 'eleven_flash_v2',
            voice_settings: {
              stability: 0.65,
              similarity_boost: 0.75,
            },
          }),
        }
      );
      if (!resp.ok) {
        const msg = await resp.text().catch(() => resp.statusText);
        throw new Error(`ElevenLabs error (${resp.status}): ${msg.slice(0, 140)}`);
      }
      blob = await resp.blob();
    } else if (config.provider === 'azure') {
      if (!config.azureApiKey.trim() || !config.azureRegion.trim()) {
        throw new Error('Please enter both your Azure Speech API key and region.');
      }
      const ssmlDoc = buildFullSsmlDocument(phoneme, {
        customFallback: customTts,
        azureVoice: config.azureVoiceName.trim() || 'en-US-AnaNeural',
      });
      const resp = await fetch(
        `https://${encodeURIComponent(config.azureRegion.trim())}.tts.speech.microsoft.com/cognitiveservices/v1`,
        {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': config.azureApiKey.trim(),
            'Content-Type': 'application/ssml+xml',
            'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          },
          body: ssmlDoc,
        }
      );
      if (!resp.ok) {
        const msg = await resp.text().catch(() => resp.statusText);
        throw new Error(`Azure Speech error (${resp.status}): ${msg.slice(0, 140)}`);
      }
      blob = await resp.blob();
    } else if (config.provider === 'google') {
      if (!config.googleApiKey.trim()) {
        throw new Error('Please add your Google Cloud TTS API key in Audio Settings.');
      }
      const ssmlDoc = buildFullSsmlDocument(phoneme, { customFallback: customTts });
      const voiceName = config.googleVoiceName.trim() || 'en-US-Neural2-F';
      const resp = await fetch(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(
          config.googleApiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: { ssml: ssmlDoc },
            voice: {
              languageCode: 'en-US',
              name: voiceName,
            },
            audioConfig: {
              audioEncoding: 'MP3',
              speakingRate: config.speechRate,
            },
          }),
        }
      );
      if (!resp.ok) {
        const msg = await resp.text().catch(() => resp.statusText);
        throw new Error(`Google Cloud TTS error (${resp.status}): ${msg.slice(0, 140)}`);
      }
      const data = (await resp.json()) as { audioContent?: string };
      if (!data.audioContent) {
        throw new Error('Google Cloud TTS returned empty audio content.');
      }
      const binary = atob(data.audioContent);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: 'audio/mpeg' });
    } else {
      throw new Error('Select ElevenLabs, Azure Speech, or Google Cloud TTS to synthesize MP3 audio.');
    }

    memoryBlobCache.set(cacheKey, blob);
    await putCachedBlobInIDB(cacheKey, blob);
    return blob;
  }

  playBlob(blob: Blob): Promise<void> {
    return new Promise((resolve) => {
      stopAllSpeech();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentObjectUrl = url;
      currentAudioElement = audio;

      const finish = () => {
        if (currentObjectUrl === url) {
          URL.revokeObjectURL(url);
          currentObjectUrl = null;
        }
        if (currentAudioElement === audio) {
          currentAudioElement = null;
        }
        resolve();
      };

      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
  }

  playUrl(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      stopAllSpeech();
      const audio = new Audio(url);
      currentAudioElement = audio;
      const finish = (ok: boolean) => () => {
        if (currentAudioElement === audio) currentAudioElement = null;
        resolve(ok);
      };
      audio.onended = finish(true);
      audio.onerror = finish(false);
      audio.play().catch(finish(false));
    });
  }

  async speakPhoneme(
    phoneme: Phoneme,
    config: AudioEngineConfig,
    customTts?: string
  ): Promise<{ usedPro: boolean; error?: string }> {
    const respelling = (customTts ?? phoneme.ttsRespelling).trim() || phoneme.ttsRespelling;

    if (config.provider === 'soundgarden') {
      const ref = await referenceClip(config.sgSource || 'ours', phoneme.id);
      if (ref) {
        await this.playBlob(ref);
        return { usedPro: true };
      }
      // ponytail: source has no clip for this sound (e.g. Jugnu has no k, v, z): our own take plays instead
      const accent = config.sgAccent || 'uk';
      const ok = await this.playUrl(sgClipUrl(accent, phoneme.id, getSgPick(accent, phoneme.id)));
      if (ok) return { usedPro: true };
      // ponytail: no recorded clip for this sound yet, fall back to the browser voice
    }

    if (config.provider !== 'browser' && hasActiveProKey(config)) {
      try {
        const blob = await this.synthesizeProMp3(phoneme, config, customTts);
        await this.playBlob(blob);
        return { usedPro: true };
      } catch (err) {
        // Fallback gracefully to browser TTS if Pro API errors, while surfacing the error message
        await this.speakWithBrowserTTS(respelling, {
          voiceURI: config.browserVoiceURI,
          rate: config.speechRate,
          pitch: 1.06,
        });
        return {
          usedPro: false,
          error: err instanceof Error ? err.message : 'Pro audio failed; played browser voice.',
        };
      }
    }

    await this.speakWithBrowserTTS(respelling, {
      voiceURI: config.browserVoiceURI,
      rate: config.speechRate,
      pitch: 1.06,
    });
    return { usedPro: false };
  }

  async speakWord(word: string, config: AudioEngineConfig): Promise<void> {
    if (config.provider === 'soundgarden') {
      if (config.sgSource === 'human') {
        const w = await fetchLocalClip(`human-word-${word.toLowerCase()}`);
        if (w) return this.playBlob(w);
      }
      const url = `${import.meta.env.BASE_URL}voices/words/${config.sgAccent || 'uk'}/${encodeURIComponent(word.toLowerCase())}.mp3`;
      if (await this.playUrl(url)) return;
      // ponytail: word not recorded yet, fall back to the browser voice
    }
    await this.speakWithBrowserTTS(word, {
      voiceURI: config.browserVoiceURI,
      rate: Math.max(0.8, Math.min(1.05, config.speechRate)),
      pitch: 1.04,
    });
  }
}

export const PhonicsAudioEngine = new PhonicsAudioEngineImpl();
