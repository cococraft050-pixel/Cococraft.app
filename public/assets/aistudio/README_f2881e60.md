# CocoCraft shop (Python)

Handmade Art. Made with Heart.

An online shop and admin dashboard that works in Android, iPhone and computer browsers.
Payments: JazzCash, Easypaisa, Bank Transfer. No Cash on Delivery.
Prices show in USD; customers pay in PKR at the rate you set.

## Run it on Windows
1. Install Python 3.10 or newer from python.org (tick "Add Python to PATH").
2. Unzip this folder, open it, type `cmd` in the address bar and press Enter.
3. Try the demo: `python app.py --demo`
4. Open http://localhost:8000 (admin: http://localhost:8000/admin).
   The admin password is printed in the black window the first time. Write it down.
   Lost it? `python app.py --demo --reset-password`

No `pip install` is needed.

## Your real shop
Run `python app.py` (without `--demo`; it uses a separate database). In `/admin`:
1. Enter the exchange rate (rupees for 1 USD) and keep it up to date.
2. Enter your JazzCash number, Easypaisa number and bank details.
3. Give each product its real price, stock and a photo of the actual piece.

A payment method appears at checkout only after its details are filled in.

## Try it on your phone (same home Wi-Fi, testing only)
Run `python app.py --demo --lan`, find your computer's IPv4 address with `ipconfig`,
and open `http://THAT-ADDRESS:8000` on the phone. Do not log in as admin on shared Wi-Fi.

## How payments are confirmed
- Easypaisa, bank transfer, JazzCash number: the customer sends money and types the
  transaction ID. **Check your own account or statement**, then press "Money received".
  A transaction ID or screenshot alone is not proof.
- JazzCash gateway (automatic, after merchant approval): set these before starting:

      set PUBLIC_URL=https://your-domain
      set JAZZCASH_MERCHANT_ID=...
      set JAZZCASH_PASSWORD=...
      set JAZZCASH_SALT=...
      set JAZZCASH_MODE=sandbox        (use "live" only after testing)

  This code has not been run against JazzCash's servers. Test it in their sandbox and
  compare the fields with their integration guide. Add their status inquiry / IPN
  before relying on it: a customer who closes the browser early may leave a paid order
  showing "unpaid", so check the merchant portal.

## Before taking real orders
- Host it online with HTTPS and a production server. The built-in server is for testing.
- Back up `cococraft.db` and the `uploads` folder regularly.
- Add delivery, return and privacy policies.
- Confirm with your bank and payment providers how overseas customers can pay.

## Phones
On the hosted HTTPS site: Android Chrome > menu > "Add to Home screen";
iPhone Safari > Share > "Add to Home Screen". This is a web app, not a
Play Store or App Store app.

## Tests
`python -m unittest -v`
