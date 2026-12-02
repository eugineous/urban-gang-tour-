# Urban News story-by-story ledger · 2 December 2026

Local working ledger for the editorial audit. Branch: `local/urban-news-editorial-review`. Base: `d5ac5e5`, which was still `origin/main` at census time.
Nothing here is committed, pushed or deployed.
There is one row per canonical URL, and rows list defects only.
All revisions carry `updatedAt` 2026-12-02T19:07:16Z. Their original `publishedAt`, `sourceDate`, IDs and URLs are unchanged, and a script checks this against `HEAD`.

## Census (2 Dec 2026, about 21:45 EAT)

| Source | Rows | Notes |
| --- | --- | --- |
| Live `/sitemap.xml` | 57 news URLs | 28 `/news/brief/...` and 29 `/news/:slug` |
| Live `/feed.xml` | 51 links | No article outside the sitemap set |
| `data/urban-news-reports.json` | 28 | 25 are in the sitemap. 3 are reachable but unlisted because they have no photo. |
| `data/urban-news-public-backup.json` | 3 | 2Baba stories |
| `data/urban-news-local-briefs.json` | 10 | Legacy one-paragraph briefs |
| `urban-news-feeds` branch (`be834c7`) | 19 unique | Includes **6 new 2Baba track stories published 1–2 Dec** |
| Database chart articles | 29 | Up from 14 on 1 Dec |

The deduplicated total is **76 article URLs**.
- The live `/api/news/health` returned **404** at census time. The handoff saw 503. Confirm the route before treating this as an outage.
- The handoff files arrived in `Downloads` after the census and were used from there.

## Code changes that support the repairs

- **Update dates.** Optional `updatedAt` is accepted only if it falls after publication and isn't in the future (`briefUpdatedAt` and `briefModifiedAt`).
  - Where it shows: a visible "Updated" line, JSON-LD `dateModified`, OG `modifiedTime`, and sitemap `lastModified`.
  - This replaces the patch's unvalidated `updatedAt||publishedAt`.
  - It also fixes the patch's unclosed JSX expression on the "Updated" line, which would not have compiled.
- **Archive repairs file (from the patch).** `data/urban-news-archive-repairs.json` adds editorial overrides by ID for Git-backed archive stories.
  - It now holds the 3 patch revisions plus 6 new ones.
  - The patch had dated its revisions 30 Nov, but they were never released, so they are re-dated to this revision.
- **Thin archive pages (from the patch).** Pages that aren't full reports are now `noindex` and labelled "From the newsroom archive."
- **Catalogue restriction.**
  - The patch's `news-music-evidence.py` drops per-track lyric-page stories. Album stories now need a joint performer credit and a copyright line.
  - On top of that, `publish-news-edition.py` adds a one-story-per-album gate across every archived edition.
- **Photos (from the patch).** Two new Commons portraits of 2Baba, used by the patch revisions.

## A. Bundled editorial reports

