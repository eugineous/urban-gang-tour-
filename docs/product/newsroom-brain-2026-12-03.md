# Urban News: the newsroom brain · 3 December 2026

Plan for turning Urban News into a "Kenyan TMZ": fast, celebrity-first and alive all day, but in our own words, our own design, and inside Kenyan law.

For: the owner (sections 1, 2 table, 8, 10) and the engineers (everything). Paths are relative to `ugt/`.
Builds on: `docs/product/build-spec-2026-12-03.md` (Releases 2 and 5) and the code as it is today.

---

## 1. Summary

Urban News already has a working engine. Every 10 minutes it reads about 40 outlet feeds, groups headlines about the same event, checks that at least two independent outlets agree, and publishes up to 30 short stories a day. Deaths and sensitive stories wait for a host, and breaking alerts need a host's tap. Today's weakness is that the engine only ever sees **headlines**. It cannot explain who someone is, why a story matters, what happened before, or what comes next. It does not know Kenyan celebrities by their stage names, and it never updates a story; it skips the new development instead. "Trending" today is a guess from freshness and source count, not real reads. This plan gives the engine a **newsroom brain**: ten named roles (most of them plain code, a few using AI), an **entity knowledge base** of Kenyan, East African and global names, **fixed story templates**, **real Latest and Trending** lists, a **tighter breaking flow**, **more sources** (official artist channels, YouTube trending in Kenya), a **phone-first reader flow** that leads to events and tickets, and **Kenyan legal guardrails** written as code. Week 1 ships the safety and structure pieces. The knowledge base, context and follow-ups come in weeks 2 to 4. Social distribution and person pages come after that.

---

## 2. THE BRAIN: the agent lineup

### 2.1 The lineup at a glance

| # | Role | What it does in one line | Runs on | Can publish on its own? |
|---|---|---|---|---|
| 1 | **Scout** | Watches sources and trend signals every few minutes | Code only | No |
| 2 | **Desk Editor** | Groups reports into stories, removes duplicates, decides "is this a story, which edition, which template" | Code + cheap AI | No |
| 3 | **Fact Checker** | Pulls out the facts, counts independent sources, checks names, screens for legal and sensitive risk | Code + cheap AI | No (it can only block) |
| 4 | **Context Researcher** | Adds background, timeline and our own past stories from the knowledge base | Code (lookup) + cheap AI | No |
| 5 | **Writer** | Writes the story in our voice from the fact list, using a fixed template | Strong AI | No |
| 6 | **Headline & Packaging Editor** | Headline, dek, key-facts box, image, card, social line | Cheap AI + code lint | No |
| 7 | **Publisher / Gatekeeper** | Applies the rules in `policy.ts`, daily caps, and sends anything risky to a host | Code only | Yes, within the rules |
| 8 | **Follow-up Agent** | Updates developing stories in place instead of writing duplicates | Code + strong AI | Only for low-risk updates |
| 9 | **Trend Analyst** | Scores Latest and Trending from real reads | Code only | n/a |
| 10 | **Distribution** | Push, WhatsApp Channel, X, IndexNow | Code only | IndexNow yes; push and banner need a host |

**Model tiers.** The failover chain already exists (`lib/server/news-engine/failover.ts`, `provider-catalog.ts`, budgets in `lib/server/urban-news-budget.ts`).

- **Tier 0, code:** no AI and no cost. Use it wherever a rule can decide. It is predictable and testable.
- **Tier 1, cheap and fast:** the classification chain (Groq, then Mistral, then OpenRouter). Use it for yes/no answers, labels and short extraction. Small inputs, strict JSON output.
- **Tier 2, strong:** the drafting chain (Anthropic, then OpenAI, then Gemini, then DeepSeek). Use it only for writing and rewriting, where tone and accuracy matter.
- Every AI call has its own daily budget line (by role, not only by provider), so one hungry agent cannot starve the Writer.

**The universal fail-safe.** If any step fails, times out, runs out of budget, or is unsure, the story becomes a **private desk draft** with a reason code, or nothing happens. Nothing ever fails *open* into a public page, banner or push.

### 2.2 Each role in detail

#### 1. Scout
- **Job:** Collect new items and signals. Never judge or write.
- **Inputs:**
  - The RSS mirror (`scripts/collect-news-feeds.py`, every 5 minutes).
  - Direct feed reads (`readEngineHeadlines`, `lib/server/urban-news-market-sources.ts`).
  - Apple Music charts.
  - The X collector (when keyed).
  - New in this plan: official artist YouTube channel feeds, YouTube trending in Kenya, the tip-line queue and GDELT. See section 7.
- **Outputs:** Normalised items `{id, url, outlet, ownerGroup, title, summary, publishedAt, observedAt, language, media(licensed?), signalType: report|official|chart|trend|tip}`.
- **Model:** Tier 0. Fetching and parsing need no AI.
- **Guardrails:**
  - The gambling and adult block (`ENGINE_BLOCKED`) and paid-promotion exclusions (`data/urban-news-exclusions.json`) still apply at intake.
  - Respect robots.txt and published feed terms.
  - Keep titles, links and times only. Store no article bodies unless the owner approves (decision D3).
  - Tips are stored apart from everything else, and the tipster's identity is never passed on to other agents.
- **Fails safe:** A broken feed is skipped and logged to a feed-health table (last success, error count). If 3 runs fail in a row, the owner gets one alert a day, not one per run.
- **Change from today:**
  - **Stop dropping sensitive titles at intake.** Today `ENGINE_SENSITIVE` deletes them, and the stories silently vanish.
  - Instead, tag them `sensitive:<reason>` and let them flow. The Fact Checker and Gatekeeper then route them to a host. The core gossip beat becomes visible to hosts without ever auto-publishing.

