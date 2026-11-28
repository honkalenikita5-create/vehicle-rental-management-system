export interface HmrStatusInput {
  isDev: boolean;
  disableHmrEnv?: string;
  hasImportMetaHot: boolean;
}

export interface HmrStatusResult {
  enabled: boolean;
  reason: 'active' | 'disabled_by_env' | 'production_build' | 'unavailable';
  message: string;
}

export function resolveHmrStatus({
  isDev,
  disableHmrEnv,
  hasImportMetaHot,
}: HmrStatusInput): HmrStatusResult {
  if (!isDev) {
    return {
      enabled: false,
      reason: 'production_build',
      message: '[PRUVO] HMR is DISABLED (mode=production)',
    };
  }

  const normalizedEnv = String(disableHmrEnv ?? 'false').trim().toLowerCase();
  if (normalizedEnv === 'true') {
    return {
      enabled: false,
      reason: 'disabled_by_env',
      message: '[PRUVO] HMR is DISABLED (DISABLE_HMR=true)',
    };
  }

  if (!hasImportMetaHot) {
    return {
      enabled: false,
      reason: 'unavailable',
      message: '[PRUVO] HMR is DISABLED (DISABLE_HMR=false, import.meta.hot unavailable)',
    };
  }

  return {
    enabled: true,
    reason: 'active',
    message: '[PRUVO] HMR is ENABLED (DISABLE_HMR=false, import.meta.hot active)',
  };
}
