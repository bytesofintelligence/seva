# SEVA: App Store submission, field by field

Everything here is in **App Store Connect → Apps → SEVA**. Copy the text exactly; character limits are noted and already checked.

---

## Step 0. Before you start (do these first)

### 0a. Upload a fresh iOS build (recommended)
Build 1 contains the app code from **29 December**. The newer code (the notch fix for "Offer to Help" / "Choose amount", Jalaram support, whole-item pledges and so on) reaches phones as an instant update, but **only from the second time the app is opened**. Apple's reviewer will probably open it once, see the old code, and could hit the old notch bug, where the ✕ can't be tapped. That alone can get an app rejected.

A new build (build 2) has today's code built in, so the reviewer sees the current app straight away. It keeps receiving instant updates exactly like build 1. Steps:
1. Ask Claude to run the iOS build (about 20–30 minutes on Expo's servers).
2. Then run `npx eas-cli submit -p ios --latest` (same as last time). It appears in TestFlight about 10–30 minutes later, after Apple's processing.
3. Select **build 2** in step 5 below.

### 0b. Make an account the reviewer can safely delete
Apple checks that account deletion works (guideline 5.1.1(v)). So the reviewer doesn't delete your demo accounts, give them a spare one:
1. On your phone, sign out, tap **Get Started** and sign up as a **Volunteer** with `seva.app108+review.delete@gmail.com` (it arrives in your seva.app108 inbox). Use a password you'll put in the review notes.
2. Enter the verification code and fill in the profile with anything sensible (e.g. name "Delete Test", phone 07700 900999, location London).
3. Sign out.

### 0c. iPhone screenshots
See **Step 6**. You need 3–8 iPhone screenshots before you can submit.

---

## Step 1. App Information (left menu → General → App Information)

| Field | Enter |
|---|---|
| Name (30) | `SEVA: Volunteer & Give` |
| Subtitle (30) | `Volunteer and sponsor locally` |
| Primary category | **Lifestyle** |
| Secondary category | leave empty |
| Content rights | **Yes**, "it contains, shows or accesses third-party content, and I have the necessary rights". (Charities' own posts and photos, plus free-licence Unsplash photos in the demo.) |
| Age rating | Click **Edit** next to Age Rating and answer as in **Step 3**. |

> If the name is rejected as "already in use", use `SEVA - Volunteer & Give` or `SEVA: Volunteer Locally`.

---

## Step 2. Pricing and Availability (left menu)
- **Price:** Free (£0.00).
- **Availability:** click **Edit** → deselect all → tick **United Kingdom** only. (Pledges use UK bank transfers and Gift Aid; this matches Google Play.)
- **Tax category:** leave the default.

---

## Step 3. Age rating questionnaire
Answer honestly. Everything is **None / No** except User-Generated Content:

| Question | Answer |
|---|---|
| Parental controls | No |
| Age assurance | No |
| Unrestricted web access | No (links only open specific pages: Maps, the charity's website, privacy policy) |
| **User-generated content** | **Yes** (charities post opportunities and photos; volunteers write a bio and answers) |
| Messaging and chat | No (there's no chat between users) |
| Advertising | No |
| Medical or treatment information | None |
| Health or wellness topics | None |
| Profanity or crude humour | None |
| Horror or fear themes | None |
| Mature or suggestive themes | None |
| Alcohol, tobacco or drug use or references | None |
| Sexual content or nudity | None |
| Violence (cartoon, realistic, graphic) | None |
| Simulated gambling / contests / loot boxes | None / No |
| Guns or other weapons | None |

Apple then shows the resulting rating. Our Terms say users must be 18+. If the screen offers to **set a higher age rating**, you may choose **18+**, but it isn't required: sign-up already asks people to accept the Terms.

---

## Step 4. App Privacy (left menu → Trust and Safety → App Privacy)

**Privacy Policy URL:** `https://sites.google.com/view/seva-app108/privacy-policy`
**User Privacy Choices URL** (optional): `https://sites.google.com/view/seva-app108/delete-your-account`

Click **Get Started** → "Do you or your third-party partners collect data from this app?" → **Yes, we collect data from this app**.

Tick these data types:

| Apple category | Data type | What it is in SEVA |
|---|---|---|
| Contact Info | **Name** | Account name |
| Contact Info | **Email Address** | Sign-in |
| Contact Info | **Phone Number** | Volunteers' phone, so charities can reach them |
| Contact Info | **Physical Address** | Gift Aid declarations; charity address |
| Financial Info | **Other Financial Info** | Charity bank details (shown to supporters who pledge) |
| Purchases | **Purchase History** | Sponsorship pledges (records of what someone pledged) |
| User Content | **Photos or Videos** | Profile photos, charity logos, opportunity and item photos |
| User Content | **Other User Content** | Bio, skills, area, answers sent to charities, charity posts |
| Identifiers | **User ID** | Account ID and SEVA ID |

Do **not** tick: Health, Fitness, Location (the area is typed in, not read from the phone), Sensitive Info, Contacts, Emails or Text Messages, Audio, Gameplay, Customer Support, Browsing History, Search History, Device ID, Usage Data, Diagnostics, Other Data.

Then, **for each data type you ticked**, Apple asks three things. The answers are the same for all of them:
1. How is it used? → tick **App Functionality** only.
2. Is it linked to the user's identity? → **Yes**.
3. Is it used for tracking? → **No**.

Click **Publish** when done.

---

## Step 5. The version page (left menu → iOS App → 1.0 Prepare for Submission)

### Screenshots
Upload into the **iPhone 6.9" Display** box (see Step 6). The smaller iPhone sizes are filled in from these automatically. There's no iPad box because the app is iPhone-only.

### Promotional Text (170)
```
Find local volunteering, sign up in a tap and bring friends along. See exactly what charities need this week, and sponsor it directly. Seva means selfless service.
```

### Description (4000)
```
Seva (सेवा) means selfless service. SEVA brings volunteers and local charities together in one simple place, so giving your time or support takes a few taps instead of a string of emails.

Like the marigolds in a welcome garland, every volunteer is a petal. Many petals, one bloom.

FOR VOLUNTEERS

• Browse opportunities: see what charities need help with, when and where, with photos, what to bring and what's needed. Search, or filter by things like "good for families", "no car needed" or "from home".
• Sign up in a tap: offer to help, bring friends or family along, and get confirmed by the charity's coordinator. Come once or every week, there's no commitment.
• Your schedule in one place: see what's confirmed and coming up, change how many of you are coming, and add sessions to your phone's calendar.
• Your SEVA ID: a volunteer card with your photo and ID number, to show when you arrive.
• Sponsor what's needed: charities list exactly what they need, from this Friday's hot food to winter coats and blankets. Choose how many to sponsor, then pay the charity directly by bank transfer, with Gift Aid if you're a UK taxpayer. SEVA never handles your money.

FOR CHARITIES

• Post opportunities: one-off events or weekly sessions, with photos, requirements, delivery routes, and either a fixed number of places or "extra hands welcome".
• Manage sign-ups: accept volunteers, see who's coming at a glance, pause sign-ups, and note people who signed up by phone.
• Pin what matters: put your most important session at the top for everyone.
• Your volunteers: see their skills and keep track of the people who turn up for you.
• Sponsorship: list what you need, with photos and why it helps, and follow pledges through to "received". Your bank details are shown only to supporters who have pledged.

SAFE BY DESIGN

• Charities are checked and approved before they can post.
• Volunteers' details are shared only with the charities they sign up to help.
• Report anything that isn't right. Volunteers can hide a charity, and charities can block a volunteer.
• You can delete your account at any time, in the app.

SEVA is new, and we're building it with the people who use it. If something could be better, tell us at seva.app108@gmail.com. Your feedback shapes what comes next.
```

### Keywords (100, comma-separated, no spaces)
```
volunteer,volunteering,charity,donate,sponsor,community,food,homeless,soup kitchen,gift aid,local
```

### Support URL
`https://sites.google.com/view/seva-app108/home`

### Marketing URL (optional)
`https://sites.google.com/view/seva-app108/home`

### Version
`1.0.0` (should already match the build)

### Copyright
`2026 Yash Shah`

### Build
Click **Add Build** → choose **build 2** (or build 1 if you skip Step 0a). Export compliance won't be asked: the app already declares that it uses no non-exempt encryption.

### App Review Information

**Sign-in required:** ✅ ticked

- **User name:** `seva.app108+review.volunteer@gmail.com`
- **Password:** (the volunteer review account's password)

**Contact information:**
- First name: `Yash`
- Last name: `Shah`
- Phone number: your mobile in international format, e.g. `+44 7xxx xxxxxx`
- Email: `seva.app108@gmail.com`

**Notes** (paste this, and fill in the three passwords):
```
Thank you for reviewing SEVA. SEVA connects volunteers with UK charities: volunteers find and sign up for sessions, and can sponsor items a charity needs.

DEMO ACCOUNTS
1) Volunteer (filled in above): seva.app108+review.volunteer@gmail.com / [VOLUNTEER PASSWORD]
2) Charity coordinator: seva.app108+review.charity@gmail.com / [CHARITY PASSWORD]
3) Spare account for testing deletion: seva.app108+review.delete@gmail.com / [DELETE PASSWORD]

PLEASE NOTE: the charity account shows a real UK registered charity (Jalaram Soup Kitchen, charity no. 1104605) whose volunteers are testing the app at the same time. Please feel free to look around everything, and to create, edit and delete your own test session or sponsorship item, but please do not delete the existing sessions or items, or use "Delete account" on accounts 1 and 2. Account 3 is there for you to delete.

WHERE THINGS ARE
- Sign in: on the welcome screen, tap "Already have an account? Sign in".
- Volunteer: Browse tab (opportunities; the pinned card is the charity's weekly session) > tap one > "Offer to Help". Schedule tab: sign-ups, add to calendar. Donate tab: items charities need. Profile (photo, top right): SEVA ID, How to use SEVA, Delete account.
- Coordinator: Dashboard (+ button to post a session or weekly series; tap a card to see sign-ups and accept them). Sponsors tab: items and pledges.
- Account deletion: profile (photo, top right) > "Delete account" at the bottom. It deletes the account permanently, in the app.
- Safety (guideline 1.2): "Report this ..." link on every opportunity, charity and volunteer page. Volunteers can hide a charity (charity page > "Hide this charity"). Coordinators can block a volunteer (volunteer's page > "Block this volunteer"). Hidden and blocked lists can be undone from the profile. New charity accounts can't post until we approve them.

MONEY
SEVA never takes or processes payments. When a volunteer sponsors an item, the app records the pledge and shows the registered charity's own bank details and a reference; the person pays the charity directly from their own banking app, outside SEVA. There are no in-app purchases, subscriptions or digital goods.

PERMISSIONS
Calendar (write-only): used only when the volunteer taps "Add to calendar". Photos: the system photo picker, used only when choosing a profile photo, charity logo or session photo.
```

### Version release
Choose **Manually release this version** (so you choose the moment it goes live after approval). Or **Automatically release** if you'd rather not wait.

Then click **Add for Review** (top right) → **Submit to App Review**.

---

## Step 6. iPhone screenshots at the exact size

Apple needs portrait screenshots for the **6.9" display** at one of these sizes:
- **1320 × 2868** (iPhone 16 Pro Max, 17 Pro Max)
- **1290 × 2796** (iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus)

**Easiest way:**
1. On your sister's iPhone (TestFlight SEVA, after the latest update), sign in with the **review** accounts so the screens show the Jalaram demo.
2. Take a screenshot with **side button + volume up** on each screen:
   1. Browse (with the pinned Friday feed card at the top)
   2. An opportunity page (the Friday feed)
   3. Offer to Help sheet (with the "how many of you" number)
   4. Schedule
   5. SEVA ID (profile → View SEVA ID)
   6. Donate tab
   7. Coordinator dashboard (sign in as the charity)
   8. A sponsorship item with pledges (coordinator)
3. AirDrop them to your Mac and put them in `assets/store/screenshots/ios/`.
4. Ask Claude to make them App Store-ready. Any recent iPhone's screenshots (e.g. 1179 × 2556 on a 15/16 Pro, 1170 × 2532 on a 12/13/14) can be scaled cleanly to **1290 × 2796**, because the shapes are almost identical.

Before taking them: full battery or a neat time like 9:41 looks tidy, but isn't required. Don't use the Android screenshots: Apple rejects screenshots that show another platform.

---

## Step 7. After you submit
- Status goes **Waiting for Review → In Review → Pending Developer Release** (or **Ready for Distribution** if automatic). Usually 1–2 days.
- If Apple rejects it, the message appears in **App Review** (Resolution Center). Paste it to Claude: most issues are fixed with an instant update and a reply, without a new build.
- Once live, the app is at `apps.apple.com` under SEVA. Testers on TestFlight can keep using TestFlight or switch to the store version.
- Later updates: app-code changes go out as instant updates (no review). Changes to permissions, icons, `app.json` or new native packages need a new build and a new App Store version.
