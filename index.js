require("dotenv").config();
const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const {
  WHATSAPP_TOKEN,
  WHATSAPP_PHONE_NUMBER_ID,
  VERIFY_TOKEN,
  DISPATCH_PHONE_NUMBER,
  PORT = 3000,
} = process.env;

const GRAPH_URL = `https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`;

// ---- In-memory session store (fine for MVP; swap for a DB later if you scale) ----
const sessions = new Map();

function getSession(from) {
  if (!sessions.has(from)) {
    sessions.set(from, { state: "MAIN_MENU", data: {} });
  }
  return sessions.get(from);
}

function resetSession(from) {
  sessions.set(from, { state: "MAIN_MENU", data: {} });
}

// ---- Sending helpers ----
async function sendText(to, body) {
  await axios.post(
    GRAPH_URL,
    {
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    },
    { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } }
  );
}

async function sendMainMenuButtons(to) {
  await axios.post(
    GRAPH_URL,
    {
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text:
            "Welcome to *LEkanBitzPlus Ride* 🏍️\nBike rides & package pickup around Akure.\n\nWhat would you like to do?",
        },
        action: {
          buttons: [
            { type: "reply", reply: { id: "BOOK_RIDE", title: "Book a Ride" } },
            { type: "reply", reply: { id: "BOOK_PACKAGE", title: "Package Pickup" } },
            { type: "reply", reply: { id: "SUPPORT", title: "Talk to Support" } },
          ],
        },
      },
    },
    { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } }
  );
}

async function notifyDispatch(summary) {
  if (!DISPATCH_PHONE_NUMBER) return;
  await sendText(DISPATCH_PHONE_NUMBER, summary);
}

// ---- Webhook verification (GET) ----
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// ---- Incoming messages (POST) ----
app.post("/webhook", async (req, res) => {
  // Always 200 quickly so Meta doesn't retry/backoff
  res.sendStatus(200);

  try {
    const entry = req.body.entry?.[0];
    const change = entry?.changes?.[0];
    const message = change?.value?.messages?.[0];
    if (!message) return; // could be a status update, ignore

    const from = message.from; // customer's phone number
    const session = getSession(from);

    // Normalize the incoming input: button reply id, or free text
    let input = "";
    if (message.type === "interactive" && message.interactive?.button_reply) {
      input = message.interactive.button_reply.id;
    } else if (message.type === "text") {
      input = message.text.body.trim();
    } else {
      await sendText(from, "Please reply with text, or tap one of the buttons above.");
      return;
    }

    await handleMessage(from, input, session);
  } catch (err) {
    console.error("Error handling webhook:", err?.response?.data || err.message);
  }
});

// ---- Conversation logic ----
async function handleMessage(from, input, session) {
  const lower = input.toLowerCase();

  // Global commands
  if (["hi", "hello", "menu", "start", "restart"].includes(lower)) {
    resetSession(from);
    await sendMainMenuButtons(from);
    return;
  }

  switch (session.state) {
    case "MAIN_MENU": {
      if (input === "BOOK_RIDE" || lower.includes("ride")) {
        session.state = "RIDE_PICKUP";
        session.data = { type: "Ride" };
        await sendText(from, "Great! Where should the rider pick you up? (e.g. 'Alagbaka, near FUTA junction')");
      } else if (input === "BOOK_PACKAGE" || lower.includes("package")) {
        session.state = "PACKAGE_PICKUP";
        session.data = { type: "Package Pickup" };
        await sendText(from, "Sure! Where should we pick up the package? (address or landmark)");
      } else if (input === "SUPPORT" || lower.includes("support")) {
        await sendText(
          from,
          "You can reach our support team directly, or type *menu* to go back and book a ride/package pickup."
        );
      } else {
        await sendMainMenuButtons(from);
      }
      break;
    }

    // ----- RIDE FLOW -----
    case "RIDE_PICKUP": {
      session.data.pickup = input;
      session.state = "RIDE_DROPOFF";
      await sendText(from, "Got it. And where are you headed (drop-off location)?");
      break;
    }
    case "RIDE_DROPOFF": {
      session.data.dropoff = input;
      session.state = "RIDE_CONFIRM";
      await sendText(
        from,
        `Please confirm your ride:\n📍 Pickup: ${session.data.pickup}\n🏁 Drop-off: ${session.data.dropoff}\n\nReply *YES* to confirm or *menu* to cancel.`
      );
      break;
    }
    case "RIDE_CONFIRM": {
      if (lower === "yes") {
        await sendText(
          from,
          "✅ Your ride request has been sent! A rider will be assigned shortly and will contact you on this number."
        );
        await notifyDispatch(
          `🏍️ NEW RIDE REQUEST\nFrom: ${from}\nPickup: ${session.data.pickup}\nDrop-off: ${session.data.dropoff}`
        );
        resetSession(from);
      } else {
        await sendText(from, "No problem. Type *menu* to start over.");
      }
      break;
    }

    // ----- PACKAGE FLOW -----
    case "PACKAGE_PICKUP": {
      session.data.pickup = input;
      session.state = "PACKAGE_DROPOFF";
      await sendText(from, "And where should it be delivered to?");
      break;
    }
    case "PACKAGE_DROPOFF": {
      session.data.dropoff = input;
      session.state = "PACKAGE_DESC";
      await sendText(from, "Briefly describe the package (what it is, approx. size/weight).");
      break;
    }
    case "PACKAGE_DESC": {
      session.data.description = input;
      session.state = "PACKAGE_RECIPIENT";
      await sendText(from, "What's the recipient's phone number?");
      break;
    }
    case "PACKAGE_RECIPIENT": {
      session.data.recipientPhone = input;
      session.state = "PACKAGE_CONFIRM";
      await sendText(
        from,
        `Please confirm this delivery:\n📦 Pickup: ${session.data.pickup}\n🏁 Deliver to: ${session.data.dropoff}\n📝 Item: ${session.data.description}\n📞 Recipient: ${session.data.recipientPhone}\n\nReply *YES* to confirm or *menu* to cancel.`
      );
      break;
    }
    case "PACKAGE_CONFIRM": {
      if (lower === "yes") {
        await sendText(
          from,
          "✅ Your package pickup request has been sent! A rider will be assigned shortly and will contact you on this number."
        );
        await notifyDispatch(
          `📦 NEW PACKAGE PICKUP\nFrom: ${from}\nPickup: ${session.data.pickup}\nDeliver to: ${session.data.dropoff}\nItem: ${session.data.description}\nRecipient phone: ${session.data.recipientPhone}`
        );
        resetSession(from);
      } else {
        await sendText(from, "No problem. Type *menu* to start over.");
      }
      break;
    }

    default: {
      resetSession(from);
      await sendMainMenuButtons(from);
    }
  }
}

app.get("/", (req, res) => {
  res.send("LEkanBitzPlus Ride WhatsApp bot is running.");
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
