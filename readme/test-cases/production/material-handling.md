# Material Handling

Page /production Material Handling · Permission `production_bin_manage`

## Sample

| Field | Value |
|---|---|
| Qty | `1000` |
| Bin | a free bin |

## Page features

Table: Root Card · Bin · Qty · Status. Filters: Pending / Register. Search: RC / bin. Table + Card. Page size 100. Print and Relieve on the selected Root Card.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Pending Root Cards show | |
| 2 | Attach Sample qty Root Card to a free bin | Bin occupied. RC on the bin | |
| 3 | Print from Pending | Root Card print opens | |
| 4 | Relieve the attached Root Card | Bin free. RC stays Pending | |
| 5 | Filter Pending / Register | Only matching rows | |
| 6 | Search the Root Card no. | Matching row shows | |
| 7 | Search `zzzz-no-match` | Empty list | |
| 8 | View-only user | Attach / Relieve hidden | |
| 9 | New → Generate Root Card on a computer | RM Coil and Previous Root Card show with dropdown. Machine, Job Card and Bin stay hidden | |
| 10 | Open RM Coil and choose `RM_26_4585_1_8_3`, or scan / type it | Job card and machine fill from that coil. Bin then shows | |
| 11 | Clear, then choose a Previous Root Card | Job card and next-process machine fill. Bin shows after the machine | |
| 12 | On a phone, open Generate Root Card | Scan field only. Machine and Job Card lists stay hidden | |

## API

List `POST /api/production/bin-manage/pending`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "qty": "1000" } ] }
```
