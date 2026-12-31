import { html } from './core.js';

// Quran text in Uthmani script, exactly as published by Tanzil (via alquran.cloud). Translation: Abdullah Yusuf Ali.
// Do not retype or edit the Arabic. A test checks that every character is unchanged.
export const BISMILLAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
export const AR_RUM_21 = 'وَمِنْ ءَايَٰتِهِۦٓ أَنْ خَلَقَ لَكُم مِّنْ أَنفُسِكُمْ أَزْوَٰجًۭا لِّتَسْكُنُوٓا۟ إِلَيْهَا وَجَعَلَ بَيْنَكُم مَّوَدَّةًۭ وَرَحْمَةً ۚ إِنَّ فِى ذَٰلِكَ لَءَايَٰتٍۢ لِّقَوْمٍۢ يَتَفَكَّرُونَ';
export const AR_RUM_21_EN = 'And among His Signs is this, that He created for you mates from among yourselves, that ye may dwell in tranquillity with them, and He has put love and mercy between your (hearts): verily in that are Signs for those who reflect.';

export const Bismillah = () => html`<p class="bismillah" lang="ar" dir="rtl" role="img" aria-label="Bismillah ir-Rahman ir-Rahim">${BISMILLAH}</p>`;
export const Verse = () => html`<figure class="verse"><blockquote><p class="ayah" lang="ar" dir="rtl">${AR_RUM_21}</p><p class="meaning">${AR_RUM_21_EN}</p></blockquote><figcaption>Quran, Surah Ar-Rum 30:21</figcaption></figure>`;
