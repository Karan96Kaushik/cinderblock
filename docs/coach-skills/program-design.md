# Program-design skill: evidence and sources

The prompt text lives in [lib/coach-skills/program-design.ts](../../lib/coach-skills/program-design.ts):

- `PROGRAM_DESIGN_SKILL` (~2.5k tokens) is the full skill for the Pro model, used by the onboarding head-coach review.
- `PROGRAM_DESIGN_SKILL_LITE` (~600 tokens) is the short rule set for Flash, used by live onboarding revisions and the coach chat.

This note records why each rule says what it says. If you change a number in the skill, update it here, and make sure the lite skill never contradicts the full one.

Skill version: 2026-12-20.

## How to read the confidence column

- **Strong:** several meta-analyses or a position stand agree.
- **Moderate:** one meta-analysis, or meta-analyses with wide intervals.
- **Practice:** expert consensus or coaching convention; not directly tested.

Some primary papers were behind paywalls or blocked automated fetching. In those cases the figures come from abstracts and secondary summaries, marked *secondary*. Check the full text before quoting an exact figure externally.

## Rules and evidence

| Rule in the skill | Evidence | Confidence |
|---|---|---|
| Any resistance training beats none; at least 2 sessions a week | ACSM 2026 position stand (Med Sci Sports Exerc 2026;58(4):851–872), an overview of reviews covering 137 studies and 30,000+ participants: the biggest gains come from going from nothing to something. WHO 2020: muscle strengthening on 2+ days for adults; varied multicomponent work emphasising balance and strength on 3+ days for 65+. *ACSM details secondary.* | Strong |
| Each muscle about twice a week; frequency matters little once volume is matched | Schoenfeld et al. 2016: twice a week beat once a week. Later volume-equated meta-analyses and reviews found no clear frequency effect for hypertrophy, so frequency is a tool for spreading volume. Pelland et al. 2024: frequency shows a clearer effect on strength than on hypertrophy. | Strong |
| Weekly sets by experience (6–10 / 10–14 / 12–20), cap about 20; assisting muscle counts 0.5 | Pelland et al. 2024 meta-regressions (67 studies, 2,058 participants) use fractional set counting: hypertrophy keeps rising with sets, with diminishing returns, while strength plateaus at low volume. Data above about 40 weekly sets are thin. The per-session analysis found diminishing returns past about 11 fractional sets per muscle per session for hypertrophy. The bands and the cap of 20 are a conservative onboarding choice: new members recover less well and adherence matters more. ACSM 2026 summaries cite 10+ weekly sets per muscle for growth. *Thresholds secondary.* | Moderate (bands are Practice) |
| Minimum dose about 4 sets per muscle per week | Iversen et al. 2021, "No Time to Lift?": at least 4 weekly sets per muscle at 6–15 RM; weekly volume matters more than frequency. | Moderate |
| Machines and free weights equal for hypertrophy; strength is specific to the tool | Haugen et al. 2023 (13 studies, 1,016 participants): no difference in hypertrophy; free-weight training improved free-weight strength tests more. | Strong |
| Favour full range and long muscle lengths | Wolf et al. 2023: full range beats partial range for hypertrophy, likely because of muscle length. A later meta-analysis found training at long lengths better for overall hypertrophy (small effect, ES about 0.28). Lengthened partials look promising but the intervals are wide. Kept as a tie-breaker, not a rule. | Moderate |
| Rear-delt work in any plan that presses; hamstrings get a leg curl as well as a hinge; at most two same-pattern compounds per session | Hamstrings do two jobs (hip extension and knee flexion), and the long-length evidence above favours seated leg curls for their knee-flexion role. Rows and pulldowns load the rear delts lightly compared with direct work. The two-compound cap stops plans stacking redundant presses or rows that tire the same assisting muscles (front delts, triceps, biceps) for little extra gain on the target. Added after reviewing coach-built plans that had three presses in a row, no leg curl and no rear-delt work. | Practice |
| Compounds first | Nunes et al. 2021: no effect of order on hypertrophy, and none on strength overall; multi-joint lifts gain more strength when done first. *Subgroup figures secondary.* Also follows from fatigue and safety on heavy lifts. | Moderate + Practice |
| Hypertrophy across about 5–30 reps; heavy loads for maximal strength | Schoenfeld et al. 2017: hypertrophy similar across loads, 1RM strength better with high loads. Lopez et al. 2021 network meta-analysis (sets to failure): hypertrophy independent of load; strength best with ≤8RM. Grgic et al. 2020: same at the fibre level. | Strong |
| Default rep ranges per exercise type | Practical defaults inside the range above, chosen for safety (fewer very low-rep sets for novices), time and joint comfort. | Practice |
| Close to failure, not to failure; one target per phase: 3 RIR (weeks 1–2), 2 RIR (3–6), 1 RIR (week 7; 2 for beginners, 65+ and injuries), 4+ RIR (lighter week) | Robinson et al. 2024 meta-regression: hypertrophy improves as sets end closer to failure; strength similar across a wide range of RIR. Refalo et al. 2023: possibly non-linear benefit near failure. ACSM 2026 summaries: absolute failure unnecessary, about 2–3 RIR sufficient. NSCA 2019 (older adults): failure adds no known benefit. *ACSM/NSCA details secondary.* The exact step per phase is a coaching choice, kept to one number so a plan never gives two targets for one week. | Strong (phase steps are Practice) |
| Rest at least 60 s; little extra growth beyond about 90 s; longer for heavy compounds | Singer et al. 2024 Bayesian meta-analysis (9 studies): a small advantage for rest over 60 s; no appreciable difference beyond 90 s. The longer rests for heavy lifts preserve performance and safety. | Moderate |
| Supersets and similar methods halve session time | Iversen et al. 2021: supersets, drop sets and rest-pause roughly halve training time at similar volume, probably better for hypertrophy than maximal strength. | Moderate |
| Tempo is not prescribed | Schoenfeld et al. 2015: repetition durations of 0.5–8 s give similar hypertrophy; very slow reps (>10 s) are worse. The skill only asks for controlled lowering. | Moderate |
| Double progression; deload every 4–8 weeks, halve sets for 5–7 days | Bell et al. 2023 Delphi consensus defines deloads as planned periods of reduced training stress, usually by cutting volume. Real-world deloads last 5–7 days (PeerJ 2024). Double progression and the 4–8 week interval are coaching convention, as is repeating weeks 3–8 from week 9. | Practice |
| Women: same principles | Roberts, Nuckols & Krieger 2020: similar relative hypertrophy and lower-body strength gains; women gain more relative upper-body strength. Refalo et al. 2025: relative size gains similar. | Strong |
| Older adults: 2–3 days, machines first, balance, power, no failure | NSCA 2019 position statement (Fragala et al.): individualised programs, 2–3 sessions a week, progressing toward about 80% 1RM, power work, machines as a starting point for frail or new exercisers. WHO 2020: multicomponent balance and strength work. *NSCA figures secondary; sources differ on 2–3 vs 3 sessions.* | Strong |
| Lifting and cardio are compatible; separate hard legs from hard runs | Schumann et al. 2022: concurrent training does not compromise whole-muscle hypertrophy or maximal strength; explosive strength may suffer when done in the same session. Lundberg et al. 2022: a small fibre-level penalty, mainly with running rather than cycling. | Strong |
| Fat loss: keep lifting, moderate volume, add steps | Meta-analyses show resistance training limits muscle loss during calorie restriction, including in older adults with obesity. A 2022 meta-regression found that a deficit of about 500 kcal/day blunts lean-mass gain but not strength gain. | Moderate |
| Pain up to about 3/10 that settles by the next day; modify, don't push through; refer red flags | The pain-monitoring model (Silbernagel et al. 2007, tendinopathy): loading with tolerable pain gave good outcomes. The knee osteoarthritis literature uses 0–2 safe, 3–5 acceptable, ≥6 a risk. The skill uses a more conservative 3/10 because it is unsupervised. Red-flag referral is standard practice. | Moderate + Practice |
| Joint-specific swaps (knee, back, shoulder, elbow, wrist) | Common rehabilitation and coaching practice: reduce range, change angle or grip, use support or single-leg work. Not tested as a package. | Practice |
| Specific warm-up; stretching optional | Iversen et al. 2021: limit warm-ups to exercise-specific ramp sets and stretch only if flexibility is a goal. | Moderate |

