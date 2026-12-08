import dotenv from 'dotenv';
dotenv.config();

const env = (key: string, fallback = ''): string => (process.env[key] ?? fallback).trim();

export const config = {
  port: Number(env('PORT', '4000')),
  databaseUrl: env('DATABASE_URL', 'postgres://horizon:horizon@localhost:5432/horizon'),
  jwtSecret: env('JWT_SECRET', 'change-me-in-production'),
  adminEmail: env('ADMIN_EMAIL', 'admin@horizon.local'),
  adminPassword: env('ADMIN_PASSWORD', 'Admin123!'),
  seedDemoData: env('SEED_DEMO_DATA', 'true') === 'true',
  syncIntervalMinutes: Number(env('SYNC_INTERVAL_MINUTES', '0')),

  // Microsoft Entra ID app registration (shared by Dataverse + Business Central)
  azure: {
    tenantId: env('AZURE_TENANT_ID'),
    clientId: env('AZURE_CLIENT_ID'),
    clientSecret: env('AZURE_CLIENT_SECRET'),
  },

  // Dynamics 365 Sales / Dataverse, e.g. https://yourorg.crm11.dynamics.com
  d365: {
    url: env('D365_URL').replace(/\/$/, ''),
    apiVersion: env('D365_API_VERSION', 'v9.2'),
  },

  // Business Central online
  bc: {
    environment: env('BC_ENVIRONMENT', 'Production'),
    companyId: env('BC_COMPANY_ID'),
    journalCode: env('BC_JOURNAL_CODE', 'HORIZON'),
    autoPostJournal: env('BC_AUTO_POST_JOURNAL', 'false') === 'true',
  },
};

export const azureConfigured = () =>
  Boolean(config.azure.tenantId && config.azure.clientId && config.azure.clientSecret);
export const d365Configured = () => azureConfigured() && Boolean(config.d365.url);
export const bcConfigured = () => azureConfigured() && Boolean(config.bc.environment);
