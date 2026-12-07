# Context Radar

Context Radar curates AI news around a builder's active work. A profile sets a target of 70% work-related reading and 30% wildcards. In a seven-card edition, that means five cards tied to the current build and two outside it. Each card explains why it matters now and gives the reader a next step.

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

## Data flow

1. **Collect.** The collector reads public Atom or RSS feeds, normalizes HTTP links, strips tracking parameters and merges duplicate URLs across sources.
2. **Curate.** A candidate is a source record. A curated card adds a topic, verdict, `whyNow` and `nextStep`. The included edition is a hand-authored example based on public references. Its dates identify the edition and its cards.
3. **Validate.** Run `node scripts/validate_bundle.mjs demo/sample_edition.json` before using a bundle. The validator checks the profile, edition reference, unique card IDs, topic references, source links, dates and actual mix.
4. **Read.** The static UI loads the edition JSON over HTTP or reads an embedded copy directly from disk. The self-test checks that the two copies and the example profile agree.

## Proposed Grok / xAI Integration

**Proposed / Next Milestone**

The next milestone would insert a Grok ranking step between collection and validation. The current demo runs entirely on a local sample.

- Collect release notes from the configured public feeds and retrieve relevant public posts with X Search. Normalize both sets into candidate IDs with source URLs, dates and excerpts.
- Send that bounded candidate set and the example work profile to Grok. Ask it to rank by relevance and recency, select a 70/30 mix, and return a structured JSON edition. Each card must name its source and include a specific `whyNow` and an actionable `nextStep`.
- Resolve selected IDs against the collected records, attach the original source URLs and pair the edition with the profile. Run `validateBundle` on the resulting JSON, compare the counts with the target for the edition size, and hold invalid or ungrounded output for review. Only an accepted bundle would reach the reader.

[Structured outputs documentation](https://docs.x.ai/developers/model-capabilities/text/structured-outputs) · [Live demo](https://mirkovy-napady.web.app/builders)
