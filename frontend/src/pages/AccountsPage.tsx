import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link2, RefreshCw, Unlink, Building2, AlertTriangle } from 'lucide-react';
import { api, LinkedInAccount, LinkedInOrganization } from '../lib/api';

export function AccountsPage() {
  const [searchParams] = useSearchParams();
  const [oauthConfigured, setOauthConfigured] = useState(true);
  const [requiredScopes, setRequiredScopes] = useState<string[]>([]);
  const [redirectUri, setRedirectUri] = useState('');
  const [accounts, setAccounts] = useState<LinkedInAccount[]>([]);
  const [organizations, setOrganizations] = useState<LinkedInOrganization[]>([]);
  const [error, setError] = useState(searchParams.get('error') || '');
  const [connectedMsg, setConnectedMsg] = useState(
    searchParams.get('connected') ? 'LinkedIn account connected successfully.' : ''
  );
  const [profileUrl, setProfileUrl] = useState('');
  const [profileName, setProfileName] = useState('');
  const [linking, setLinking] = useState(false);

  const load = () => {
    api.linkedin.status().then((res) => {
      setOauthConfigured(res.oauthConfigured);
      setRequiredScopes(res.requiredScopes);
      setRedirectUri(res.redirectUri);
      setAccounts(res.accounts);
      setOrganizations(res.organizations);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleConnect = async () => {
    setError('');
    try {
      const res = await api.linkedin.connectUrl();
      window.location.href = res.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start LinkedIn OAuth');
    }
  };

  const handleRefresh = async (id: string) => {
    setError('');
    try {
      await api.linkedin.refresh(id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token refresh failed');
    }
  };

  const handleDisconnect = async (id: string) => {
    await api.linkedin.disconnect(id);
    load();
  };

  const handleConnectByLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setConnectedMsg('');
    setLinking(true);
    try {
      await api.linkedin.connectByLink(profileUrl, profileName || undefined);
      setProfileUrl('');
      setProfileName('');
      setConnectedMsg('LinkedIn profile linked! You can now select it as a destination.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link profile');
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">LinkedIn Accounts</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Connect your LinkedIn profile and authorized organization pages via OAuth 2.0.
          </p>
        </div>
        <button
          onClick={handleConnect}
          disabled={!oauthConfigured}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-medium rounded-md disabled:opacity-50 self-start"
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>Connect LinkedIn Account</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {connectedMsg && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
          {connectedMsg}
        </div>
      )}

      {!oauthConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-semibold">
              LinkedIn OAuth credentials are not configured on the backend.
            </p>
            <p>
              Set <code className="font-mono">LINKEDIN_CLIENT_ID</code> and{' '}
              <code className="font-mono">LINKEDIN_CLIENT_SECRET</code> in your{' '}
              <code className="font-mono">.env</code> file, and add{' '}
              <code className="font-mono">{redirectUri}</code> as an authorized redirect URL
              in your LinkedIn Developer App.
            </p>
            <p>
              Requested scopes: <code className="font-mono">{requiredScopes.join(', ')}</code>
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleConnectByLink}
        className="bg-white border border-slate-200 rounded-md p-4 space-y-3"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Connect via LinkedIn Profile Link
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Add your LinkedIn profile URL to select it as a scheduling destination. (Note: Automated API publishing requires OAuth 2.0 authorization.)
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="url"
            required
            value={profileUrl}
            onChange={(e) => setProfileUrl(e.target.value)}
            placeholder="https://www.linkedin.com/in/your-name"
            className="sm:col-span-2 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder="Display Name (optional)"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
        <button
          type="submit"
          disabled={linking}
          className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md disabled:opacity-50"
        >
          {linking ? 'Linking...' : 'Link Profile'}
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
        {accounts.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">
            No LinkedIn accounts connected yet.
          </p>
        ) : (
          accounts.map((acc) => (
            <div key={acc.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {acc.display_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {acc.email || acc.linkedin_sub} • Token expires{' '}
                    {new Date(acc.token_expires_at).toLocaleDateString()}
                    {acc.isExpired && (
                      <span className="ml-2 text-red-600 font-medium">(Expired)</span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRefresh(acc.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                  <button
                    onClick={() => handleDisconnect(acc.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-red-200 text-red-600 rounded hover:bg-red-50"
                  >
                    <Unlink className="h-3 w-3" />
                    Disconnect
                  </button>
                </div>
              </div>

              {organizations.filter((o) => o.linkedin_account_id === acc.id).length >
                0 && (
                <div className="pl-3 border-l-2 border-slate-200 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    Authorized Organization Pages
                  </p>
                  {organizations
                    .filter((o) => o.linkedin_account_id === acc.id)
                    .map((org) => (
                      <div
                        key={org.id}
                        className="flex items-center gap-2 text-xs text-slate-700"
                      >
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        <span>{org.name}</span>
                        <span className="text-slate-400">({org.role})</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
