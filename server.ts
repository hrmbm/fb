import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const DATABASE_URL = process.env.DATABASE_URL || '';
const WEBHOOK_SHARED_SECRET = process.env.WEBHOOK_SHARED_SECRET || '';

const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

const dbPool = DATABASE_URL
  ? new pg.Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
    })
  : null;

async function authenticateRequest(req: express.Request): Promise<{ id: string; email?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || !supabaseAdmin) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Public health endpoint (no secrets exposed)
  app.get('/api/health', async (_req, res) => {
    let dbConnected = false;
    if (dbPool) {
      try {
        await dbPool.query('SELECT 1');
        dbConnected = true;
      } catch {
        dbConnected = false;
      }
    }
    res.json({
      status: 'ok',
      supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY),
      dbConnected,
      timestamp: new Date().toISOString(),
    });
  });

  // Downloadable Local Companion script for operator desktop
  app.get('/api/companion/script', (_req, res) => {
    const companionPath = path.resolve(__dirname, 'companion', 'local-companion.mjs');
    if (!fs.existsSync(companionPath)) {
      res.status(404).json({ error: 'Companion script not found' });
      return;
    }
    res.setHeader('Content-Disposition', 'attachment; filename="omni-local-companion.mjs"');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.sendFile(companionPath);
  });

  // Authenticated DB storage & Cost Monitor telemetry
  app.get('/api/storage-stats', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!dbPool) {
      res.status(503).json({ error: 'Database pool unavailable' });
      return;
    }
    try {
      const sizeRes = await dbPool.query('SELECT pg_database_size(current_database())::bigint AS bytes');
      const countsRes = await dbPool.query(
        `SELECT
          (SELECT count(*)::int FROM public.social_accounts WHERE owner_id = $1) AS accounts,
          (SELECT count(*)::int FROM public.browser_profiles WHERE owner_id = $1) AS profiles,
          (SELECT count(*)::int FROM public.products WHERE owner_id = $1) AS products,
          (SELECT count(*)::int FROM public.listings WHERE owner_id = $1) AS listings,
          (SELECT count(*)::int FROM public.conversations WHERE owner_id = $1) AS conversations,
          (SELECT count(*)::int FROM public.messages WHERE owner_id = $1) AS messages,
          (SELECT count(*)::int FROM public.leads WHERE owner_id = $1) AS leads,
          (SELECT count(*)::int FROM public.follow_up_tasks WHERE owner_id = $1) AS follow_ups,
          (SELECT count(*)::int FROM public.integration_events WHERE owner_id = $1) AS events`,
        [user.id]
      );
      const cronRes = await dbPool.query(
        "SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'omni_process_scheduled_operations'"
      );
      res.json({
        dbBytes: Number(sizeRes.rows[0]?.bytes || 0),
        freeQuotaBytes: 500 * 1024 * 1024,
        counts: countsRes.rows[0],
        cronJob: cronRes.rows[0] || null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load storage stats' });
    }
  });

  // Trigger pg_cron scheduler function on-demand for authenticated user verification
  app.post('/api/cron/run', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!dbPool) {
      res.status(503).json({ error: 'Database pool unavailable' });
      return;
    }
    try {
      const result = await dbPool.query('SELECT public.process_scheduled_operations() AS processed');
      res.json({ processed: Number(result.rows[0]?.processed || 0), ranAt: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Cron execution failed' });
    }
  });

  // Optional Webhook Ingestion Endpoint (Messenger / IG / External Free Connector)
  app.post('/api/webhooks/inbox', async (req, res) => {
    const receivedAt = new Date().toISOString();
    if (WEBHOOK_SHARED_SECRET) {
      const provided = req.headers['x-webhook-secret'];
      if (provided !== WEBHOOK_SHARED_SECRET) {
        res.status(401).json({ error: 'Invalid webhook secret' });
        return;
      }
    }

    const user = await authenticateRequest(req);
    if (!user || !supabaseAdmin) {
      res.status(401).json({ error: 'Bearer authentication required to bind event to workspace' });
      return;
    }

    const { accountId, channelCode = 'messenger', customerName, messageText, externalMessageId, productId } = req.body || {};
    if (!accountId || !customerName || !messageText) {
      res.status(400).json({ error: 'accountId, customerName, and messageText are required' });
      return;
    }

    const dedupKey = externalMessageId
      ? `${user.id}:${channelCode}:${externalMessageId}`
      : crypto.createHash('sha256').update(`${user.id}:${accountId}:${customerName}:${messageText}:${receivedAt.slice(0, 16)}`).digest('hex');

    try {
      const { data: existingEvent } = await supabaseAdmin
        .from('integration_events')
        .select('id')
        .eq('dedup_key', dedupKey)
        .maybeSingle();

      if (existingEvent) {
        res.status(200).json({ status: 'duplicate', dedupKey });
        return;
      }

      const { data: customer } = await supabaseAdmin
        .from('customers')
        .insert({ owner_id: user.id, full_name: String(customerName).slice(0, 120) })
        .select('id')
        .single();

      const { data: conversation } = await supabaseAdmin
        .from('conversations')
        .insert({
          owner_id: user.id,
          account_id: accountId,
          channel_code: channelCode,
          customer_id: customer!.id,
          product_id: productId || null,
          status: 'open',
          unread_count: 1,
          last_message_preview: String(messageText).slice(0, 140),
          last_message_at: receivedAt,
          data_source: 'official_api',
        })
        .select('id')
        .single();

      const insertedAt = new Date().toISOString();
      await supabaseAdmin.from('messages').insert({
        owner_id: user.id,
        conversation_id: conversation!.id,
        account_id: accountId,
        channel_code: channelCode,
        customer_id: customer!.id,
        product_id: productId || null,
        dedup_hash: dedupKey,
        direction: 'incoming',
        message_text: String(messageText),
        data_source: 'official_api',
        status: 'received',
        event_received_at: receivedAt,
        db_inserted_at: insertedAt,
        sent_at: receivedAt,
      });

      const latencyMs = Math.max(1, Date.parse(insertedAt) - Date.parse(receivedAt));
      await supabaseAdmin.from('integration_events').insert({
        owner_id: user.id,
        source_type: channelCode,
        event_name: 'incoming_message',
        dedup_key: dedupKey,
        status: 'processed',
        event_received_at: receivedAt,
        db_inserted_at: insertedAt,
        latency_ms: latencyMs,
        payload: { conversation_id: conversation!.id, customer_name: customerName },
      });

      await supabaseAdmin.from('notifications').insert({
        owner_id: user.id,
        event_type: 'incoming_message',
        title: `New ${channelCode} message`,
        body: `${customerName}: ${String(messageText).slice(0, 90)}`,
        entity_type: 'conversation',
        entity_id: conversation!.id,
      });

      res.status(201).json({ status: 'processed', conversationId: conversation!.id, latencyMs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ingestion failed' });
    }
  });

  // Load clean sample operational dataset into authenticated user's own workspace
  app.post('/api/seed-sample', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !supabaseAdmin) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    try {
      const { count } = await supabaseAdmin
        .from('social_accounts')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', user.id);

      if ((count ?? 0) > 0) {
        res.json({ seeded: false, message: 'Workspace already contains accounts.' });
        return;
      }

      const { data: profiles } = await supabaseAdmin
        .from('browser_profiles')
        .insert([
          {
            owner_id: user.id,
            name: 'Cloak-JKT-01',
            adapter_type: 'cloak',
            external_profile_id: 'cb_prof_jkt_01',
            proxy_type: 'direct',
            connection_status: 'direct',
            notes: 'Main Jakarta Marketplace profile (login manually in CloakBrowser)',
          },
          {
            owner_id: user.id,
            name: 'Cloak-BDG-02',
            adapter_type: 'cloak',
            external_profile_id: 'cb_prof_bdg_02',
            proxy_type: 'direct',
            connection_status: 'direct',
            notes: 'Bandung branch Marketplace profile',
          },
          {
            owner_id: user.id,
            name: 'Chrome-SBY-03',
            adapter_type: 'generic',
            user_data_dir: '~/.omni-browser-profiles/sby-03',
            proxy_type: 'direct',
            connection_status: 'direct',
            notes: 'Fallback isolated Chromium profile',
          },
        ])
        .select('*');

      const p1 = profiles?.[0];
      const p2 = profiles?.[1];
      const p3 = profiles?.[2];

      const { data: accounts } = await supabaseAdmin
        .from('social_accounts')
        .insert([
          {
            owner_id: user.id,
            account_name: 'Studio Gear Jakarta',
            account_label: 'Primary Store',
            platform: 'facebook_marketplace',
            browser_profile_id: p1?.id || null,
            account_status: 'active',
            session_status: 'active',
            last_manually_verified_at: new Date().toISOString(),
            location: 'Jakarta Selatan',
            notes: 'Akun utama penjualan kursi & kamera',
          },
          {
            owner_id: user.id,
            account_name: 'Kopi & Home Bandung',
            account_label: 'Branch BDG',
            platform: 'facebook_marketplace',
            browser_profile_id: p2?.id || null,
            account_status: 'active',
            session_status: 'unverified',
            location: 'Bandung',
            notes: 'Fokus mesin espresso & home appliances',
          },
          {
            owner_id: user.id,
            account_name: 'Studio Gear Page',
            account_label: 'FB Page Inbox',
            platform: 'facebook_page',
            browser_profile_id: p3?.id || null,
            account_status: 'active',
            session_status: 'active',
            last_manually_verified_at: new Date().toISOString(),
            location: 'Surabaya',
            notes: 'Halaman resmi pendukung Messenger API gratis',
          },
        ])
        .select('*');

      const { data: group } = await supabaseAdmin
        .from('account_groups')
        .insert({
          owner_id: user.id,
          name: 'Electronics & Home Studio',
          group_type: 'brand',
          description: 'Primary catalog distribution group',
        })
        .select('*')
        .single();

      if (group && accounts) {
        await supabaseAdmin.from('account_group_members').insert(
          accounts.map((a) => ({ owner_id: user.id, group_id: group.id, account_id: a.id }))
        );
      }

      const { data: products } = await supabaseAdmin
        .from('products')
        .insert([
          {
            owner_id: user.id,
            sku: 'CHR-ERGO-01',
            name: 'Ergonomic Mesh Office Chair Pro',
            description: 'Kursi kerja ergonomis mesh breathable dengan lumbar support adjustable dan armrest 3D.',
            category_name: 'Office Furniture',
            price: 2450000,
            currency: 'IDR',
            condition: 'like_new',
            quantity: 6,
            location: 'Jakarta Selatan',
            status: 'active',
          },
          {
            owner_id: user.id,
            sku: 'CAM-XT4-KIT',
            name: 'Mirrorless Camera Kit 35mm f/1.4',
            description: 'Body silver-black mulus terawat lengkap dengan lensa 35mm prime dan strap kulit.',
            category_name: 'Cameras & Optics',
            price: 16500000,
            currency: 'IDR',
            condition: 'used_good',
            quantity: 2,
            location: 'Jakarta Selatan',
            status: 'active',
          },
          {
            owner_id: user.id,
            sku: 'ESP-PRO-88',
            name: 'Stainless Home Espresso Machine',
            description: 'Mesin espresso dual-gauge stainless steel lengkap portafilter walnut dan tamper.',
            category_name: 'Home Appliances',
            price: 9800000,
            currency: 'IDR',
            condition: 'new',
            quantity: 4,
            location: 'Bandung',
            status: 'active',
          },
        ])
        .select('*');

      if (products && products.length >= 3) {
        await supabaseAdmin.from('product_images').insert([
          {
            owner_id: user.id,
            product_id: products[0].id,
            storage_url: 'assets/sample/chair.jpg',
            is_primary: true,
            sort_order: 0,
          },
          {
            owner_id: user.id,
            product_id: products[1].id,
            storage_url: 'assets/sample/camera.jpg',
            is_primary: true,
            sort_order: 0,
          },
          {
            owner_id: user.id,
            product_id: products[2].id,
            storage_url: 'assets/sample/espresso.jpg',
            is_primary: true,
            sort_order: 0,
          },
        ]);
      }

      if (products && accounts && accounts.length >= 2) {
        await supabaseAdmin.from('product_accounts').insert([
          { owner_id: user.id, product_id: products[0].id, account_id: accounts[0].id, mapping_status: 'listed' },
          { owner_id: user.id, product_id: products[0].id, account_id: accounts[1].id, mapping_status: 'queued' },
          { owner_id: user.id, product_id: products[1].id, account_id: accounts[0].id, mapping_status: 'listed' },
          { owner_id: user.id, product_id: products[2].id, account_id: accounts[1].id, mapping_status: 'listed' },
        ]);

        const { data: listings } = await supabaseAdmin
          .from('listings')
          .insert([
            {
              owner_id: user.id,
              product_id: products[0].id,
              account_id: accounts[0].id,
              title: 'Ergonomic Mesh Office Chair Pro - Jakarta Selatan',
              description: products[0].description,
              price: 2450000,
              currency: 'IDR',
              location: 'Jakarta Selatan',
              publishing_mode: 'human_assisted',
              status: 'published',
              metric_source: 'manually_recorded',
              published_at: new Date().toISOString(),
            },
            {
              owner_id: user.id,
              product_id: products[0].id,
              account_id: accounts[1].id,
              title: 'Kursi Kerja Ergonomis Mesh - Bandung',
              description: products[0].description,
              price: 2550000,
              currency: 'IDR',
              location: 'Bandung',
              publishing_mode: 'human_assisted',
              status: 'awaiting_manual_action',
              metric_source: 'manually_recorded',
            },
            {
              owner_id: user.id,
              product_id: products[2].id,
              account_id: accounts[1].id,
              title: 'Stainless Home Espresso Machine Baru - Bandung',
              description: products[2].description,
              price: 9800000,
              currency: 'IDR',
              location: 'Bandung',
              publishing_mode: 'human_assisted',
              status: 'published',
              metric_source: 'manually_recorded',
              published_at: new Date().toISOString(),
            },
          ])
          .select('*');

        if (listings && listings.length > 1) {
          await supabaseAdmin.from('publishing_jobs').insert({
            owner_id: user.id,
            job_name: 'Publish Kursi Kerja ke Akun Bandung',
            listing_id: listings[1].id,
            account_id: accounts[1].id,
            product_id: products[0].id,
            publishing_mode: 'human_assisted',
            scheduled_for: new Date(Date.now() + 3600 * 1000).toISOString(),
            status: 'ready_for_manual',
            requires_manual_action: true,
          });
        }

        const { data: customers } = await supabaseAdmin
          .from('customers')
          .insert([
            { owner_id: user.id, full_name: 'Andi Wijaya', phone: '0812-8890-1122', location: 'Kemang, Jakarta' },
            { owner_id: user.id, full_name: 'Sinta Lestari', phone: '0813-4421-9087', location: 'Dago, Bandung' },
          ])
          .select('*');

        if (customers && customers.length >= 2) {
          const now = new Date().toISOString();
          const { data: convs } = await supabaseAdmin
            .from('conversations')
            .insert([
              {
                owner_id: user.id,
                account_id: accounts[0].id,
                channel_code: 'facebook_marketplace',
                customer_id: customers[0].id,
                product_id: products[0].id,
                status: 'open',
                unread_count: 1,
                last_message_preview: 'Halo kak, kursi mesh hitam masih ready? Bisa COD hari ini?',
                last_message_at: now,
                original_url: 'https://www.facebook.com/marketplace/inbox',
                data_source: 'manual_capture',
              },
              {
                owner_id: user.id,
                account_id: accounts[1].id,
                channel_code: 'facebook_marketplace',
                customer_id: customers[1].id,
                product_id: products[2].id,
                status: 'open',
                unread_count: 0,
                last_message_preview: 'Mesin espresso garansinya berapa lama ya?',
                last_message_at: now,
                original_url: 'https://www.facebook.com/marketplace/inbox',
                data_source: 'manual_capture',
              },
            ])
            .select('*');

          if (convs && convs.length >= 2) {
            await supabaseAdmin.from('messages').insert([
              {
                owner_id: user.id,
                conversation_id: convs[0].id,
                account_id: accounts[0].id,
                channel_code: 'facebook_marketplace',
                customer_id: customers[0].id,
                product_id: products[0].id,
                direction: 'incoming',
                message_text: 'Halo kak, kursi mesh hitam masih ready? Bisa COD hari ini?',
                data_source: 'manual_capture',
                status: 'received',
                event_received_at: now,
                db_inserted_at: now,
                sent_at: now,
              },
              {
                owner_id: user.id,
                conversation_id: convs[1].id,
                account_id: accounts[1].id,
                channel_code: 'facebook_marketplace',
                customer_id: customers[1].id,
                product_id: products[2].id,
                direction: 'incoming',
                message_text: 'Mesin espresso garansinya berapa lama ya?',
                data_source: 'manual_capture',
                status: 'received',
                event_received_at: now,
                db_inserted_at: now,
                sent_at: now,
              },
            ]);

            const { data: leads } = await supabaseAdmin
              .from('leads')
              .insert([
                {
                  owner_id: user.id,
                  customer_id: customers[0].id,
                  conversation_id: convs[0].id,
                  account_id: accounts[0].id,
                  product_id: products[0].id,
                  channel_code: 'facebook_marketplace',
                  title: 'Andi Wijaya — Ergonomic Mesh Chair',
                  contact_info: '0812-8890-1122',
                  lead_value: 2450000,
                  currency: 'IDR',
                  stage: 'negotiation',
                  next_follow_up_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                  metric_source: 'estimated',
                },
                {
                  owner_id: user.id,
                  customer_id: customers[1].id,
                  conversation_id: convs[1].id,
                  account_id: accounts[1].id,
                  product_id: products[2].id,
                  channel_code: 'facebook_marketplace',
                  title: 'Sinta Lestari — Espresso Machine',
                  contact_info: '0813-4421-9087',
                  lead_value: 9800000,
                  currency: 'IDR',
                  stage: 'won',
                  metric_source: 'manually_recorded',
                  won_at: now,
                },
              ])
              .select('*');

            if (leads && leads.length > 0) {
              await supabaseAdmin.from('follow_up_tasks').insert({
                owner_id: user.id,
                lead_id: leads[0].id,
                conversation_id: convs[0].id,
                account_id: accounts[0].id,
                product_id: products[0].id,
                title: 'Konfirmasi jadwal COD Kemang dengan Andi Wijaya',
                due_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                priority: 'high',
                status: 'pending',
              });
            }
          }
        }
      }

      await supabaseAdmin.from('activity_logs').insert({
        owner_id: user.id,
        actor_id: user.id,
        action: 'workspace.seeded',
        entity_type: 'workspace',
        details: { accounts: 3, products: 3 },
      });

      res.json({ seeded: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Seed failed' });
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Omni Command Center] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
