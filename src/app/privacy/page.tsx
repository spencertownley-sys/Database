import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Downbeat collects, why, who it's shared with, and how to delete it.",
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <section>
        <p>
          Downbeat helps bands find times to rehearse and play. We collect as little as we can to do
          that, we don&apos;t sell anything about you, and we don&apos;t run ads or tracking scripts.
          This page explains exactly what we keep and why.
        </p>
      </section>

      <section>
        <h2>What we collect</h2>
        <p>
          <strong>If you organize an event (band leader):</strong> you sign in through our login
          provider, which gives us your name and verified email address. We store the events you
          create: name, description, dates, times, location, time zone and any day labels you add.
        </p>
        <p>
          <strong>If you join an event (band member):</strong> you don&apos;t need an account. We store
          the name you enter, and, only if you choose to add them, your role or instrument and a phone
          number or email. We store the availability you mark for each date and time, and when you
          last changed it or opened your page.
        </p>
        <p>
          <strong>To keep your spot safe:</strong> we store a scrambled (hashed) copy of your
          recovery code, never the code itself. If you save a passkey, we store its public key, which
          can&apos;t be used to sign in as you on its own. Your fingerprint, face or screen lock never
          leave your device.
        </p>
        <p>
          <strong>Technical data:</strong> like any website, our hosting provider sees your IP
          address and the pages you request, and keeps short-lived server logs. We use IP addresses
          in memory to limit repeated attempts (for example, guessing recovery codes); we don&apos;t
          store them in our database.
        </p>
      </section>

      <section>
        <h2>Who can see it</h2>
        <ul>
          <li>
            <strong>The event&apos;s leader</strong> sees every member&apos;s name, role, contact
            details and availability for that event.
          </li>
          <li>
            <strong>Other members</strong> don&apos;t see your details or availability. Each member
            only sees their own grid. A name you enter may be shown to someone joining the same event
            if they try to use it too.
          </li>
          <li>
            <strong>Anyone with your personal link</strong> can view and change your availability for
            that event, so treat it like a password. Recovering your spot or using a rejoin link
            replaces it.
          </li>
        </ul>
      </section>

      <section>
        <h2>Services we rely on</h2>
        <p>We share data only with the companies that run parts of Downbeat for us:</p>
        <ul>
          <li>
            <strong>Railway</strong> hosts the app and its database in the United States.
          </li>
          <li>
            <strong>Clerk</strong> handles band leader sign-in and stores leaders&apos; login details.
          </li>
          <li>
            <strong>Cloudflare</strong> provides our domain name service.
          </li>
        </ul>
        <p>
          They process data on our behalf under their own privacy and security terms. We don&apos;t
          sell or rent personal information, and we don&apos;t share it with advertisers.
        </p>
      </section>

      <section>
        <h2>Cookies and storage</h2>
        <p>
          Sign-in pages and the leader dashboard use cookies from our login provider to keep you
          signed in. On member pages, your browser&apos;s local storage remembers your personal link
          and name for each event, so you can get back in, plus small display preferences such as
          which day your week starts. We don&apos;t use advertising or analytics cookies.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          We keep event data until it&apos;s deleted. When a leader deletes an event, its members,
          their availability, day labels, passkeys and links are deleted with it straight away. When
          a leader removes a member, that member&apos;s details and availability are deleted. Backups
          kept by our hosting provider may hold copies for a limited time after that.
        </p>
      </section>

      <section>
        <h2>Your choices</h2>
        <ul>
          <li>Members can change their name, role and contact details on their personal page at any time.</li>
          <li>Leaders can edit or delete their events, and remove members, from the dashboard.</li>
          <li>
            To see, correct or delete anything we hold about you, including your leader account,
            email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Depending on where you
            live, you may have further rights under local law, and we&apos;ll honor them.
          </li>
        </ul>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Downbeat isn&apos;t aimed at children under 13, and we don&apos;t knowingly collect their
          information. If you think a child has given us information, contact us and we&apos;ll delete
          it.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          If we change this policy, we&apos;ll update the date at the top. For significant changes
          we&apos;ll let band leaders know before they take effect. See also our{" "}
          <Link href="/terms">terms of use</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
