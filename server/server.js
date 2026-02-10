import express from "express";
import crypto from "crypto";
import fetch from "node-fetch";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

/* ================= HELPERS ================= */
function base64URLEncode(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest();
}

/* ================= IN-MEMORY STORE (DEV ONLY) ================= */
const pkceStore = new Map();
let tokenStore = null;

/* ================= AUTH ROUTES ================= */
app.get("/integrations/salesforce/auth/initiate", (req, res) => {
  const pkceVerifier = base64URLEncode(crypto.randomBytes(32));
  const challenge = base64URLEncode(sha256(pkceVerifier));
  const state = crypto.randomBytes(16).toString("hex");

  pkceStore.set(state, pkceVerifier);

  let authUrl =
    `${process.env.SF_LOGIN_URL}/services/oauth2/authorize` +
    `?response_type=code` +
    `&client_id=${process.env.SF_CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(process.env.SF_CALLBACK)}` +
    `&scope=openid api refresh_token` +
    `&code_challenge=${challenge}` +
    `&code_challenge_method=S256` +
    `&state=${state}`;

  // Optionally force login/consent via SF_PROMPT env var (e.g., 'login' or 'consent')
  if (process.env.SF_PROMPT) {
    authUrl += `&prompt=${encodeURIComponent(process.env.SF_PROMPT)}`;
  }

  // Validate the generated auth URL so misconfigured envs don't redirect users back to our app
  try {
    const parsed = new URL(authUrl);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname.includes('salesforce.com')) {
      console.error('Invalid Salesforce auth URL host', hostname, authUrl);
      return res.status(500).json({ error: 'misconfigured_salesforce_host', message: `SF_LOGIN_URL resolves to ${hostname}. Expected login.salesforce.com or test.salesforce.com` });
    }
  } catch (err) {
    console.error('Failed to parse authUrl', authUrl, err);
    return res.status(500).json({ error: 'invalid_auth_url', message: 'Failed to build Salesforce auth URL' });
  }

  console.log("Initiate requested, returning auth_url", authUrl);
  res.json({ auth_url: authUrl });
});

app.get("/auth/salesforce/login", (req, res) => {
  const pkceVerifier = base64URLEncode(crypto.randomBytes(32));
  const challenge = base64URLEncode(sha256(pkceVerifier));
  const state = crypto.randomBytes(16).toString("hex");

  pkceStore.set(state, pkceVerifier);

  let authUrl =
    `${process.env.SF_LOGIN_URL}/services/oauth2/authorize` +
    `?response_type=code` +
    `&client_id=${process.env.SF_CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(process.env.SF_CALLBACK)}` +
    `&scope=openid api refresh_token` +
    `&code_challenge=${challenge}` +
    `&code_challenge_method=S256` +
    `&state=${state}`;

  // Allow forcing login/consent for testing via SF_PROMPT
  if (process.env.SF_PROMPT) {
    authUrl += `&prompt=${encodeURIComponent(process.env.SF_PROMPT)}`;
  }

  // Validate redirect host before redirecting
  try {
    const parsed = new URL(authUrl);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname.includes('salesforce.com')) {
      console.error('Invalid Salesforce redirect host', hostname, authUrl);
      return res.status(500).send('Salesforce login misconfigured on server.');
    }
  } catch (err) {
    console.error('Failed to build Salesforce redirect URL', err);
    return res.status(500).send('Failed to build Salesforce redirect URL');
  }

  res.redirect(authUrl);
});

