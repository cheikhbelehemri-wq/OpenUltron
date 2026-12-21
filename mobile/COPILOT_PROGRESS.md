# Progress — branch `copilot/ultron-roadmap`

## Status

| Phase | Status | What is in it |
|---|---|---|
| Phase 0: Foundation | DONE | Typecheck, Node tests, Android build steps in `android.yml`; `:phone-care:testDebugUnitTest`. |
| Phase 1: Real chat UI | DONE | Copy, regenerate, edit and resend, stop; safe markdown (headings, lists, code blocks with copy; no remote images or auto-opened links; Arabic RTL); markdown toggle; settings migration. |
| Phase 2: AI profiles and reliability | DONE | Profiles with SecureStore key, add/remove/enable, migration of `ultron.ai`; fallback only on 429/5xx/timeout/network/quota before any phone action; friendly EN/HI/AR errors; usage totals per profile; voice choice, speed, pitch with preview, saved and used in `expo-speech` (native `care.say` when all defaults). |
| Phase 3: Memory, instructions, attachments | DONE | Assistant name, custom instructions, memory notes (redacted, before safety rules as user data); reply length and temperature; hide model name. Attachments: image and document pickers, chips with icon/name/delete, loading line, max 3, clear limit/size/type messages; images shrunk in Kotlin (≤1024 px, JPEG ≤ ~1.5 MB) and sent as `image_url` when the model can see images, else file details plus a clear note; text files read up to 100 KB, capped at 20,000 chars, `redact()` before sending/saving, placed as a code block with the file name; PDF shows a clear “not supported yet” message; nothing kept on disk, only redacted text stays in history, images go with their own request only. |
| Phase 4: Autonomy | DONE (app-open only) | Scheduled tasks: up to 5, name + instructions + 24-hour time + every day or one weekday; enable, edit, delete in Settings; all text redacted before saving. When the app opens, tasks due today run once. A task only asks the AI model, with no phone tools, no spoken reply, and the answer appears in the chat with the bubble “Scheduled task: <name>”. No background execution while the app is closed. |
| Phase 5: Entry points and first run | PARTIAL | Done: first-run wizard (4 pages: welcome, language, optional AI key/skip, done; saved once in settings; “Run the setup wizard again” in Settings). Translation mode: round-arrow button translates typed text, or clipboard text when the box is empty, Arabic⇄English, explicit model-only prompt, no phone actions; “ترجم/translate” prefix supported; max 4,000 chars. NOT done: Android share sheet (needs native code), Quick Settings tile and widget (need native code). |
| Phase 6: User-defined skills | DONE | Up to 10 skills (name 40, description 160, instructions 1000), redacted, saved locally, enable/disable/delete; enabled ones injected as `<user_skills>` user data before the safety rules. |
| Phase 7: Documentation | DONE | `mobile/README.md`, `mobile/STEPS.md` and `mobile/WHAT-IT-CAN-DO.md` updated with attachments, voice settings, skills, scheduled tasks, wizard, translation, and what is not built. This report updated. |

## Decisions
- Git CLI in this sandbox has no GitHub credentials. All remote changes go through the GitHub app integration (whole files inline) on `copilot/ultron-roadmap` only. Never touched `main` or `feat/mobile-app`; never merged.
- **Attachments deviate from the plan's packages:** `expo-document-picker` and `expo-image-picker` were not installed, because `package-lock.json` cannot be updated safely through the inline push path. The picker lives in the existing `modules/phone-care` module (`Pick.kt` + `pickAttachment` in `PhoneCareModule.kt`), using Android's SAF picker with no storage permission. No new Kotlin was added in the last batch.
- **PDF:** no reliable pure-JS extraction without new dependencies, so a clear message is shown.
- **Vision rule:** `openrouter` and `other` are image-capable; `nvidia` only for model names matching `vl|vision|llava|pixtral`; otherwise details only plus a note.
- **Scheduled tasks run only when the app opens:** background work would need native code (WorkManager or similar), so the smallest safe option is a local check at app start. Due tasks send a prepared request with all tool groups off and `noTools`, so no phone action can run without the owner. A task that is due but has no usable AI model shows a note and is not marked as run.
- **Translation is a model request only:** no phone tools, capped at 4,000 characters, secrets redacted.
- **Wizard default:** `onboarded` defaults to `false`, so existing installs see the wizard once after upgrading.
- No repository secrets were added. Signing secrets stay user-managed.

## Risks and not verified
- **Android CI is disabled for the repository.** Workflow dispatch returns `422 Actions has been disabled for this repository.` even though the permissions endpoint reports `enabled: true, allowed_actions: all`. Last green run: **#33** (run 50693144337, artifact `openultron-release-apk`, 37.7 MB). No CI run exists for the commits after it.
- **Typecheck and tests pass locally:** `npm run typecheck` clean; `npm test` 148 tests, 0 failures.
- **Never compiled on Android:** `Pick.kt` and the `pickAttachment` changes in `PhoneCareModule.kt` were reviewed by hand (`ObtainableColumns` queries, `use` blocks, `CareException`, `Promise.reject(CodedException)`, `OnActivityResult` signature). No obvious compile error was found, but they are unverified until CI runs.
- **Never viewed or tested on a phone or emulator:** wizard, translation button, tasks editor, scheduled run at app open, attachment chips, voice and skills editors, Arabic RTL.
- Gradle/native tests ran only in GitHub Actions.
- Not built: share sheet, Quick Settings tile, widget, background scheduled tasks, PDF text.

## Errors log
- Earlier temporary workflow and `.pending/*` patch files (commits `dbd8fef`..`ed538aa`, temp `apply` job in `android.yml`) were removed in `e16bdb4`; `android.yml` is back to its original content. Those commits remain in history but are harmless.
- The batch after that was pushed file by file (`3b24bda`..`cb06079`, plus `e16bdb4` and docs commits); `git diff FETCH_HEAD` against the local worktree was empty.
- Last batch pushed file by file (`0da48f3`..`6f5107e`); remote check matched the local worktree for all code files. Android CI not triggered because Actions is disabled; `android.yml` was not changed.

## What the user must do
1. Re-enable Actions for `cheikhbelehemri-wq/OpenUltron`: GitHub → Actions tab → enable workflows (or Settings → Actions → Allow all actions).
2. Run `Android CI` on `copilot/ultron-roadmap` and check the APK artifact `openultron-release-apk`.
3. Install the APK on a phone and go through the test list in `mobile/STEPS.md` (step 5, and step 7 in the table of what was built).
