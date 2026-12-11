/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** Initial IDE caller role: admin | maintainer | contributor | viewer (member -> contributor). */
  readonly VITE_DEFAULT_ROLE?: string;
  readonly VITE_DEFAULT_USER_ID?: string;
  /** Upstream hops forwarded as X-Upstream-Chain, e.g. "portal-gateway -> orchestrator-agent". */
  readonly VITE_UPSTREAM_CHAIN?: string;
  /** CSV of business domains forwarded as X-Allowed-Domains ("*" = all). */
  readonly VITE_ALLOWED_DOMAINS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
