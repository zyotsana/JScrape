# JScrape

Personalised Instagram outreach, built on Google Sheets.

JScrape pulls the bio and latest 3 posts of each Instagram account in a Google Sheet using Instagram's **official Graph API** (Business Discovery), so every outreach message can mention something real and recent about the person.

## How it works

1. Your sheet lists people with their Instagram profile URLs.
2. **JScrape → Fetch next 10** reads the next 10 un-contacted accounts and writes their bio and last 3 captions (with dates and links) into an `IG data` tab.
3. You (or an AI assistant) turn the captions into 4 short details per person: a recent post, an achievement, what they're training for, and past races/challenges.
4. A formula drops those details into your message template, giving a ready-to-send message per row.

It skips anyone already fetched, already messaged, or marked `DO NOT APPROACH`, so each run continues from where the last one stopped.

## Sheet layout

Each list tab (e.g. `Ambassadors`, `Affiliates`) uses:

| Column | Content |
|---|---|
| A | Name |
| B | Instagram URL |
| I | Intro message sent (date, or `DO NOT APPROACH`) |
| L | Recent post mention |
| M | Achievement |
| N | Training for |
| O | Past races / challenges |
| P | Ready-to-send message (formula) |

A `Copy & paste messages` tab holds the message templates (C2 for the first list, C3 for the second).

## Message formula

Put this in P2 and fill down. It replaces the bracketed placeholders in the template:

```
=IF(OR($A2="",$L2=""),"",SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(
'Copy & paste messages'!$C$2,
"[name]",INDEX(SPLIT($A2," "),1)),
"[a mention of something from the last 3 posts from that person]",$L2),
"[mention of 1 sporting achievement on their profile]",$M2),
"[mention of 1 challenge they are training for on their profile]",$N2),
"[mention 1 or 2 previous races/ challenges/ climbs they've done on their profile]",$O2))
```

## Setup

### 1. Instagram and Facebook
1. Switch your Instagram account to a **Creator** or **Business** account.
2. Link it to a **Facebook Page** you admin (Page → Settings → Linked accounts → Instagram).

### 2. Meta developer app
1. At [developers.facebook.com](https://developers.facebook.com), **My Apps → Create App** → use case **Other** → type **Business**.
2. Add the **Instagram** product and choose **API setup with Facebook login**. (Unified login does not support Business Discovery.)

### 3. Access token
1. **Tools → Graph API Explorer**, select your app and **User Token**.
2. Add permissions: `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `business_management`.
3. **Generate Access Token**, approve your Page and Instagram account.
4. Extend it: ⓘ → **Open in Access Token Tool** → **Extend Access Token** (lasts ~60 days).

### 4. Install the script
1. In your Google Sheet: **Extensions → Apps Script**.
2. Replace the contents of `Code.gs` with [`JScrape.gs`](JScrape.gs) and save.
3. Reload the sheet. A **JScrape** menu appears.
4. **JScrape → 1. Save access token**, paste the token, and authorise the script.
5. **JScrape → 2. Test connection**.

## Usage

- **JScrape → Fetch Ambassadors… / Fetch Affiliates…** and enter how many to pull (1–25).
- To retry someone, delete their row in `IG data`.
- The default batch size is `BATCH_SIZE`; lookups are spaced `PAUSE_MS` apart to avoid blocks.
- Renew the token every ~60 days and save it again.

## Limits

- Only **Business/Creator** accounts can be read. Personal or private accounts show as "Not available".
- About 200 API calls per hour.
- Data is a snapshot from fetch time.

## Security

- The token is stored in the script's **user properties**, never in the code. Do not commit tokens to this repository.
- Do not commit sheets or exported data containing other people's details.
