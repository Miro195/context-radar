# Context Radar

Context Radar curates AI news around a builder's active work. A profile sets a target of 70% work-related reading and 30% wildcards. In a seven-card edition, that means five cards tied to the current build and two outside it. Each card explains why it matters now and gives the reader a next step.

[Try the browser demo](https://mirkovy-napady.web.app/builders) to explore a hand-curated sample edition. Search, filter, rate or save cards. Feedback stays in your browser.

![Context Radar live demo](docs/screenshot.png)

## Run locally

Open `demo/index.html` in a browser. Use **Builder profile** to inspect the fictional work context. Search by text or tag, choose a filter, and use the thumbs or star on a card. Feedback stays in this browser under the edition and card IDs.

Run the following commands from the repository root with Node.js 20 or newer. No package installation is required.

```sh
npm test
npm run validate:demo
npm run collect:demo
```

The offline collection command parses three sample Atom entries and prints two distinct candidates. For a live preview, run `node scripts/collect_candidates.mjs --dry-run`. Omit `--dry-run` to write the result to `output/candidates.json`. The output includes a status for every source so an unavailable feed is visible.

## Try the RSS replay

Run this example with Node.js 20 or newer. It reads a fictional RSS file and a sample reading history from disk, with a fixed cutoff of December 7, 2026 at 12:00 UTC.

```sh
npm run collect:rss-demo
```

| Sample post | Result |
| --- | --- |
| Offline reader adds tag search | Accepted. The record includes the author (Example Dev), the original link and the publication time (December 5 at 10:30 UTC). |
| Preview build published | Skipped. The post falls outside the seven-day window. |
| Portable export format | Skipped. Its normalized link already appears in the sample history. |

Inspect the [three posts](demo/sample_posts.rss) and the [one previously seen link](demo/sample_history.json). The command prints both accepted and rejected records, including a reason for each rejection.

To replay your own saved RSS file, pass `--rss-file path/to/feed.rss --dry-run` to `node scripts/collect_candidates.mjs`. Repeat `--rss-file` for additional feeds. An optional `--history path/to/history.json` supplies previously seen post URLs. The window ends at the current time unless you set `--as-of` to an ISO timestamp. For RSS mirrors of X posts, add `--x-mirror` when all input files use links ending in `/handle/status/id`. The collector derives the original X permalink and author from that path. Omit `--dry-run` to write accepted candidates and the rejection report to `output/candidates.json` for the curation step.

### Results from a private prototype

On December 7, 2026, a private prototype read 192 posts from public RSS mirrors of two X lists without a browser or API key. The collector accepted 187 posts, skipped four outside its time window and recognized one already in its history. One post from each feed was checked against the original for author, timestamp, text and link. These counts describe the retrieved sample. Grok Build helped identify the RSS route.

Replaying the same two saved feeds through this collector reproduced the accepted set. All 187 original post URLs, authors and publication times matched the prototype's records. The offline example above uses fictional posts so anyone can inspect how a decision is made.

## Data flow

1. **Collect.** The collector reads public Atom or RSS feeds, normalizes HTTP links, strips tracking parameters and merges duplicate URLs across sources.
2. **Curate.** A candidate is a source record. A curated card adds a topic, verdict, `whyNow` and `nextStep`. The included edition is a hand-authored example based on public references. Its dates identify the edition and its cards.
3. **Validate.** Run `node scripts/validate_bundle.mjs demo/sample_edition.json` before using a bundle. The validator checks the profile, edition reference, unique card IDs, topic references, source links, dates and actual mix.
4. **Read.** The static UI loads the edition JSON over HTTP or reads an embedded copy directly from disk. The self-test checks that the two copies and the example profile agree.

## Curate an edition with Grok

**Implementation status.** The API client passes an offline test with a simulated xAI response. The next milestone is a live X Search run and a review of Grok's selections against the cited posts.

The Node.js CLI combines the collector's feed candidates with X Search in a single xAI Responses API request. It uses the public developer accounts in `config/x_handles.example.json` (1–20 handles without `@`) and searches from midnight UTC six days ago through today. Grok selects up to seven cards using a strict JSON schema. The CLI matches feed URLs to the collector records, checks X permalinks against response citations and allowed handles, calculates the actual mix, and runs the existing bundle validator before printing the edition.

Preview the exact request body offline or exercise the request and response path with a mock server response. Both commands work without an API key. The preview reads `output/candidates.json` when present and otherwise uses the sample Atom feed.

```sh
node scripts/curate_with_grok.mjs --dry-run
node scripts/curate_with_grok.mjs --self-test
```

For a live edition, collect the public feeds first. Provide an xAI API key with access to `grok-4.7` through the `XAI_API_KEY` environment variable. The example below uses POSIX shell syntax. In PowerShell, set `$env:XAI_API_KEY` in the session and run the same Node commands. A live run uses billable API resources.

```sh
node scripts/collect_candidates.mjs
XAI_API_KEY='<your-api-key>' node scripts/curate_with_grok.mjs
```

The live command prints the validated bundle to standard output. Review it before publishing an edition. The hosted demo at `/builders` displays a static, hand-authored sample. The integration has been tested offline with a mocked API response.

[X Search](https://docs.x.ai/developers/tools/x-search) · [Structured outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs) · [Live demo](https://mirkovy-napady.web.app/builders)
