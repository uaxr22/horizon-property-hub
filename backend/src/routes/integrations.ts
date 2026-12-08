import { Router } from 'express';
import { query } from '../db';
import { config, d365Configured, bcConfigured } from '../config';
import * as crm from '../integrations/dynamicsCrm';
import * as bc from '../integrations/businessCentral';

export const integrationsRouter = Router();

const wrap = (fn: () => Promise<unknown>) => async (_req: any, res: any) => {
  try { res.json(await fn()); } catch (e: any) { res.status(502).json({ error: e.message }); }
};

integrationsRouter.get('/status', async (_req, res) => {
  const last = await query(`SELECT DISTINCT ON (system) system, created_at, status FROM integration_logs ORDER BY system, created_at DESC`);
  res.json({
    d365: { configured: d365Configured(), url: config.d365.url || null, last: last.find((l) => l.system === 'D365') ?? null },
    bc: { configured: bcConfigured(), environment: config.bc.environment, journal: config.bc.journalCode, autoPost: config.bc.autoPostJournal, last: last.find((l) => l.system === 'BC') ?? null },
    syncIntervalMinutes: config.syncIntervalMinutes,
  });
});

integrationsRouter.get('/logs', async (req, res) => {
  const system = req.query.system ? String(req.query.system) : null;
  res.json(await query(`SELECT * FROM integration_logs WHERE ($1::text IS NULL OR system=$1) ORDER BY created_at DESC LIMIT 200`, [system]));
});

// Dynamics 365 CRM
integrationsRouter.post('/d365/test', wrap(crm.testD365));
integrationsRouter.post('/d365/sync', wrap(crm.syncD365All));
integrationsRouter.post('/d365/push/accounts', wrap(crm.pushAccounts));
integrationsRouter.post('/d365/push/contacts', wrap(crm.pushContacts));
integrationsRouter.post('/d365/push/tasks', wrap(crm.pushTasks));
integrationsRouter.post('/d365/push/opportunities', wrap(crm.pushOpportunities));
integrationsRouter.post('/d365/push/cases', wrap(crm.pushCases));
integrationsRouter.post('/d365/pull', wrap(crm.pullFromD365));

// Business Central
integrationsRouter.post('/bc/test', wrap(bc.testBC));
integrationsRouter.get('/bc/companies', wrap(bc.listCompanies));
integrationsRouter.post('/bc/sync', wrap(bc.syncBCAll));
integrationsRouter.post('/bc/pull/accounts', wrap(bc.pullChartOfAccounts));
integrationsRouter.post('/bc/pull/bank-accounts', wrap(bc.pullBankAccounts));
integrationsRouter.post('/bc/push/customers', wrap(bc.pushCustomers));
integrationsRouter.post('/bc/push/vendors', wrap(bc.pushVendors));
integrationsRouter.post('/bc/post-gl', wrap(bc.postGlTransactions));
