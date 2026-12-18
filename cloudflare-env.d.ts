interface CloudflareEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  CERTIFICATES_BUCKET: R2Bucket;
  SESSION_SECRET: string;
  PAYMENT_MODE: string;
  EMAIL_MODE: string;
  NEXT_PUBLIC_TDLR_STATUS: string;
  TDLR_COURSE_NUMBER: string;
  TDLR_PROVIDER_NUMBER: string;
  SITE_URL: string;
  ADMIN_EMAIL: string;
  MAIL_FROM: string;
  MAIL_REPLY_TO: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PRICE_SINGLE?: string;
  STRIPE_PRICE_BULK?: string;
  RESEND_API_KEY?: string;
  REVIEWER_PASSWORD_HASH?: string;
  REVIEWER_ACCESS_UNTIL?: string;
}
