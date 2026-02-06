"use client"

import React, { useContext, useEffect, useMemo, useState } from "react"
import { Cart, Customer } from "@medusajs/medusa"
import { Button, Heading, Text } from "@medusajs/ui"
import { CardElement, useStripe, useElements } from "@stripe/react-stripe-js"
import { StripeCardElementOptions, PaymentIntent } from "@stripe/stripe-js"

import { StripeContext } from "@modules/checkout/components/payment-wrapper"
import { updateCartForCardPayment, placeOrder } from "@modules/checkout/actions"
import ErrorMessage from "@modules/checkout/components/error-message"
import Input from "@modules/common/components/input"
import CountrySelect from "@modules/checkout/components/country-select"

type CreditCardCheckoutProps = {
  cart: Omit<Cart, "refundable_amount" | "refunded_total">
  customer: Omit<Customer, "password_hash"> | null
}

const CreditCardCheckout: React.FC<CreditCardCheckoutProps> = ({
  cart,
  customer,
}) => {
  const stripe = useStripe()
  const elements = useElements()
  const stripeReady = useContext(StripeContext)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cardComplete, setCardComplete] = useState(false)
  const [cardBrand, setCardBrand] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    email: cart?.email || customer?.email || "",
    firstName: cart?.billing_address?.first_name || customer?.first_name || "",
    lastName: cart?.billing_address?.last_name || customer?.last_name || "",
    phone: cart?.billing_address?.phone || customer?.phone || "",
    address1: cart?.billing_address?.address_1 || "",
    company: cart?.billing_address?.company || "",
    postalCode: cart?.billing_address?.postal_code || "",
    city: cart?.billing_address?.city || "",
    countryCode:
      cart?.billing_address?.country_code ||
      cart?.region?.countries?.[0]?.iso_2 ||
      "",
    province: cart?.billing_address?.province || "",
  })

  useEffect(() => {
    if (cart?.billing_address) {
      setFormData((prev) => ({
        ...prev,
        email: cart.email || prev.email,
        firstName: cart.billing_address.first_name || prev.firstName,
        lastName: cart.billing_address.last_name || prev.lastName,
        phone: cart.billing_address.phone || prev.phone,
        address1: cart.billing_address.address_1 || prev.address1,
        company: cart.billing_address.company || prev.company,
        postalCode: cart.billing_address.postal_code || prev.postalCode,
        city: cart.billing_address.city || prev.city,
        countryCode: cart.billing_address.country_code || prev.countryCode,
        province: cart.billing_address.province || prev.province,
      }))
    }
  }, [cart?.billing_address, cart?.email])

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const cardOptions: StripeCardElementOptions = useMemo(
    () => ({
      style: {
        base: {
          fontFamily: "Inter, sans-serif",
          color: "#424270",
          "::placeholder": {
            color: "rgb(107 114 128)",
          },
        },
      },
      classes: {
        base: "pt-3 pb-1 block w-full h-11 px-4 mt-0 bg-ui-bg-field border rounded-md appearance-none focus:outline-none focus:ring-0 focus:shadow-borders-interactive-with-active border-ui-border-base hover:bg-ui-bg-field-hover transition-all duration-300 ease-in-out",
      },
    }),
    []
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stripe || !elements || !cardComplete) return

    setSubmitting(true)
    setError(null)

    const card = elements.getElement("card")
    if (!card) {
      setError("Card element not found.")
      setSubmitting(false)
      return
    }

    const clientSecret = (cart.payment_session?.data?.client_secret ||
      cart.payment_sessions?.find(
        (s) => s.provider_id === "stripe"
      )?.data?.client_secret) as string | undefined

    if (!clientSecret) {
      setError("Payment session not initialized. Please refresh the page.")
      setSubmitting(false)
      return
    }

    try {
      // Update cart with form data
      await updateCartForCardPayment({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        address1: formData.address1,
        company: formData.company,
        postalCode: formData.postalCode,
        city: formData.city,
        countryCode: formData.countryCode,
        province: formData.province,
      })

      // Confirm card payment with Stripe
      const { error: stripeError, paymentIntent } =
        await stripe.confirmCardPayment(clientSecret, {
          payment_method: {
            card: card,
            billing_details: {
              name: `${formData.firstName} ${formData.lastName}`,
              address: {
                city: formData.city || undefined,
                country: formData.countryCode || undefined,
                line1: formData.address1 || undefined,
                postal_code: formData.postalCode || undefined,
                state: formData.province || undefined,
              },
              email: formData.email,
              phone: formData.phone || undefined,
            },
          },
        })

      if (stripeError) {
        const pi = stripeError.payment_intent as PaymentIntent | undefined
        if (
          pi &&
          (pi.status === "requires_capture" || pi.status === "succeeded")
        ) {
          await placeOrder()
          return
        }
        setError(stripeError.message || "Payment failed. Please try again.")
        setSubmitting(false)
        return
      }

      if (
        paymentIntent &&
        (paymentIntent.status === "requires_capture" ||
          paymentIntent.status === "succeeded")
      ) {
        await placeOrder()
        return
      }

      setError("Unexpected payment status. Please try again.")
      setSubmitting(false)
    } catch (err: any) {
      setError(err.message || "An error occurred. Please try again.")
      setSubmitting(false)
    }
  }

  if (!stripeReady) {
    return null
  }

  const isFormValid =
    formData.email &&
    formData.firstName &&
    formData.lastName &&
    formData.address1 &&
    formData.city &&
    formData.countryCode &&
    formData.postalCode &&
    cardComplete

  return (
    <div className="bg-white">
      <Heading level="h2" className="text-3xl-regular mb-6">
        Pay by credit card
      </Heading>

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            required
          />
          <Input
            label="Phone"
            name="phone"
            autoComplete="tel"
            value={formData.phone}
            onChange={handleChange}
          />
          <Input
            label="First name"
            name="firstName"
            autoComplete="given-name"
            value={formData.firstName}
            onChange={handleChange}
            required
          />
          <Input
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            value={formData.lastName}
            onChange={handleChange}
            required
          />
          <Input
            label="Address"
            name="address1"
            autoComplete="address-line1"
            value={formData.address1}
            onChange={handleChange}
            required
          />
          <Input
            label="Company"
            name="company"
            autoComplete="organization"
            value={formData.company}
            onChange={handleChange}
          />
          <Input
            label="Postal code"
            name="postalCode"
            autoComplete="postal-code"
            value={formData.postalCode}
            onChange={handleChange}
            required
          />
          <Input
            label="City"
            name="city"
            autoComplete="address-level2"
            value={formData.city}
            onChange={handleChange}
            required
          />
          <CountrySelect
            name="countryCode"
            autoComplete="country"
            region={cart?.region}
            value={formData.countryCode}
            onChange={handleChange}
            required
          />
          <Input
            label="State / Province"
            name="province"
            autoComplete="address-level1"
            value={formData.province}
            onChange={handleChange}
          />
        </div>

        <div className="mt-6">
          <Text className="txt-medium-plus text-ui-fg-base mb-2">
            Card details
          </Text>
          <CardElement
            options={cardOptions}
            onChange={(e) => {
              setCardBrand(
                e.brand && e.brand.charAt(0).toUpperCase() + e.brand.slice(1)
              )
              setError(e.error?.message || null)
              setCardComplete(e.complete)
            }}
          />
        </div>

        <ErrorMessage error={error} />

        <div className="mt-4">
          <Text className="txt-medium text-ui-fg-subtle mb-4">
            By clicking Place Order, you confirm that you have read, understand
            and accept our Terms of Use, Terms of Sale and Returns Policy.
          </Text>
        </div>

        <Button
          type="submit"
          size="large"
          className="w-full mt-2"
          disabled={!isFormValid || !stripe || !elements}
          isLoading={submitting}
        >
          Place order
        </Button>
      </form>
    </div>
  )
}

export default CreditCardCheckout
