import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'UTC');
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await api.auth.updateProfile({ fullName, timezone });
    await refreshUser();
    setSaved(true);
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your workspace profile and default scheduling timezone.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Email
          </label>
          <input
            type="email"
            disabled
            value={user?.email || ''}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Full Name
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Default Timezone
          </label>
          <input
            type="text"
            required
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>

        {saved && (
          <p className="text-xs text-emerald-600 font-medium">
            Settings saved successfully.
          </p>
        )}

        <button
          type="submit"
          className="px-4 py-2 bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-medium rounded-md"
        >
          Save Changes
        </button>
      </form>
    </div>
  );
}
