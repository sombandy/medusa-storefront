"use client"

import React, { useCallback, useContext, useState, useRef } from "react"
import { Cart } from "@medusajs/medusa"
import {
  ExpressCheckoutElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js"
import {
  StripeExpressCheckoutElementConfirmEvent,
  StripeExpressCheckoutElementReadyEvent,
} from "@stripe/stripe-js"
import { Heading, Text } from "@medusajs/ui"
import { StripeContext } from "@modules/checkout/components/payment-wrapper"
import { updateCartForExpressCheckout, placeOrder } from "@modules/checkout/actions"
import ErrorMessage from "@modules/checkout/components/error-message"
import Input from "@modules/common/components/input"
import Spinner from "@modules/common/icons/spinner"

type ExpressCheckoutProps = {
  cart: Omit<Cart, "refundable_amount" | "refunded_total">
}

type PendingCheckout = {
  email: string
  phone: string
  address1: string
  address2: string
  city: string
  countryCode: string
  province: string
  postalCode: string
}

const ExpressCheckout: React.FC<ExpressCheckoutProps> = ({ cart }) => {
  const stripe = useStripe()
  const elements = useElements()
  const stripeReady = useContext(StripeContext)

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [available, setAvailable] = useState<boolean | null>(null)

  // State for collecting name after payment confirmed but name was missing from wallet
  const [needsName, setNeedsName] = useState(false)
  const pendingCheckoutRef = useRef<PendingCheckout | null>(null)
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")

  const onReady = useCallback(
    (event: StripeExpressCheckoutElementReadyEvent) => {
      setAvailable(event.availablePaymentMethods !== null)
    },
    []
  )

  const finishOrder = useCallback(
    async (fName: string, lName: string, info: PendingCheckout) => {
      setSubmitting(true)
      setError(null)

      try {
        await updateCartForExpressCheckout({
          firstName: fName,
          lastName: lName,
          email: info.email,
          phone: info.phone,
          address1: info.address1,
          address2: info.address2,
          city: info.city,
          countryCode: info.countryCode,
          province: info.province,
          postalCode: info.postalCode,
        })

        await placeOrder()
      } catch (err: any) {
        setError(err.message || "An error occurred. Please try again.")
        setSubmitting(false)
      }
    },
    []
  )

  const onConfirm = useCallback(
    async (event: StripeExpressCheckoutElementConfirmEvent) => {
      if (!stripe || !elements) return

      setSubmitting(true)
      setError(null)

      try {
        // Confirm payment immediately to avoid wallet timeout
        const { error: confirmError } = await stripe.confirmPayment({
          elements,
          confirmParams: {
            return_url: `${window.location.origin}/${cart.region?.countries?.[0]?.iso_2 || "us"}/order/confirmed`,
          },
          redirect: "if_required",
        })

        if (confirmError) {
          setError(confirmError.message || "Payment failed. Please try again.")
          setSubmitting(false)
          return
        }

        // Payment confirmed - now extract billing details
        const billing = event.billingDetails
        const walletName = billing?.name || ""
        const nameParts = walletName.split(" ")
        const fName = nameParts[0] || ""
        const lName = nameParts.slice(1).join(" ") || ""

        const email = billing?.email || cart.email || ""
        const phone = billing?.phone || ""
        const address = billing?.address

        const checkoutInfo: PendingCheckout = {
          email,
          phone,
          address1: address?.line1 || "",
          address2: address?.line2 || "",
          city: address?.city || "",
          countryCode:
            address?.country?.toLowerCase() ||
            cart.region?.countries?.[0]?.iso_2 ||
            "us",
          province: address?.state || "",
          postalCode: address?.postal_code || "",
        }

        if (!fName && !lName) {
          // Payment is confirmed but we need a name to update the cart
          pendingCheckoutRef.current = checkoutInfo
          setNeedsName(true)
          setSubmitting(false)
          return
        }

        // We have everything - update cart and place order
        await finishOrder(fName, lName, checkoutInfo)
      } catch (err: any) {
        setError(err.message || "An error occurred. Please try again.")
        setSubmitting(false)
      }
    },
    [stripe, elements, cart, finishOrder]
  )

  const handleNameSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!pendingCheckoutRef.current || !firstName.trim()) return
      await finishOrder(
        firstName.trim(),
        lastName.trim(),
        pendingCheckoutRef.current
      )
    },
    [firstName, lastName, finishOrder]
  )

  if (!stripeReady || !stripe || !elements) {
    return null
  }

  // If express checkout methods are not available, don't render the section
  if (available === false) {
    return null
  }

  return (
    <div className="bg-white">
      <Heading level="h2" className="text-3xl-regular mb-4">
        Quick checkout
      </Heading>
      <Text className="text-ui-fg-subtle mb-4">
        Pay instantly with your saved payment methods.
      </Text>

      {available === null && (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      )}

      <div className={available === null ? "hidden" : "block"}>
        <ExpressCheckoutElement
          onReady={onReady}
          onConfirm={onConfirm}
        />
      </div>

      {needsName && (
        <form onSubmit={handleNameSubmit} className="mt-6">
          <Text className="txt-medium-plus text-ui-fg-base mb-3">
            Please enter your name to complete the order:
          </Text>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Input
              label="First name"
              name="first_name"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
            <Input
              label="Last name"
              name="last_name"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !firstName.trim()}
            className="w-full bg-ui-button-neutral text-ui-fg-on-color rounded-md h-11 px-5 font-medium transition-colors hover:bg-ui-button-neutral-hover disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Placing order..." : "Complete order"}
          </button>
        </form>
      )}

      <ErrorMessage error={error} />

      {submitting && !needsName && (
        <div className="flex items-center justify-center py-4">
          <Spinner />
          <Text className="ml-2 text-ui-fg-subtle">Processing payment...</Text>
        </div>
      )}
    </div>
  )
}

export default ExpressCheckout
