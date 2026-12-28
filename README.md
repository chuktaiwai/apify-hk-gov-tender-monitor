# Hong Kong Government Tender & Procurement Monitor (DATA.GOV.HK)

An Apify Pay-Per-Event (PPE) Actor that fetches, normalizes, and fingerprints live Hong Kong SAR Government tenders, Government Logistics Department (GLD) procurement datasets, contracts, auctions, and open-data updates from **DATA.GOV.HK** in both English (`en`) and Traditional Chinese (`tc`).

Live web portal & continuous hourly diff feed: [https://vps.chuktaiwai.com/hk-tenders/](https://vps.chuktaiwai.com/hk-tenders/)

## What This Actor Extracts

- **DATA.GOV.HK RSS Feeds (EN & TC)**: Live updates from `data_rss_en.xml` and `data_rss_tc.xml`.
- **Government Logistics Department (`hk-gld`) CKAN API (EN & TC)**: Procurement, tender, and auction datasets sorted by latest modification.
- **HK Tender & Procurement CKAN Searches (EN & TC)**: Structured package metadata covering tenders, contracts, quotations, land, and auctions.
- **SHA-256 Content Fingerprints**: Every output record includes a deterministic `sha256` hash so downstream pipelines can detect new or updated notices cleanly.

## Pay-Per-Event Pricing

- **`tender-record`**: **$0.002 USD** per normalized tender/procurement record pushed to the dataset.
- Control your spend with `maxRecords` (default `50`, prefilled `25`), `procurementOnly`, `languages`, and `keywordFilter`.

## Input Example

```json
{
  "languages": ["en", "tc"],
  "includeRss": true,
  "includeCkan": true,
  "procurementOnly": true,
  "keywordFilter": "",
  "maxRecords": 25
}
```

## Local Smoke Test

```bash
node src/main.js --smoke
```

## Mandatory Data Attribution

Data source: **DATA.GOV.HK** (`https://data.gov.hk`). Intellectual property rights in the data are owned by the Government of the Hong Kong Special Administrative Region and Relevant Organisations. Used in accordance with the DATA.GOV.HK Terms of Use.
