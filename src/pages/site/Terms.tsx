import { Link } from 'react-router-dom'
import { ProsePage } from '@/components/PublicLayout'
import { contactHref, SITE } from '@/lib/site'
import { useTitle } from '@/lib/title'

export default function Terms() {
  useTitle('Terms of use')
  return (
    <ProsePage eyebrow="Legal" title="Terms of use" intro={`Last updated ${SITE.legalUpdated}. By using Local Root you agree to these terms. Please read them; they’re short.`}>
      <h2>What Local Root is</h2>
      <p>
        Local Root is a marketplace that connects people who want to buy local food with the New Brunswick fishers and farmers who sell it. Local Root is not the seller.
        Each sale is an agreement between the buyer and the seller, and buyers pay sellers directly at pickup.
      </p>

      <h2>Example data</h2>
      <p>
        While we sign up our first sellers, the sellers, listings and prices shown on Local Root are examples. Orders placed with example sellers are not fulfilled
        and no payment is taken. <Link to="/about#preview">Read more</Link>.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Give accurate information and keep your password to yourself. You’re responsible for what happens in your account.</li>
        <li>You must be at least 16 to use Local Root, and 18 to sell.</li>
        <li>We may suspend accounts that break these terms or put buyers, sellers or the label system at risk.</li>
      </ul>

      <h2>If you buy</h2>
      <ul>
        <li>An order is a request to the seller. It’s confirmed only when the seller confirms it.</li>
        <li>Pick up at the agreed place and time, and pay the seller the price shown. Contact the seller if your plans change.</li>
        <li>Check food at pickup. Questions about quality, refunds or exchanges are between you and the seller; we’ll help where we can.</li>
      </ul>

      <h2>If you sell</h2>
      <ul>
        <li>
          You must hold, and keep current, every licence, registration and permit the law requires for what you sell, including fishing licences, food premises
          licences and processing rules.
        </li>
        <li>List only food you caught, grew or produced yourself, that is in season and legal to sell direct to the public.</li>
        <li>Describe each batch truthfully, including the product, amount, where and when it was caught or harvested, and the price.</li>
        <li>You are responsible for the safety and quality of your food and for honouring confirmed orders.</li>
        <li>Use Local Root labels only on the batch they were activated for. Labels are tied to your account and may not be given, sold or copied.</li>
      </ul>

      <h2>Things you may not do</h2>
      <ul>
        <li>Copy, forge or misuse Local Root labels, or try to make food look more local or more recent than it is.</li>
        <li>Post false, misleading or unlawful listings, or sell food you aren’t allowed to sell.</li>
        <li>Harass other users, scrape the service, or try to get around security or rate limits.</li>
      </ul>

      <h2>Prices and the Price Index</h2>
      <p>
        Sellers set their own prices. The Local Root Price Index and “Fair price” badges are a guide worked out from recent sales and reports. They are not an offer,
        an appraisal or a guarantee.
      </p>

      <h2>Our responsibility</h2>
      <p>
        We work hard to keep Local Root accurate and available, but we provide it “as is”. To the extent the law allows, Local Root is not responsible for the food sold
        through it, for a seller’s or buyer’s conduct, or for indirect losses. Nothing in these terms limits rights you have under consumer protection law.
      </p>

      <h2>Changes and ending</h2>
      <p>
        We may update these terms as Local Root grows. We’ll change the date at the top and tell you about important changes. You can stop using Local Root and ask us to
        delete your account at any time.
      </p>

      <h2>Law</h2>
      <p>These terms are governed by the laws of New Brunswick and the federal laws of Canada that apply there.</p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? <Link to={contactHref('other')}>Send us a message</Link>. See also our <Link to="/privacy">privacy policy</Link>.
      </p>
    </ProsePage>
  )
}