| ID | Story | Defect | Fix | Evidence | State |
| --- | --- | --- | --- | --- | --- |
| 94df24b6 | Shujaa, Dubai | Reported only the 17–14 opening loss. Shujaa then won the title. | New headline. Final 24–17 against SCA, the pool run, the semi-final and the scorers. The 2027 SVNS 2 Nairobi leg is at Talanta on 23–24 Jan. | KRU 30 Nov; World Rugby advisory 1048373 | Fixed |
| 42074ec2 | Sawe shortlist | Said the ceremony was "scheduled". Superseded by the result. | Marked update with the outcome. Added Kiptum's 2:00:35 old record and Kejelcha's record debut. | World Athletics 17 and 29 Nov | Fixed |
| a718e862 | Sawe wins award | None | — | All claims confirmed by World Athletics 29 Nov | Verified |
| 690495ad | Thunder out of BAL race | "Taylor" misspelled (correct is **Tylor**). The BAL history line was wrong. Quote attribution was unverified. | Name fixed in text and photo alt. History now reads: hosted and won the qualifiers in 2024 and 2025, played the BAL in 2025 and 2026. Added the date and Patriots' title. Quote attributed to Kawowo. | FIBA profile; Kawowo 27 Nov; Eye Radio 30 Nov | Fixed |
| 684a6f87 | Bien, "How Can I Forget" | Second paragraph was meta commentary | Replaced with dated single and chart context | Apple Music; K24 9 Oct | Fixed |
| ad20f3c2 | Bien leads Kenya chart | Remy Baggins called a writer (he is a producer). Earlier single date missing. The Rimbui writing credit is unverifiable. Ended in boilerplate. | Credits corrected. Single date of 9 Oct added. Rimbui removed. Soundcharts' 2 Dec No. 1 added. | K24 review; Apple Music; Soundcharts | Fixed. The 27 Nov ChartStats rank can't be fetched (JS-rendered). |
| 163a61ca | Fancy Fingers | The "Father Studies" link pointed to a single track | Album URL fixed (link-only fix, no update date) | Apple Music album 1591551816 | Fixed |
| 88128ce5 | Otile Brown EP | Only reference was a Bien article. Earlier releases weren't mentioned. | "Kwa Neema" single on 23 Oct. "Like That" first appeared on *Grace*. Apple and Deezer references. | Apple Music; Deezer | Fixed |
| bf1531db | Khaligraph, "Prototype" | **"One Time" is Virusi Mbaya's song**, not Khaligraph's | Removed. Gym video sourced to Pulse. | K24 (Matenjagwo tracklist); Pulse 29 Oct | Fixed |
| 942a2115 | Gikomba documentary | Second paragraph vague | Added the June 2026 Nairobi premiere | Tunga; The Star 13 Jul | Fixed. The Guardian line wasn't re-checked (site blocked). |
| 97de27e2 | To Catch a Dream | None | — | The Nest, 6 Feb 2015 | Verified |
| 2d14c932 | Maasai collar | "Kenyan reporting" is unattributed (minor) | — | — | Open, minor |
| 058a8319 | Kanga | None | — | Stanley Museum PDF; Museum of African Art, Belgrade | Verified |
| 4e5dfc9c | Chepkirui, New York | None | — | NBC Sports results; AP | Verified |
| 9c5d1586 | Lamu festival | Swimming events not in the 2026 programme | Removed swimmers | KNA 28 Nov | Fixed |
| 288a0d5b | Linyerera exhibition | None. The agent's "no trace" verdict was wrong. | — | In Nairobi and Nairobi Now pages fetched directly | Verified |
| 2f466a40 | Sisibo Marathon | None. Tuwei is paraphrased, not quoted. | — | Citizen; The Star | Verified |
| cee91c0b | Crescent on the Road | None | — | HapaKenya 23 Nov | Verified |
| 52ba5e86 | Kenyan Fashion Story | No outcome coverage found | — | Citizen 1 Oct | Accurate when published |
| 9c3d13ee | Lupita, *The Odyssey* | None | — | NBCUniversal 5 Nov | Verified |
| 1c87bd1d | Kodong Klan | One paragraph, written in the future tense. "Backed by Sunquick" was misleading (Kenya Breweries was main sponsor). Concert outcome missing. | Rewritten as a report on what happened, including the pyrotechnics injuries. The hospital detail is attributed to a fan quoted by Citizen. | K24 30 Nov; Citizen 30 Nov; KBC; Music In Africa | Fixed. **Sensitive: needs owner sign-off before release.** Still no photo, so it stays unlisted and noindex. |
| bea1c1bd | Ibraah, "Usela" | Duplicated "Tse Monate" detail | Added the album *1B* (50 tracks, 16 Oct) and the move to Oyaa Gang | Mwananchi | Fixed. The 27 Nov rank rests on Apple's feed that day. |
| 9f9808d7 | Somali archive | `sourceHeadline` is our own headline (internal only, not rendered). No photo. | — | — | Open, minor |
| 3d086ab8 | "Tse Monate" | Same internal `sourceHeadline` issue | — | 30 Oct release confirmed | Verified |
| 58d98c64 | Racheal Magoola | Repetitive, no date, future tense | Rewritten with the 27 Nov concert outcome, performers and foundation launch. Photo alt spelling changed to "Racheal". | Matooke Republic 29 Nov; Pulse UG; Nile Post | Fixed |
| 2ca8f47a | Nikita Kering | Filler. The agent doubted the studio visit. | Visit confirmed by the cited TNX and Mpasho pages. Exchange programme detail added from HapaKenya. | TNX; Mpasho; HapaKenya 12 Nov | Fixed |
| 188911d5 | Aar Maanta | "The photo shows the artist." was filler | Removed (minor, no update date) | — | Fixed |
| 7bfe2523 | Nyatiti | String count stated as fact. Filler third paragraph. | "Traditionally eight strings." KITFest context added. | KITFest listing | Fixed |

## B. 2Baba, *Oldest Young Man* (`data/urban-news-archive-repairs.json`)

The 3 patch rewrites (fdfd3dec, 918e3fc6, 0487cc38) were checked against their cited sources:
- TheRadar's producer credits, its 03:02 GMT No. 5 snapshot and the 15-song count
- Premium Times' earlier 16-track report
- Arise on "Mental" (18 Sep) and the 2020 album *Warriors*

