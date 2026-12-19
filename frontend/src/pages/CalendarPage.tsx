import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Upload } from 'lucide-react';
import { api, Post } from '../lib/api';

export function CalendarPage() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<Post[]>([]);
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [cursor, setCursor] = useState(new Date());
  const [draggedPostId, setDraggedPostId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [calendarMd, setCalendarMd] = useState('');
  const [postTime, setPostTime] = useState('09:00');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState('');

  const load = () => {
    api.posts.list({ status: 'all' }).then((res) => {
      setPosts(res.posts.filter((p) => p.scheduled_at || p.published_at));
    });
  };

  useEffect(() => {
    load();
  }, []);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<Date | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const postsForDate = (date: Date) => {
    const key = date.toISOString().slice(0, 10);
    return posts.filter((p) => {
      const ts = p.scheduled_at || p.published_at;
      return ts ? ts.slice(0, 10) === key : false;
    });
  };

  const handleDropOnDate = async (date: Date) => {
    if (!draggedPostId) return;
    const iso = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0)
    ).toISOString();
    await api.posts.reschedule(draggedPostId, iso);
    setDraggedPostId(null);
    load();
  };

  const shiftMonth = (delta: number) => {
    setCursor(new Date(year, month + delta, 1));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Content Calendar</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Drag and drop scheduled posts to reschedule, or click any date to create a post.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowImport(!showImport)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0A66C2] text-white rounded-md hover:bg-[#004182]"
          >
            <Upload className="h-3.5 w-3.5" />
            Bulk Import Carousels
          </button>
          <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
            {(['month', 'week', 'day'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-2.5 py-1 text-xs font-medium rounded capitalize ${
                  view === v
                    ? 'bg-[#0A66C2] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showImport && (
        <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Bulk Import Monthly Carousel Calendar (.zip + Markdown)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Carousels ZIP File (PDFs)
              </label>
              <input
                type="file"
                accept=".zip"
                onChange={(e) => setZipFile(e.target.files?.[0] || null)}
                className="w-full text-xs border border-slate-300 rounded-md p-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Daily Posting Time (IST)
              </label>
              <input
                type="time"
                value={postTime}
                onChange={(e) => setPostTime(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-md p-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Calendar Markdown (## Day 1 - Mon 21 Dec 2026 / File: ... / Caption / #Hashtags)
            </label>
            <textarea
              rows={6}
              value={calendarMd}
              onChange={(e) => setCalendarMd(e.target.value)}
              placeholder="Paste your 30-day calendar markdown here..."
              className="w-full p-2.5 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          {importMsg && (
            <p className="text-xs font-medium text-emerald-700">{importMsg}</p>
          )}
          <div className="flex items-center gap-2">
            <button
              disabled={importing || !calendarMd.trim()}
              onClick={async () => {
                setImporting(true);
                setImportMsg('');
                try {
                  const res = await api.posts.bulkImport(zipFile, calendarMd, postTime, 'Asia/Kolkata');
                  setImportMsg(`Imported ${res.importedCount} scheduled posts and extracted ${res.pdfsExtracted} PDFs.`);
                  load();
                } finally {
                  setImporting(false);
                }
              }}
              className="px-3.5 py-1.5 bg-[#0A66C2] text-white text-xs font-medium rounded-md disabled:opacity-50"
            >
              {importing ? 'Importing...' : 'Import & Schedule All'}
            </button>
            <button
              onClick={() => setShowImport(false)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <button
            onClick={() => shiftMonth(-1)}
            className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="text-sm font-semibold text-slate-900">
            {cursor.toLocaleString('default', { month: 'long', year: 'numeric' })}
          </h2>
          <button
            onClick={() => shiftMonth(1)}
            className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {view === 'month' && (
          <div className="grid grid-cols-7 border-b border-slate-200 text-center text-[11px] font-semibold text-slate-500 bg-slate-50">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2 border-r last:border-r-0 border-slate-200">
                {d}
              </div>
            ))}
          </div>
        )}

        {view === 'month' ? (
          <div className="grid grid-cols-7">
            {cells.map((date, idx) => {
              const dayPosts = date ? postsForDate(date) : [];
              return (
                <div
                  key={idx}
                  onDragOver={(e) => date && e.preventDefault()}
                  onDrop={() => date && handleDropOnDate(date)}
                  className="min-h-[105px] p-2 border-r border-b border-slate-200 last:border-r-0 bg-white hover:bg-slate-50/50"
                >
                  {date && (
                    <>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-slate-700">
                          {date.getDate()}
                        </span>
                        <button
                          onClick={() =>
                            navigate(
                              `/compose?date=${date.toISOString().slice(0, 10)}`
                            )
                          }
                          className="text-slate-400 hover:text-[#0A66C2]"
                          title="Schedule on this date"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1">
                        {dayPosts.map((p) => (
                          <div
                            key={p.id}
                            draggable={p.status === 'scheduled'}
                            onDragStart={() => setDraggedPostId(p.id)}
                            onClick={() => navigate(`/compose?edit=${p.id}`)}
                            className="px-1.5 py-1 rounded text-[11px] bg-blue-50 text-[#0A66C2] border border-blue-200 truncate cursor-pointer"
                            title={p.content}
                          >
                            {p.content || '(Media)'}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 divide-y divide-slate-100">
            {posts.length === 0 ? (
              <p className="text-xs text-slate-500">No scheduled or published posts.</p>
            ) : (
              posts.map((p) => (
                <div
                  key={p.id}
                  onClick={() => navigate(`/compose?edit=${p.id}`)}
                  className="py-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50 px-2 rounded"
                >
                  <span className="text-sm text-slate-900 truncate">{p.content}</span>
                  <span className="text-xs text-slate-500 shrink-0 ml-4">
                    {new Date(p.scheduled_at || p.published_at || '').toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
