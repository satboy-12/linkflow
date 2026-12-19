import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret:
    process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production-32chars',
  encryptionKey:
    process.env.ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  linkedinClientId: process.env.LINKEDIN_CLIENT_ID || '',
  linkedinClientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
  linkedinRedirectUri:
    process.env.LINKEDIN_REDIRECT_URI ||
    'http://localhost:4000/api/linkedin/callback',
  linkedinScopes: (
    process.env.LINKEDIN_SCOPES || 'openid,profile,email,w_member_social'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  uploadDir: path.resolve(
    __dirname,
    '../../',
    process.env.UPLOAD_DIR || './uploads'
  ),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 50),
  dbPath: path.resolve(
    __dirname,
    '../../',
    process.env.SQLITE_PATH || './data/linkflow.db'
  ),
  n8nBaseUrl: (process.env.N8N_BASE_URL || 'http://localhost:5678').replace(/\/$/, ''),
  n8nApiKey: process.env.N8N_API_KEY || '',
  n8nWebhookSecret: process.env.N8N_WEBHOOK_SECRET || 'dev-webhook-secret',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
};
