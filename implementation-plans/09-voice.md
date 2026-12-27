
# Phase 9 · Optional browser voice

[Plan and status](README.md) · After release only · §4

## Before implementation

- [ ] Open [8. Release and handoff](08-release.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Confirm the release evidence covers all R1–R8, public URLs, the complete journey and published eval results. Skip voice if mandatory work remains or time is exhausted.

Entry verification record: 2026-12-26, revision bac50a6, Windows, Node 20.19.3. Phase 8 is still Pending, so the entry gate above was not met. The user approved building voice before release, voice in only. Lint, types, build and 79 tests passed, 6 Atlas tests skipped.

## Implementation sequence

1. Feature-detect browser speech recognition and synthesis. Request microphone permission on explicit activation. Provide stop, mute and typed fallback. Keep the existing text flow usable on unsupported browsers.

2. Send final transcripts through the same Genie flow. Stop listening during playback, discard partial and stale transcripts and require new input after each visible preview or second challenge. Keep all checkout checks unchanged.

## Exit checks

- [ ] Test permission denial, unsupported browsers, English and Hinglish, playback echo, silence, early yes, changed cart and a second-stage no. Verify no unexpected orders.
- [ ] Repeat mandatory text and MCP regression checks. Disable the optional feature if it regresses them.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Record

**Complete for voice in, 2026-12-27, confirmed by the user** after manual and AI testing. Voice out is not built. The notes below are from the original build.

2026-12-26, working tree on bac50a6, not committed. Voice in only. Speech synthesis, playback and mute are not built, so the playback echo check does not apply.

- `app/voice.ts` listens for one message and returns text only when every word is final. `app/use-voice.ts` connects it to React. The mic button is in `app/chat.tsx`. The server, API, MCP tools and checkout are unchanged.
- The mic is off while Genie works and switches off when the chat closes. Each message needs a new tap, so speech from before a preview or a second confirmation can't answer it.
- Automated: lint, types and build passed. 159/159 tests with VERIFY_ATLAS=1 on Node 20.19.3, including five new ones in `tests/voice.test.ts`.
- Edge on the production build with the test database, no model and a scripted recogniser: denied permission, unsupported browser, silence, stop, closing the chat, early yes, late yes, cart changed while speaking and second-stage no. No unexpected orders. A fresh preview and one spoken yes placed exactly one order. Test accounts removed.
- Real recognition in Chrome with a synthetic clip fed to the recogniser: "Show me masala dosa under three hundred rupees" arrived as "show me masala dosa under Rs 300" and was sent.
- Not checked: a person speaking into a real microphone, spoken Hinglish, Safari, Firefox, phones, the deployed site and a live model reply to speech. One Hinglish message needed the model, which was off. The exit boxes above stay open for this reason.

Optional work ends here.
