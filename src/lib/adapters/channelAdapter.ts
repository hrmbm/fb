/**
 * Omnichannel Connector Architecture
 * Strictly enforces API-Free First policy:
 * - No fake connections.
 * - Clearly differentiates Official Free API, Manual Quick Capture, and Unavailable/Paid-Gated channels.
 */

export type ChannelCode = 'facebook_marketplace' | 'messenger' | 'instagram' | 'whatsapp' | 'manual_inbox';

export interface ChannelDescriptor {
  code: ChannelCode;
  displayName: string;
  supportsAutoIngest: boolean;
  supportsOutboundReply: boolean;
  costTier: 'free' | 'free_quota_then_paid' | 'unavailable';
  statusLabel: string;
  notes: string;
}

export const CHANNEL_ADAPTERS: Record<ChannelCode, ChannelDescriptor> = {
  facebook_marketplace: {
    code: 'facebook_marketplace',
    displayName: 'Facebook Marketplace',
    supportsAutoIngest: false,
    supportsOutboundReply: false,
    costTier: 'unavailable',
    statusLabel: 'Manual Capture Mode',
    notes: 'Meta provides no free C2C Marketplace DM API. Use Quick Capture + Open Original Conversation in CloakBrowser.',
  },
  messenger: {
    code: 'messenger',
    displayName: 'Messenger (Page)',
    supportsAutoIngest: true,
    supportsOutboundReply: true,
    costTier: 'free',
    statusLabel: 'Webhook Ready ($0 Page API)',
    notes: 'Free Meta Messenger API for owned Facebook Pages within the 24-hour customer service window.',
  },
  instagram: {
    code: 'instagram',
    displayName: 'Instagram Messaging',
    supportsAutoIngest: true,
    supportsOutboundReply: true,
    costTier: 'free',
    statusLabel: 'Webhook Ready ($0 IG API)',
    notes: 'Free Instagram Messaging API for linked Professional accounts within 24h window.',
  },
  whatsapp: {
    code: 'whatsapp',
    displayName: 'WhatsApp Cloud',
    supportsAutoIngest: true,
    supportsOutboundReply: true,
    costTier: 'free_quota_then_paid',
    statusLabel: 'Optional (1,000 Free Replies/mo)',
    notes: 'Disabled by default under API-Free First policy. Marketing/utility messages incur per-message Meta fees.',
  },
  manual_inbox: {
    code: 'manual_inbox',
    displayName: 'Quick Capture / CSV',
    supportsAutoIngest: true,
    supportsOutboundReply: false,
    costTier: 'free',
    statusLabel: 'Active ($0 Core)',
    notes: 'Always-available operator Quick Capture & structured CSV import synced via Supabase Realtime.',
  },
};

export function getChannelCapability(code: string): ChannelDescriptor {
  if (code in CHANNEL_ADAPTERS) {
    return CHANNEL_ADAPTERS[code as ChannelCode];
  }
  return CHANNEL_ADAPTERS.manual_inbox;
}
