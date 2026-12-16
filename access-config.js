/* FIRE on Rent: paid access settings for the rental budget page.

   Fill these in from your Polar dashboard (polar.sh). Until organizationId and
   benefitId are filled in, the budget page stays fully open, exactly as it is today.

   - organizationId: Polar > Settings > General > Organization ID
   - benefitId:      Polar > Benefits > your "License Keys" benefit > its ID
   - checkoutYearly / checkoutMonthly: Polar > Products > Checkout Links > copy the link
     (leave checkoutMonthly as "" to sell yearly only)
   - portalUrl:      https://polar.sh/YOUR-ORG-SLUG/portal  (where buyers find their key and cancel)
   - sandbox:        true only while testing with Polar's sandbox (sandbox.polar.sh)

   None of these are secrets: they're the same values a buyer's browser sees. */
window.FIRE_ACCESS_CONFIG = {
  organizationId: "",
  benefitId: "",
  sandbox: false,
  checkoutYearly: "",
  checkoutMonthly: "",
  portalUrl: "",
  priceYearly: "$11 a year",
  priceMonthly: "$1.50 a month"
};
