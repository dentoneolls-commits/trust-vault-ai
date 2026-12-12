import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  Check,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SAMPLE_QUESTIONS, SAMPLE_VAULT_DOCS } from '../lib/sampleData';
import { isMissingTableError, supabase } from '../lib/supabase';
import { formatTrialRemaining } from '../lib/trialProtection';
import type {
  ComplianceAnswer,
  ComplianceStatus,
  PaidPlanId,
  PolicyFramework,
  QuestionItem,
  VaultDocument,
} from '../types';

type ConfidenceFilter = 'all' | 'high' | 'review';

interface WorkspacePageProps {
  onOpenUpgrade: (plan?: PaidPlanId) => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({ onOpenUpgrade }) => {
  const {
    user,
    isSignedIn,
    activeAccountEmail,
    profile,
    trialStatus,
    hasPaidAccess,
    hasProAccess,
    startFreeTrial,
  } = useAuth();

  // Trial activation state
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);

  // Left panel: Knowledge Vault state
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [vaultDbAvailable, setVaultDbAvailable] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newFramework, setNewFramework] = useState<PolicyFramework>('SOC2');
  const [newContent, setNewContent] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Right panel: Questionnaire Auto-Filler state
  const [questionsText, setQuestionsText] = useState('');
  const [parsedQuestions, setParsedQuestions] = useState<QuestionItem[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [workerError, setWorkerError] = useState<string | null>(null);

  // Interactive Review Table state
  const [answers, setAnswers] = useState<ComplianceAnswer[]>([]);
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const policyFileRef = useRef<HTMLInputElement>(null);
  const sheetFileRef = useRef<HTMLInputElement>(null);

  // Load user's private vault_docs from Supabase when signed in (safe fallback if table missing)
  useEffect(() => {
    if (!user) {
      setVaultDbAvailable(false);
      return;
    }

    let cancelled = false;
    async function loadVaultDocs() {
      try {
        const { data, error } = await supabase
          .from('vault_docs')
          .select('*')
          .eq('user_id', user!.id)
          .order('created_at', { ascending: false });

        if (cancelled) return;
        if (error) {
          if (isMissingTableError(error)) {
            setVaultDbAvailable(false);
            return;
          }
          console.warn('Supabase vault_docs query warning:', error.message);
          setVaultDbAvailable(false);
          return;
        }

        setVaultDbAvailable(true);
        const mapped: VaultDocument[] = (data || []).map((row: Record<string, unknown>) => ({
          id: String(row.id || ''),
          userId: String(row.user_id || user!.id),
          title: String(row.title || ''),
          framework: (row.framework as PolicyFramework) || 'Custom',
          content: String(row.content || ''),
          updatedAtLabel: 'Synced to Supabase',
        }));
        setVaultDocs(mapped);
      } catch {
        if (!cancelled) setVaultDbAvailable(false);
      }
    }

    void loadVaultDocs();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const activeQuestions: QuestionItem[] = useMemo(() => {
    if (parsedQuestions.length > 0) return parsedQuestions;
    const lines = questionsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((line, index) => {
      const match = line.match(/^([A-Za-z0-9_-]{2,15})[:|\t\-]\s*(.+)$/);
      if (match) {
        return {
          question_id: match[1],
          original_question: match[2].trim(),
        };
      }
      return {
        question_id: `Q-${String(index + 1).padStart(3, '0')}`,
        original_question: line,
      };
    });
  }, [parsedQuestions, questionsText]);

  const handleStartFreeTrial = async () => {
    setTrialError(null);
    if (!isSignedIn) {
      onOpenUpgrade('growth');
      return;
    }
    setTrialBusy(true);
    try {
      await startFreeTrial();
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Unable to start 24-hour free trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  const handleLoadSampleData = async () => {
    setVaultError(null);
    setWorkerError(null);

    if (user && vaultDbAvailable) {
      setVaultBusy(true);
      try {
        const existingTitles = new Set(vaultDocs.map((d) => d.title));
        const missingSamples = SAMPLE_VAULT_DOCS.filter((s) => !existingTitles.has(s.title));
        if (missingSamples.length > 0) {
          const { data: inserted, error } = await supabase
            .from('vault_docs')
            .insert(
              missingSamples.map((s) => ({
                user_id: user.id,
                title: s.title.slice(0, 200),
                framework: s.framework,
                content: s.content.slice(0, 200000),
              }))
            )
            .select('*');

          if (!error && Array.isArray(inserted)) {
            const added: VaultDocument[] = inserted.map((row: Record<string, unknown>) => ({
              id: String(row.id || ''),
              userId: String(row.user_id || user.id),
              title: String(row.title || ''),
              framework: (row.framework as PolicyFramework) || 'Custom',
              content: String(row.content || ''),
              updatedAtLabel: 'Synced to Supabase',
            }));
            setVaultDocs((prev) => [...added, ...prev]);
          } else {
            setVaultDocs((prev) => [...missingSamples, ...prev]);
          }
        }
      } catch {
        setVaultDocs(SAMPLE_VAULT_DOCS);
      } finally {
        setVaultBusy(false);
      }
    } else {
      const existingIds = new Set(vaultDocs.map((d) => d.id));
      const missing = SAMPLE_VAULT_DOCS.filter((s) => !existingIds.has(s.id));
      if (missing.length > 0) {
        setVaultDocs((prev) => [...missing, ...prev]);
      }
    }

    if (activeQuestions.length === 0) {
      setParsedQuestions([]);
      setUploadedFileName(null);
      setQuestionsText(
        SAMPLE_QUESTIONS.map((q) => `${q.question_id}: ${q.original_question}`).join('\n')
      );
    }
  };

  const handleAddVaultDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    const title = newTitle.trim().slice(0, 200);
    const content = newContent.trim().slice(0, 200000);

    if (!title || !content) {
      setVaultError('Provide both a document title and policy text.');
      return;
    }

    if (user && vaultDbAvailable) {
      setVaultBusy(true);
      try {
        const { data, error } = await supabase
          .from('vault_docs')
          .insert({
            user_id: user.id,
            title,
            framework: newFramework,
            content,
          })
          .select('*')
          .single();

        if (!error && data) {
          const row = data as Record<string, unknown>;
          setVaultDocs((prev) => [
            {
              id: String(row.id || ''),
              userId: user.id,
              title,
              framework: newFramework,
              content,
              updatedAtLabel: 'Synced to Supabase',
            },
            ...prev,
          ]);
          setNewTitle('');
          setNewContent('');
          return;
        }
      } catch {
        // Fallback to local session state below
      } finally {
        setVaultBusy(false);
      }
    }

    const created: VaultDocument = {
      id: `local-${Date.now()}`,
      title,
      framework: newFramework,
      content,
      updatedAtLabel: 'Session vault',
    };
    setVaultDocs((prev) => [created, ...prev]);
    setNewTitle('');
    setNewContent('');
  };

  const handleDeleteVaultDoc = async (docId: string) => {
    setVaultError(null);
    if (selectedDocId === docId) setSelectedDocId(null);

    if (user && vaultDbAvailable && !docId.startsWith('local-') && !docId.startsWith('sample-')) {
      try {
        await supabase.from('vault_docs').delete().eq('id', docId).eq('user_id', user.id);
      } catch {
        // Ignore DB error and update local state cleanly
      }
    }
    setVaultDocs((prev) => prev.filter((d) => d.id !== docId));
  };

  const handlePolicyFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultError(null);
    try {
      const text = await file.text();
      setNewTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 200));
      setNewContent(text.slice(0, 200000));
    } catch {
      setVaultError('Unable to read the selected policy file. Use .txt, .md, or .csv text files.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWorkerError(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setWorkerError('No worksheets found in the uploaded file.');
        return;
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const objectRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: '',
      });

      const extracted: QuestionItem[] = [];

      if (objectRows.length > 0) {
        const keys = Object.keys(objectRows[0]);
        const idKey = keys.find((k) => /^(id|q_?id|question_id|ref|code|#)$/i.test(k.trim()));
        const qKey =
          keys.find((k) =>
            /question|prompt|control|requirement|inquiry|description|item/i.test(k.trim())
          ) || keys.find((k) => k !== idKey) || keys[0];

        objectRows.forEach((row, idx) => {
          const qText = String(row[qKey] ?? '').trim();
          if (!qText) return;
          const qId = idKey && String(row[idKey] ?? '').trim()
            ? String(row[idKey]).trim()
            : `Q-${String(idx + 1).padStart(3, '0')}`;
          extracted.push({ question_id: qId, original_question: qText });
        });
      } else {
        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 });
        rawRows.forEach((arr, idx) => {
          const firstCell = Array.isArray(arr) ? String(arr[0] ?? '').trim() : '';
          if (firstCell) {
            extracted.push({
              question_id: `Q-${String(idx + 1).padStart(3, '0')}`,
              original_question: firstCell,
            });
          }
        });
      }

      if (extracted.length === 0) {
        setWorkerError('Could not detect any questionnaire questions in the uploaded sheet.');
        return;
      }

      setParsedQuestions(extracted);
      setUploadedFileName(file.name);
      setQuestionsText(
        extracted.map((q) => `${q.question_id}: ${q.original_question}`).join('\n')
      );
    } catch {
      setWorkerError('Failed to parse spreadsheet. Ensure it is a valid .xlsx or .csv file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRunWorker = async () => {
    setWorkerError(null);
    if (!hasProAccess) {
      setWorkerError(
        'Start your 24-hour free trial or upgrade with PayPal to run the Gemini 2.5 Pro Questionnaire Auto-Filler.'
      );
      return;
    }
    if (vaultDocs.length === 0) {
      setWorkerError('Add at least one policy document to your Knowledge Vault (or click "Load Sample Data") first.');
      return;
    }
    if (activeQuestions.length === 0) {
      setWorkerError('Upload a .xlsx/.csv questionnaire or paste security questions to analyze.');
      return;
    }

    setAnalyzing(true);
    try {
      const response = await fetch('/api/analyze-questionnaire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docs: vaultDocs.map((d) => ({
            title: d.title,
            framework: d.framework,
            content: d.content,
          })),
          questions: activeQuestions.slice(0, 60),
        }),
      });

      const payload = (await response.json()) as {
        results?: Array<Omit<ComplianceAnswer, 'approved'>>;
        error?: string;
      };

      if (!response.ok || !Array.isArray(payload.results)) {
        throw new Error(payload.error || 'Analysis failed.');
      }

      setAnswers(
        payload.results.map((item) => ({
          ...item,
          approved: item.confidence_score >= 85 && item.compliance_status === 'Compliant',
        }))
      );
      setConfidenceFilter('all');
    } catch (err) {
      setWorkerError(err instanceof Error ? err.message : 'Failed to run Gemini 2.5 Pro analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateAnswerField = (
    questionId: string,
    patch: Partial<Pick<ComplianceAnswer, 'drafted_answer' | 'compliance_status' | 'approved'>>
  ) => {
    setAnswers((prev) =>
      prev.map((row) => (row.question_id === questionId ? { ...row, ...patch } : row))
    );
  };

  const handleExportXlsx = () => {
    if (answers.length === 0 || !hasProAccess) return;
    const rows = answers.map((a) => ({
      'Question ID': a.question_id,
      'Original Question': a.original_question,
      'Compliance Status': a.compliance_status,
      'Drafted Answer': a.drafted_answer,
      'Exact Citation': a.exact_citation,
      'Confidence Score (%)': a.confidence_score,
      'Review Approved': a.approved ? 'Approved' : 'Pending Review',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 46 },
      { wch: 18 },
      { wch: 64 },
      { wch: 38 },
      { wch: 20 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Completed Questionnaire');
    XLSX.writeFile(wb, 'SecurityFill_Completed_Questionnaire.xlsx');
  };

  const highConfidenceCount = useMemo(
    () => answers.filter((a) => a.confidence_score >= 85).length,
    [answers]
  );
  const needsReviewCount = useMemo(
    () => answers.filter((a) => a.confidence_score < 85).length,
    [answers]
  );
  const approvedCount = useMemo(
    () => answers.filter((a) => a.approved).length,
    [answers]
  );

  const filteredAnswers = useMemo(() => {
    return answers.filter((row) => {
      if (confidenceFilter === 'high' && row.confidence_score < 85) return false;
      if (confidenceFilter === 'review' && row.confidence_score >= 85) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${row.question_id} ${row.original_question} ${row.drafted_answer} ${row.exact_citation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [answers, confidenceFilter, searchQuery]);

  const selectedDoc = vaultDocs.find((d) => d.id === selectedDocId) || null;

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Hero & KPI Summary Strip */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-800/80">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            SecurityFill &mdash; AI Security Questionnaire Worker
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Ground vendor security assessments in your SOC 2, ISO 27001, and GDPR policies with Gemini 2.5 Pro citations and SheetJS Excel export.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 shrink-0">
          <div>
            <div className="text-xs text-slate-400">Vault Policies</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {vaultDocs.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Questions Loaded</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {activeQuestions.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">High Confidence</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-400 mt-0.5">
              {highConfidenceCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Needs Review</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-amber-400 mt-0.5">
              {needsReviewCount}
            </div>
          </div>
        </div>
      </section>

      {/* 24-Hour Free Trial & Subscription Access Bar */}
      <section className="rounded-xl bg-[#111827] border border-slate-800 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          {hasProAccess ? (
            <Clock className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          )}
          <div className="space-y-0.5">
            {hasPaidAccess ? (
              <>
                <div className="text-sm font-semibold text-white capitalize">
                  SecurityFill {profile?.plan} Plan Active &mdash; Paid Features Unlocked
                </div>
                <p className="text-xs text-slate-400">
                  Full Gemini 2.5 Pro compliance auto-fill, inline editing, and Excel export enabled.
                </p>
              </>
            ) : trialStatus.isTrialActive ? (
              <>
                <div className="text-sm font-semibold text-white">
                  24-Hour Free Trial Active &middot;{' '}
                  <span className="font-mono tabular-nums text-emerald-400">
                    {formatTrialRemaining(trialStatus.remainingMs)} remaining
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Full SecurityFill access enabled{activeAccountEmail ? ` for ${activeAccountEmail}` : ''}. Upgrade anytime with PayPal.
                </p>
              </>
            ) : trialStatus.isTrialExpired ? (
              <>
                <div className="text-sm font-semibold text-amber-300">
                  24-Hour Free Trial Expired
                </div>
                <p className="text-xs text-slate-400">
                  Upgrade with PayPal Checkout to unlock Gemini 2.5 Pro auto-fill and Excel export.
                </p>
              </>
            ) : (
              <>
                <div className="text-sm font-semibold text-white">
                  Unlock SecurityFill AI Auto-Fill &amp; Excel Export
                </div>
                <p className="text-xs text-slate-400">
                  Sign up once for your 24-hour free trial, or upgrade directly with PayPal Checkout.
                </p>
              </>
            )}
            {trialError && (
              <p className="text-xs text-rose-400 pt-1" role="alert">
                {trialError}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!hasPaidAccess && !trialStatus.hasClaimedTrial && (
            <button
              type="button"
              onClick={() => void handleStartFreeTrial()}
              disabled={trialBusy}
              className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {trialBusy ? 'Activating...' : 'Start 24-Hour Free Trial'}
            </button>
          )}
          {!hasPaidAccess && (
            <button
              type="button"
              onClick={() => onOpenUpgrade('growth')}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upgrade with PayPal
            </button>
          )}
        </div>
      </section>

      {/* Dual-Panel AI Compliance Workbench */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT PANEL: Knowledge Vault */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-400" />
                <h2 className="text-base font-semibold text-white">Knowledge Vault</h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {user && vaultDbAvailable
                  ? 'Encrypted Supabase sync active'
                  : 'Workspace policy store ready'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLoadSampleData()}
              disabled={vaultBusy}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample Data
            </button>
          </div>

          {/* Add / Upload Policy Form */}
          <form onSubmit={handleAddVaultDoc} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Policy title (e.g. SOC2 Control Matrix)"
                maxLength={200}
                className="sm:col-span-2 h-9 px-3 rounded-lg bg-[#0B1120] border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={newFramework}
                onChange={(e) => setNewFramework(e.target.value as PolicyFramework)}
                aria-label="Policy framework"
                className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="SOC2">SOC 2</option>
                <option value="ISO27001">ISO 27001</option>
                <option value="GDPR">GDPR</option>
                <option value="HIPAA">HIPAA</option>
                <option value="Custom">Custom</option>
              </select>
            </div>

            <textarea
              rows={4}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Paste SOC 2, ISO 27001, or GDPR policy text with [Page X] or section headers for exact citations..."
              className="w-full p-3 rounded-lg bg-[#0B1120] border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                ref={policyFileRef}
                type="file"
                accept=".txt,.md,.csv,.json"
                onChange={handlePolicyFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => policyFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-700 bg-[#0B1120] hover:bg-slate-800 text-xs text-slate-300 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Policy File
              </button>

              <button
                type="submit"
                disabled={vaultBusy}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {vaultBusy ? 'Saving...' : 'Add to Vault'}
              </button>
            </div>
          </form>

          {vaultError && (
            <p className="text-xs text-rose-400" role="alert">
              {vaultError}
            </p>
          )}

          {/* Stored Vault Documents List */}
          <div className="flex-1 flex flex-col gap-2 min-h-[180px] pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Stored Policies ({vaultDocs.length})</span>
              {selectedDoc && (
                <button
                  type="button"
                  onClick={() => setSelectedDocId(null)}
                  className="text-blue-400 hover:underline cursor-pointer"
                >
                  Close Preview
                </button>
              )}
            </div>

            {vaultDocs.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 rounded-lg bg-[#0B1120] border border-dashed border-slate-800">
                <FileText className="w-6 h-6 text-slate-500 mb-2" />
                <p className="text-xs text-slate-400 max-w-xs">
                  No compliance policies loaded yet. Paste a policy above or click Load Sample Data.
                </p>
              </div>
            ) : selectedDoc ? (
              <div className="flex-1 p-3.5 rounded-lg bg-[#0B1120] border border-slate-800 space-y-2 max-h-64 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">{selectedDoc.title}</div>
                  <span className="text-[11px] font-mono text-blue-400">{selectedDoc.framework}</span>
                </div>
                <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                  {selectedDoc.content}
                </pre>
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/70 max-h-64 overflow-y-auto">
                {vaultDocs.map((docItem) => (
                  <li
                    key={docItem.id}
                    className="py-2.5 flex items-center justify-between gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(docItem.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-xs font-medium text-slate-100 group-hover:text-blue-400 transition-colors truncate">
                        {docItem.title}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-blue-400">{docItem.framework}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span className="font-mono tabular-nums">
                          {docItem.content.length.toLocaleString('en-US')} chars
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVaultDoc(docItem.id)}
                      aria-label={`Remove ${docItem.title}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Questionnaire Auto-Filler */}
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-400" />
                <h2 className="text-base font-semibold text-white">Questionnaire Auto-Filler</h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Import .xlsx or .csv via SheetJS, or paste vendor questions directly.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={sheetFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleSheetUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => sheetFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0B1120] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-400" />
                Upload .xlsx / .csv
              </button>
            </div>
          </div>

          {uploadedFileName && (
            <div className="px-3.5 py-2 rounded-lg bg-blue-950/35 border border-blue-800/60 flex items-center justify-between gap-3 text-xs">
              <span className="text-blue-200 truncate">
                Parsed <strong className="font-mono">{uploadedFileName}</strong> ({parsedQuestions.length} questions detected)
              </span>
              <button
                type="button"
                onClick={() => {
                  setUploadedFileName(null);
                  setParsedQuestions([]);
                }}
                className="text-blue-300 hover:underline shrink-0 cursor-pointer"
              >
                Clear Sheet
              </button>
            </div>
          )}

          <div className="flex-1 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <label htmlFor="questionnaire-input">
                Vendor Questions ({activeQuestions.length} ready)
              </label>
              <button
                type="button"
                onClick={() => {
                  setUploadedFileName(null);
                  setParsedQuestions([]);
                  setQuestionsText(
                    SAMPLE_QUESTIONS.map((q) => `${q.question_id}: ${q.original_question}`).join('\n')
                  );
                }}
                className="text-blue-400 hover:underline cursor-pointer"
              >
                Insert Sample Questions
              </button>
            </div>
            <textarea
              id="questionnaire-input"
              rows={10}
              value={questionsText}
              onChange={(e) => {
                setParsedQuestions([]);
                setUploadedFileName(null);
                setQuestionsText(e.target.value);
              }}
              placeholder={`Paste one security question per line (optional ID prefix), e.g.:\nSEC-01: Is Multi-Factor Authentication (MFA) enforced for all administrative access?\nSEC-02: What encryption standards protect customer data at rest and in transit?`}
              className="flex-1 w-full p-3.5 rounded-lg bg-[#0B1120] border border-slate-700/80 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />
          </div>

          {workerError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{workerError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <span className="text-xs text-slate-400">
              Engine: Gemini 2.5 Pro · Strict JSON Schema + Page Citations
            </span>
            {hasProAccess ? (
              <button
                type="button"
                onClick={() => void handleRunWorker()}
                disabled={analyzing}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analyzing with Gemini 2.5 Pro...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Auto-Fill Questionnaire
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenUpgrade('growth')}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Unlock Auto-Fill (24h Trial or PayPal)
              </button>
            )}
          </div>
        </div>
      </section>

      {/* INTERACTIVE REVIEW TABLE */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">Interactive Compliance Review</h2>
            <p className="text-xs text-slate-400">
              {answers.length > 0
                ? `${approvedCount} of ${answers.length} responses approved · Click any answer to edit inline before exporting.`
                : 'Run the Questionnaire Auto-Filler above to generate cited compliance answers.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Filter Bar */}
            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setConfidenceFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  confidenceFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All ({answers.length})
              </button>
              <button
                type="button"
                onClick={() => setConfidenceFilter('high')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  confidenceFilter === 'high'
                    ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                High Confidence &ge;85% ({highConfidenceCount})
              </button>
              <button
                type="button"
                onClick={() => setConfidenceFilter('review')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  confidenceFilter === 'review'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Needs Review &lt;85% ({needsReviewCount})
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter questions or citations..."
                className="h-9 pl-8 pr-3 rounded-lg bg-[#0B1120] border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-52"
              />
            </div>

            {/* Export Completed .xlsx */}
            <button
              type="button"
              onClick={handleExportXlsx}
              disabled={answers.length === 0 || !hasProAccess}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Completed .xlsx
            </button>
          </div>
        </div>

        {analyzing ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-16 rounded-lg bg-[#0B1120] border border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : answers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-slate-500 mx-auto" />
            <div className="text-sm font-medium text-slate-200">
              No questionnaire responses generated yet
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              Start your 24-hour free trial or upgrade with PayPal, click Load Sample Data in the Knowledge Vault, and press Auto-Fill Questionnaire.
            </p>
          </div>
        ) : filteredAnswers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No items match the current confidence filter or search query.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1120]/70 text-[11px] font-semibold text-slate-400">
                  <th className="py-3 px-4 w-24">ID</th>
                  <th className="py-3 px-4 min-w-[220px]">Original Question</th>
                  <th className="py-3 px-4 w-36">Status</th>
                  <th className="py-3 px-4 min-w-[320px]">Drafted Answer (Inline Edit)</th>
                  <th className="py-3 px-4 min-w-[200px]">Exact Citation</th>
                  <th className="py-3 px-4 w-32 text-right">Confidence</th>
                  <th className="py-3 px-4 w-28 text-right">Approve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {filteredAnswers.map((row) => {
                  const needsReview = row.confidence_score < 85;
                  return (
                    <tr
                      key={row.question_id}
                      className={`align-top transition-colors ${
                        needsReview
                          ? 'bg-amber-500/[0.04] hover:bg-amber-500/[0.08]'
                          : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-200 whitespace-nowrap">
                        {row.question_id}
                      </td>
                      <td className="py-3.5 px-4 text-slate-200 leading-relaxed">
                        {row.original_question}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={row.compliance_status}
                          aria-label={`Compliance status for ${row.question_id}`}
                          onChange={(e) =>
                            updateAnswerField(row.question_id, {
                              compliance_status: e.target.value as ComplianceStatus,
                            })
                          }
                          className={`h-8 px-2 rounded-md bg-[#0B1120] border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                            row.compliance_status === 'Compliant'
                              ? 'border-emerald-500/40 text-emerald-400'
                              : row.compliance_status === 'Partial'
                                ? 'border-amber-500/40 text-amber-400'
                                : 'border-rose-500/40 text-rose-400'
                          }`}
                        >
                          <option value="Compliant">Compliant</option>
                          <option value="Partial">Partial</option>
                          <option value="Gap">Gap</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <textarea
                          rows={3}
                          value={row.drafted_answer}
                          aria-label={`Drafted answer for ${row.question_id}`}
                          onChange={(e) =>
                            updateAnswerField(row.question_id, {
                              drafted_answer: e.target.value,
                            })
                          }
                          className="w-full p-2.5 rounded-lg bg-[#0B1120] border border-slate-800 focus:border-blue-500 text-xs text-slate-200 leading-relaxed focus:outline-none"
                        />
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-sky-300 leading-relaxed">
                        {row.exact_citation}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-mono font-semibold tabular-nums ${
                            needsReview ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {row.confidence_score}%
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            needsReview ? 'text-amber-400/90' : 'text-slate-400'
                          }`}
                        >
                          {needsReview ? 'Needs Review' : 'High Confidence'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            updateAnswerField(row.question_id, {
                              approved: !row.approved,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            row.approved
                              ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                              : 'bg-[#0B1120] border border-slate-700 text-slate-300 hover:border-blue-500 hover:text-white'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          {row.approved ? 'Approved' : 'Approve'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
};
