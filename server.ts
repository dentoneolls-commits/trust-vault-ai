import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const DEFAULT_PAYPAL_CLIENT_ID =
  'BAAdigt4bbp-Pp8kCMnm0QRhv8r2mDsYYKutt5IceM2Pw8eqRIy4KaWDlaOsvGLIbOdlYNzvYB5zhuNTng';

const PLAN_PRICES_USD = {
  starter: 299,
  growth: 799,
  enterprise: 1499,
} as const;

type PaidPlanId = keyof typeof PLAN_PRICES_USD;

let cachedFirebaseProjectId: string | null = null;
function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
  if (!raw.projectId) {
    throw new Error('Firebase projectId is missing in firebase-applet-config.json.');
  }
  cachedFirebaseProjectId = raw.projectId;
  return cachedFirebaseProjectId;
}

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;
async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase public keys (${res.status}).`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
    certCache = { certs, expiresAt: now + maxAgeSec * 1000 };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<{ uid: string; email: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Authorization Bearer token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase ID token format.');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
    auth_time?: number;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token signature algorithm.');
  }

  const certs = await getFirebasePublicCerts();
  const publicCert = certs[header.kid];
  if (!publicCert) {
    throw new Error('Unable to match Firebase signing certificate.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();
  const validSig = verifier.verify(publicCert, Buffer.from(encodedSignature, 'base64url'));
  if (!validSig) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const projectId = getFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('Firebase ID token subject is missing.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Verified email address is required.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued-at timestamp is invalid.');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    throw new Error('Firebase ID token auth timestamp is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

function getPayPalApiBase(): string {
  return process.env.PAYPAL_ENVIRONMENT === 'sandbox'
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
}

interface VaultDocInput {
  title: string;
  framework: string;
  content: string;
}

interface QuestionInput {
  question_id: string;
  original_question: string;
}

interface ComplianceAnswerResult {
  question_id: string;
  original_question: string;
  compliance_status: 'Compliant' | 'Partial' | 'Gap';
  drafted_answer: string;
  exact_citation: string;
  confidence_score: number;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolvePublicFile(filename: string): string {
  const distCandidate = path.resolve(__dirname, 'dist', filename);
  if (isProduction && fs.existsSync(distCandidate)) {
    return distCandidate;
  }
  return path.resolve(__dirname, 'public', filename);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Explicit static handlers for GSC sitemap, robots.txt, manifest, and service worker
  app.get('/sitemap.xml', (_req, res) => {
    const filePath = resolvePublicFile('sitemap.xml');
    if (!fs.existsSync(filePath)) {
      res.status(404).type('text/plain').send('sitemap.xml not found');
      return;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.sendFile(filePath);
  });

  app.get('/robots.txt', (_req, res) => {
    const filePath = resolvePublicFile('robots.txt');
    if (!fs.existsSync(filePath)) {
      res.status(404).type('text/plain').send('robots.txt not found');
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(filePath);
  });

  app.get('/manifest.json', (_req, res) => {
    const filePath = resolvePublicFile('manifest.json');
    if (!fs.existsSync(filePath)) {
      res.status(404).type('text/plain').send('manifest.json not found');
      return;
    }
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.sendFile(filePath);
  });

  app.get('/sw.js', (_req, res) => {
    const filePath = resolvePublicFile('sw.js');
    if (!fs.existsSync(filePath)) {
      res.status(404).type('text/plain').send('sw.js not found');
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(filePath);
  });

  // Core AI Worker endpoint powered by Gemini 2.5 Pro
  app.post('/api/analyze-questionnaire', async (req, res) => {
    try {
      const body = req.body as {
        docs?: VaultDocInput[];
        questions?: QuestionInput[];
      };

      if (!Array.isArray(body?.docs) || body.docs.length === 0) {
        res.status(400).json({ error: 'At least one Knowledge Vault policy document is required.' });
        return;
      }
      if (!Array.isArray(body?.questions) || body.questions.length === 0) {
        res.status(400).json({ error: 'At least one questionnaire item is required.' });
        return;
      }
      if (body.docs.length > 30) {
        res.status(400).json({ error: 'Maximum 30 policy documents per analysis request.' });
        return;
      }
      if (body.questions.length > 60) {
        res.status(400).json({ error: 'Maximum 60 questions per batch. Split larger files into batches.' });
        return;
      }

      const sanitizedDocs: VaultDocInput[] = [];
      let totalDocChars = 0;
      for (const doc of body.docs) {
        if (
          typeof doc?.title !== 'string' ||
          typeof doc?.content !== 'string' ||
          !doc.title.trim() ||
          !doc.content.trim()
        ) {
          res.status(400).json({ error: 'Each Knowledge Vault document must include a non-empty title and content.' });
          return;
        }
        const trimmedContent = doc.content.trim();
        totalDocChars += trimmedContent.length;
        if (totalDocChars > 350000) {
          res.status(400).json({ error: 'Total Knowledge Vault context exceeds 350,000 characters.' });
          return;
        }
        sanitizedDocs.push({
          title: doc.title.trim().slice(0, 200),
          framework: typeof doc.framework === 'string' && doc.framework.trim() ? doc.framework.trim().slice(0, 32) : 'Custom',
          content: trimmedContent,
        });
      }

      const sanitizedQuestions: QuestionInput[] = [];
      for (let idx = 0; idx < body.questions.length; idx++) {
        const q = body.questions[idx];
        if (typeof q?.original_question !== 'string' || !q.original_question.trim()) {
          res.status(400).json({ error: `Question at index ${idx} is empty or invalid.` });
          return;
        }
        sanitizedQuestions.push({
          question_id:
            typeof q.question_id === 'string' && q.question_id.trim()
              ? q.question_id.trim().slice(0, 64)
              : `Q-${String(idx + 1).padStart(3, '0')}`,
          original_question: q.original_question.trim().slice(0, 2000),
        });
      }

      const vaultContext = sanitizedDocs
        .map(
          (doc, i) =>
            `=== POLICY DOCUMENT ${i + 1}: "${doc.title}" [Framework: ${doc.framework}] ===\n${doc.content}`
        )
        .join('\n\n');

      const questionBlock = sanitizedQuestions
        .map((q) => `- ID: ${q.question_id} | Question: ${q.original_question}`)
        .join('\n');

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-pro',
        contents: `You are an Enterprise Security & Vendor Compliance Auditor for TrustVault AI.