#### 2. Desk Editor
- **Job:** Turn a pile of items into **story threads**.
  - Decide: is it new, an update to a story we already have, or noise?
  - Pick the edition (KE / EA / Global; a story may be in more than one).
  - Pick the story type, which maps to a template in section 4.
- **Inputs:** Scout items, the existing clusters (`cluster.ts`), the entity knowledge base (section 3), and our published threads from the last 7 days.
- **Outputs:**
  - `{threadId, isNew|updateOf, edition[], storyType, primaryEntities[entityId], eventType, priority}`.
  - Event types grow beyond today's 9 (`text.ts` `EVENT_PATTERNS`). New ones: relationship, wedding, pregnancy/baby, beef/diss, collaboration, endorsement/brand deal, fashion moment, viral moment, tour/show, award/nomination, chart move, legal (always routed to a host), health (always routed to a host), death (always routed to a host).
- **Model:**
  - Tier 0 for clustering. Keep Jaccard and names, but match names through knowledge-base **aliases** ("Diamond", "Diamond Platnumz", "Simba" all become one id).
  - Tier 1 only for (a) the event type when the regexes disagree, and (b) Swahili/English pairing: "are these two headlines the same event? yes/no". Headlines only, 12 words of context at most.
- **Guardrails:**
  - Replace the **24-hour subject block** (`recentEngineSubjects`, `store.ts:88`) with a thread check. Same entity plus same event type within 72 hours means an update. Same entity with a different event type means a new story. Two Diamond stories on one day are then both allowed, and a repeat of the same story is not.
  - Never merge threads across different people who share a name. Without a knowledge-base id match, keep them apart.
- **Fails safe:** If unsure whether something is new or an update, treat it as an update draft for a host. Never publish a second copy.

#### 3. Fact Checker
- **Job:** Decide what we can actually say, and whether we should say it at all.
- **Inputs:** Thread items, any official posts found by the Scout, and knowledge-base entries.
- **Outputs:** A **fact list**. This is the only thing the Writer ever sees about the event:
  ```
  facts: [{id, claim (≤25 words, our wording), who, what, when, where,
           sources:[{url, outlet, ownerGroup, kind: first_party|official_record|outlet}],
           strength: first_party | 2_independent | single (not publishable) }]
  risk: {defamation, privacy, minor, death, health, crime, sexuality, finances, false_publication}
  route: auto | host_review | drop
  ```
- **Corroboration rules:**
  - **First-party beats everything.** A post from the person's verified account, their label, management or the organiser is enough for a non-negative fact, such as a release, tour dates or a collaboration.
  - **Otherwise, two independent outlets** (different owner groups) must state the *same fact*, not only the same name. That is today's rule (`facts.ts` `analyseItems`), tightened to the fact level.
  - **Copycat check:** if outlet B's item appeared within minutes of outlet A's and links to it or credits it, B is not independent. Viral posts re-reported by five blogs count as **one** source: the post.
  - **Deaths:** 3 outlets *and* a host, as today (`policy.ts:26-29`). The best primary sources are family, management or the official account.
  - **"Reportedly", "allegedly", "sources say"** never count as a confirming source on their own.
- **Entity verification:** Every named person must resolve to a knowledge-base id, or be flagged "unknown person". An unknown person who might be a **private individual** goes to a host, never auto-publish.
- **Legal and sensitivity screen:** Section 9's list of host-only topics. Any hit sets `route: host_review`.
- **Model:**
  - Tier 1 to pull short facts out of titles and feed summaries, as JSON with a source id on every fact.
  - Tier 0 for counting, the copycat timing and the risk regexes.
  - The model can only *add* risk flags and can never remove a code flag. Today's conservative merge (`urban-news-providers.ts:123`) stays.
- **Fails safe:** If facts cannot be extracted, or only `single`-strength facts exist, the item is a desk draft at most and never a published story.

#### 4. Context Researcher
- **Job:** Answer "who is this and why should I care?" without inventing anything.
- **Inputs:** Knowledge-base entries for the primary entities, our own published archive, chart history (Apple charts snapshots), and UGT events that involve the entity.
- **Outputs:** A **context pack**:
  - A 1–2 line identity ("Kenyan rapper and Wakadinali member").
  - 3–6 dated background facts, each with a source link (our story or a public record).
  - Related stories of ours (up to 3).
  - Any upcoming UGT event featuring the entity.
- **Model:**
  - Tier 0 lookup first.
  - Tier 1 only to pick the 3–6 most relevant background facts from a longer knowledge-base list.
  - No model may add background from its own memory. **If it is not in the knowledge base or our archive, it does not go in the story.**
- **Guardrails:**
  - No relationship history unless both people have publicly confirmed it.
  - No children's names.
  - No old allegations brought back into a new, unrelated story.
- **Fails safe:** An empty context pack is fine. The Writer then uses the shorter template variant and does not pad.

#### 5. Writer
- **Job:** Write the story in our voice, filling the template for this story type.
- **Inputs:** Template (section 4), fact list, context pack, edition, byline, and the owner's voice note (max 1,000 characters; this exists today). **No source text, no source headlines and no excerpts.** That way it is structurally impossible to copy or paraphrase another publisher, which is the owner's rule.
- **Outputs:** The existing strict JSON draft (`UrbanNewsDraft`) plus new fields: `storyType`, `whyItMatters`, `keyFacts[]`, `background[]`, `reactions[]`, `whatsNext`, `sections[]`. Every sentence that states a fact carries fact ids (this already exists as `claims[].evidenceIds`).
- **Model:** Tier 2. Writing is where quality is visible and where errors cost the most.
- **Guardrails** (added to the system prompt and checked in code afterwards):
  - Attribution language for anything not first-party ("X said on Instagram that…"). Never state an allegation as fact.
  - No invented quotes, reactions, numbers or dates. Reactions come only from attributed public posts in the fact list.
  - Short paragraphs: 1–3 sentences, at most about 45 words. Sentences under about 25 words. Sheng or Swahili only inside quotes.
  - The lede fact goes in sentence 1 and "why it matters" in sentence 2.
  - The existing 12-word-overlap check against sources stays as a second net.
