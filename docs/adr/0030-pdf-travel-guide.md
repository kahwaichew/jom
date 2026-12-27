# 0030. PDF travel guide: Claude writes the words once, code draws the page

Date: 2026-12-23 · Status: Accepted

## Context
Phase 4 of the roadmap: one long PDF page per trip that looks like a travel agency's guide, with a short description of each place, pictures and reminders. Chew shared two guides made by hand (Yunnan and Da Nang), chose the Da Nang one as the style, and asked for the traveller to choose the guide's language. The plan itself has only a one-line note per stop, in English.

## Decision
- **Claude writes only the words.** One call (Haiku 5.5, well under US$0.01) returns the title, "before you go" cards, a safety reminder, a special section when a serious risk runs through the trip (altitude), each day's theme and notes, and each place's name, introduction and tip in the chosen language. Times, order, tickets and hotels are printed from the plan, so the guide can't disagree with it. Places are sent as p1, p2 and mapped back by code.
- **Where they come from** (for entry, time and plug notes) is read from the flight there. The Guide tab asks only when the plan has no such flight.
- **1 AI edit per language**, after the cost sheet, given back on failure. The text is kept in `trip_guides` (one row per trip and language). Making and downloading the PDF is free, for the owner and members. The basic guide comes from the plan's own notes, in English, also free. The Guide tab keeps the two apart, Basic and Full, and asks for a language only in Full; each PDF made stays while switching (changed Dec 27 after a tester lost one by making the other).
- **History and culture.** Each place can have a story of one or two sentences, empty where there is none (added Dec 27 after a tester asked). Claude is given the first 700 characters of the sight's Wikipedia article, matched by name and location, so that history doesn't rest on its memory. It retells them in its own words. Without Wikipedia the guide is still written.
- **Plan changes don't break a guide.** Text is stored by place, and by a key of each day's contents. A changed day or new place falls back to the plan's own words, and the Guide tab says so.
- **English and Simplified Chinese first.** A language is an entry in `types.ts`, its fixed words in `labels.ts` and a font in `fonts.ts`.
- **Drawn with react-pdf on the server.** Real text and links, a page exactly as tall as its content, and no browser to run. PDF readers refuse pages over 14,400 points, so a very long trip continues on another long page, split between days.
- **Whole font files, not web subsets.** Subsets are separate fonts, so a line could break inside "Bếp" or before "。". Chinese guides use one font for everything.
- **Photos from Wikimedia Commons.** They are free and may be saved in a file with credit. Google's terms allow neither storing its photos nor using them without a fee per view (ADR 0022). A sight's photo must be named after it and be taken near it, or lead a Wikipedia article located there. Dish photos must come from an article about food, and are labelled as general. Only CC0, public domain, CC BY and CC BY-SA are used, credited at the end. Photos rated by Commons reviewers (featured, quality, valued) come first and make the cover (Dec 27); sights with more photos nearby than one answer holds are searched once more for them.

## Options rejected
- Headless Chromium on Vercel: large, slow to start, and page breaks for very tall pages are awkward.
- The browser's print dialog: no control of page height on iPhone, and no file to share.
- Writing descriptions while planning: every plan would pay for text that many trips never use, in one language only.

## Consequences
- Small restaurants and shops usually have no photo. Letting travellers add their own is a natural next step.
- Wikimedia counts requests per server address. Lookups are cached for a month, a busy answer stops further lookups, and the Guide tab offers to try again. `WIKIMEDIA_ACCESS_TOKEN` raises the allowance.
- Entry rules come from Claude's knowledge, so the entry card always says to check the official site.
- Scripts neither font has (Thai, Arabic) are left out of local names; the English name stays.
- The fonts add about 34 MB to that one function.
