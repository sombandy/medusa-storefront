import ExpressCheckout from "@modules/checkout/components/express-checkout"
import CreditCardCheckout from "@modules/checkout/components/credit-card-checkout"
import {
  addShippingMethod,
  createPaymentSessions,
  getCustomer,
  listShippingMethods,
  setPaymentSession,
} from "@lib/data"
import { cookies } from "next/headers"
import { CartWithCheckoutStep } from "types/global"
import Divider from "@modules/common/components/divider"
import { PaymentSession } from "@medusajs/medusa"

export default async function CheckoutForm() {
  const cartId = cookies().get("_medusa_cart_id")?.value

  if (!cartId) {
    return null
  }

  // Create payment sessions and get cart
  let cart = (await createPaymentSessions(cartId).then(
    (cart) => cart
  )) as CartWithCheckoutStep

  if (!cart) {
    return null
  }

  // Auto-select first available shipping method if none set
  const availableShippingMethods = await listShippingMethods(
    cart.region_id
  ).then((methods) => methods?.filter((m) => !m.is_return))

  const firstShippingMethodId = availableShippingMethods?.[0]?.id
  if (firstShippingMethodId && cart.shipping_methods.length === 0) {
    try {
      await addShippingMethod({
        cartId,
        shippingMethodId: firstShippingMethodId,
      })
    } catch (e) {
      // Shipping method may already be set or not available
      console.error("Failed to auto-set shipping method:", e)
    }
  }

  // Auto-select stripe payment session if not already set
  const stripeSession = cart.payment_sessions?.find(
    (s: PaymentSession) => s.provider_id === "stripe"
  )
  if (!cart.payment_session && stripeSession) {
    try {
      await setPaymentSession({ cartId, providerId: "stripe" })
    } catch (e) {
      console.error("Failed to auto-set payment session:", e)
    }
  }

  // Refetch cart after auto-setting shipping and payment
  cart = (await createPaymentSessions(cartId).then(
    (cart) => cart
  )) as CartWithCheckoutStep

  if (!cart) {
    return null
  }

  // Get customer if logged in
  const customer = await getCustomer()

  return (
    <div>
      <div className="w-full grid grid-cols-1 gap-y-8">
        <div>
          <ExpressCheckout cart={cart} />
        </div>

        <Divider />

        <div>
          <CreditCardCheckout cart={cart} customer={customer} />
        </div>
      </div>
    </div>
  )
}
