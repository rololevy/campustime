import * as Sentry from "@sentry/nextjs";

import { SENTRY_TUNNEL_PATH, sentryOptions } from "@/lib/observability/sentry-options";

Sentry.init({ ...sentryOptions, tunnel: { path: SENTRY_TUNNEL_PATH } });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
