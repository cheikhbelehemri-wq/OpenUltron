# Progress — branch `copilot/ultron-roadmap`

| Phase | Status | Commits | Green CI run | Notes |
|---|---|---|---|---|
| Phase 0: Foundation | DONE | 5e79b60 | #31 (run 50689436647) | `android.yml` runs `npm run typecheck`, `npm test`, and `:phone-care:testDebugUnitTest`. |
| Phase 1: Real chat UI | DONE | 56eab73, 8b23cfd, b462fee, 74530d5, 256afb3 | #33 (run 50693144337) | Copy, regenerate last answer, edit and resend last user message, stop (existing). Safe markdown (headings, lists, fenced code with copy button, no remote images, no auto-opened links, Arabic RTL). Setting "Show markdown, lists and code in chat" (default ON). Spoken text stays clean via `cleanForSpeech`. Settings migration with defaults on corrupt data. Tests added. |
| Phase 2: AI profiles and reliability | DONE (except optional voice settings) | 56eab73, 8b23cfd, b462fee, dad3c41, 256afb3 | #33 (run 50693144337) | Profiles with SecureStore key, switcher, add/remove/enable, migration of `ultron.ai` keeps key. Fallback toggle default OFF; only 429/5xx/timeout/network/quota, never 401/403/404, never after a phone action ran, one try per profile per message, shows which profile answered. Friendly one-line errors in EN/HI/AR. Usage totals per profile (today/month), local only, reset. Voice settings (voice/speed/pitch) NOT done. |
| Phase 3: Memory, instructions, attachments | PARTIAL | 56eab73, dad3c41, 8b23cfd | #33 (run 50693144337) | Done: assistant name (default Ultron), custom instructions and memory notes (max 20, 200 chars, redacted, placed before safety rules as user data, model never writes them), generation settings (max reply length and temperature), hide/mask model name (default OFF), tests for settings/notes. NOT done: attachments (expo-document-picker / expo-image-picker, image downscale, text file caps, PDF message, attachment chips). |
| Phase 4: Autonomy | NOT STARTED | — | — | Scheduled tasks and proactive checks not done. |
| Phase 5: Entry points and first run | NOT STARTED | — | — | Share sheet, text selection, Quick Settings tile, translation mode, first-run wizard, widget not done. |
| Phase 6: User-defined skills (optional) | NOT STARTED | — | — | Not done. |
| Phase 7: Release notes | PARTIAL | — | — | README.md, STEPS.md and WHAT-IT-CAN-DO.md were NOT updated yet. Only this progress file is updated. |

## Baseline (last known green run of feat/mobile-app, and its commit)
- Commit: 53fc76c
- CI run: 50665627178 (run #30), conclusion success.

## Decisions
- Git CLI in this sandbox has no GitHub credentials (HTTPS push asks for a username). Commits were pushed through the GitHub app integration (same branch `copilot/ultron-roadmap`, same file contents); local branch was reset to the remote tip after each push. No other branch was touched.
- The attached `phase0-2.patch` was reconstructed from the chat attachment. Its text applied with `git apply --recount --exclude=mobile/src/text.ts`; `mobile/src/text.ts` was edited by hand with the same changes. All 23 files match the intended patch; `npm run typecheck` and 121 node tests pass locally.
- Phase 3 extras that were already in the patch (assistant name, custom instructions, memory notes, reply length, temperature, mask model name) are kept and documented as done. Attachments are left for a later pass because the sandbox could not verify new native pickers on a phone within this run.
- No repository secrets were added. Signing secrets remain user-managed.
- Never merged into `feat/mobile-app` or `main`.

## Not verified / not done
- Nothing was tested on a real phone or emulator. UI (markdown rendering, profile switcher, edit box, settings controls, Arabic RTL) was not viewed in a running app.
- Gradle/native unit tests ran only in GitHub Actions (no Java/Android SDK in this sandbox).
- Voice settings (voice, speed, pitch) — not done.
- Attachments — not done.
- Phase 4, Phase 5, Phase 6 — not done.
- README.md, STEPS.md, WHAT-IT-CAN-DO.md — not updated for the new features yet.

## Errors log
- `git apply` of the attached patch failed at first because the chat attachment is split into 16k-character chunks and the hand-rebuilt file had duplicated hunks. Fixed by removing duplicated hunks; final apply used `--recount` plus manual edit of `mobile/src/text.ts`.
- No CI failure occurred: run #31 (with new CI steps), run #33 (full Phase 1–2 code on commit a6e8582) were green. The APK artifact `openultron-release-apk` (37.7 MB) was uploaded by run #33. Run #32 (same code without the progress file) stayed queued and was superseded by #33.
