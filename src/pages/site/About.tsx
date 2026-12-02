import { Link } from 'react-router-dom'
import { ProsePage } from '@/components/PublicLayout'
import { useTitle } from '@/lib/title'

export default function About() {
  useTitle('About')
  return (
    <ProsePage
      eyebrow="About Local Root"
      title="Food from here, for the people who live here"
      intro="New Brunswick lands some of the best seafood in the world and grows a lot of good food. Most of it leaves the province, and the people who live next to the wharf often can’t tell what’s local in their own grocery store. Local Root fixes that."
    >
      <h2>What we do</h2>
      <p>
        Local Root is a marketplace for food straight from New Brunswick fishers and farmers. Buyers find what’s for sale on a map, order for pickup and pay the
        seller directly. Sellers get a spot on the map, a fair local price for everything they sell, and one order list for every customer.
      </p>
      <p>
        Every batch carries a Local Root label, so anyone can check where their food came from, even if they bought it at a market stall or saw it on a restaurant
        menu.
      </p>

      <h2 id="labels">How labels work</h2>
      <ul>
        <li>
          A label is a random code, <code>LR-</code> plus six characters, printed on a QR sticker. The QR code only links to the label page on Local Root.
        </li>
        <li>Verified sellers print their own labels or get a printed roll from us. Each label belongs to one seller, and nobody else can activate it.</li>
        <li>
          When a seller lists a batch, Local Root checks that the seller is approved, that the product is in season and matches their licence or registration, that
          the amount is realistic, and that the photo was taken in the app. If anything doesn’t add up, the batch waits for a person to review it.
        </li>
        <li>
          Every scan is checked on the spot. The label page warns buyers about codes we never issued, labels scanned on too many phones for the batch size, scans
          far from where the food was sold, and scans long after the food should be gone.
        </li>
        <li>Scans record only an approximate town and a scrambled device id, never your exact location or who you are.</li>
      </ul>
      <p>
        <Link to="/verify">Check a label now →</Link>
      </p>

      <h2>Fair prices</h2>
      <p>
        The Local Root Price Index shows a fair range for each product, worked out every night from sales on Local Root and price reports from local sellers and buyers.
        Each range is the middle 80% of prices from the last two weeks. Listings inside the range get a “Fair price” badge.
      </p>

      <h2 id="preview">Why you see example data</h2>
      <p>
        Local Root works end to end today: accounts, the map, orders, labels and the price index are all real. While we sign up our first fishers and farmers, the
        sellers, listings and prices on the site are examples, based on what local food really sells for in season. Example orders are never fulfilled and no
        payment is ever taken. The examples reset every morning so the site always shows a normal day.
      </p>
      <p>
        Want to see it from both sides? <Link to="/try">Try the example accounts</Link>.
      </p>

      <h2>Who we are</h2>
      <p>
        Local Root is built in New Brunswick by a small team of developers and food people. We’re starting in southeast New Brunswick and growing from there. Fishers,
        farmers, restaurants and partners who want to work with us can <Link to="/contact">get in touch</Link>.
      </p>
    </ProsePage>
  )
}