The 6 newer track stories (54e99a3b Special Love, 9d87062c Pim Pim Pim, 68ff06c1 Location, db2e6dea Yeye Things, 26fab8c8 Loyal, aeabf3d6 Kogbagidi) had these defects:
- "2Baba & Kunmie puts…" and "2Baba & Kunmie's 15-track release" (the album is 2Baba's alone)
- A reference to "Kiss" (the track is "Blow Me a Kiss")
- Identical tracklist filler

Each now has a short factual entry with its distinct producer or guest credit (TheRadar, Arise).

**Owner decision:** these are still nine stories about one album. Consider removing the six track stories from listings while keeping their URLs readable.

## C. Legacy one-paragraph briefs

839a4258, 2ec27a4c, b8df1158, 1c7cb6d9, 3d9f979d, 9252d3f5, 08adc1e5, c2519a49.
- URLs stay readable. With the patch they are now `noindex` and labelled as archive.
- Not rewritten, because the sources hold no evidence beyond the headline.

## D. Database chart articles (29, `/news/:slug`)

These are two-sentence automatic stories with no image and a duplicated source line.
- **Out of market for a Kenya-first desk:** US ×4, UK ×3, Kazakhstan ×2, India ×2, Sweden and the Netherlands. Mostly seasonal Christmas catalogue songs.
- **Duplicates:** the GTA VI "Flower in a Hurricane" story appears twice.

They need **owner action in Control Room** (retract or correct), plus a decision on narrowing the automated chart policy. Neither can be done from Git.

## Second pass: adversarial fact-check

The fact-check ran 94 agents.
- **Method:** Each of the 25 rewritten stories had a facts reviewer and an evidence/overclaim reviewer. Every substantive finding then went to an independent refuter.
- **Outcome:** 41 findings survived refutation across 17 stories. 4 were refuted, and 8 stories were clean.

All 41 are applied (`apply-repairs-2.ts`).

| Area | Correction |
| --- | --- |
| Track title | The 2Baba/Mavo track is **"Kiss"** in Apple's catalogue (`itunes.apple.com/lookup?id=6832381363`). TheRadar and Arise call it "Blow Me a Kiss". Fixed in fdfd3dec and 9d87062c. |
| "First of All" (918e3fc6) | The rewrite had the song's order reversed. It opens with the prisoner-and-chain image, then the greeting. "Rules" became "who controls the remote". The runtime is 3:46, the album's longest track (from Apple's catalogue). |
| Stories rewritten after the event | Shujaa, Kodong, Magoola and Thunder now carry an explicit "Editor's note" or "Update, 2 December" line. Lamu is now in the past tense. Bien's 2 Dec Soundcharts line is a marked update. |
| Kodong (1c87bd1d) | The hospital claim is now attributed to Citizen's report of eyewitness videos on X, not to a "concertgoer quoted". The primary source moved to K24's statement article. |
| Credits | "Vumaala" (not "Vumala"). Album styled **M.A.S.K OFF**. "I'll Be Okay" producers are Bien and Remy Baggins per Apple, with BGRZ per K24. Mursal and Hudeydi are "musicians", not "singers". |
| Overclaims removed | Nyatiti strings (five to eight; eight is usual in Kenya), and the nyatiti-centred headline. The Grace "Like That" is no longer called an earlier version. The Magoola Foundation was "formally launched" (it has run for about 15 years). The Apple chart period is now stated as undisclosed. The Guardian line now says Luca's shop "served as backstage". |
| Sources | The six 2Baba track stories now credit TheRadar's credit report as primary source instead of lyric pages. Magoola now credits the 29 Nov recap. |

## Verification

| Check | Result |
| --- | --- |
| Structural script (IDs and original publish times locked; update dates after publication; policy filter; duplicates; 16 corrected-error patterns absent) | Pass: 28 reports and 9 repairs |
| `tsc --noEmit --incremental false` (Node 24.22.3) | Pass |
| ESLint on touched files | 0 errors. One `<img>` warning, already present on `main`. |
| Vitest, 11 news suites (incl. new update-date test) | 60/60 pass |
| Vitest, broad news-related run (37 files) | 205 pass, 5 failed under heavy machine load. The 3 affected files pass 53/53 when run alone. |
| Python catalogue gate (uv Python 3.12, offline fixture) | 4/4 pass. A control run against `HEAD`'s publisher fails the two album-gate checks, so they really test the new rule. |
