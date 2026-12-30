import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using Downbeat to schedule rehearsals and gigs.",
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <section>
        <p>
          These terms cover your use of Downbeat at trydownbeat.app. By creating an event or joining
          one, you agree to them. If you don&apos;t agree, please don&apos;t use Downbeat.
        </p>
      </section>

      <section>
        <h2>What Downbeat is</h2>
        <p>
          Downbeat lets a band leader create an event and share a link, and lets band members mark
          when they&apos;re free. It&apos;s currently free to use. If we ever introduce paid features,
          we&apos;ll say so clearly before you&apos;re charged anything.
        </p>
      </section>

      <section>
        <h2>Your responsibilities</h2>
        <ul>
          <li>Give accurate information, and only add contact details you&apos;re happy for your event&apos;s leader to see.</li>
          <li>
            Keep your links and recovery code private. Anyone with an event&apos;s invite link can join
            it, and anyone with your personal link can change your availability.
          </li>
          <li>Leaders are responsible for who they share an event with, and for the events they create.</li>
          <li>You must be at least 13 years old to use Downbeat.</li>
        </ul>
      </section>

      <section>
        <h2>Acceptable use</h2>
        <p>Please don&apos;t use Downbeat to:</p>
        <ul>
          <li>post anything unlawful, abusive, hateful or that infringes someone else&apos;s rights;</li>
          <li>harass people, or join events you weren&apos;t invited to;</li>
          <li>send spam, or use names, labels or descriptions to advertise;</li>
          <li>
            try to break, overload, scrape or get around the limits and security of the service, or
            access data that isn&apos;t yours.
          </li>
        </ul>
        <p>
          We may remove content or suspend access that breaks these rules, and we may limit use that
          puts the service at risk for other bands.
        </p>
      </section>

      <section>
        <h2>Your content</h2>
        <p>
          You own what you put into Downbeat: event details, names and availability. You give us
          permission to store it and show it to the people in your event, only so we can run the
          service. Our <Link href="/privacy">privacy policy</Link> explains how we handle it.
        </p>
      </section>

      <section>
        <h2>The service is provided as is</h2>
        <p>
          We work hard to keep Downbeat reliable, but it&apos;s provided &quot;as is&quot; and
          &quot;as available&quot;, without warranties of any kind. We can&apos;t promise it will
          always be available or error-free, or that a time it suggests will suit everyone, so
          please confirm important gigs with your band directly. We may change, pause or stop parts
          of the service; if we plan to shut it down, we&apos;ll give leaders reasonable notice.
        </p>
      </section>

      <section>
        <h2>Limitation of liability</h2>
        <p>
          To the fullest extent the law allows, Downbeat and the people behind it aren&apos;t liable
          for indirect or consequential losses, such as missed gigs, lost bookings or lost data,
          arising from your use of the service. Nothing in these terms limits rights you have under
          consumer law that can&apos;t be waived.
        </p>
      </section>

      <section>
        <h2>Ending your use</h2>
        <p>
          You can stop using Downbeat at any time. Leaders can delete their events from the
          dashboard, which deletes everything attached to them. To close a leader account, email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </section>

      <section>
        <h2>Changes and contact</h2>
        <p>
          We may update these terms. We&apos;ll change the date at the top, and for significant
          changes we&apos;ll let leaders know before they apply. Questions? Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </section>
    </LegalPage>
  );
}