app.get("/auth/salesforce/callback", async (req, res) => {
  const { code, state, error } = req.query;
  console.log('Salesforce callback received:', req.query); // debug log to inspect code/state/error

  if (error) {
    console.error("OAuth error", req.query);
    // Redirect back to frontend with the error details so the UI can show a helpful message
    const redirectUrl =
      `${process.env.FRONTEND_URL.replace(/\/$/, '')}/integrations/salesforce?connected=false` +
      `&error=${encodeURIComponent(error)}` +
      `&error_description=${encodeURIComponent(req.query.error_description || '')}` +
      `&state=${encodeURIComponent(state || '')}`;
    return res.redirect(redirectUrl);
  }

  if (!code || !state) return res.status(400).send("Missing code/state");

  const verifier = pkceStore.get(state);
  pkceStore.delete(state);

  if (!verifier) return res.status(400).send("Invalid state");

  try {
    const response = await fetch(`${process.env.SF_LOGIN_URL}/services/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.SF_CLIENT_ID,
        client_secret: process.env.SF_CLIENT_SECRET,
        redirect_uri: process.env.SF_CALLBACK,
        code,
        code_verifier: verifier
      })
    });

    const tokens = await response.json();
    if (!tokens.access_token) {
      console.error("Token exchange failed", tokens);
      return res.status(500).json(tokens);
    }

    tokenStore = tokens;

    // Redirect to frontend salesforce dashboard with connected flag
    const redirectUrl = `${process.env.FRONTEND_URL.replace(/\/$/, '')}/integrations/salesforce?connected=true`;
    console.log('OAuth successful — redirecting to', redirectUrl);
    res.redirect(redirectUrl);
  } catch (err) {
    console.error("OAuth exchange failed", err);
    res.status(500).send("OAuth failed");
  }
});


/* ================= INTEGRATIONS (FRONTEND COMPAT) ================= */
// Simple in-memory tracking for selected deals/tasks (dev only)
const selectedDeals = new Set();
const selectedTasks = [];

// Check connection status used by the frontend
app.get('/integrations/salesforce/connection', (req, res) => {
  res.json({ connected: !!tokenStore });
});

// Return a list of opportunities (deals) formatted for the frontend
app.get('/integrations/salesforce/deals', async (req, res) => {
  if (!tokenStore) return res.status(200).json({ deals: [] });

  const q = `
    SELECT Id, Name, StageName, Amount, CloseDate
    FROM Opportunity
    WHERE Name LIKE '%Spiked%'
    ORDER BY CloseDate DESC
    LIMIT 200
  `;

  try {
    const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`, {
      headers: { Authorization: `Bearer ${tokenStore.access_token}` }
    });
    const data = await r.json();

    // Map Salesforce records to the fields the frontend expects
    const deals = (data.records || []).map((rec) => ({
      deal_id: rec.Id,
      deal_name: rec.Name,
      stage: rec.StageName || null,
      amount: rec.Amount != null ? String(rec.Amount) : "0",
      close_date: rec.CloseDate || null,
      priority: (rec.Priority || null),
      owner_name: null,
    }));

    res.json({ deals });
  } catch (err) {
    console.error('Error fetching Salesforce opportunities', err);
    res.status(500).json({ error: 'failed_to_fetch_deals' });
  }
});

// Return tasks for a given opportunity (deal)
app.get('/integrations/salesforce/deals/:dealId/tasks', async (req, res) => {
  const { dealId } = req.params;
  if (!tokenStore) return res.status(200).json({ tasks: [] });

  const q = `
    SELECT Id, Subject, Status, ActivityDate, WhatId, Priority, Owner.Name, OwnerId
    FROM Task
    WHERE WhatId = '${dealId}'
    ORDER BY ActivityDate DESC
    LIMIT 200
  `;

  try {
    const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`, {
      headers: { Authorization: `Bearer ${tokenStore.access_token}` }
    });
    const data = await r.json();

    const tasks = (data.records || []).map((t) => ({
      task_id: t.Id,
      title: t.Subject,
      description: '',
      status: t.Status || 'Not Started',
      priority: t.Priority || 'Normal',
      due_date: t.ActivityDate || null,
      assignee_id: t.OwnerId || null,
      assignee_name: t.Owner?.Name || null,
      deal_id: t.WhatId || dealId,
    }));

    res.json({ tasks });
  } catch (err) {
    console.error('Error fetching tasks for deal', dealId, err);
    res.status(500).json({ error: 'failed_to_fetch_tasks' });
  }
});

// Mark a list of deals as selected/tracked (dev: stores in-memory)
app.post('/integrations/salesforce/deals/select', (req, res) => {
  const { deal_ids } = req.body || {};
  if (!Array.isArray(deal_ids)) return res.status(400).json({ error: 'invalid_payload' });

  deal_ids.forEach((id) => selectedDeals.add(id));
  console.log(`✓ Tracked ${deal_ids.length} Salesforce deals:`, Array.from(selectedDeals));
  res.json({ success: true, tracked: deal_ids.length });
});

// Get tracked Salesforce deals with full details
app.get('/integrations/salesforce/deals/tracked', async (req, res) => {
  if (!tokenStore) return res.status(200).json({ deals: [] });

  if (selectedDeals.size === 0) {
    return res.json({ deals: [] });
  }

  const dealIds = Array.from(selectedDeals);
  const idList = dealIds.map(id => `'${id}'`).join(',');
  
  const q = `
    SELECT Id, Name, StageName, Amount, CloseDate
    FROM Opportunity
    WHERE Id IN (${idList})
    ORDER BY CloseDate DESC
  `;

  try {
    const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`, {
      headers: { Authorization: `Bearer ${tokenStore.access_token}` }
    });
    const data = await r.json();

    const deals = (data.records || []).map((rec) => ({
      deal_id: rec.Id,
      deal_name: rec.Name,
      stage: rec.StageName || null,
      amount: rec.Amount != null ? String(rec.Amount) : "0",
      close_date: rec.CloseDate || null,
      priority: null,
      owner_name: null,
    }));

    res.json({ deals });
  } catch (err) {
    console.error('Error fetching tracked Salesforce deals', err);
    res.status(500).json({ error: 'failed_to_fetch_tracked_deals' });
  }
});

