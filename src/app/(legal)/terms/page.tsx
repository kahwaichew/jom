import type { Metadata } from "next";
import { Contact, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms and conditions", description: "The rules for using Jom, and what Jom can and can't promise." };

/** Plain-language terms (a draft for review, not legal advice). Public: Google's sign-in review links here. */
export default function TermsPage() {
  return (
    <LegalPage title="Terms and conditions" updated="25 December 2026">
      <p>By using Jom you agree to these terms. If you don&apos;t agree, please don&apos;t use Jom.</p>

      <h2>What Jom is</h2>
      <p>
        Jom plans trips with the help of AI (Claude) and map data from Google Maps and NAVER. In mainland China, places come from the AI alone and are not checked on a map. Jom is in beta: features change, and things can break.
      </p>

      <h2>Check before you go</h2>
      <p>
        Plans are suggestions. Opening hours, prices, travel times, ticket rules and closures change, and AI can make mistakes. Check important details
        (opening hours, bookings, visas, safety advice) with the official source before you rely on them. Jom is not responsible for losses that come from
        following a plan.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You need to be 13 or older and keep your sign-in to yourself.</li>
        <li>Don&apos;t misuse Jom: no automated access, no trying to get around the free limits, no illegal or harmful content in what you import.</li>
        <li>Jom may suspend accounts that break these rules.</li>
      </ul>

      <h2>Free limits</h2>
      <p>
        The free plan includes a number of AI plans, AI edits and imports each month, shown under Me, then Subscription. A plan or edit counts when Jom starts it; Jom
        gives it back if it fails. Deleting a trip or discarding an edit does not give it back.
      </p>

      <h2>What you import</h2>
      <p>
        Only import posts and screenshots you are allowed to use. When you paste a RedNote or Instagram link, Jom opens that one post to read its caption and pictures. Jom keeps the place names, a short tip in its own words and your link, not the creator&apos;s
        photos or full caption.
      </p>

      <h2>What you share publicly</h2>
      <p>
        When you share a plan or post a comment, you let Jom show it to anyone and let other travellers copy the plan for their own trips. Don&apos;t post
        other people&apos;s private information, advertising, or anything offensive, unsafe or illegal. Anyone signed in can report a plan or comment, and Jom
        may take it down.
      </p>

      <h2>Booking links</h2>
      <p>
        Hotel and ticket links go to partner sites. Bookings are between you and that site, under its terms. Jom may earn a commission at no extra cost to
        you.
      </p>

      <h2>Jom&apos;s content</h2>
      <p>The Jom name, logo and app belong to Jom. Your trips are yours: you can delete them at any time.</p>

      <h2>Limits of liability</h2>
      <p>
        Jom is provided as it is, without guarantees, as far as the law allows. Jom&apos;s total liability to you is limited to the amount you paid Jom in the
        last 12 months (zero on the free plan).
      </p>

      <h2>Changes and contact</h2>
      <p>
        Jom may update these terms and will tell you in the app when it does. These terms are governed by the laws of Singapore. Questions: <Contact />.
      </p>
    </LegalPage>
  );
}
