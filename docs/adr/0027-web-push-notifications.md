# 0027. Phone notifications with standard web push

Date: 2026-12-22
Status: Accepted

## Context

Group trips (ADR 0024 to 0026) only work if friends notice new polls and questions. Chat updates live while Jom is open, but not when it's closed. Chew said yes to notifications for new polls and @mentions, with no new paid platform.

## Decision

- Use the standard Web Push protocol with VAPID keys, through the `web-push` npm package. No Firebase, OneSignal or other service: browsers' own push services (Google, Apple, Mozilla) deliver for free.
- Off until `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set. Without them the Me card and chat prompt don't show and nothing is sent.
- A `push_subscriptions` table holds one row per device (endpoint unique, keys). People manage only their own rows (RLS); reading trip mates' devices to send uses the secret key on the server. A device that signs in as someone else moves to them. Devices the push service reports gone (404 or 410) are deleted.
- What notifies:
  - a new poll, including "Ask the group", to everyone in the trip but the asker;
  - an @mention in a chat text, only to the people named. Names can have spaces, so each member's full display name is matched; the longest wins and it must end at a word boundary.
- Sending runs in `after()`, so posting never waits on push services, and never throws. Each notification has a topic per trip, so a burst of mentions collapses into one on the device.
- The service worker shows the notification and, on tap, focuses or opens the trip's chat. Payloads carry only a title, a short body (140 characters), a path and a tag.
- Turning on lives on Me ("Notifications on this device", with Turn off; the Send a test button was removed on 22 Dec) and as a dismissible prompt above a group trip's chat. Permission is asked only after a tap.
- On iPhone and iPad web push works only for a Home Screen app (iOS 16.4+), so Safari tabs see a hint to install first.

## Consequences

- Free at Jom's size, with no new account. The private key lives only in Vercel.
- Rotating the VAPID keys silently breaks every existing subscription; keep them.
- No notifications for chat messages in general, votes or poll results yet. Adding them is a new call to `notify()`; a per-trip mute would be needed first.
- Headless test browsers deny notification permission, so real delivery is tested on devices (UAT-75 to 78). Unit tests cover mention matching, the payload, and cleanup of gone devices.