// Accept a batch of tasks to track (dev: stores in-memory)
app.post('/integrations/salesforce/tasks/select-batch', (req, res) => {
  const { tasks } = req.body || {};
  if (!Array.isArray(tasks)) return res.status(400).json({ error: 'invalid_payload' });

  tasks.forEach((t) => selectedTasks.push(t));
  res.json({ success: true, tracked: tasks.length });
});

// Return tracked Salesforce tasks (dev: from in-memory store)
app.get('/integrations/salesforce/tasks/tracked', (req, res) => {
  res.json({ tasks: selectedTasks });
});

// Sync task analyses back to Salesforce Task Description
app.post('/integrations/salesforce/tasks/sync-analyses', async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: 'not_authenticated' });

  const { tasks } = req.body || {};
  if (!Array.isArray(tasks)) return res.status(400).json({ error: 'invalid_payload' });

  const marker = '\n\n---\n✨ SpikedAI Latest Update\n';
  const results = [];

  try {
    for (const t of tasks) {
      const taskId = t.task_id;
      const analysis = t.analysis || '';
      if (!taskId || !analysis) {
        results.push({ task_id: taskId, status: 'skipped', reason: 'missing_task_or_analysis' });
        continue;
      }

      // Fetch existing description
      const getResp = await fetch(`${tokenStore.instance_url}/services/data/v59.0/sobjects/Task/${taskId}`, {
        headers: { Authorization: `Bearer ${tokenStore.access_token}` }
      });
      let currentBody = '';
      if (getResp.ok) {
        const json = await getResp.json();
        currentBody = json.Description || '';
      }

      // Append or replace latest update block
      let updatedBody = '';
      if (currentBody.includes(marker)) {
        updatedBody = `${currentBody.split(marker)[0]}${marker}${analysis}`;
      } else {
        updatedBody = `${currentBody}${marker}${analysis}`;
      }

      // Patch task
      const patchResp = await fetch(`${tokenStore.instance_url}/services/data/v59.0/sobjects/Task/${taskId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${tokenStore.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ Description: updatedBody })
      });

      if (patchResp.ok) {
        results.push({ task_id: taskId, status: 'synced' });
      } else {
        const text = await patchResp.text();
        results.push({ task_id: taskId, status: 'failed', error: text });
      }
    }

    res.json({ success: true, results });
  } catch (err) {
    console.error('Error syncing task analyses:', err);
    res.status(500).json({ error: 'sync_failed', message: err.message });
  }
});

// Sync AI summaries to Salesforce Opportunities
app.post('/integrations/salesforce/sync-progress', async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: 'not_authenticated' });

  const { deals } = req.body || {};
  if (!Array.isArray(deals)) return res.status(400).json({ error: 'invalid_payload' });

  console.log(`🔄 Syncing ${deals.length} Salesforce deals with AI summaries...`);

  try {
    const syncedItems = [];

    for (const deal of deals) {
      const { deal_id, deal_name, ai_summary } = deal;
      
      if (!deal_id || !ai_summary) {
        console.warn(`Skipping deal ${deal_name}: missing deal_id or ai_summary`);
        continue;
      }

      // Update the Opportunity Description field with AI summary
      const updateUrl = `${tokenStore.instance_url}/services/data/v59.0/sobjects/Opportunity/${deal_id}`;
      
      const updateBody = {
        Description: `AI Meeting Summary:\n\n${ai_summary}`
      };

      const response = await fetch(updateUrl, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${tokenStore.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updateBody)
      });

      if (response.ok) {
        console.log(`✅ Updated Salesforce Opportunity ${deal_id} (${deal_name})`);
        syncedItems.push({ deal_id, deal_name, status: 'synced' });
      } else {
        const errorText = await response.text();
        console.error(`❌ Failed to update ${deal_name}:`, errorText);
        syncedItems.push({ deal_id, deal_name, status: 'failed', error: errorText });
      }
    }

    console.log(`✅ Sync complete: ${syncedItems.filter(i => i.status === 'synced').length}/${deals.length} succeeded`);
    res.json({ success: true, synced_items: syncedItems });
  } catch (err) {
    console.error('Error syncing to Salesforce:', err);
    res.status(500).json({ error: 'sync_failed', message: err.message });
  }
});

/* ================= CORE CHECK ================= */
app.get("/api/sf/test", (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });
  res.json({ success: true, instance_url: tokenStore.instance_url });
});

/* ================= IDENTITY ================= */
app.get("/api/sf/whoami", async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const r = await fetch(tokenStore.id, {
    headers: { Authorization: `Bearer ${tokenStore.access_token}` }
  });

  res.json(await r.json());
});

/* ================= CRM DATA ================= */
app.get("/api/sf/accounts", async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const q = `
    SELECT Id, Name, Industry, Type
    FROM Account
    ORDER BY CreatedDate DESC
    LIMIT 10
  `;

  const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${tokenStore.access_token}` } }
  );

  res.json(await r.json());
});

