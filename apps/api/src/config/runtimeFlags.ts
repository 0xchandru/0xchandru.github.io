import type { ApiEnv } from './env.js';

export interface RuntimeControlsState {
  resendInboundEnabled: boolean;
  gmailIntegrationEnabled: boolean;
  crossSiteCookieMode: boolean;
  inlineOutboxPoller: boolean;
  analyticsEnabled: boolean;
  respectDnt: boolean;
}

export class RuntimeFlagController {
  private state: RuntimeControlsState;
  private onChangeListener?: (next: RuntimeControlsState) => void;

  constructor(env: ApiEnv, onChange?: (next: RuntimeControlsState) => void) {
    this.state = {
      resendInboundEnabled: env.RESEND_INBOUND_ENABLED === 'true',
      gmailIntegrationEnabled: env.GMAIL_INTEGRATION_ENABLED === 'true',
      crossSiteCookieMode: env.CORS_CROSS_SITE_COOKIE === 'true',
      inlineOutboxPoller: env.OUTBOX_INLINE_POLLER === 'true',
      analyticsEnabled: true,
      respectDnt: true,
    };
    if (onChange) {
      this.onChangeListener = onChange;
    }
  }

  get(): Readonly<RuntimeControlsState> {
    return this.state;
  }

  setOnChange(listener: (next: RuntimeControlsState) => void) {
    this.onChangeListener = listener;
  }

  hydrateFromEnvAndDb(
    env: ApiEnv,
    dbSettings: {
      runtimeControls?: Partial<{
        resendInboundEnabled: boolean;
        gmailIntegrationEnabled: boolean;
        crossSiteCookieMode: boolean;
        inlineOutboxPoller: boolean;
      }>;
      analyticsConfig?: Partial<{
        enabled: boolean;
        respectDnt: boolean;
      }>;
    },
  ) {
    this.state = {
      resendInboundEnabled:
        dbSettings.runtimeControls?.resendInboundEnabled ?? env.RESEND_INBOUND_ENABLED === 'true',
      gmailIntegrationEnabled:
        dbSettings.runtimeControls?.gmailIntegrationEnabled ??
        env.GMAIL_INTEGRATION_ENABLED === 'true',
      crossSiteCookieMode:
        dbSettings.runtimeControls?.crossSiteCookieMode ?? env.CORS_CROSS_SITE_COOKIE === 'true',
      inlineOutboxPoller:
        dbSettings.runtimeControls?.inlineOutboxPoller ?? env.OUTBOX_INLINE_POLLER === 'true',
      analyticsEnabled: dbSettings.analyticsConfig?.enabled ?? true,
      respectDnt: dbSettings.analyticsConfig?.respectDnt ?? true,
    };
    this.onChangeListener?.(this.state);
  }

  update(patch: Partial<RuntimeControlsState>) {
    this.state = { ...this.state, ...patch };
    this.onChangeListener?.(this.state);
  }
}
