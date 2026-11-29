# SePay Sandbox integration

VoltGo supports separate Sandbox and Production configurations. This guide covers **Sandbox only**; Sandbox checkout does not move real money. See [Production](SEPAY-PRODUCTION.md) for the separate production setup.

## Environment

Add these values to the backend runtime environment (never commit real values):

```dotenv
SEPAY_ENV=sandbox
SEPAY_MERCHANT_ID_SANDBOX=
SEPAY_SECRET_KEY_SANDBOX=
SEPAY_IPN_SECRET_SANDBOX=
SEPAY_PUBLIC_URL=https://your-domain.ngrok-free.dev
```

- `SEPAY_MERCHANT_ID_SANDBOX` and `SEPAY_SECRET_KEY_SANDBOX`: copy the Sandbox credentials from SePay Dashboard → Cổng thanh toán → Đăng ký → Bắt đầu ngay → Sandbox.
- `SEPAY_IPN_SECRET_SANDBOX`: create a separate secret in Cổng thanh toán → Cấu hình → IPN and select `SECRET_KEY` authentication.
- Use the Sandbox checkout host `https://pay-sandbox.sepay.vn/v1/checkout/init`. Do not use Production credentials or hosts.

The legacy unsuffixed Sandbox variables are supported as fallbacks only. `SEPAY_PUBLIC_URL` must be the current HTTPS backend origin without `/api`.

## SePay dashboard setup

1. Register at https://my.sepay.vn/register.
2. Open Cổng thanh toán → Đăng ký → Bắt đầu ngay.
3. Choose Sandbox and copy the Merchant ID and Secret Key immediately. SePay displays the merchant Secret Key only once.
4. Configure IPN URL as `https://<public-api-host>/api/payments/sepay/ipn` (adjust the API global prefix if deployment differs).
5. Set IPN authentication to `SECRET_KEY` and configure the same value as `SEPAY_IPN_SECRET_SANDBOX`.
6. Use HTTPS. The current demo uses `ngrok http 3000` with the account's assigned HTTPS dev domain; the website is hosted at https://volgo.gt.tc. Keep SQL Server, NestJS and ngrok running. Cloudflare Quick Tunnel (`cloudflared tunnel --url http://localhost:3000`) remains a fallback. If the public URL changes, update `SEPAY_PUBLIC_URL`, the dashboard IPN URL, frontend `VITE_API_URL` (rebuild/reupload) and the mobile API URL, then restart the backend. `FRONTEND_URL=https://volgo.gt.tc` controls the browser return destination.

## Application flow

- Customer calls `POST /api/payments/sepay/bookings/:id/checkout` with `{ "purpose": "BOOKING" }` for the combined outstanding rental and deposit; separate `DEPOSIT` and `RENT` purposes are also supported by the API.
- Backend verifies booking ownership and remaining amount, creates a pending attempt, then returns signed form fields.
- Web frontend or Android WebView POSTs the returned fields to the Sandbox checkout URL.
- The browser return URL is informational only. It never marks an order paid.
- SePay sends IPN. Backend validates `X-Secret-Key`, invoice, VND currency, amount, `ORDER_PAID`, `CAPTURED`, and `APPROVED`, then records the corresponding idempotent SEPAY ledger transaction(s). A combined BOOKING payment can allocate separate RENT and DEPOSIT entries.

## Verification

- Check the payment summary and transaction history on Android and in the Admin/Staff order payment page. Both use the same backend/database and poll for updates.
- If the checkout reports success but no payment is recorded, check the IPN delivery history, endpoint, current tunnel, selected environment, secret and backend logs. Do not pay again blindly.
- Mobile may return automatically to the booking detail once the backend confirms full rental and deposit collection. No client-side success screen marks an order paid.

## Important

- Never commit Merchant Secret Key or IPN Secret.
- Sandbox credentials are isolated from Production.
- IPN is the only source of payment confirmation; a success redirect is not proof of payment.
- Refunds are not automatically executed by this integration. Refunds remain an operator-controlled workflow until a separately approved provider refund API integration is implemented.