app.get("/api/sf/leads", async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const q = `
    SELECT Id, Name, Company, Status
    FROM Lead
    ORDER BY CreatedDate DESC
    LIMIT 10
  `;

  const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${tokenStore.access_token}` } }
  );

  res.json(await r.json());
});

app.get("/api/sf/opportunities", async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const q = `
    SELECT Id, Name, StageName, Amount, CloseDate
    FROM Opportunity
    ORDER BY CloseDate DESC
    LIMIT 10
  `;

  const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${tokenStore.access_token}` } }
  );

  res.json(await r.json());
});

app.get("/api/sf/tasks", async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const q = `
    SELECT Id, Subject, Status, ActivityDate
    FROM Task
    ORDER BY ActivityDate DESC
    LIMIT 10
  `;

  const r = await fetch(`${tokenStore.instance_url}/services/data/v59.0/query?q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${tokenStore.access_token}` } }
  );

  res.json(await r.json());
});

// Create a task in Salesforce
app.post('/integrations/salesforce/create-task', async (req, res) => {
  if (!tokenStore) return res.status(401).json({ error: "Not authenticated" });

  const { opportunity_id, subject, description, priority, due_date, status } = req.body;

  try {
    const taskData = {
      Subject: subject,
      Description: description || '',
      Priority: priority || 'Normal',
      ActivityDate: due_date,
      Status: status || 'Not Started',
      WhatId: opportunity_id  // Links task to the opportunity
    };

    const response = await fetch(`${tokenStore.instance_url}/services/data/v59.0/sobjects/Task`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${tokenStore.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(taskData)
      }
    );

    const result = await response.json();
    
    if (response.ok) {
      res.json({ success: true, task_id: result.id, ...result });
    } else {
      res.status(response.status).json({ error: 'Failed to create task', details: result });
    }
  } catch (error) {
    console.error('Error creating Salesforce task:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

app.get('/', (req, res) => res.send('Spiked Salesforce wrapper running'));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