Analyze each security questionnaire item strictly against the provided Knowledge Vault policy documents.

RULES:
1. Return one object per input question, preserving the exact \`question_id\` and \`original_question\`.
2. \`compliance_status\` MUST be exactly one of: "Compliant", "Partial", or "Gap".
   - "Compliant": Directly and fully supported by explicit controls in the Knowledge Vault.
   - "Partial": Partially addressed, conditional, or missing specific operational parameters.
   - "Gap": Not covered in the Knowledge Vault or contradicts policy.
3. \`drafted_answer\`: Write a clear, audit-ready enterprise vendor response grounded ONLY in the provided policies. If it is a Gap or Partial, state clearly what is documented and what remains unverified or requires remediation.
4. \`exact_citation\`: Cite the exact document title, section, and page reference (e.g., "SOC 2 Type II Security Policy, Section 3.1 (Page 4)"). If no policy supports the question, return "No matching control in Knowledge Vault".
5. \`confidence_score\`: Integer 0-100 reflecting evidentiary certainty. Use >= 85 ONLY when explicit, unambiguous policy evidence directly answers the question; use < 85 for Partial, conditional, or Gap answers.

KNOWLEDGE VAULT POLICIES:
${vaultContext}

QUESTIONNAIRE ITEMS:
${questionBlock}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question_id: {
                  type: Type.STRING,
                  description: 'Exact question identifier from input.',
                },
                original_question: {
                  type: Type.STRING,
                  description: 'Exact original question text.',
                },
                compliance_status: {
                  type: Type.STRING,
                  enum: ['Compliant', 'Partial', 'Gap'],
                  description: 'Compliance assessment status.',
                },
                drafted_answer: {
                  type: Type.STRING,
                  description: 'Audit-ready drafted response grounded in Knowledge Vault policies.',
                },
                exact_citation: {
                  type: Type.STRING,
                  description: 'Exact document title, section, and page citation.',
                },
                confidence_score: {
                  type: Type.INTEGER,
                  description: 'Confidence score between 0 and 100.',
                },
              },
              required: [
                'question_id',
                'original_question',
                'compliance_status',
                'drafted_answer',
                'exact_citation',
                'confidence_score',
              ],
            },
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini 2.5 Pro returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as unknown;
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'Unexpected JSON format returned by Gemini 2.5 Pro.' });
        return;
      }

      const results: ComplianceAnswerResult[] = parsed.map((item: Record<string, unknown>, idx: number) => {
        const statusRaw = String(item.compliance_status || 'Partial');
        const compliance_status: 'Compliant' | 'Partial' | 'Gap' =
          statusRaw === 'Compliant' || statusRaw === 'Partial' || statusRaw === 'Gap'
            ? statusRaw
            : 'Partial';
        const scoreNum = Number(item.confidence_score);
        const confidence_score = Number.isFinite(scoreNum)
          ? Math.max(0, Math.min(100, Math.round(scoreNum)))
          : 50;

        return {
          question_id: String(item.question_id || sanitizedQuestions[idx]?.question_id || `Q-${idx + 1}`),
          original_question: String(
            item.original_question || sanitizedQuestions[idx]?.original_question || ''
          ),
          compliance_status,
          drafted_answer: String(item.drafted_answer || ''),
          exact_citation: String(item.exact_citation || 'No matching control in Knowledge Vault'),
          confidence_score,
        };
      });

      res.json({ results });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to analyze questionnaire.';
      console.error('Analyze questionnaire error:', err);
      const statusCode =
        message.includes('GEMINI_API_KEY')
          ? 500
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : message.includes('403') || message.includes('PERMISSION_DENIED')
              ? 403
              : 500;
      res.status(statusCode).json({ error: message });
    }
  });

  // Server-side PayPal REST order verification (uses PAYPAL_CLIENT_SECRET)
  app.post('/api/paypal/verify-order', async (req, res) => {
    let authUser: { uid: string; email: string };
    try {
      authUser = await verifyFirebaseBearerToken(req.headers.authorization);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unauthorized';
      res.status(401).json({ error: msg });
      return;
    }

    const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
    if (!clientSecret) {
      res.status(503).json({
        error:
          'PAYPAL_CLIENT_SECRET is not configured on the server yet. Add PAYPAL_CLIENT_SECRET in AI Studio Secrets (or your hosting environment variables) to enable payment verification.',
        missingSecret: true,
      });
      return;
    }

    const body = req.body as { orderId?: unknown; selectedPlan?: unknown };
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    const selectedPlan = typeof body?.selectedPlan === 'string' ? body.selectedPlan.trim() : '';

    if (!/^[a-zA-Z0-9_-]{5,128}$/.test(orderId)) {
      res.status(400).json({ error: 'Invalid PayPal orderId format.' });
      return;
    }
    if (selectedPlan !== 'starter' && selectedPlan !== 'growth' && selectedPlan !== 'enterprise') {
      res.status(400).json({ error: 'Invalid subscription plan specified.' });
      return;
    }

    const planId = selectedPlan as PaidPlanId;
    const expectedAmountUSD = PLAN_PRICES_USD[planId];
    const clientId = process.env.PAYPAL_CLIENT_ID?.trim() || DEFAULT_PAYPAL_CLIENT_ID;
    const paypalBase = getPayPalApiBase();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const tokenRes = await fetch(`${paypalBase}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
        signal: controller.signal,
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text().catch(() => '');
        console.error('PayPal OAuth token error:', tokenRes.status, errText);
        res.status(502).json({
          error:
            'PayPal server authentication failed. Confirm PAYPAL_CLIENT_SECRET matches your Live PayPal Client ID.',
        });
        return;
      }

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        res.status(502).json({ error: 'PayPal did not return an OAuth access token.' });
        return;
      }

      const orderRes = await fetch(
        `${paypalBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
        }
      );

      if (!orderRes.ok) {
        const errText = await orderRes.text().catch(() => '');
        console.error('PayPal order lookup error:', orderRes.status, errText);
        res.status(400).json({
          error: 'Could not find a valid PayPal order matching that ID.',
        });
        return;
      }

      const orderData = (await orderRes.json()) as {
        id?: string;
        status?: string;
        payer?: { email_address?: string };
        purchase_units?: Array<{
          custom_id?: string;
          amount?: { currency_code?: string; value?: string };
          payments?: {
            captures?: Array<{
              id?: string;
              status?: string;
              amount?: { currency_code?: string; value?: string };
            }>;
          };
        }>;
      };

      if (orderData.id !== orderId || orderData.status !== 'COMPLETED') {
        res.status(402).json({
          error: `PayPal order status is "${orderData.status || 'UNKNOWN'}". Payment must be COMPLETED before unlocking features.`,
        });
        return;
      }

      const unit = orderData.purchase_units?.[0];
      if (!unit) {
        res.status(400).json({ error: 'PayPal order is missing purchase unit details.' });
        return;
      }

      const expectedCustomId = `${authUser.uid}:${planId}`;
      if (unit.custom_id !== expectedCustomId) {
        res.status(403).json({
          error: 'PayPal order does not match this signed-in account and selected plan.',
        });
        return;
      }

      const completedCapture = unit.payments?.captures?.find(
        (cap) => cap.status === 'COMPLETED'
      );
      if (!completedCapture?.id) {
        res.status(402).json({
          error: 'No completed PayPal payment capture was found for this order.',
        });
        return;
      }

      const paidCurrency =
        completedCapture.amount?.currency_code || unit.amount?.currency_code || '';
      const paidValue = Number(completedCapture.amount?.value ?? unit.amount?.value ?? NaN);

      if (
        paidCurrency !== 'USD' ||
        !Number.isFinite(paidValue) ||
        Math.abs(paidValue - expectedAmountUSD) >= 0.01
      ) {
        res.status(402).json({
          error: `Verified PayPal amount (${paidValue} ${paidCurrency}) does not match $${expectedAmountUSD}.00 USD for the ${planId} plan.`,
        });
        return;
      }

      res.json({
        verified: true,
        orderId,
        captureId: completedCapture.id,
        plan: planId,
        amountUSD: expectedAmountUSD,
        currency: 'USD',
        payerEmail: orderData.payer?.email_address || authUser.email,
      });
    } catch (err) {
      console.error('PayPal verification failed:', err);
      res.status(502).json({
        error: 'Unable to verify PayPal payment with PayPal servers. Please retry.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Unknown API route guard
  app.all('/api/{*splat}', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TrustVault AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault AI server:', err);
  process.exit(1);
});
