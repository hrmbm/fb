import type { MetricSource, PublishingMode } from '../lib/domain';

export type NavRoute =
  | 'overview'
  | 'accounts'
  | 'products'
  | 'publishing'
  | 'inbox'
  | 'leads'
  | 'followup'
  | 'analytics'
  | 'automation'
  | 'integration'
  | 'activity'
  | 'settings';

export interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string;
  role: 'admin' | 'operator' | 'viewer';
  avatar_url: string | null;
}

export interface BrowserProfileRow {
  id: string;
  owner_id: string;
  name: string;
  adapter_type: 'cloak' | 'generic' | 'manual';
  external_profile_id: string | null;
  user_data_dir: string | null;
  executable_path: string | null;
  proxy_type: 'direct' | 'http' | 'https' | 'socks5';
  proxy_host: string | null;
  proxy_port: number | null;
  proxy_username: string | null;
  connection_status: 'direct' | 'connected' | 'untested' | 'offline' | 'error';
  is_running: boolean;
  last_launched_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface SocialAccountRow {
  id: string;
  owner_id: string;
  account_name: string;
  account_label: string | null;
  platform: 'facebook_marketplace' | 'facebook_page' | 'instagram' | 'whatsapp';
  browser_profile_id: string | null;
  account_status: 'active' | 'paused' | 'needs_verification' | 'restricted' | 'archived';
  session_status: 'active' | 'unverified' | 'logged_out' | 'unknown';
  last_manually_verified_at: string | null;
  last_activity_at: string | null;
  location: string | null;
  notes: string | null;
  created_at: string;
}

export interface AccountGroupRow {
  id: string;
  owner_id: string;
  name: string;
  group_type: 'brand' | 'business' | 'product_category' | 'operator' | 'location' | 'custom';
  description: string | null;
  color_token: string;
}

export interface AccountGroupMemberRow {
  id: string;
  group_id: string;
  account_id: string;
}

export interface ProductRow {
  id: string;
  owner_id: string;
  sku: string;
  name: string;
  description: string;
  category_name: string;
  price: number;
  currency: string;
  condition: 'new' | 'like_new' | 'used_good' | 'used_fair';
  quantity: number;
  location: string;
  status: 'active' | 'draft' | 'out_of_stock' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface ProductImageRow {
  id: string;
  product_id: string;
  storage_url: string;
  sort_order: number;
  is_primary: boolean;
}

export interface ProductAccountRow {
  id: string;
  product_id: string;
  account_id: string;
  mapping_status: 'mapped' | 'queued' | 'listed' | 'paused' | 'archived';
  custom_price: number | null;
  custom_title: string | null;
  notes: string | null;
}

export interface ListingRow {
  id: string;
  product_id: string;
  account_id: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  location: string;
  listing_url: string | null;
  publishing_mode: PublishingMode;
  status: 'draft' | 'ready' | 'queued' | 'awaiting_manual_action' | 'published' | 'paused' | 'archived' | 'failed';
  metric_source: MetricSource;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublishingJobRow {
  id: string;
  job_name: string;
  listing_id: string | null;
  account_id: string | null;
  product_id: string | null;
  publishing_mode: PublishingMode;
  scheduled_for: string;
  status: 'pending' | 'ready_for_manual' | 'running' | 'completed' | 'failed' | 'cancelled';
  requires_manual_action: boolean;
  error_message: string | null;
  created_at: string;
}

export interface PublishingLogRow {
  id: string;
  job_id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  created_at: string;
}

export interface CustomerRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  social_handle: string | null;
  location: string | null;
  tags: string[];
  notes: string | null;
}

export interface ConversationRow {
  id: string;
  account_id: string;
  channel_code: string;
  customer_id: string;
  product_id: string | null;
  listing_id: string | null;
  subject: string | null;
  status: 'open' | 'pending' | 'resolved' | 'archived';
  unread_count: number;
  last_message_preview: string | null;
  last_message_at: string;
  original_url: string | null;
  data_source: 'official_api' | 'manual_capture' | 'csv_import';
  internal_notes: string | null;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  account_id: string;
  channel_code: string;
  customer_id: string | null;
  product_id: string | null;
  direction: 'incoming' | 'outgoing' | 'internal_note';
  message_text: string;
  attachment_url: string | null;
  data_source: 'official_api' | 'manual_capture' | 'csv_import';
  status: 'received' | 'sent' | 'logged_locally' | 'failed';
  event_received_at: string;
  db_inserted_at: string;
  sent_at: string;
}

export interface LeadRow {
  id: string;
  customer_id: string;
  conversation_id: string | null;
  account_id: string | null;
  product_id: string | null;
  channel_code: string;
  title: string;
  contact_info: string | null;
  lead_value: number;
  currency: string;
  stage: 'new' | 'contacted' | 'interested' | 'negotiation' | 'follow_up' | 'won' | 'lost';
  first_contact_at: string;
  last_contact_at: string;
  next_follow_up_at: string | null;
  notes: string | null;
  tags: string[];
  metric_source: MetricSource;
  won_at: string | null;
  created_at: string;
}

export interface LeadActivityRow {
  id: string;
  lead_id: string;
  activity_type: string;
  description: string;
  created_at: string;
}

export interface FollowUpTaskRow {
  id: string;
  lead_id: string | null;
  conversation_id: string | null;
  account_id: string | null;
  product_id: string | null;
  title: string;
  due_at: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'completed' | 'snoozed' | 'cancelled';
  notes: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  event_type: 'incoming_message' | 'new_lead' | 'follow_up_due' | 'publishing_task' | 'account_status' | 'system_alert';
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  dispatched_at: string | null;
  created_at: string;
}

export interface IntegrationEventRow {
  id: string;
  source_type: string;
  event_name: string;
  dedup_key: string | null;
  status: 'received' | 'processed' | 'duplicate' | 'failed';
  event_received_at: string;
  db_inserted_at: string;
  dashboard_ack_at: string | null;
  notification_dispatched_at: string | null;
  latency_ms: number | null;
  error_message: string | null;
}

export interface ActivityLogRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
