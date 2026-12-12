import type { TrialStatus, UserProfile } from '../types';

export const TRIAL_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Normalizes email addresses to prevent +alias and Gmail dot-variation trial abuse.
 * - Converts to lowercase and trims whitespace
 * - Treats googlemail.com identically to gmail.com
 * - Strips +aliases on all domains (e.g., user+trial2@gmail.com -> user@gmail.com)
 * - Strips dots from the local part on Gmail (e.g., u.s.e.r+1@gmail.com -> user@gmail.com)
 */
export function normalizeEmail(rawEmail: string): string {
  const cleaned = rawEmail.trim().toLowerCase();
  const atIndex = cleaned.lastIndexOf('@');
  if (atIndex <= 0) return cleaned;

  let local = cleaned.slice(0, atIndex);
  let domain = cleaned.slice(atIndex + 1);

  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }

  // Block +aliases across all providers
  const plusIndex = local.indexOf('+');
  if (plusIndex !== -1) {
    local = local.slice(0, plusIndex);
  }

  // Gmail ignores dots in the local-part
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }

  return `${local}@${domain}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getCanvasFingerprintSignal(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(10, 8, 90, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('SecurityFill-FP-24H', 14, 14);
    return canvas.toDataURL();
  } catch {
    return 'canvas-err';
  }
}

function getWebGLSignal(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl') ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return String(gl.getParameter(gl.RENDERER) || 'webgl');
    const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return `${String(vendor)}|${String(renderer)}`;
  } catch {
    return 'webgl-err';
  }
}

/**
 * Computes a deterministic device/browser fingerprint hash using hardware,
 * display, timezone, WebGL, and canvas signals (without relying on localStorage).
 */
export async function getBrowserFingerprint(): Promise<{
  fingerprintHash: string;
  userAgentSummary: string;
}> {
  const nav = window.navigator as Navigator & { deviceMemory?: number };
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const signals = [
    nav.userAgent || '',
    nav.language || '',
    (nav.languages || []).join(','),
    nav.platform || '',
    String(nav.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    String(nav.maxTouchPoints || 0),
    `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
    String(window.devicePixelRatio || 1),
    tz,
    getWebGLSignal(),
    getCanvasFingerprintSignal(),
  ].join('||');

  const fingerprintHash = await sha256Hex(signals);
  const platformLabel = nav.platform || 'UnknownPlatform';
  const userAgentSummary = `${platformLabel} · ${tz} · ${window.screen.width}x${window.screen.height}`.slice(
    0,
    120
  );

  return { fingerprintHash, userAgentSummary };
}

function extractTimestampMs(ts?: string | number | null): number | null {
  if (ts === null || ts === undefined) return null;
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts;
  }
  if (typeof ts === 'string' && ts.trim()) {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function getTrialStatus(profile: UserProfile | null, nowMs: number = Date.now()): TrialStatus {
  const startedAtMs = extractTimestampMs(profile?.trialStartedAt);
  if (startedAtMs === null) {
    return {
      hasClaimedTrial: false,
      isTrialActive: false,
      isTrialExpired: false,
      remainingMs: 0,
      startedAtMs: null,
      expiresAtMs: null,
    };
  }

  const expiresAtMs = startedAtMs + TRIAL_DURATION_MS;
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const isTrialActive = remainingMs > 0;

  return {
    hasClaimedTrial: true,
    isTrialActive,
    isTrialExpired: !isTrialActive,
    remainingMs,
    startedAtMs,
    expiresAtMs,
  };
}

export function formatTrialRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return '0m';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}m`;
}
