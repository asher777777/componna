/**
 * Browser-native Text-to-Speech service for KosWorkers office guides.
 * Supports male/female Hebrew voices with pitch/rate fallback when only one OS voice exists.
 */

export interface SpeakGuideOptions {
  text: string;
  gender: 'male' | 'female';
  voicePitch?: number;
  voiceRate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

const FEMALE_HEBREW_HINTS = [
  'hila',
  'carmit',
  'aviva',
  'liora',
  'google',
  'female',
  'woman',
  'הילה',
  'כרמית',
  'אביבה',
];
const MALE_HEBREW_HINTS = [
  'asaf',
  'avri',
  'danny',
  'avi',
  'david',
  'male',
  'man',
  'אסף',
  'אברי',
  'דני',
  'דוד',
];

function pickHebrewVoice(gender: 'male' | 'female'): {
  voice: SpeechSynthesisVoice | null;
  isOppositeGenderFallback: boolean;
} {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { voice: null, isOppositeGenderFallback: false };
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return { voice: null, isOppositeGenderFallback: false };

  const hebrewVoices = voices.filter((v) => {
    const lang = v.lang.toLowerCase();
    return lang.startsWith('he') || lang.startsWith('iw');
  });
  if (!hebrewVoices.length) return { voice: null, isOppositeGenderFallback: false };

  const targetHints = gender === 'female' ? FEMALE_HEBREW_HINTS : MALE_HEBREW_HINTS;
  const oppositeHints = gender === 'female' ? MALE_HEBREW_HINTS : FEMALE_HEBREW_HINTS;

  const matched = hebrewVoices.find((v) => {
    const name = v.name.toLowerCase();
    return targetHints.some((hint) => name.includes(hint));
  });
  if (matched) return { voice: matched, isOppositeGenderFallback: false };

  const neutralVoice = hebrewVoices.find((v) => {
    const name = v.name.toLowerCase();
    return !oppositeHints.some((hint) => name.includes(hint));
  });
  if (neutralVoice) return { voice: neutralVoice, isOppositeGenderFallback: false };

  return { voice: hebrewVoices[0], isOppositeGenderFallback: true };
}

export function isBrowserTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function stopWorkerGuide(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {}
}

export function speakWorkerGuide({
  text,
  gender,
  voicePitch,
  voiceRate,
  onStart,
  onEnd,
  onError,
}: SpeakGuideOptions): boolean {
  const cleanText = text.trim();
  if (!cleanText || !isBrowserTtsSupported()) {
    onError?.();
    return false;
  }

  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'he-IL';

    const { voice, isOppositeGenderFallback } = pickHebrewVoice(gender);
    if (voice) {
      utterance.voice = voice;
    }

    // Distinct pitch differentiation, boosted if OS only provides an opposite-gender voice (e.g. Microsoft Asaf on Windows)
    utterance.pitch =
      typeof voicePitch === 'number'
        ? voicePitch
        : gender === 'female'
          ? isOppositeGenderFallback
            ? 1.42
            : 1.08
          : isOppositeGenderFallback
            ? 0.78
            : 0.9;
    utterance.rate = typeof voiceRate === 'number' ? voiceRate : 0.98;

    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onError?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onError?.();
    return false;
  }
}
