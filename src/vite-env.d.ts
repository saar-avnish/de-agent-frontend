/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** Initial IDE caller role: admin | maintainer | contributor | viewer (member -> contributor). */
  readonly VITE_DEFAULT_ROLE?: string;
  readonly VITE_DEFAULT_USER_ID?: string;
  /** Comma-separated upstream hops forwarded as X-Upstream-Chain. */
  readonly VITE_UPSTREAM_CHAIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
