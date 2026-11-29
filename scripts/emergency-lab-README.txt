GTI isolated translation engineering lab

Start from the repository root:
  node scripts/emergency-lab-server.mjs
Open http://127.0.0.1:8791. LAB_PORT overrides the port.

The server freezes relevant source dependencies from commit 51ec84a into
.local/emergency-2026-11-29/baseline. LAB_BASELINE explicitly overrides that
checkpoint. It reads existing local credentials with scripts/env.mjs; privileged
OpenAI keys stay on the local server. Browser ASR gets a short-lived client secret.
The lab has no LiveKit, database, document, MOM, or history dependency.

Recorded input comes from the existing synthetic/native fixture manifests. An
additional .local/emergency-2026-11-29/fixtures.json can provide {samples:[...]}.
Each run records the unchanged source file SHA-256 and input gain. Normalization
changes only a WebAudio gain node; source-onset timing stays before that gain.

Automated browser run:
  node scripts/emergency-lab-run.mjs path/to/config.json
The config may be one object or an array of sequential cases. Each case uses an
isolated browser context. Reports, screenshots and optional actual-output WAVs
go to .local/emergency-2026-11-29. The browser is closed at the end.

Example case:
  {
    "name": "ru-native02-raw-nearfield",
    "fixtureId": "ru-native-02",
    "sourceLanguage": "ru",
    "targetLanguage": "en",
    "adapter": "baseline",
    "prompt": "current",
    "noiseReduction": "near_field",
    "gain": 1,
    "asrDelay": "minimal",
    "voice": false,
    "tailMs": 12000
  }

Diagnostic options:
  prompt: current | neutral
  noiseReduction: near_field | off (provider configuration null)
  gain: numeric | normalize (target RMS .035; maximum 20x; peak limited to .9)
  asrDelay: minimal | low | medium | high | xhigh
  asrModel, translationModel: explicit experiment overrides
  deltaBatchMs: defaults to baseline 40
  warmup: {fixtureId, sourceLanguage, tailMs:4000}
    The warmup uses the SAME ASR connection, then updates language and observes
    the provider acknowledgement before the principal fixture starts. Warmup
    ASR events remain in the trace but are excluded from principal metrics.
    Translation is disabled during warmup to avoid unrelated requests.
  voice: true, voicePolicy: baseline | translated-phrase
    baseline retains the source-clause/completed-response ledger policy.
    translated-phrase is EXPERIMENTAL: streams complete target clauses directly
    into persistent synthesis, avoids a second translation, and records changed
    already-spoken prefixes. It is not certified semantically safe.
  usefulPattern: a predeclared, human-reviewed semantic anchor regular expression

Browser adapter interface (scripts/emergency-lab-adapters.ts):
  factory({targetLanguage, translate, render, event, completed})
    -> {receive(SpeechEvent), stop()}
  window.emergencyLab.registerAdapter(name, factory)
  window.emergencyLab.run(config)
  window.emergencyLab.result()
  window.emergencyLab.stop()

Text-only replay (no ASR/audio session or physical-input claim):
  window.emergencyLab.runReplay(config, [
    {atMs: 750, text:"recorded ASR revision", id:"segment", final:false}, ...
  ])
This preserves recorded revision timing relative to the earlier source onset.
Adapter provenance:
  baseline: CaptionEngine frozen from LAB_BASELINE (default 51ec84a), with its
    original 650 ms serial request spacing. It does not import the current engine.
  integrated-boundary: current working-tree src/translation/caption-engine.ts,
    using bounded overlapping whole-word revisions, latest-only pending input,
    three live slots/two final slots, and the existing 85% display stability rule.
    Reload the lab page after source edits to rebuild its browser bundle.
  boundary-overlap: isolated prototype in emergency-caption-candidate.ts, with
    unrestricted early delta painting. Its Pashto text retractions were rejected.
  boundary-overlap-stable: isolated prototype with the production 85% display
    guard. This is not the current production engine and has no history logic.
  settled400-overlap: experimental 400 ms trailing-word release; not selected.
  raw-overlap: translates unfinished words; rejected as a safe default.
Experimental variants are comparison tools, not deployable product defaults.

Recorded-ASR replay harness:
  node scripts/emergency-caption-replay.mjs
Defaults: RU00/PS00/PS01 from browser-production-caption-control.json, four
adapters, gpt-5.4-mini. REPLAY_FIXTURES, REPLAY_ADAPTERS, REPLAY_MODEL and
REPLAY_OUTPUT narrow or name an explicitly coordinated run. Every source file
records its exact captured revisions/timestamps and SHA-256. This is sparse
recorded ASR (DOM-coalesced intermediate revisions may be absent), not a repeat
of live audio. Context is empty in all comparison runs. Canonical final text
also uses the explicitly selected experiment model, unlike a mixed-model
production configuration.

The November 29 replay evidence is under .local/emergency-2026-11-29:
  caption-replay-gpt-5.4-mini.json: initial 12 runs over 3 unique fixtures.
  caption-replay-stable-gpt-5.4-mini.json: RU00/PS01 stable-display prototype.
  caption-replay-integrated-gpt-5.4-mini.json: RU00/PS01 current-engine replay.
  caption-replay-review.json: manually qualified semantic review of those runs.
All 16 runs remain in the evidence: 211 requests, 208 completed and 3 aborted; 15/16
canonical translations delivered. These are not 16 independent speech samples.
RU00 object/action paint improved 5.292 s baseline to 3.971 s integrated, but this
single-pair difference includes provider/network variance and is not a p90.
PS01's integrated run is INCOMPLETE: its last two live requests and final request
received proxy HTTP 200/started but no upstream model/delta/completion. The live
pair was canceled for canonical final; the final was aborted at the 4.5 s post-ASR
observation cutoff. The server remained available; existing evidence cannot
distinguish upstream/header/connection waiting. Do not remove this failed run or
interpret observation status Complete as successful final delivery.
Pashto semantic failures remain independent of scheduler progress: PS00 live
ASR corruption produced malformed and wrong-number captions; PS01 translations
changed an imperative into a status. Automatic regex matches are only review
candidates, never proof of useful or accurate captions. No production latency
acceptance, native-speaker approval or physical-device claim follows from these
recorded-text experiments.

Measurement rules:
- Raw provider ASR deltas/completions and acknowledged configuration are retained.
- Requests retain exact input, start/end, completed/aborted/failed/pending outcome.
- Provider tokens, proxy deltas and actual DOM observations are distinct stages.
- The four-word heuristic is NOT the useful-caption acceptance measurement.
  Without a reviewed usefulPattern, useful latency remains null/unscored.
- Reports retain missing/interrupted/failed runs in denominators. Aggregate
  successful scored latency quantiles are explicitly labelled as such.
- Playing output is measured by a worklet attached to the actual HTML audio
  element's stream, checking nonzero PCM, element playback and advancing time.
  This does not establish physical speaker/headset audibility or pronunciation.
- Requested ASR delay and provider-acknowledged settings are separate evidence;
  the provider currently omits delay from the returned session object.
- GPT-5/GPT-6 text requests explicitly use reasoning effort none. Responses log
  actual model, service tier, reasoning and usage. The first two native baseline
  runs preceded this parity fix: their live 5.4-mini timings are comparable,
  while final-model response timing is not a production-parity comparison.

Do not run broad paid matrices implicitly. The parent task coordinates the
specific case list, API budget and provider concurrency. Never deploy this lab.
