# LEkanBitzPlus Ride — WhatsApp Booking Bot

A WhatsApp bot for a bike-based ride and package-pickup service in Akure. Customers message your WhatsApp Business number, tap through a simple menu, and their booking gets sent straight to your dispatch number.

**Cost:** ₦0 to build/host at this scale. The Meta WhatsApp Cloud API itself is free to use — you only start paying per-conversation once you exceed Meta's monthly free tier (currently generous for a small local business; check current thresholds in Meta's dashboard since these change).

---

## What you'll need

1. A Facebook account (to create a Meta Developer account)
2. A phone number that is **not already active on WhatsApp** (you'll dedicate it to the business — can be a new SIM or a Google Voice-style virtual number)
3. About 30–45 minutes for first-time setup

---

## Step 1 — Create your Meta App

1. Go to https://developers.facebook.com and log in
2. Click **My Apps → Create App**
3. Choose **"Other"** → **"Business"** as the app type
4. Name it "LEkanBitzPlus Ride" and create it
5. On the app dashboard, find **WhatsApp** in the product list and click **Set Up**

## Step 2 — Get your test credentials

In the WhatsApp → API Setup screen you'll see:
- A **temporary access token** (valid 24 hours — good for testing)
- A **Phone Number ID**
- A **WhatsApp Business Account ID**
- A free Meta test number you can message immediately to try the flow

Copy these into your `.env` file (see `.env.example` in this project).

## Step 3 — Deploy the bot (free hosting)

The bot needs to run somewhere reachable by the internet so Meta can send it messages. **Render's free tier** works well for this:

1. Push this project to a GitHub repo (or use Render's "deploy from folder" option)
2. On https://render.com, click **New → Web Service**, connect the repo
3. Set:
   - Build command: `npm install`
   - Start command: `npm start`
4. Add your `.env` values under **Environment → Environment Variables**
5. Deploy. Render gives you a URL like `https://lekanbitzplus-bot.onrender.com`

> Note: Render's free tier "sleeps" after inactivity and takes a few seconds to wake on the next message — fine for a small business starting out. Upgrade to a paid instance later if booking volume grows.

## Step 4 — Connect the webhook

1. Back in Meta's WhatsApp → Configuration screen, click **Edit** on the Webhook
2. Callback URL: `https://YOUR-RENDER-URL/webhook`
3. Verify token: use the same value you set as `VERIFY_TOKEN` in your `.env`
4. Subscribe to the **messages** field

## Step 5 — Test it

Message your Meta test number on WhatsApp with "hi". You should get the LEkanBitzPlus menu with buttons for **Book a Ride**, **Package Pickup**, and **Talk to Support**.

## Step 6 — Go live with your real business number

The test number only works with numbers you manually add as testers. To let *any* customer message you:

1. In WhatsApp → API Setup, click **Add Phone Number**
2. Enter your dedicated business number and verify it via SMS/call
3. Complete **Meta Business Verification** (submit basic business details — usually approved within a few days)
4. Once verified, generate a **permanent access token** (System User token) to replace the 24-hour temporary one in your `.env`

## Step 7 — Set up your dispatch number

Set `DISPATCH_PHONE_NUMBER` in `.env` to the WhatsApp number you (or your dispatcher) will personally monitor for incoming booking alerts, in the format `234XXXXXXXXXX`.

---

## How the conversation flows

```
Customer texts "hi"
  → Main menu: Book a Ride / Package Pickup / Talk to Support

Book a Ride:
  → Pickup location → Drop-off location → Confirm (YES)
  → Customer gets confirmation; dispatch number gets full alert

Package Pickup:
  → Pickup location → Drop-off location → Item description
  → Recipient phone → Confirm (YES)
  → Customer gets confirmation; dispatch number gets full alert
```

Customers can type **menu** at any point to restart.

---

## Extending this later

- Swap the in-memory session store (`sessions` Map in `index.js`) for a real database (e.g. Postgres/MongoDB) once you have concurrent users at scale, since in-memory sessions reset if the server restarts.
- Add rider location sharing using WhatsApp's location message type.
- Add a "Track my delivery" flow that looks up order status from a simple database.
- Approve a WhatsApp message template with Meta so you can proactively notify customers (e.g. "Your rider is 5 minutes away") outside the 24-hour session window.
