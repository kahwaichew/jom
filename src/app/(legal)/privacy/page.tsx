import type { Metadata } from "next";
import { Contact, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy policy", description: "What Jom collects, why, who helps run it, and how to delete your data." };

/** Plain-language privacy policy (a draft for review, not legal advice). Public: Google's sign-in review links here. */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="24 December 2026">
      <p>
        Jom is a trip planner. This page explains what Jom keeps about you, why, who helps run it, and how to delete it. Jom is run from Singapore and follows
        Singapore&apos;s Personal Data Protection Act (PDPA).
      </p>

      <h2>What Jom keeps</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your email address and, if you sign in with Google, your name and a link to your Google profile picture. People in
          your trips see both; public plans and comments never show the picture. Jom never sees your Google password.
        </li>
        <li>
          <strong>Your trips:</strong> the destinations, dates, travellers, preferences, booked hotels and tickets you enter, and the plans Jom makes.
        </li>
        <li>
          <strong>Shared expenses:</strong> in a trip&apos;s Budget tab, what was paid, by whom and for whom, and the names of people you add who don&apos;t
          use Jom. Everyone in the trip can see them. Jom never handles payments or bank details. Receipt photos you scan are read once and not kept.
        </li>
        <li>
          <strong>Public plans:</strong> only if you choose to share a trip publicly. Anyone, including search engines, can then see its places, order and
          times, the areas Jom suggested to stay in, and the title, name and introduction you wrote. Your dates, travellers, allergies, notes,
          chat and expenses are left out. So are booked hotels and transport, unless you tick the box to include them: then hotel names, and the route and times
          of day of your journeys, show without dates, prices, booking codes or home addresses. Your likes are only counted, not listed. Comments show your name on Jom to everyone.
        </li>
        <li>
          <strong>Your saved places:</strong> places you import, a short tip, and the link to the post if you give one. Screenshots you upload are read once to
          find places and are not stored.
        </li>
        <li>
          <strong>Usage:</strong> how many plans, AI edits and imports you used this month, so the free limits work.
        </li>
        <li>
          <strong>Feedback</strong> you send.
        </li>
        <li>
          <strong>Page views:</strong> which pages are opened, counted without cookies and without identifying you. The address is sent without anything
          after the &quot;?&quot;, and trip pages are counted as &quot;a trip page&quot;, not by trip.
        </li>
        <li>
          <strong>Error reports:</strong> when something breaks, the error, the page, your browser and device type, and a trip or edit id so it can be
          fixed. Not your email, IP address, cookies or the text of your plans and posts.
        </li>
      </ul>

      <h2>Why</h2>
      <p>
        To plan and save your trips, keep you signed in, enforce the free limits, fix bugs and improve Jom. Jom does not sell your data and does not show
        ads.
      </p>

      <h2>Who helps run Jom</h2>
      <ul>
        <li>
          <strong>Supabase</strong> stores your account and trips (servers in Singapore).
        </li>
        <li>
          <strong>Vercel</strong> hosts the app.
        </li>
        <li>
          <strong>Anthropic (Claude)</strong> writes and edits plans and travel guides, and reads posts you import and receipts you scan. It receives your trip preferences and the text or photos
          you give it, not your email. Anthropic does not train its models on this data.
        </li>
        <li>
          <strong>Cloudflare</strong> opens the RedNote and Instagram links you paste into Add places. It receives the link, not who you are.
        </li>
        <li>
          <strong>Google Maps, Amap and NAVER</strong> look up and check places. They receive place names and cities, not who you are.
        </li>
        <li>
          <strong>Google</strong> also serves profile pictures. Your browser loads your trip mates&apos; pictures from Google directly, so Google sees your IP address.
        </li>
        <li>
          <strong>Wikipedia and Wikimedia Commons</strong> supply photos for plan covers and the PDF guide, and background on sights for the guide&apos;s text. Jom&apos;s server sends them the names and locations of places in the plan, not who you are. Your browser loads cover photos from them directly, so they see your IP address.
        </li>
        <li>
          <strong>Resend</strong> sends sign-in emails.
        </li>
        <li>
          <strong>Sentry</strong> receives error reports (servers in the US or EU). <strong>Vercel Web Analytics</strong> counts page views without
          cookies.
        </li>
      </ul>
      <p>Some of these services process data outside Singapore. Jom only uses providers that protect it to a comparable standard.</p>

      <h2>Booking links</h2>
      <p>
        Hotel and ticket links open partner sites such as Booking.com, Trip.com or Klook. Jom may earn a commission. What you do on those sites is covered by
        their own privacy policies.
      </p>

      <h2>How long Jom keeps it, and deleting it</h2>
      <p>
        Your data stays until you delete it. Delete a trip from its menu on the Trips page. To delete everything, open Me, then Account settings, and use Delete my account: your
        account, trips and saved places are removed right away. Backups held by Supabase are cleared within their normal backup cycle.
        To take a public plan down, open the trip, tap Share publicly, then Stop sharing: the page, its likes and its comments go right away. Search engines
        may show it for a while longer, and copies other travellers made stay theirs.
        Expenses you shared in someone else&apos;s trip stay so their sums still add up, without your name.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask what Jom holds about you, ask for a copy, or ask for corrections. Contact <Contact />. Jom replies within 30 days.
      </p>

      <h2>Children</h2>
      <p>Jom is for people aged 13 and over. Children can be included in a trip&apos;s travellers, but they should not have their own account.</p>

      <h2>Changes</h2>
      <p>If this policy changes in a way that matters, Jom will tell you in the app before it takes effect.</p>
    </LegalPage>
  );
}
