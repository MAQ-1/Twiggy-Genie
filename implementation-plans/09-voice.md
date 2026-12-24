# Phase 9 · Optional browser voice

[Plan and status](README.md) · After release only · §4

## Before implementation

- [ ] Open [8. Release and handoff](08-release.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Confirm the release evidence covers all R1–R8, public URLs, the complete journey and published eval results. Skip voice if mandatory work remains or time is exhausted.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Feature-detect browser speech recognition and synthesis. Request microphone permission on explicit activation. Provide stop, mute and typed fallback. Keep the existing text flow usable on unsupported browsers.

2. Send final transcripts through the same Genie flow. Stop listening during playback, discard partial and stale transcripts and require new input after each visible preview or second challenge. Keep all checkout checks unchanged.

## Exit checks

- [ ] Test permission denial, unsupported browsers, English and Hinglish, playback echo, silence, early yes, changed cart and a second-stage no. Verify no unexpected orders.
- [ ] Repeat mandatory text and MCP regression checks. Disable the optional feature if it regresses them.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Optional work ends here.
