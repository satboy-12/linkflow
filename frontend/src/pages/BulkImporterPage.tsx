import { useEffect, useState } from 'react';
import {
  FileUp,
  CalendarClock,
  CheckCircle2,
  Play,
  Pause,
  AlertCircle,
} from 'lucide-react';
import { api, LinkedInAccount, LinkedInOrganization } from '../lib/api';

export function BulkImporterPage() {
  const [campaigns, setCampaigns] = useState<Array<Record<string, unknown>>>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    campaign: Record<string, unknown>;
    packages: Array<Record<string, unknown>>;
    schedules: Array<Record<string, unknown>>;
  } | null>(null);

  const [accounts, setAccounts] = useState<LinkedInAccount[]>([]);
  const [orgs, setOrgs] = useState<LinkedInOrganization[]>([]);
  const [selectedDest, setSelectedDest] = useState('');
  const [campaignName, setCampaignName] = useState('30-Day LinkedIn Carousel Campaign');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [txtFile, setTxtFile] = useState<File | null>(null);
  const [txtContent, setTxtContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [campRes, liRes] = await Promise.all([
      api.campaigns.list(),
      api.linkedin.status(),
    ]);
    setCampaigns(campRes.campaigns);
    setAccounts(liRes.accounts);
    setOrgs(liRes.organizations);
    if (liRes.accounts.length > 0 && !selectedDest) {
      setSelectedDest(`person:${liRes.accounts[0].id}`);
    }
    if (campRes.campaigns.length > 0 && !activeId) {
      const firstId = campRes.campaigns[0].id as string;
      setActiveId(firstId);
      const d = await api.campaigns.get(firstId);
      setDetail(d);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const refreshDetail = async (id: string) => {
    const d = await api.campaigns.get(id);
    setDetail(d);
    const list = await api.campaigns.list();
    setCampaigns(list.campaigns);
  };

  const ensureCampaign = async (): Promise<string> => {
    if (activeId) return activeId;
    let linkedinAccountId: string | null = null;
    let destinationType = 'person';
    let destinationName = 'Personal Profile';
    if (selectedDest.startsWith('person:')) {
      linkedinAccountId = selectedDest.slice(7);
      const acc = accounts.find((a) => a.id === linkedinAccountId);
      destinationName = acc?.display_name || 'Personal Profile';
    } else if (selectedDest.startsWith('org:')) {
      const [, accId] = selectedDest.split(':');
      linkedinAccountId = accId;
      destinationType = 'organization';
      destinationName = orgs.find((o) => o.linkedin_account_id === accId)?.name || 'Organization';
    }
    const created = await api.campaigns.create({
      name: campaignName,
      linkedinAccountId,
      destinationType,
      destinationName,
      timezone: 'Asia/Kolkata',
    });
    const id = created.campaign.id as string;
    setActiveId(id);
    return id;
  };

  const handleUploadPdf = async () => {
    if (!pdfFile) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const id = await ensureCampaign();
      const res = await api.campaigns.uploadPdf(id, pdfFile);
      setMessage(`Extracted ${res.packagesDetected} daily carousel packages from ${res.pages} PDF pages.`);
      await refreshDetail(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadTxt = async () => {
    if (!txtFile && !txtContent.trim()) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const id = await ensureCampaign();
      const res = await api.campaigns.uploadTxt(id, txtFile, txtContent);
      setMessage(
        `Parsed ${res.totalSchedules} schedule entries (${res.validSchedules} valid, ${res.invalidSchedules} invalid) in ${res.timezone}.`
      );
      await refreshDetail(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TXT schedule import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async () => {
    if (!activeId) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await api.campaigns.activate(activeId);
      setMessage(`Activated 30-Day Automation! ${res.scheduledCount} persistent jobs scheduled.`);
      await refreshDetail(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed');
    } finally {
      setBusy(false);
    }
  };

  const pkgCount = detail?.packages.length ?? 0;
  const validSchedCount =
    detail?.schedules.filter((s) => Number(s.is_valid) === 1).length ?? 0;
  const invalidSchedCount = (detail?.schedules.length ?? 0) - validSchedCount;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            30-Day Content Importer
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload your 30-day carousel PDF and publishing schedule TXT, match days, and activate automation.
          </p>
        </div>

        {detail && (
          <div className="flex items-center gap-2">
            {detail.campaign.status === 'active' ? (
              <button
                onClick={async () => {
                  await api.campaigns.pause(activeId!);
                  refreshDetail(activeId!);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-300 bg-amber-50 text-amber-800 rounded-md"
              >
                <Pause className="h-3.5 w-3.5" />
                Pause Campaign
              </button>
            ) : (
              <button
                onClick={handleActivate}
                disabled={busy || pkgCount === 0 || validSchedCount === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A66C2] hover:bg-[#004182] text-white rounded-md disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                ACTIVATE 30-DAY AUTOMATION
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Step 1-3: Campaign Setup & Two-File Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-[#0A66C2]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Step 1: Upload 30-Day Carousel PDF
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="Campaign Name"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
            <select
              value={selectedDest}
              onChange={(e) => setSelectedDest(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select LinkedIn Destination...</option>
              {accounts.map((a) => (
                <option key={a.id} value={`person:${a.id}`}>
                  {a.display_name} (Personal)
                </option>
              ))}
              {orgs.map((o) => (
                <option key={o.id} value={`org:${o.linkedin_account_id}`}>
                  {o.name} (Organization)
                </option>
              ))}
            </select>
          </div>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
            className="w-full text-xs border border-slate-300 rounded-md p-1.5"
          />
          <button
            onClick={handleUploadPdf}
            disabled={busy || !pdfFile}
            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md disabled:opacity-50"
          >
            Extract 30-Day Carousel PDF
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#0A66C2]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Step 2: Upload 30-Day Schedule TXT
            </h2>
          </div>
          <input
            type="file"
            accept=".txt"
            onChange={(e) => setTxtFile(e.target.files?.[0] || null)}
            className="w-full text-xs border border-slate-300 rounded-md p-1.5"
          />
          <textarea
            rows={3}
            value={txtContent}
            onChange={(e) => setTxtContent(e.target.value)}
            placeholder={`Timezone: Asia/Kolkata\nDay 01 | 2026-12-20 | 09:00 AM`}
            className="w-full p-2 text-xs border border-slate-300 rounded-md font-mono"
          />
          <button
            onClick={handleUploadTxt}
            disabled={busy || (!txtFile && !txtContent.trim())}
            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md disabled:opacity-50"
          >
            Parse &amp; Validate Schedule
          </button>
        </div>
      </div>

      {/* Import Summary */}
      {detail && (
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            30-Day Campaign Summary ({String(detail.campaign.status).toUpperCase()})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
              <span className="text-slate-500">Content Packages</span>
              <p className="text-lg font-semibold text-slate-900">{pkgCount}</p>
            </div>
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
              <span className="text-slate-500">Valid Schedules</span>
              <p className="text-lg font-semibold text-emerald-600">{validSchedCount}</p>
            </div>
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
              <span className="text-slate-500">Invalid Schedules</span>
              <p className="text-lg font-semibold text-red-600">{invalidSchedCount}</p>
            </div>
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
              <span className="text-slate-500">Destination</span>
              <p className="text-sm font-semibold text-slate-900 truncate mt-1">
                {String(detail.campaign.destination_name || 'Not selected')}
              </p>
            </div>
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
              <span className="text-slate-500">Total Campaigns</span>
              <p className="text-lg font-semibold text-slate-900">{campaigns.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* Matched Daily Content List */}
      {detail && detail.packages.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Matched Daily Carousel Packages
            </h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {detail.packages.map((pkg) => {
              const sched = detail.schedules.find(
                (s) => s.day_number === pkg.day_number
              );
              return (
                <div
                  key={String(pkg.id)}
                  className="p-3.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      Day {String(pkg.day_number).padStart(2, '0')} — {String(pkg.title)}
                    </p>
                    <p className="text-slate-500 truncate mt-0.5">
                      {String(pkg.caption)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-slate-700 font-medium">
                      {sched
                        ? `${String(sched.publish_date)} ${String(sched.publish_time)}`
                        : 'No schedule'}
                    </span>
                    <p className="text-[11px] text-slate-400">
                      {String(pkg.slide_count)} slides
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
