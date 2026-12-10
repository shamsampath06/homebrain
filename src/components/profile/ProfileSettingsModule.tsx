import React, { useState, useEffect } from 'react';
import { useHomeBrain } from '../../context/HomeBrainContext';
import { UserRole } from '../../types';
import { InitialAvatar } from '../common/InitialAvatar';
import { PageHeader } from '../layout/PageHeader';
import { seedDemoFamilyData, removeDemoFamilyData, checkDemoSeedStatus } from '../../lib/demoData';
import { dedupeMembers } from '../../lib/supabase';
import { User, Users, Settings, Shield, Plus, Trash2, Check, Lock, Sun, Moon, LogOut, LogIn, X, Bell, Download, FileSpreadsheet, Sparkles, Database, CheckCircle2, AlertCircle } from 'lucide-react';

export const ProfileSettingsShell: React.FC = () => {
  const { activeSubScreen, currentUser, isDarkMode, toggleDarkMode, navigateToSubScreen } = useHomeBrain();
  const isDemoAccount = currentUser?.familyId === 'demo-family-kumar' || String(currentUser?.id || '').startsWith('demo-');
  const [currentTab, setCurrentTab] = useState<'profile' | 'settings' | 'privacy' | 'demo'>(
    activeSubScreen === 'settings' ? 'settings' : activeSubScreen === 'privacy' ? 'privacy' : 'profile'
  );

  useEffect(() => {
    if (activeSubScreen === 'settings') setCurrentTab('settings');
    else if (activeSubScreen === 'privacy') setCurrentTab('privacy');
    else if (activeSubScreen === 'user-profile') setCurrentTab('profile');
  }, [activeSubScreen]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <PageHeader
        title="Profile & Settings"
        subtitle="Manage your account, display preferences, and security"
        actions={
          <div className="flex lg:hidden items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-500" />}
              <span>{isDarkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToSubScreen('login')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-brand-700 dark:text-cyan-400 flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Switch Account</span>
            </button>
          </div>
        }
      />

      {/* Sub-Navigation Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-700 overflow-x-auto">
        <button
          onClick={() => setCurrentTab('profile')}
          className={`pb-3 px-5 text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${currentTab === 'profile'
            ? 'border-brand-600 text-brand-600 dark:text-brand-400'
            : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
        >
          <User className="w-4 h-4" /> User Profile
        </button>
        <button
          onClick={() => setCurrentTab('settings')}
          className={`pb-3 px-5 text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${currentTab === 'settings'
            ? 'border-brand-600 text-brand-600 dark:text-brand-400'
            : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
        >
          <Settings className="w-4 h-4" /> Preferences
        </button>
        <button
          onClick={() => setCurrentTab('privacy')}
          className={`pb-3 px-5 text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${currentTab === 'privacy'
            ? 'border-brand-600 text-brand-600 dark:text-brand-400'
            : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
        >
          <Shield className="w-4 h-4" /> Privacy & Security
        </button>
        {isDemoAccount && (
          <button
            onClick={() => setCurrentTab('demo')}
            className={`pb-3 px-5 text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${currentTab === 'demo'
              ? 'border-purple-600 text-purple-600 dark:text-purple-400'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
          >
            <Sparkles className="w-4 h-4 text-purple-500" /> Demo Family Data
          </button>
        )}
      </div>

      {/* Tab Panels */}
      {currentTab === 'profile' && <UserProfilePanel />}
      {currentTab === 'settings' && <SettingsPanel />}
      {currentTab === 'privacy' && <PrivacySecurityPanel />}
      {isDemoAccount && currentTab === 'demo' && <DemoFamilyDataPanel />}
    </div>
  );
};

