# Sprint Helper workflow rules

Only the rules that can change your results. Match these conventions when setting up your board.

## Points & progress

| Feature | What you need to know | Example |
| --- | --- | --- |
| **List-top points** | Reads assigned points from `( )` and completed points from `[ ]` in card titles. Assigned appears first. | `(5) Fix login [2]` → **5 assigned / 2 completed**. |
| **Members Burndown** | Counts actual completed points from `[ ]` or `{ }` in card titles. Done-list cards count toward card completion without altering point totals. | A card `(3) Fix login` in a Done list counts as **1 completed card**, but **0 completed points** until points are logged. |
| **Done-list detection** | Uses name matching, not a Trello status. Avoid `Not Done` and `Incomplete` for active work—they also match. | Recognized names include `Done`, `Done-Closed`, `Done-Accepted in Test`, `Verified` and `Released`. |
| **Not Sure exclusion** | Use `Not Sure` in list names. Members Burndown excludes these lists by default **only from member rows**, not the four summary cards. | `Dheeraj Not Sure`, `Ishan Not Sure`. Uncheck the option to include them. |
| **Shared-card points** | Each assigned member gets the card’s full points; they are not divided between members. | A 5-point card assigned to two developers contributes **5 to each**, but only **5 to the team total**. |

## Cards that may be missing from results

| Feature | What gets excluded | Example |
| --- | --- | --- |
| **Points, Attention & reports** | Cards named exactly `Release` or `Template card` are treated as housekeeping cards. Case and point brackets are ignored. | `(2) Template card` is excluded. `Release login fix` is not excluded by this name rule. |
| **Cards List & EOW** | Also exclude cards assigned to **every board member**. On a single-member board, this includes ordinary cards assigned to that member. | A card assigned to all 6 members will not appear in these two features. |

## Attention filters

| Check | Matching rule | Example |
| --- | --- | --- |
| **Missing required comments** | Looks for your names as **H1, H2 or H3 headings across comments**, not plain text or description text. Any missing heading makes the card match. Case is ignored; common variants are accepted. | Required: `Tech Design, Test Cases, Branch`. `TESTCASES` and `Branches` match; missing Tech Design still keeps the card in results. |
| **Missing checklists** | Any missing checklist name makes the card match. Case and extra spaces are ignored. | Required: `Process, Impact`. A card with only Process still appears. |
| **Points mismatch** | Matches unequal assigned/completed values. Cards missing either value are excluded; zero is a valid value. | `(5) Task [2]` matches. `(5) Task` does not. |
| **Points Logged but Still in Todo** | Assigned and completed points are equal, but the list name has `Todo`, `Doing` or `Not Sure`. | `(5) Task [5]` in `Dheeraj Doing` matches. In `Done` it does not. |
| **Large Cards** | Assigned points are **exceeding** defined limit, not equal to it. The limit is 5 until you change it, and is kept for all boards. | Limit 5: `(8) Task` matches. `(5) Task` does not. |
| **Missing Labels** | The card has no label at all: no product, dev or other board label. One label of any kind is enough to skip it. | A card with only a dev label is not shown. |

## EOW Update

| Rule | How it affects your report | Example |
| --- | --- | --- |
| **Week selection** | Includes assigned cards with a due date, creation date, last activity or comment date in the selected week. This does not identify who did the work. | Another person comments on your assigned card this week → it can appear in your EOW. |
| **Category priority** | First match wins: **Hotfix label → Dev-Ops title ending → UI/UX → Client Requests/Critical label → Release Tasks**. You can edit the draft. | A card labelled Hotfix and UI goes under **Hotfix**. |
| **Category examples** | Dev-Ops checks the title ending. UI/UX checks title, labels or list. Features checks labels. | `Fix pipeline #dev-ops` → Dev-Ops; `UI` label → Stabilization; `Critical` label → Features. |
| **Previous release work** | EOW loads the current board. Add previous-board tasks manually; dated board names do not import them. | A week spans two release boards → review the older board and add its tasks to the draft. |

## Quick View (Peek Out)

| Feature | Matching rule | Example |
| --- | --- | --- |
| **Description / Scope** | Renders full markdown formatting with nested list indentation. The copy button in the top-right copies the structured scope directly to your clipboard. | Nested `-` or `*` bullets preserve indentation level in plain text and rich clipboard. |
| **Checklists & Comments** | Shows card checklists in column 1 (including Test Cases) and required comment headings (`Tech Design, Branch`) in column 2, with status checkmarks. | A card missing the `Branch` comment heading is flagged before opening the card. |

## Google Sheets Integration

| Rule | What you need to know | Example |
| --- | --- | --- |
| **Webhook setup** | Enter your Google Apps Script Deployment ID or Webhook URL in extension **Settings** (⚙️). | Saved globally across boards. |
| **Sheet tab confirmation** | The sheet name you enter must match the target tab in your Google Spreadsheet. Always confirm the name before pushing. | `02 September 2026` |
| **Payload format** | Sends an HTTP POST JSON request with `sheetName` and `developers` metrics (`completed`, `remaining`, `assigned`). | `{ "sheetName": "02 September 2026", "developers": [...] }` |
| **Expected responses** | Your script should return `SUCCESS: ...` on completion or `ERROR: ...` on failure. | `SUCCESS: Updated '02 September 2026'` |

## Export Cards

| Rule | What you need to know | Example |
| --- | --- | --- |
| **Launch points** | Open from the Members Burndown modal (**Export Cards** button) or the board three-dots (`...`) menu under **Export as Excel**. | Interactive sheet designer opens with live matching cards count. |
| **Column customization** | Drag column cards horizontally to reorder. Rename headers, choose Trello field sources (List, Title, Story Points, Due Date, Labels, Members, etc.), and select data format (`String`, `Devs`, `Custom`). | Set column to `Custom` and enter options like `High, Medium, Low`. |
| **Product Owner & CS Owner** | Product Owner dropdown options automatically extract from labels ending in a dot (`.`). Custom dropdown options can be configured directly in the column card. | Label `Prapti.` extracts `Prapti` as a PO option. |
| **Live Preview & Formats** | Generates a 20-card live preview table reflecting customized order and dropdown selections. Export as modern Excel (`.xlsx`), legacy Excel (`.xls`), or CSV (`.csv`) with native Data Validation dropdown selectors supported across LibreOffice Calc, Excel, and Google Sheets. When selecting or downloading CSV with custom Dtype columns active, a warning confirms that plain text CSV does not support interactive dropdown selectors. | Click **Download Excel (.xlsx)** (or **Download Spreadsheet**) or use dropdown for format choice. |
| **Exclusions & Filters** | Use the Settings (⚙️) tab in the header to filter out specific lists, members, labels, or Not Sure lists from the exported cards. Also configure sort order and group line breaks. | Uncheck lists or members to omit them from the generated sheet. |
| **Guide Tour & Zoom** | Interactive 3-step tour with floating draggable stepper pill. If screen resolution is high or zoomed in, it automatically defaults to and enforces Step View only to keep tooltips neat and prevent overlapping. | On zoomed screens, navigates Step 1 -> Step 2 -> Step 3 without Show All clutter. |



