import { Link } from 'react-router-dom'
import { ProsePage } from '@/components/PublicLayout'
import { contactHref, SITE } from '@/lib/site'
import { useTitle } from '@/lib/title'

export default function Privacy() {
  useTitle('Privacy policy')
  return (
    <ProsePage eyebrow="Legal" title="Privacy policy" intro={`Last updated ${SITE.legalUpdated}. This policy explains, in plain language, what Local Root collects, why, and the choices you have.`}>
      <h2>The short version</h2>
      <ul>
        <li>We collect only what we need to run orders, show sellers on the map and check labels.</li>
        <li>We don’t sell your data, show ads or use tracking cookies.</li>
        <li>Buyers pay sellers at pickup. Local Root never sees or stores card details.</li>
        <li>You can ask us to see, correct or delete your data at any time.</li>
      </ul>

      <h2>What we collect</h2>
      <h3>Your account</h3>
      <p>Your name, email address, password (stored only as a secure hash by our sign-in provider) and, if you choose, your phone number.</p>
      <h3>If you sell</h3>
      <p>
        Your business name and description, what you sell, your season plan, the markets you attend, your fishing licence, boat, aquaculture lease or farm
        registration numbers, and your location on the map. Licence and registration numbers are visible only to you and the Local Root team. If you choose a pickup
        spot, your exact farm or wharf location is never shown publicly. Your phone number is shown to buyers only if you turn on “Show my phone number”.
      </p>
      <h3>Licence photos</h3>
      <p>
        Instead of typing a licence or registration number, you can send a photo of it. It is re-encoded on your phone first, which removes the hidden location and
        camera data, and stored privately: only you and the Local Root team can open it. We use it only to check that you are who you say you are, and delete it
        once we have checked it. If you apply without a farm registration, as a small producer, we may call or visit you to check instead. We never ask for a photo
        of your ID card.
      </p>
      <h3>Batches and photos</h3>
      <p>
        Batch photos are taken in the app and re-encoded on your phone before upload, which removes the hidden location and camera data that photos normally
        carry. We use the place the photo was taken to check it matches your location, then keep only the result of that check, never the coordinates.
      </p>
      <h3>Orders</h3>
      <p>What you ordered, the amount, the pickup place and time, and the order status. Sellers see your first name and last initial.</p>
      <h3>Sellers you follow</h3>
      <p>
        If you follow a seller, we store who you follow and when. Only you can see your list. Anyone can see how many people follow a seller, never who. We
        also keep which of their foods you want emails about, when we last emailed you, and a random code for the “Stop these emails” link. A seller sees
        only how many people follow them, and a notification when someone new follows, never who.
      </p>
      <h3>Label scans</h3>
      <p>
        When anyone opens a label page, we record the label code, the time, an approximate town, region and country worked out from the network connection, the
        rounded distance from where the food was sold, and a scrambled (hashed) id for the device. We use this to spot copied labels. We never store your IP
        address, your exact location or who you are.
      </p>
      <h3>Visits to the site</h3>
      <p>
        To know how many people use Local Root, we count page views without cookies. For each view we record the page (without codes or ids), the site that sent
        you there if any, whether you’re on a phone, whether you’re signed in, and a visitor code. The code is made from your network address and browser
        together with a random value that changes every day, so we can count each person once a day but can’t follow anyone from one day to the next. We
        never store your network address.
      </p>
      <h3>Price reports</h3>
      <p>
        If you report a price, we store the food, the price, whether you bought, sold or saw it, the place if you add one, and your account, so the Local Root team
        can remove bad reports. The Price Index shows only ranges, never who reported a price.
      </p>
      <h3>Error reports</h3>
      <p>
        If something breaks while you use Local Root, for example a screen fails to load, the site sends us a short error report so we can fix it. It contains
        the error message and technical details, the page (without codes or ids), your browser’s name, whether you’re on a phone, the site version and, if you’re
        signed in, your account. It never includes your network address or location.
      </p>
      <h3>On your device</h3>
      <p>
        Local Root stores your sign-in session, the town you measure distances from, and a random device id used for label checks in your browser’s local storage.
        If you choose “My location”, your phone’s location is used on your device to sort sellers by distance and is not sent to us.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To run your account, show listings and handle orders between buyers and sellers.</li>
        <li>To verify sellers and check batches and labels, so buyers can trust what they see.</li>
        <li>To work out the Local Root Price Index from sales and price reports, shown only as ranges, never tied to a person.</li>
        <li>To send emails about your orders and your account, such as order updates, seller approvals and password resets.</li>
        <li>
          If you follow sellers and pick foods to hear about, to email you when they list those foods: at most one email a day. Following alone sends no email.
          Every one has a link that stops them with one tap, and you can change or turn them off, or unfollow, in your account.
        </li>
        <li>To keep Local Root secure, including limiting how often sign-ups, orders and label lookups can be made.</li>
        <li>To find and fix problems on the site, from error reports.</li>
        <li>To count visits and sign-ups, only as totals, so we know whether Local Root is useful.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>
        We share information only as needed to run Local Root: between the buyer and seller on an order, and with service providers that host and operate the
        service for us, under agreements that protect your data. These are Supabase (database, sign-in and photo storage), Vercel (website hosting), Resend (all
        emails), OpenFreeMap (map images) and Google Fonts (typefaces). Some of them store or process data outside Canada, including in the United States. We may
        also disclose information if the law requires it.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your account information while your account is open. Orders and batch records are kept for as long as sellers may need them for their own
        records and food safety rules. Label scan records contain no personal information and are kept to detect copied labels. Error reports are deleted 90 days
        after the problem was last seen. Licence photos are deleted once the Local Root team has checked them. The sellers you follow are kept until you
        unfollow them. When you delete your account, we
        delete or anonymize your personal information unless the law requires us to keep it.
      </p>

      <h2>Your choices and rights</h2>
      <p>
        Under Canadian privacy law you can ask to see the personal information we hold about you, correct it, or withdraw your consent and have it deleted. You
        can update your name and phone, unfollow sellers and stop emails about them in <Link to="/account">Account settings</Link>. For anything else,{' '}
        <Link to={contactHref('privacy')}>send us a privacy request</Link> and we’ll reply within 30 days. If you’re not satisfied with our answer, you can contact the
        Office of the Privacy Commissioner of Canada.
      </p>

      <h2>Children</h2>
      <p>Local Root is not meant for children under 16, and we don’t knowingly collect their information.</p>

      <h2>Changes</h2>
      <p>If we change this policy, we’ll update the date at the top and, for important changes, tell you by email or in the app.</p>

      <h2>Contact</h2>
      <p>
        Questions about privacy? <Link to={contactHref('privacy')}>Send us a message</Link>.
      </p>
    </ProsePage>
  )
}