## Why Flash gets a shorter skill

Flash runs on every onboarding answer and every chat turn, where speed matters more than depth. The lite skill keeps only the numbers that most often go wrong in generated plans: split choice, weekly sets, rep ranges, effort, rest, progression and pain handling. It drops the reasoning and edge cases. The Pro review then audits the finished plan against the full skill.

## Sources

- ACSM position stand 2026: [ACSM announcement](https://acsm.org/science-spotlight-acsm-releases-new-position-stand-on-resistance-training/) · [MSSE full text](https://www.ovid.com/jnls/acsm-msse/fulltext/10.1249/mss.0000000000003897~american-college-of-sports-medicine-position-stand) · secondary summaries: [Newswise](https://www.newswise.com/articles/acsm-unveils-landmark-2026-resistance-training-guidelines-first-update-in-17-years), [Move Your Bones](https://www.moveyourbonespt.com/blog/2026-acsm-resistance-training-guidelines), [FitCraft](https://getfitcraft.com/science/acsm-2026-resistance-training-guidelines)
- WHO 2020 guidelines: [WHO Europe fact sheet](https://www.who.int/europe/news-room/fact-sheets/item/physical-activity) · [BJSM summary (PMC7719906)](https://pmc.ncbi.nlm.nih.gov/articles/7719906/)
- Pelland et al. 2024, weekly volume and frequency: [SportRxiv](https://sportrxiv.org/index.php/server/preprint/download/460/967/908) · [ResearchGate](https://www.researchgate.net/publication/384628335_The_Resistance_Training_Dose-Response_Meta-Regressions_Exploring_the_Effects_of_Weekly_Volume_and_Frequency_on_Muscle_Hypertrophy_and_Strength_Gain) · per-session volume: [SportRxiv 537](https://sportrxiv.org/index.php/server/preprint/view/537)
- Schoenfeld et al. 2016, frequency: [PubMed 27102172](https://pubmed.ncbi.nlm.nih.gov/27102172/) · volume-equated frequency: [PubMed 30558493](https://www.pubmed.gov/30558493/) · [PubMed 30236847](https://pubmed.ncbi.nlm.nih.gov/30236847/)
- Iversen et al. 2021, time-efficient training: [PMC8449772](https://pmc.ncbi.nlm.nih.gov/articles/PMC8449772)
- Haugen et al. 2023, free weights vs machines: [PMC10426227](https://pmc.ncbi.nlm.nih.gov/articles/PMC10426227/)
- Range of motion and muscle length: [Wolf et al. 2023, PubMed 36662126](https://pubmed.ncbi.nlm.nih.gov/36662126/) · [Ulster meta-analysis](https://pure.ulster.ac.uk/en/publications/muscle-hypertrophy-from-partial-repetition-at-long-vs-short-muscl/) · [Stronger by Science on ROM](https://www.strongerbyscience.com/rom)
- Nunes et al. 2021, exercise order: [PubMed 32077380](https://pubmed.ncbi.nlm.nih.gov/32077380/)
- Load: [Schoenfeld et al. 2017, PubMed 28834797](https://pubmed.ncbi.nlm.nih.gov/28834797/) · [Lopez et al. 2021, PubMed 33433148](https://pubmed.ncbi.nlm.nih.gov/33433148/) · [Grgic et al. 2020, PubMed 33312275](https://pubmed.ncbi.nlm.nih.gov/33312275/)
- Proximity to failure: [Robinson et al. 2024](https://rke.abertay.ac.uk/en/publications/exploring-the-dose-response-relationship-between-estimated-resist/) · [Refalo et al. 2023, Springer](https://link.springer.com/article/10.1007/s40279-022-01784-y)
- Singer et al. 2024, rest intervals: [Frontiers](https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full)
- Schoenfeld et al. 2015, repetition duration: [PubMed 25601394](https://pubmed.ncbi.nlm.nih.gov/25601394/)
- Bell et al. 2023, deloading Delphi: [PMC10511399](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/) · deload practice: [PeerJ 16777](https://peerj.com/articles/16777)
- Sex differences: [Roberts et al. 2020, PubMed 32218059](https://pubmed.ncbi.nlm.nih.gov/32218059/) · [Refalo et al. 2025, PMC11869894](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11869894/)
- NSCA 2019, older adults: [PubMed 31343601](https://pubmed.ncbi.nlm.nih.gov/31343601/)
- Concurrent training: [Schumann et al. 2022, Springer](https://link.springer.com/article/10.1007/s40279-021-01587-7) · [Lundberg et al. 2022, PMC9474354](https://pmc.ncbi.nlm.nih.gov/articles/PMC9474354)
- Energy deficit: [lean-mass meta-regression](https://portal.fis.tum.de/en/publications/energy-deficiency-impairs-resistance-training-gains-in-lean-mass-/) · [older adults with obesity, PMC5946208](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5946208/) · [network meta-analysis 2025](https://www.frontiersin.org/articles/10.3389/fnut.2025.1579024/full)
- Pain monitoring: [JOSPT 2016 knee OA abstract, PubMed 26564575](https://pubmed.ncbi.nlm.nih.gov/26564575/) · [PMC10773405](https://pmc.ncbi.nlm.nih.gov/articles/PMC10773405)