- **Fails safe:**
  - On invalid JSON, missing fact ids or an overlap hit, fall back to the next provider.
  - If every provider fails, the story becomes a fact-only short brief (a better version of today's `buildFactBrief`, section 4.1) for the desk, not for publication.

#### 6. Headline & Packaging Editor
- **Job:** Make the story easy to scan and honest to click.
- **Outputs:** Headline (55–70 characters, name first, active verb, newest fact), dek (one line), social line, key-facts box (3–5 bullets), image choice, card crop, tags (entity ids, edition, type).
- **Model:** Tier 1 proposes 3 headlines. Tier 0 **headline lint** picks the first one that passes:
  - Reject: "you won't believe", "shocking", "exposed", "?!", ALL-CAPS words (except acronyms in an allow list), a question headline that hides the answer, and any word implying a fact that is not in the fact list ("confirms" needs a first-party fact).
  - Allowed headline styles include TMZ-style punch, but only when it is true: "Bien confirms solo Europe tour dates" is fine; "Bien's shock move" is rejected.
- **Image rules:**
  - Only licensed, credited images: the library, owner uploads, press portraits, or the artist's official press kit when its terms allow.
  - For Discover, the hero must be 1200×675 or larger. Otherwise use the brand fallback image and mark the story "not Discover-ready".
  - Never use screenshots of private people. Never use another outlet's photo.
- **Fails safe:** If no headline passes the lint, use the template's plain form ("`<Name>` `<verb>` `<object>`"). If there is no licensed image, use the placeholder, as today.

#### 7. Publisher / Gatekeeper
- **Job:** The last door. Apply `autoPublishDecision` (`lib/server/news-engine/policy.ts`) plus the new checks, the daily caps, and host routing.
- **New checks on top of today's:**
  - Fact Checker `route` must be `auto`.
  - Headline lint passes.
  - Template minimums are met (section 4).
  - Every reaction has a first-party source.
  - No unknown-person flag.
  - No minor flag.
  - The right-of-reply note is present on any negative story about a named person (those are host-only anyway).
- **Caps:** Keep the 30 a day and 2 per run pacing (`store.ts:30,74`) at first. Decision D5 is whether to raise it once quality holds.
- **Host review:** It goes to the admin desk with the reason, the fact list and a one-tap approve. The host who approves becomes the reviewer of record (build-spec Release 2).
- **Model:** Tier 0 only. The gate must be deterministic and testable.
- **Fails safe:** Any unknown value means no publish. A database or lease conflict means no publish (the fenced insert stays).

#### 8. Follow-up Agent
- **Job:** Keep one living page per story thread. Fixes today's gap where new developments are skipped (`run.ts:122`).
- **Inputs:** New items the Desk Editor marked `updateOf: threadId`, and the published story.
- **Outputs:** An **update**: a dated "Update hh:mm EAT" block at the top of the body plus revised key facts, appended sources and an updated `dateModified`. For long-running stories (a festival weekend, an awards night) it turns into a live-updates format.
- **Model:** Tier 0 decides if the update is **substantive** (a new fact id that is not in the old fact list). Tier 2 writes the update paragraph.
- **Guardrails:**
  - Change `dateModified` only on a substantive update, never for a typo fix (Google's date guidance).
  - At most 1 Latest-river bump per thread per 3 hours.
  - If the update adds any risk flag, the whole story goes back to a host.
  - Corrections are a separate, logged path (section 9), never a silent rewrite.
- **Fails safe:** If it is unsure whether the update is substantive, send it to the desk as a suggested update and leave the live story untouched.

#### 9. Trend Analyst
- **Job:** Compute **Latest** and **Trending** (section 5) and feed reader-demand signals back to the Desk Editor as priority.
- **Inputs:** The privacy-safe read counter, chart movements, and trend signals from the Scout.
- **Model:** Tier 0. These are formulas, not opinions.
- **Guardrails:** Never shows estimated or fake view counts to readers (today's code comment in `lib/shared/news-ranking.ts` says the same). Host-review stories rank only after a host approves them.
- **Fails safe:** With too little read data, fall back to today's `rankTrending` (freshness plus corroboration).

#### 10. Distribution
- **Job:** Get published stories in front of people.
- **Outputs:**
  - IndexNow ping (exists today).
  - A WhatsApp Channel card text plus link (posted manually by a host at first).
  - An X post draft.
  - Web push, only with host approval and inside the caps (section 6).
  - UTM tags per channel.
- **Model:** Tier 0. Social lines come from the Packaging Editor.
- **Guardrails:** Never re-upload third-party video; link or embed it only. One push per thread. Quiet hours.
- **Fails safe:** A failed push is not retried after 30 minutes, because stale alerts are worse than none.

---

## 3. KNOWLEDGE: the entity knowledge base

**What it is.** One record per person, group, event, venue, label or brand that Urban News covers. It is our own reference card. The engine uses it to recognise names, avoid duplicates, add context and apply privacy rules.

**Record shape** (a new table `news_entities` plus the seed file `data/news-entities.json`, reviewed by a host):
```
id, kind (artist|group|actor|creator|media_personality|athlete|event|venue|label|brand),
displayName, aliases[] (stage names, nicknames, common misspellings, Swahili forms),
legalName (only if they use it publicly in their career),
editions[] (ke|ea|global), country, roles[] ("rapper", "Wakadinali member"),
officialAccounts[] (YouTube channel id, X, Instagram, TikTok, website) + verifiedAt,
notableWorks[] {title, year, type, sourceUrl},
publicRelationships[] {entityId, type (group member|collaborator|label|partner|spouse), confirmedBy: both_parties|first_party, sourceUrl}
                      (partners and spouses only when both have confirmed it publicly),
ourStories[] (thread ids, filled automatically),
imageRights[] {asset, credit, licence},
flags: {isMinor, deceasedOn, activeLegalMatter, sensitiveNotes (host-only, never published)},
lastReviewedBy, lastReviewedAt
```

**How it is built (all free):**
1. **From our own archive.** Every past Urban News story and every UGT event lineup gives names and dates we already published.
2. **Starter list.** The ~60 names in `lib/server/news-engine/watchlist.ts`, the 30 photo-library names and the 10 press portraits become the first records.
3. **Public facts from Wikidata.** Wikidata is CC0: birth year (adults only), country, genre, group membership and official accounts. We store **facts only**. We never copy Wikipedia prose; that text is CC BY-SA and is someone else's writing.
4. **Official accounts.** Each record gets the artist's own YouTube channel and socials. The Scout then watches those for first-party posts.
5. **Growth from stories.** When the Desk Editor sees an unknown name in 2 or more stories, it proposes a new record to a host. A host approves it in one tap. **No record goes live without a host.**

**How it is used:**
- **Dedupe:** aliases mean "Khaligraph", "Khaligraph Jones" and "Papa Jones" are one person. That fixes cross-language and stage-name misses (research B, gaps 5 and 11).
- **Context:** this is the Context Researcher's main source.
- **Safety:**
  - `isMinor` blocks the name from sensitive stories.
  - `deceasedOn` stops a "new release" story from implying a deceased artist is active.
  - `activeLegalMatter` routes the story to a host.
- **Person pages:** each entity can get a hub page (`/news/people/<slug>`) that updates with every story (section 8, later phase).
- **Breaking:** the watch-list becomes "knowledge-base entities with `priority: high`", edited by hosts instead of hard-coded.

**Rules:**
- **No private people in the knowledge base.** Relatives who are not public figures are referred to by role only ("his mother").
- **Children of celebrities** get no record and are never named by the engine.
- Every fact has a source link and a last-checked date.
- Host-only notes never leave the admin.

---

## 4. STORY TEMPLATES

Every story uses one of these fixed shapes. The AI fills sections and never invents a structure. Lengths are for the body, excluding the key-facts box.

**Sections every template shares** (where they apply):
- **Lede:** the newest fact, in one sentence.
- **Why it matters:** one or two sentences.
- **Key facts box:** 3–5 bullets (who, what, when, where, source link). Required on anything over 250 words.
- **Background:** dated, from the context pack only.
- **Reactions:** attributed public statements only, from the person's or the organisation's own public post, linked or embedded. Never from another outlet's interview text; for those, write "X spoke to `<Outlet>` about Y" with a link and no quote. A quote is at most 25 words.
- **What's next:** dates, releases, shows, court dates (host-only stories), or "We will update this story."
- **Sources:** the existing `NewsSourcePanel`.
- **Related:** "More on `<Name>`" and a UGT event card when relevant.

| Type | Use it for | Sections in order | Target length | Notes |
|---|---|---|---|---|
| **4.1 Breaking short** | One verified fact, minutes old | Headline, lede, why it matters, source link, "This is a developing story. We will update it." | 80–200 words | Grows into a full story through the Follow-up Agent. Shown in Latest with a DEVELOPING label (decision D6 on the ≥600-word rule) |
| **4.2 Celebrity / gossip** | Relationships, fashion, viral moments, beefs, brand deals | Lede, why it matters, key facts, what happened (attributed), background, reactions, what's next | 350–600 words | Anything about relationships, health, money, legal matters or private people is host-only. Every claim is attributed |
| **4.3 Music release** | Singles, albums, videos, collaborations | Lede, why it matters, key facts (title, date, label, features, where to stream), about the release (from first-party info), background (past hits), reactions, what's next (tour, shows) | 300–500 words | First-party source preferred (artist channel, label). Embed the official video, never re-upload it |
| **4.4 Chart move** | Apple Music (later more charts) top 10 per country | Lede (the change), why it matters, the movers table (new entries, biggest climbers, new #1), background on the #1 act, what's next | 250–450 words | **Only on a meaningful change:** new #1, a new entry in the top 10, a climb of 5+ places, or a KE/EA act entering a global chart. No story for an unchanged chart. One chart story per country per day at most, plus a Friday weekly wrap |
| **4.5 Event recap** | Concerts, festivals, awards nights, UGT events | Lede, why it matters, key facts (who, where, when, crowd if officially stated), highlights (our own reporting or our photos), reactions, what's next (next date, tickets) | 400–700 words | Our own events are our advantage: link the next UGT date and tickets. Crowd numbers only from the organiser |
| **4.6 Sports-entertainment crossover** | Athletes at shows, celebrity matches, anthems, halftime acts, athlete–artist relationships | Lede, why it matters, key facts, background on both sides, reactions, what's next | 300–500 words | No betting odds, tips or bookmaker names, ever (no-gambling rule). The match result comes from the official body |
| **4.7 Explainer ("What we know")** | Beefs, breakups, cancellations, a confusing week | Key facts box first, what happened, timeline (dated entries, each linked), what we don't know, what's next | 500–900 words | Good for search. "What we don't know" stops the AI filling gaps |
| **4.8 Developing / live updates** | Awards nights, festival weekends, big ongoing stories | A "Latest:" line under the headline, then timestamped entries newest first, plus the key-facts box | Grows over time | Use LiveBlogPosting schema. A host opens and closes it |

**Template rule for the engine:** each template is a code object `{storyType, requiredSections[], optionalSections[], minWords, maxWords, needsKeyFacts, hostOnlyEventTypes[]}` in a new `lib/server/news-engine/templates.ts`. The Gatekeeper checks that the required sections exist and the length is inside the range.

---

## 5. LATEST and TRENDING

### 5.1 Latest
- **Definition:** Every public story thread, newest first, by its **last substantive time**.
- **The time used:**
  - `lastMajorAt = max(datePublished, last substantive update)`.
  - A substantive update means a new fact id (section 2, role 8). Typo fixes and image swaps never count.
- **Bump limit:** a thread can move back to the top at most once every 3 hours. This stops one developing story from hogging the river.
- **Labels:**
  - "NEW" for under 60 minutes since first publication.
  - "UPDATED hh:mm" when it was bumped by an update.
  - "DEVELOPING" for breaking shorts not yet grown into full stories.
  - Otherwise "x min ago" or "x h ago", then the date after 24 hours.
- **One row per thread.** Never show both the old and the updated version.
- **Per edition:** KE, EA and Global each get their own Latest. A story tagged into two editions appears in both.

### 5.2 Trending
- **Definition:** The stories readers are actually reading right now, weighted toward the last few hours and toward stories that are speeding up.
- **Formula, per thread `s`, per edition, computed every 10 minutes:**
  ```
  reads(s,h)   = counted reads of any URL in thread s during hour h (last 24 hours only)
  decayed(s)   = Σ_h reads(s,h) × 0.5^(ageHours(h) / 6)        // half-life 6 hours
  velocity(s)  = max(0, reads in last 2h − reads in the 2h before that)
  trend(s)     = decayed(s) + 1.5 × velocity(s)
  eligible if  : reads in last 24h ≥ 20, story is public, and not held for host review
  ```
  - Sort by `trend`, then take the top 5, at most 2 per entity, so one celebrity cannot fill the list.
  - If fewer than 5 stories are eligible, fill the rest from today's `rankTrending` (freshness plus corroboration, `lib/shared/news-ranking.ts`).
- **De-duplicated by story:** reads of the breaking short, the full version and any live page all add up to the one thread, and the newest URL is shown.
- **Privacy-safe counting on the Cloudflare free tier:**
  - One small beacon (`POST /api/news/read {threadId, edition}`) fires after the story has been visible for 10 seconds or scrolled 50%. That filters bounces and most bots.
  - **Not stored:** cookies, user ids, IP addresses or user agents.
  - The server only adds 1 to a counter row `(thread_id, edition, hour)` in the existing database.
  - Repeats are limited in the browser: one count per story per tab session (sessionStorage, wrapped in try/catch). The server uses the existing per-device rate limit (`rateLimit(key, n, win, req)`, per CLAUDE.md, the public-endpoint tier).
  - Admin sessions and known bot user agents are not counted.
  - Rows older than 8 days are deleted.
  - Each beacon is one Worker request. If traffic approaches the free-tier daily request limit, switch to counting 1 in N reads and multiplying by N. The ranking stays correct and the cost stays at zero.
- **Never shown:** raw view numbers, or "hot" or flame-icon labels on host-review, death or health stories.

### 5.3 Where they appear
| Place | Latest | Trending |
|---|---|---|
| News home (per edition) | The main "Latest" river (thumbnail, headline, edition tag, time) | "Trending now", top 5, numbered |
| Story page, end | "Latest in `<edition>`", 3 items | "Trending", 3 items |
| Site home (events side) | A 3-item news strip | n/a |
| Person pages (later) | "Latest on `<Name>`" | n/a |
| Daily digest (later) | Yesterday's top stories | Top 5 by trend at 07:00 EAT |

---

## 6. BREAKING FLOW

**Detection** (exists in `lib/server/news-engine/breaking.ts`; keep it, with three changes):
- **Signals today:**
  - Velocity: 3 or more independent outlets in 30 minutes (weight 0.45).
  - Recency: under 60 minutes (weight 0.25).
  - Watch-list entity (weight 0.3).
  - The optional cheap-model opinion (weight 0.25).
  - A proposal is filed at a score of 0.8 or more.
- **Add:**
  1. **First-party signal:** a post on a high-priority entity's official channel counts as a strong velocity signal on its own. That covers the artist announcing it before any outlet does.
  2. **Reader spike:** a thread whose read velocity triples in an hour is flagged to hosts as "readers are piling in", even without new outlet reports.
  3. The **knowledge-base priority** replaces the hard-coded watch-list.
- **Never breaking by machine:** deaths, health, arrests or legal matters, and anything with a minor flag. These can only become breaking if a host starts it by hand.

**Host approval UX** (admin desk and phone):
- **Alert:** an email exists today (max 3 an hour). Add an admin web push to the hosts' phones (build-spec Release 6).
- **The alert card shows:**
  - The proposed headline.
  - The fact list with sources.
  - The score and why (for example "4 outlets in 22 min + Bien is high priority").
  - The risk flags.
  - The editions it would show in.
- **One-tap buttons:**
  - **Approve banner**
  - **Approve banner + push**
  - **Publish as normal story** (no banner)
  - **Hold** (keep as a draft)
  - **Reject** (with a reason chip: "not big enough", "not verified", "sensitive", "duplicate")
- The approving host is recorded (`approveBreakingProposal`, `breaking.ts:260`).
- A proposal nobody acts on expires after 3 hours (`PROPOSAL_TTL_MS`, as today). Consider 60 minutes, because breaking news that waits 3 hours is not breaking (decision D7).
- Rejection reasons are stored and reviewed monthly to tune the weights. Today these decisions are stored but never used.

**Banner:**
- One CMS-driven bar for the reader's edition (build-spec Release 2).
- The "BREAKING" label lasts **2 hours**. The bar then turns into "LATEST: `<headline>`" until 4 hours, then disappears. Never show a stale "Breaking".
- Only one banner at a time per edition. A newer approval replaces the old one.

**Push cadence caps** (enforced in code, not by memory):
- At most **3 public pushes a day per edition**, at least **90 minutes apart**.
- **One push per story thread.** A second push on the same thread needs a genuinely new fact *and* a new host approval, and still counts toward the cap.
- **Quiet hours 22:00–07:00 EAT.** Only a host can override, with an explicit "send during quiet hours" tick.
- **Topic opt-in** at subscribe time: Music, Celebs, Events, Charts. The edition comes from the reader's choice.
- **Watch opt-outs:** if one push loses more than 1% of subscribers, alert the owner.

---

## 7. SOURCES

### 7.1 What we have now
- **RSS (about 40 feeds, `ENGINE_FEEDS`):**
  - Kenya: Standard (entertainment and sport), Nation, Tuko (entertainment and sport), Capital FM, Kenyans.co.ke, Ghafla.
  - Uganda: Matooke, Nile Post, SoftPower, Bigeye, Independent.
  - Tanzania: BBC Swahili, Daily News, Global Publishers.
  - Rwanda, Burundi, South Sudan, Somalia, Ethiopia: one or two each.
  - Global: BBC, BBC Sport, the Guardian (5 feeds), NME, Penske titles (6), Pitchfork, NotJustOk, The NATIVE.
- **Apple Music:** top 10 most-played songs in 14 markets.
- **GDELT:** entertainment queries, but only for the older discovery lane, not the engine.
- **YouTube:** one channel (NPR Music).
- **X:** one generic search, off unless `X_BEARER_TOKEN` is set. It shows links only and never feeds the engine.

### 7.2 Failures and gaps seen
- **No public RSS** (3 Dec 2026): Pulse Kenya, Mpasho, Citizen Digital, The Star (KE), Daily Monitor, Mwananchi, The Citizen (TZ), New Times (RW), AP Entertainment. These are among the busiest Kenyan celebrity desks.
- **Feed depth:**
  - Only 15 items per feed are kept, so busy feeds can lose stories between runs.
  - The 36-hour window drops slower stories.
- **Not enough first-party sources:** nothing watches the artists' or labels' own channels. That makes the engine slower than the blogs and blind to the original source.
- **Fake independence:** Kenyan blogs re-report each other and the same viral post. This is fixed by the copycat check in section 2 (role 3).
- **X and GDELT are not wired into the engine.**

### 7.3 Recommended additions

| Addition | What for | Cost / key | Notes |
|---|---|---|---|
| **Official artist and label YouTube channels** (public channel RSS, `youtube.com/feeds/videos.xml?channel_id=…`) | First-party releases, videos, announcements | Free, **no key** | Channel ids come from knowledge-base `officialAccounts`. Start with the top 50 KE/EA acts. This is the single best upgrade |
| **YouTube trending in Kenya** (Data API `videos.list chart=mostPopular regionCode=KE`, also UG, TZ; music category) | Trend signal and "what Kenya is watching" | **Owner's free Google API key**; uses a tiny part of the free daily quota | Signal only. We embed the official video and never re-upload it |
| **Kenyan gossip-heavy outlets without RSS** (Mpasho, Pulse Kenya, The Star, Citizen Digital, Nairobi News, Radio Jambo, Kiss/Classic digital, Bongo5, Mwananchi) via their public news sitemaps or Google News search RSS | **Discovery only**: spot that something is happening, then look for first-party or independent confirmation | Free, no key | Store title, link and time only. Never their text or photos. They never count as more than one source together if they cite each other. **Owner decision D3**, because the memory notes say scraping is the owner's call |
| **Google Trends daily trending searches, Kenya** (public RSS) | Trend signal | Free, no key | Signal only. Never a source of facts |
| **X: per-entity official accounts** instead of one generic query | First-party posts | **Owner's X API key** (paid tiers only for meaningful volume) | Optional. YouTube and the tip line cover most of this for free |
| **Tip line** ("Got a tip?" form plus WhatsApp link) | Exclusives | Free | Goes to a host-only queue, never auto-published, never paid for. Tipster details are stored apart from the story and admin-only (Data Protection Act) |
| **UGT's own events, lineups and photos** | Our own reporting | Free | Our strongest original content. Feeds the Event recap template |
| **Organiser and award-body sites** (Groove Awards, AFRIMA, MTV MAMAs, festival sites) | Official results and lineups | Free | Where RSS exists, add it. Otherwise discovery only |
| **Raise feed depth** from 15 to 30 items, and keep 72 hours for threads | Fewer missed stories | Free | Small change in `collect-news-feeds.py:96` |
| **Spotify / Boomplay / Audiomack charts** | Wider chart coverage | No free official API for most | Later. Do not scrape chart pages without the owner's decision |

**Needs owner keys or owner action:** Google API key (YouTube trending), X bearer token (optional), the WhatsApp Channel URL, and a decision on sitemap discovery of outlets without RSS (D3).

---

## 8. THE READER FLOW (phone first)

### 8.1 The path we are designing for
```
Open site or tap a push/WhatsApp link
  → News home (my edition)
      → Trending now (top 5)  or  Latest river (scroll)
          → Story
              → "More on <Name>" / Trending / Latest
              → Next story (swipe or tap "Next")
              → Related UGT event → tickets
              → "Get alerts" card (WhatsApp Channel / push, choose topics)
```
Every step is a real link with its own URL (CLAUDE.md: one crawlable URL per page).

### 8.2 News home, top to bottom on a phone
1. **Breaking bar.** Only when a host approved it, and only for this edition.
2. **Edition switch:** KENYA | EAST AFRICA | GLOBAL (build-spec Release 2).
3. **Lead story.** Large 16:9 licensed image, name-first headline, one-line dek. Refreshed every 2–4 hours on a busy day.
4. **3–4 secondary stories.** Image cards, mixed desks (the existing `selectNewsFront` diversity rule).
5. **Trending now.** Numbered 1–5, text-first with small thumbnails.
6. **Latest river.** The heart of the "mega-blog" feel. A dense, endless list: thumbnail, headline, edition tag, label (NEW / UPDATED / DEVELOPING), time ago. Load more on scroll, with a real "Next page" link underneath for crawlers.
7. **Video rail.** Embedded official music videos and our own clips. Tap to load, so no video data is used until the reader asks.
8. **Charts module.** This week's #1 per edition and the biggest mover. Links to the chart story.
9. **Events and tickets module.** The next UGT events, with "Get tickets".
10. **"Got a tip?"** and **"Get alerts"** cards.

### 8.3 The story page, top to bottom
Kicker (edition + type), headline, dek, byline row with one clear time ("Updated hh:mm" only after a real update), 16:9 hero with caption and credit, key-facts box, body (short paragraphs, a subhead every 3–4 paragraphs), one "Read also" after paragraph 4, then:
- Reactions and embeds.
- What's next.
- Sources and corrections.
- More on `<Name>`.
- Related UGT event.
- Trending (3).
- Latest (3).
- Alerts card.

### 8.4 How it should *behave* like a mega-blog, in our own look
- **Density and rhythm,** not imitation:
  - Many short image-led items.
  - Constant fresh timestamps.
  - Names prominent in every headline.
  - Every story leads somewhere next.
- **Our identity:** UGT tokens and type (build-spec Release 3): magenta primary, the light header, our own card shapes and our own red only for LIVE/BREAKING.
- **Do not copy** any brand's colours, logo style, layout signatures, section names or slogans.
- **Speed:**
  - Mid-range Android on mobile data. Lazy-load everything below the hero.
  - Reserve image space so nothing jumps.
  - Load embeds only on tap.

### 8.5 What to remove
- **"X is in the news, with N outlets…" fact briefs** (`buildFactBrief` output) from public pages. They describe coverage instead of the story. Keep them as private desk notes only.
- **Brief stubs and short publisher briefs** in public lists (build-spec Release 2 full-length rule). The exception is labelled DEVELOPING breaking shorts (decision D6).
- **The raw X links list** (`getKenyaXLinks` display). It reads as unfinished and sends readers away.
- **The 15-country dropdown,** replaced by three editions (build-spec).
- **Related stories switched off in news mode** (`app/news/[slug]/page.tsx:86`). Turn it on, fed by entity ids.
- **Headline-prefix "Breaking:" heuristics.** Only the host-approved flag shows a banner.
- **Any "Breaking" label older than 2 hours.**

---

## 9. LEGAL & ETHICS guardrails for gossip in Kenya

This is not legal advice. Before launch, the owner should have a Kenyan media lawyer review the host-only list and the corrections policy (decision D9).

**Why it matters.** Kenyan courts have recently made bloggers pay real money for defamatory posts. Research A cites KSh 6M against Edgar Obare (Nov 2025), KSh 3.3M for a Facebook post (Jun 2025), and Nonini's win against Ezekiel Mutua. The Computer Misuse and Cybercrimes Act's false-publication sections have been used against bloggers. The 2025 Media Council of Kenya Code explicitly covers bloggers and digital publishers.

| Law / code | What it means for us | How the engine enforces it |
|---|---|---|
| **Defamation Act** | Never publish a damaging claim we cannot stand behind. Truth, fair attribution and right of reply are our defences | Every claim has a fact id with a source. Attribution wording. **Allegations of crime, infidelity, sexuality, illness or money troubles are always host-only.** Negative stories carry "We have reached out to `<Name>`'s team" and the host must tick that this was done |
| **Data Protection Act 2019** | Private individuals have privacy rights. Children get extra protection | No private individuals' names, faces, addresses, phone numbers or DMs unless they are central to the story, consented, and a host approves. **Never publish leaked DMs or screenshots of private people.** Blur bystanders in our photos. Tip-line data is admin-only and deleted after 90 days unless it is needed for a story |
| **Children** (Data Protection Act, Children Act, MCK Code 2025 child-protection provisions) | Never identify a child in a sensitive context | The knowledge base never names celebrity children. Any minor flag means host-only. No child's face in custody, health, abuse or family-dispute stories |
| **Computer Misuse and Cybercrimes Act (false publication)** | Do not spread false information, especially death or arrest rumours | Deaths need 3 outlets *and* a host (today's rule). Death or arrest rumours are never amplified or "debunked" with the rumour in the headline. No "reports suggest" without naming the report. Nothing from a single source is published |
| **MCK Code of Conduct 2025** | Accuracy, fairness, right of reply, corrections, separating opinion and sponsored content, protecting vulnerable people | Type labels (News / Explainer / Charts / Opinion). Sponsored content clearly marked and never written by the engine. A /corrections page plus "Report an error" on every story. Corrections logged |
| **Copyright** (and the owner's rule) | Our words only. Sources are facts with links | The Writer never sees source text. 12-word overlap check. Licensed, credited images only. Embed, never re-upload |
| **No gambling** (owner rule) | No betting content at all | `ENGINE_BLOCKED` at intake and at publish. No odds, tips or bookmaker names in crossover stories |

**Corrections policy (code plus page):**
- Fix substantive errors fast. Add a dated "Correction:" note at the bottom, plus a top notice for serious errors, and update `dateModified`.
- **Never silently delete.** Take a story down only for legal or safety reasons, by a host, with a logged reason.
- Every correction is logged with the claim pattern that failed. Hosts review the log monthly and tighten the rules where needed.

**AI and bylines:** stories carry Eugine Micah or Lucy Ogunde as byline, with the disclosure line "Drafted with AI assistance, reviewed and edited by `<Name>`" (build-spec Release 2). See decision D1 on whether every story needs a host's review before it goes live.

---

## 10. Phased rollout and owner decisions

### 10.1 This week (3–10 December): safety and structure
These do not need new keys and they make everything after them safer.
1. **Route, don't drop.** Sensitive titles flow to the desk with a reason instead of vanishing. The host-only list is expanded to allegations, private persons, minors, health and legal matters (Fact Checker risk screen, Gatekeeper).
2. **Headline lint and name-first style** in the Gatekeeper.
3. **Story templates as code** (`templates.ts`): Breaking short, Celebrity, Music release, Chart move, Explainer. The Writer prompt is updated to fill sections, including why it matters, key facts and what's next.
4. **Writer sees facts, not source text:** a Tier 1 fact extraction step with fact ids.
5. **Thread model, part 1:** replace the 24-hour subject block with entity plus event-type threads, and send updates to the desk as suggested updates (no auto-update yet).
6. **Read counter and real Trending** (section 5), with the fallback to today's ranking.
7. **Chart stories only on meaningful change.**
8. **Push caps, quiet hours and the one-push-per-thread rule** in code. Breaking label expiry at 2 hours.
9. **/corrections page, "Report an error" link and the corrections log.**
10. **Remove** fact-brief pages, the X link list and stale breaking from public view. Turn on related stories.

### 10.2 Weeks 2–4: knowledge and context
- **Entity knowledge base:** table, seed of ~150 KE/EA/global names, aliases, host review screen.
- **Context Researcher** and the full Celebrity, Event recap, Crossover and Explainer templates.
- **Official YouTube channel feeds** for the top 50 acts.
- **YouTube trending in Kenya,** once the owner's Google key is in.
- **Copycat check** in corroboration.
- **Follow-up Agent, part 2:** auto-update low-risk threads in place (new tour date, new chart position), with "Updated" labels and `dateModified`.
- **Tip line** into a host-only queue.
- **Breaking:** first-party and reader-spike signals, host approval card with one-tap actions and reason chips.
- **Raise feed depth** to 30 items and 72-hour threads.

### 10.3 Weeks 5–8: reach and retention
- Person pages (`/news/people/<slug>`) fed by entity ids, with ProfilePage/Person schema where appropriate.
- Live-updates format for awards nights and festivals.
- WhatsApp Channel cards and X post drafts per story, with UTM tags.
- The "Urban News in 5" daily digest page at 07:30 EAT, the Friday chart wrap and the Thursday "Weekend lineup".
- Topic opt-in at push subscribe, and the opt-out alarm.
- Monthly tuning: breaking rejection reasons, corrections log and trending quality.
- Consider raising the daily cap (D5).

### 10.4 Later (needs owner keys, budget or legal review)
- X per-entity official accounts (owner's X key).
- More charts (Spotify, Boomplay, Audiomack) when a permitted data route exists.
- Discovery from outlets without RSS through sitemaps, if approved (D3).

### 10.5 Owner decisions needed

| # | Decision | Our suggestion |
|---|---|---|
| **D1** | Does **every** story need a host's review before it goes live (build-spec Release 2), or may low-risk, well-sourced stories auto-publish under a host byline with the AI disclosure, as the engine does today? | Auto-publish only low-risk types (music release, chart move, event recap with first-party sources). Everything else goes to a host |
| **D2** | Approve the expanded host-only list: allegations, relationships, pregnancies, health, money, legal matters, private people, minors, deaths | Yes, all of them |
| **D3** | May the Scout read public news sitemaps or Google News search feeds of outlets without RSS, for **discovery only** (titles and links, never text or photos)? | Yes, for discovery only. Remove any outlet that objects |
| **D4** | Provide a Google API key (YouTube trending) and decide on an X key | Google key yes. X later |
| **D5** | Raise the daily cap from 30 stories once quality is proven? | Keep 30 for 4 weeks, then review the corrections log and consider 60 |
| **D6** | Allow labelled 80–200-word DEVELOPING breaking shorts in public lists, even though public lists otherwise require 600+ words? | Yes, for up to 6 hours. After that the story grows to full length or leaves the lists |
| **D7** | How long a breaking proposal waits for a host before it expires | 60 minutes instead of 3 hours |
| **D8** | Push cap per edition per day, and the quiet-hours window | 3 a day, 90 minutes apart, quiet 22:00–07:00 EAT |
| **D9** | A Kenyan media lawyer reviews the host-only list, the corrections policy and the right-of-reply wording | Yes, before the gossip templates go fully live |
| **D10** | The WhatsApp Channel URL, the tip-line WhatsApp number, and who answers tips | The hosts, with tips handled in the admin desk |
| **D11** | AI budget per month and how it splits between Writer (strong) and the cheap roles | About 80% Writer, 20% cheap roles, inside the existing monthly budget |
