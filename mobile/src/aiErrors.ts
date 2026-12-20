/** One-line cause and next step for each AI failure, in the app's languages. No raw responses, no keys. */
import type { Language } from './text.ts';

export type AiProblem = 'auth' | 'quota' | 'notfound' | 'limit' | 'network' | 'timeout' | 'server' | 'unknown';
export type Friendly = { cause: string; next: string };

const EN: Record<AiProblem, Friendly> = {
  auth: { cause: 'The AI service did not accept your key.', next: 'Check the key in Settings, or make a new one.' },
  quota: { cause: 'Your account with the AI service is out of credit.', next: 'Top up, or switch to another profile in Settings.' },
  notfound: { cause: 'The AI service does not have that model.', next: 'Tap Load model list in Settings and pick an available one.' },
  limit: { cause: 'The AI service’s limit is reached.', next: 'Wait a moment, then try again.' },
  network: { cause: 'Ultron cannot reach the AI service.', next: 'Check your internet connection, then try again.' },
  timeout: { cause: 'The AI service took too long to answer.', next: 'Try again, or pick a faster model in Settings.' },
  server: { cause: 'The AI service is having trouble right now.', next: 'Try again in a moment, or switch to another profile.' },
  unknown: { cause: 'Something went wrong with the AI service.', next: 'Try again. If it keeps happening, check the model in Settings.' },
};

const HI: Record<AiProblem, Friendly> = {
  auth: { cause: 'AI सेवा ने आपकी कुंजी स्वीकार नहीं की।', next: 'सेटिंग में कुंजी जाँचें, या नई बनाएँ।' },
  quota: { cause: 'AI सेवा में आपका क्रेडिट खत्म हो गया है।', next: 'क्रेडिट भरें, या सेटिंग में दूसरी प्रोफ़ाइल चुनें।' },
  notfound: { cause: 'AI सेवा में यह मॉडल नहीं है।', next: 'सेटिंग में मॉडल सूची लोड करें और उपलब्ध मॉडल चुनें।' },
  limit: { cause: 'AI सेवा की सीमा पूरी हो गई है।', next: 'थोड़ी देर रुकें, फिर कोशिश करें।' },
  network: { cause: 'Ultron AI सेवा तक नहीं पहुँच सकता।', next: 'इंटरनेट कनेक्शन जाँचें, फिर कोशिश करें।' },
  timeout: { cause: 'AI सेवा ने जवाब देने में बहुत समय लिया।', next: 'फिर कोशिश करें, या सेटिंग में तेज़ मॉडल चुनें।' },
  server: { cause: 'AI सेवा में अभी समस्या है।', next: 'थोड़ी देर बाद कोशिश करें, या दूसरी प्रोफ़ाइल चुनें।' },
  unknown: { cause: 'AI सेवा में कुछ गलत हुआ।', next: 'फिर कोशिश करें। बार-बार हो तो सेटिंग में मॉडल जाँचें।' },
};

const AR: Record<AiProblem, Friendly> = {
  auth: { cause: 'خدمة الذكاء الاصطناعي لم تقبل مفتاحك.', next: 'تحقق من المفتاح في الإعدادات أو أنشئ مفتاحاً جديداً.' },
  quota: { cause: 'رصيد حسابك لدى خدمة الذكاء الاصطناعي نفد.', next: 'اشحن الرصيد أو بدّل إلى ملف آخر في الإعدادات.' },
  notfound: { cause: 'خدمة الذكاء الاصطناعي لا تحتوي على هذا النموذج.', next: 'اضغط تحميل قائمة النماذج في الإعدادات واختر نموذجاً متاحاً.' },
  limit: { cause: 'وصلت إلى حد استخدام خدمة الذكاء الاصطناعي.', next: 'انتظر قليلاً ثم حاول مرة أخرى.' },
  network: { cause: 'لا يستطيع Ultron الوصول إلى خدمة الذكاء الاصطناعي.', next: 'تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.' },
  timeout: { cause: 'استغرقت خدمة الذكاء الاصطناعي وقتاً طويلاً للإجابة.', next: 'حاول مرة أخرى أو اختر نموذجاً أسرع في الإعدادات.' },
  server: { cause: 'خدمة الذكاء الاصطناعي تواجه مشكلة الآن.', next: 'حاول بعد قليل أو بدّل إلى ملف آخر.' },
  unknown: { cause: 'حدث خطأ في خدمة الذكاء الاصطناعي.', next: 'حاول مرة أخرى، وإن تكرر فتحقق من النموذج في الإعدادات.' },
};

export function friendlyError(problem: AiProblem, language: Language): Friendly {
  const table = language === 'ar' ? AR : language === 'hi' ? HI : EN;
  return table[problem];
}

/** One string for a note or error bubble: cause then next step. */
export function friendlyLine(problem: AiProblem, language: Language): string {
  const f = friendlyError(problem, language);
  return `${f.cause} ${f.next}`;
}
