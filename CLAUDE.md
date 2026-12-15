# Polish vocabulary study app

Single-user vocabulary app for long study sessions (Quizlet/Kahoot-style hybrid with spaced repetition).
UI language: Polish (all texts, dates in pl-PL). Code, identifiers and comments: English.

## Stack and hard rules
- Vite + React + TypeScript + Tailwind + Vitest. No backend, no auth, no accounts, no cloud.
- ALL persistence in browser localStorage only, through ONE storage module (src/lib/storage.ts) with schema version, try/catch and safe fallback on corrupted data.
- Pure logic in separate modules without React/browser dependencies, each with Vitest tests: normalize.ts, checkAnswer.ts, leitner.ts, scoring.ts, questionSelection.ts, importParser.ts, backup.ts.
- All tunable constants (box intervals, penalties, points, timers, lifeline counts, tolerances) in src/lib/config.ts only.
- Session logic = state machine (idle -> question -> feedback -> summary) preventing double submit, duplicate scoring and timer races.
- Browser APIs (speech, audio, clipboard, download, CompressionStream) behind small client-safe wrappers.
- Semantic color tokens, no hardcoded colors. Design: warm neutral surfaces, deep teal primary, amber streak accents, dark mode equally legible, respect prefers-reduced-motion.
- Mobile-first: bottom nav on mobile, compact side rail on desktop. Keyboard: Enter = submit/next, 1-4 = pick option.
- Must stay smooth with 3000 words (indexed lookups, memoized filtering, pagination).
- No empty state without explanation and a clear action. No console errors.
- After every stage: run `npm run build` and `npm test`, fix all errors before finishing. Never claim a feature works without having run it.

## Data model
Word { id (stable uuid, never changes on edit), en, pl, example?, category?, box (1-5, default 1), attempts, correct, lastSeen?, lastWrong? }
- en and pl may contain alternatives separated by "/" or ";" (any is correct). Examples: "motorway (BrE) / highway (AmE)", "to dispatch/despatch".
- Text in parentheses is optional. Editing a word keeps its id and progress.
- Seed: src/data/seed.txt, format "english ; polish ; category" per line. Convert to a static data asset (not in a component). Seed only on first launch (empty storage).

## Answer checking
- Case-insensitive, trim, collapse whitespace. Ignore parenthesized text, leading "to " on verbs, leading a/an/the on nouns.
- Accept any alternative, compared separately.
- ONLY Easy ignores punctuation and diacritic differences. Medium and Hard require Polish diacritics.
- Levenshtein tolerance: Easy 2, Medium 1, Hard 0. Non-exact within tolerance = "Prawie! Poprawna odpowiedź: ..." = half points, does NOT advance the Leitner box.
- After EVERY answer show: correct/almost/incorrect, all accepted answers, example sentence if present.

## Learning logic
- Leitner, 5 boxes: correct +1 (max 5), wrong -> box 1, almost or answered-with-help -> stays.
- Due intervals box 1..5 = 0/1/3/7/14 days (constants).
- Weighted selection: lower boxes and recently missed words more often. Wrong word re-asked 3-5 questions later if session length allows. Never the same word twice in a row when another eligible exists.
- Not enough eligible words for filters -> explain and offer changing filters.
- Never show two options with the same Polish translation in one multiple-choice question.

## Difficulty
- Łatwy: timer off by default (optional 30 s), choice preferred, tolerance 2, 5 of each lifeline.
- Średni: 20 s, typing preferred, tolerance 1, 3 of each lifeline.
- Trudny: 10 s, typing only, PL->EN preferred, tolerance 0, 1 of each lifeline, 3 lives, game over at 0.
- Timer can be disabled at every level (Hard keeps lives). Timer = progress bar changing color when time runs out.
- Hard's typing-only rule beats non-typing modes, with a visible explanation in setup.

## Scoring
Points by difficulty and speed, streak multiplier x1/x1.5/x2/x3, XP, derived level, daily study streak, configurable daily word goal (distinct words). Help penalties applied BEFORE streak multiplier, never below zero. Short celebration on streaks, subtle shake on mistakes, optional WebAudio beeps with mute.