const UserProfilePanel: React.FC = () => {
  const { currentUser, updateCurrentUser } = useHomeBrain();
  const [name, setName] = useState(currentUser.name);
  const [email, setEmail] = useState(currentUser.email);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateCurrentUser({ name, email });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-card border border-slate-200 dark:border-slate-700 max-w-2xl space-y-6">
      <div className="flex items-center gap-4 pb-6 border-b border-slate-100 dark:border-slate-700">
        <InitialAvatar name={currentUser.name} className="w-20 h-20 text-2xl ring-4 ring-brand-500/20" />
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{currentUser.name}</h2>
          <p className="text-xs text-slate-500">{currentUser.role} • {currentUser.familyName?.replace(/Kumar Household/i, 'Household') || 'Household'}</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 text-sm font-semibold"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 text-sm"
          />
        </div>

        <div className="pt-4 flex items-center justify-between">
          {saved && <span className="text-xs font-bold text-emerald-600">✓ Profile updated successfully!</span>}
          <button
            type="submit"
            className="ml-auto px-6 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-md"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
};

const FamilyMembersPanel: React.FC = () => {
  const {
    currentUser,
    familyMembers,
    addFamilyMember,
    updateFamilyMember,
    removeFamilyMember,
    emergencyContacts,
    addEmergencyContact,
    updateEmergencyContact,
    deleteEmergencyContact,
    knowledgeList,
    navigateToSubScreen
  } = useHomeBrain();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [role, setRole] = useState<UserRole>('Member');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactPrimary, setContactPrimary] = useState(false);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);

  // Profile completion status (Prompt 3)
  const currentMember = familyMembers.find(m => m.name.toLowerCase() === currentUser?.name?.toLowerCase());
  const hasPhone = Boolean(currentMember?.phone && currentMember.phone.trim().length > 6);
  const hasEmail = Boolean(currentUser?.email && currentUser.email.includes('@'));
  const hasEmergency = emergencyContacts.length > 0;
  const hasHealth = knowledgeList.some(k => k.category === 'Allergies' || k.category === 'Preferences' || k.category === 'Medical' || (k.category as string) === 'Dietary');
  const completedCount = [hasPhone, hasEmail, hasEmergency, hasHealth, Boolean(currentUser?.role)].filter(Boolean).length;
  const completionPercent = Math.round((completedCount / 5) * 100);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !relation || (!phone.trim() && !email.trim())) return;

    const member = {
      name,
      relation,
      avatar: '',
      role,
      phone,
      email
    };
    if (editingId) updateFamilyMember(editingId, member);
    else addFamilyMember(member);

    setShowAdd(false);
    setEditingId(null);
    setName('');
    setRelation('');
  };

  return (
    <div className="space-y-6">
      {/* Profile & Family Info Completion Card (Prompt 3) */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-brand-500/10 via-indigo-500/10 to-purple-500/10 border border-brand-200 dark:border-brand-800/60 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-brand-500 text-white shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  Family Profile & Household Records
                </h4>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                  {completionPercent}% Complete
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Complete your family records so HomeBrain AI can accurately answer questions about birthdays, allergies, and emergency contacts.
              </p>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-brand-500 to-indigo-500 h-full rounded-full transition-all duration-500"
            style={{ width: `${completionPercent}%` }}
          />
        </div>

        {/* Checklist */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <div className={`p-2 rounded-xl text-xs flex items-center gap-1.5 ${hasPhone ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}>
            {hasPhone ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{hasPhone ? 'Phone Saved' : 'Add Phone Number'}</span>
          </div>
          <div className={`p-2 rounded-xl text-xs flex items-center gap-1.5 ${hasEmail ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}>
            {hasEmail ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{hasEmail ? 'Email Saved' : 'Add Email Address'}</span>
          </div>
          <div className={`p-2 rounded-xl text-xs flex items-center gap-1.5 ${hasEmergency ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}>
            {hasEmergency ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{hasEmergency ? 'Emergency SOS' : 'Link Emergency SOS'}</span>
          </div>
          <div
            onClick={() => navigateToSubScreen('add-knowledge')}
            className={`p-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer ${hasHealth ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:opacity-90'}`}
          >
            {hasHealth ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{hasHealth ? 'Allergies Recorded' : '+ Record Allergies'}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <h3 className="font-bold text-base text-slate-900 dark:text-white">Connected Family Members</h3>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="px-4 py-2 rounded-xl bg-brand-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md hover:bg-brand-700 transition-colors"
        >
          <Plus className="w-4 h-4" /> Add Family Member
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="p-4 rounded-3xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
          <h4 className="font-bold text-xs text-slate-800 dark:text-slate-200">Invite New Member</h4>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Name"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
            />
            <input type="email" placeholder="Email (optional)" value={email} onChange={e => setEmail(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs" />
            <input type="tel" placeholder="Phone (optional)" value={phone} onChange={e => setPhone(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs" />
            <input
              type="text"
              placeholder="Relation (e.g. Uncle, Son)"
              required
              value={relation}
              onChange={e => setRelation(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={role} onChange={e => setRole(e.target.value as UserRole)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs">
              <option value="Parent">Parent</option>
              <option value="Senior">Senior / Elder</option>
              <option value="Child">Child / Teen</option>
              <option value="Member">Member</option>
            </select>
          </div>
          <button type="submit" className="px-4 py-2 bg-brand-600 text-white text-xs font-bold rounded-xl">
            Save Member
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {dedupeMembers(familyMembers).map(m => (
          <div
            key={m.id}
            className="p-4 rounded-3xl bg-white dark:bg-slate-800 shadow-card border border-slate-200/80 dark:border-slate-700 flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <InitialAvatar name={m.name} className="w-12 h-12" />
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-white">{m.name}</p>
                <p className="text-xs text-slate-500">{m.relation} • Role: <span className="font-semibold text-brand-600">{m.role}</span></p>
                {m.phone && <p className="text-[10px] text-slate-400">{m.phone}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setEditingId(m.id);
                  setName(m.name);
                  setRelation(m.relation);
                  setRole(m.role);
                  setPhone(m.phone || '');
                  setEmail(m.email || '');
                  setShowAdd(true);
                }}
                className="text-xs text-brand-600 hover:underline px-2.5 py-1.5 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/40"
              >
                Edit
              </button>
              {familyMembers.length > 1 && (
                <button
                  onClick={() => {
                    if (window.confirm(`Remove ${m.name} from the family?`)) removeFamilyMember(m.id);
                  }}
                  className="text-xs text-rose-500 hover:underline px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Dedicated Emergency Contacts Section */}
      <section className="rounded-3xl bg-white dark:bg-slate-800 p-5 shadow-card border border-slate-200 dark:border-slate-700 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Emergency Contacts</h3>
            <p className="text-xs text-slate-500">Contacts available for confirmed emergency alerts.</p>
          </div>
          {!editingContactId && (
            <button
              type="button"
              onClick={() => {
                setContactName('');
                setContactRelation('');
                setContactPhone('');
                setContactPrimary(false);
                setEditingContactId('new');
              }}
              className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
            >
              Add Contact
            </button>
          )}
        </div>

        {editingContactId && (
          <form
            onSubmit={event => {
              event.preventDefault();
              if (!contactName.trim() || !contactRelation.trim() || !/^[+0-9][0-9 ()-]{6,}$/.test(contactPhone)) return;
              const value = { name: contactName.trim(), relation: contactRelation.trim(), phone: contactPhone.trim(), isPrimary: contactPrimary };
              if (editingContactId === 'new') addEmergencyContact(value);
              else updateEmergencyContact(editingContactId, value);
              setEditingContactId(null);
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input required placeholder="Name" value={contactName} onChange={event => setContactName(event.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 px-3 py-2 text-xs" />
            <input required placeholder="Relation" value={contactRelation} onChange={event => setContactRelation(event.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 px-3 py-2 text-xs" />
            <input required type="tel" placeholder="Phone" value={contactPhone} onChange={event => setContactPhone(event.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 px-3 py-2 text-xs" />
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={contactPrimary} onChange={event => setContactPrimary(event.target.checked)} /> Primary
            </label>
            <div className="sm:col-span-4 flex gap-2">
              <button type="submit" className="rounded-xl bg-rose-600 px-3 py-2 text-xs text-white font-semibold">Save Contact</button>
              <button type="button" onClick={() => setEditingContactId(null)} className="px-3 py-2 text-xs text-slate-600">Cancel</button>
            </div>
          </form>
        )}

        {emergencyContacts.length === 0 ? (
          <p className="text-xs text-slate-400">No emergency contacts added yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {emergencyContacts.map(contact => (
              <div key={contact.id} className="flex items-center justify-between rounded-2xl border border-slate-200/80 dark:border-slate-700 p-3 bg-slate-50/50 dark:bg-slate-900/50">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    {contact.name}
                    {contact.isPrimary && <span className="text-[10px] bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 font-bold px-1.5 py-0.5 rounded">PRIMARY</span>}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{contact.relation} · <a className="text-brand-600 hover:underline" href={`tel:${contact.phone}`}>{contact.phone}</a></p>
                </div>
                <div className="flex gap-2 text-xs">
                  <button onClick={() => { setContactName(contact.name); setContactRelation(contact.relation); setContactPhone(contact.phone); setContactPrimary(contact.isPrimary); setEditingContactId(contact.id); }} className="text-brand-600 hover:underline">Edit</button>
                  <button onClick={() => { if (window.confirm(`Delete ${contact.name}?`)) deleteEmergencyContact(contact.id); }} className="text-rose-600 hover:underline">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const SettingsPanel: React.FC = () => {
  const {
    isDarkMode,
    toggleDarkMode,
    events,
    reminders,
    groceries,
    groceryHistory,
    medicines,
    expenses,
    bills,
    knowledgeList,
    memories,
    familyMembers
  } = useHomeBrain();

  const [language, setLanguage] = useState<string>(() => {
    return localStorage.getItem('homebrain_language') || 'English';
  });

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  });

  const handleLanguageChange = (newLang: string) => {
    setLanguage(newLang);
    localStorage.setItem('homebrain_language', newLang);
  };

  const handleToggleNotifications = async () => {
    if (typeof Notification === 'undefined') {
      alert('Desktop notifications are not supported in this browser.');
      return;
    }
    if (Notification.permission === 'granted') {
      alert('Notifications are already enabled in your browser settings.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setNotificationsEnabled(true);
      new Notification('HomeBrain Notifications Enabled', {
        body: 'You will receive timely alerts for medicine doses and emergency notices.'
      });
    } else {
      setNotificationsEnabled(false);
    }
  };

  // Helper to trigger download
  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 1. JSON Full Export
  const exportAllJSON = () => {
    const householdBackup = {
      exportDate: new Date().toISOString(),
      familyMembers,
      events,
      reminders,
      groceries,
      groceryHistory,
      medicines,
      expenses,
      bills,
      knowledgeList,
      memories
    };
    triggerDownload(
      `homebrain_family_backup_${new Date().toISOString().split('T')[0]}.json`,
      JSON.stringify(householdBackup, null, 2),
      'application/json'
    );
  };

  // 2. CSV Expenses Export
  const exportExpensesCSV = () => {
    const headers = ['Title', 'Amount (INR)', 'Category', 'Date', 'Payer', 'Description'];
    const rows = expenses.map(e => [
      `"${e.title.replace(/"/g, '""')}"`,
      e.amount,
      `"${e.category}"`,
      e.date,
      `"${e.payer}"`,
      `"${(e.description || '').replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    triggerDownload(`homebrain_expenses_${new Date().toISOString().split('T')[0]}.csv`, csvContent, 'text/csv');
  };

  // 3. CSV Groceries Export
  const exportGroceriesCSV = () => {
    const headers = ['Item', 'Quantity', 'Category', 'Status', 'Purchased By', 'Purchased At'];
    const rows = groceries.map(g => [
      `"${g.name.replace(/"/g, '""')}"`,
      `"${g.quantity}"`,
      `"${g.category}"`,
      g.isPurchased ? 'Purchased' : 'Pending',
      `"${g.purchasedBy || ''}"`,
      `"${g.purchasedAt || ''}"`
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    triggerDownload(`homebrain_groceries_${new Date().toISOString().split('T')[0]}.csv`, csvContent, 'text/csv');
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-card border border-slate-200 dark:border-slate-700 max-w-2xl space-y-6">
      {/* Theme */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-700">
        <div>
          <p className="font-bold text-sm text-slate-900 dark:text-white">Theme Display Mode</p>
          <p className="text-xs text-slate-500">Toggle between Light mode and Dark mode</p>
        </div>
        <button
          onClick={toggleDarkMode}
          className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2"
        >
          {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          {isDarkMode ? 'Dark Mode Active' : 'Light Mode Active'}
        </button>
      </div>

      {/* Language */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-700">
        <div>
          <p className="font-bold text-sm text-slate-900 dark:text-white">Application Language</p>
          <p className="text-xs text-slate-500">Persisted interface language for elder accessibility</p>
        </div>
        <select
          value={language}
          onChange={e => handleLanguageChange(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-900 text-xs font-semibold"
        >
          <option value="English">English (US)</option>
          <option value="Hindi">Hindi / हिंदी</option>
          <option value="Spanish">Español</option>
          <option value="Tamil">Tamil / தமிழ்</option>
          <option value="Telugu">Telugu / తెలుగు</option>
        </select>
      </div>

      {/* Push Notifications */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-700">
        <div>
          <p className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-brand-500" /> Desktop & Push Notifications
          </p>
          <p className="text-xs text-slate-500">Receive alerts for emergency SOS, medicines, and bill due dates</p>
        </div>
        <button
          type="button"
          onClick={handleToggleNotifications}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${notificationsEnabled
            ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200'
            : 'bg-brand-600 text-white shadow-sm'
            }`}
        >
          {notificationsEnabled ? '✓ Enabled' : 'Enable Alerts'}
        </button>
      </div>

      {/* Family Data Exports */}
      <div>
        <p className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
          <Download className="w-4 h-4 text-brand-500" /> Export Household Data
        </p>
        <p className="text-xs text-slate-500 mb-3">Download offline copies of your family records at any time</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={exportAllJSON}
            className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 hover:border-brand-400 text-left transition-all"
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white">Full Backup</p>
            <p className="text-[11px] text-slate-400">JSON Archive</p>
          </button>

          <button
            type="button"
            onClick={exportExpensesCSV}
            className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 hover:border-brand-400 text-left transition-all"
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white">Expenses & Bills</p>
            <p className="text-[11px] text-slate-400">CSV Spreadsheet</p>
          </button>

          <button
            type="button"
            onClick={exportGroceriesCSV}
            className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 hover:border-brand-400 text-left transition-all"
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white">Grocery List</p>
            <p className="text-[11px] text-slate-400">CSV Spreadsheet</p>
          </button>
        </div>
      </div>
    </div>
  );
};

const PrivacySecurityPanel: React.FC = () => {
  const { signOut, updatePassword, navigateToSubScreen } = useHomeBrain();
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must contain at least 8 characters.');
      return;
    }
    try {
      await updatePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordSaved(true);
      setTimeout(() => setPasswordSaved(false), 2000);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Password update failed.');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-card border border-slate-200 dark:border-slate-700 max-w-2xl space-y-6">
      <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
        <Lock className="w-4 h-4 text-brand-500" /> Change Account Password
      </h3>

      <form onSubmit={handlePasswordChange} className="space-y-3">
        <input
          type="password"
          placeholder="Current Password"
          required
          value={currentPassword}
          onChange={e => setCurrentPassword(e.target.value)}
          className="w-full px-3.5 py-2 rounded-xl border text-xs"
        />
        <input
          type="password"
          placeholder="New Password"
          required
          value={newPassword}
          onChange={e => setNewPassword(e.target.value)}
          className="w-full px-3.5 py-2 rounded-xl border text-xs"
        />
        <div className="flex items-center justify-between pt-2">
          {passwordSaved && <span className="text-xs font-bold text-emerald-600">✓ Password updated securely!</span>}
          {passwordError && <span className="text-xs font-semibold text-rose-600">{passwordError}</span>}
          <button type="submit" className="ml-auto px-5 py-2 bg-brand-600 text-white text-xs font-bold rounded-xl">
            Update Password
          </button>
        </div>
      </form>

      <div className="border-t border-slate-100 pt-4 dark:border-slate-700 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => navigateToSubScreen('login')}
          className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
        >
          <LogIn className="w-4 h-4 text-brand-600 dark:text-cyan-400" /> Switch Account / Sign In
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
        >
          <LogOut className="w-4 h-4" /> Sign out
        </button>
      </div>
    </div>
  );
};

const DemoFamilyDataPanel: React.FC = () => {
  const {
    currentUser,
    familyMembers,
    events,
    reminders,
    medicines,
    expenses,
    bills,
    groceries,
    documents,
    memories,
    knowledgeList,
    emergencyContacts,
    refreshFamilyData
  } = useHomeBrain();
  const [isSeeding, setIsSeeding] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const seedStatus = checkDemoSeedStatus(familyMembers, events, medicines);

  const handleSeed = async () => {
    if (!currentUser.familyId) return;
    setIsSeeding(true);
    setMessage(null);
    try {
      const res = await seedDemoFamilyData(currentUser.familyId, currentUser.email);
      await refreshFamilyData();
      setMessage({
        text: `✓ Demo Family successfully populated! Created ${res.seededCounts.members} family profiles, ${res.seededCounts.medicines} prescriptions, ${res.seededCounts.bills} bills, and records across all modules.`,
        type: 'success'
      });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Demo data seeding failed.',
        type: 'error'
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleRemove = async () => {
    if (!currentUser.familyId) return;
    if (!window.confirm('Remove all demo records? Any personal family data you created will remain untouched.')) {
      return;
    }
    setIsRemoving(true);
    setMessage(null);
    try {
      const res = await removeDemoFamilyData(currentUser.familyId, {
        members: familyMembers,
        events,
        medicines,
        expenses,
        bills,
        groceries,
        documents,
        memories,
        knowledge: knowledgeList,
        contacts: emergencyContacts,
        reminders
      });
      await refreshFamilyData();
      setMessage({
        text: `✓ Cleaned up ${res.removedCount} demo records safely.`,
        type: 'success'
      });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Demo cleanup failed.',
        type: 'error'
      });
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 sm:p-8 shadow-card border border-slate-200 dark:border-slate-700 max-w-3xl space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-700">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-500" /> Demonstration Family Data
          </h2>
          <p className="text-xs text-slate-500">
            Populate realistic multi-generational household data to demonstrate HomeBrain AI, clinical schedules, bills, and vault records
          </p>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-mono font-bold ${seedStatus?.isSeeded
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
          }`}>
          {seedStatus?.isSeeded ? '✓ Demo Data Loaded' : 'Clean State'}
        </span>
      </div>

      {message && (
        <div className={`p-4 rounded-2xl text-xs flex items-center gap-2 ${message.type === 'success'
          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200'
          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200'
          }`}>
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* 5-Member Household Profile Card */}
      <div className="p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-950/40 border border-purple-200/60 dark:border-purple-900/60 space-y-3">
        <p className="text-xs font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wide">
          Included 5-Member Household (Family Profile)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Rajesh Kumar (52)</p>
            <p className="text-[11px] text-slate-500">Father • Parent • High Blood Pressure (Amlodipine 5mg)</p>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Sunita Kumar (49)</p>
            <p className="text-[11px] text-slate-500">Mother • Parent • Hypothyroidism (Thyronorm 50mcg)</p>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Sarah Kumar (24)</p>
            <p className="text-[11px] text-slate-500">Eldest Daughter • Admin • Financial & Legal records</p>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Sneha Kumar (19)</p>
            <p className="text-[11px] text-slate-500">College Student • Severe Peanut Allergy (EpiPen alert)</p>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Sham Kumar (15)</p>
            <p className="text-[11px] text-slate-500">Son • High School Student • Mild Asthma (Inhaler)</p>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-950">
            <p className="font-bold text-slate-900 dark:text-white">Comprehensive Records</p>
            <p className="text-[11px] text-slate-500">Bills, Prescriptions, Groceries, Deeds, Memories</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-700">
        <button
          type="button"
          onClick={handleRemove}
          disabled={isRemoving || isSeeding}
          className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition-all disabled:opacity-50"
        >
          {isRemoving ? 'Removing Demo Records...' : 'Remove Demo Data'}
        </button>

        <button
          type="button"
          onClick={handleSeed}
          disabled={isSeeding || isRemoving}
          className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-500/25 flex items-center gap-2 transition-all disabled:opacity-50"
        >
          {isSeeding ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Seeding Demo Family...</span>
            </>
          ) : (
            <>
              <Database className="w-4 h-4" />
              <span>Load 5-Member Demo Family</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
