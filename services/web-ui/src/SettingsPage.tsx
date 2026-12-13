import React, { useState, useEffect } from 'react';
import { User, Lock, Plug, KeyRound, Tags, Bell, Download, UserCog, BarChart3, Info, Accessibility, Globe, CalendarDays } from 'lucide-react';
import { TabRow, tabPanelProps } from './vendor/palstack-ui-kit';
import { useDocumentTitle } from './utils/useDocumentTitle';
import { AccessibilityTab } from './components/settings/AccessibilityTab';
import { IntegrationsTab } from './components/settings/IntegrationsTab';
import { ConnectionTab } from './components/settings/ConnectionTab';
import { getColors, spacing, borderRadius } from './colors';
import { useToast } from './components/Toast';
import { useDialog } from './components/DialogProvider';
import { getDefaultLocations, getDefaultCategories } from './defaults';
import { getApiBaseUrlFromStorage, getItems, addItemManual, getLocations, getCategories, createLocation, deleteLocation, createCategory, deleteCategory } from './api';
import { useTheme } from './context/ThemeContext';
import { ApiKeysTab } from './components/settings/ApiKeysTab';
import { ProfileTab } from './components/settings/ProfileTab';
import { SecurityTab } from './components/settings/SecurityTab';
import { NotificationsTab } from './components/settings/NotificationsTab';
import { UsersTab } from './components/settings/UsersTab';
import { StatsTab } from './components/settings/StatsTab';
import { ImportExportTab } from './components/settings/ImportExportTab';
import { PreferencesTab } from './components/settings/PreferencesTab';
import { MealTimesCard } from './components/settings/MealTimesCard';
import { CookingTab } from './components/settings/CookingTab';
import { AboutTab } from './components/settings/AboutTab';
import type { User as UserType } from './types';
import EmptyState from './components/EmptyState';
import { withApiDetail } from './utils/apiError';
import { profileMessageStays, profileUpdateMessage } from './profileUpdateMessage';
import * as format from './utils/format';
import { crossfade } from './motion/crossfade';

interface SettingsPageProps {
  currentUser?: UserType | null;
  onReplayTour?: () => void;
  initialTab?: string;
  /** Sign out lives in the side nav, which Settings keeps. */
  onLogout?: () => void;
}

const ADMIN_ONLY_TABS = ['users', 'stats'];

function SettingsPage({ currentUser, onReplayTour, initialTab, onLogout }: SettingsPageProps) {
  useDocumentTitle("Settings");
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const dialog = useDialog();
  const [activeTab, setActiveTab] = useState(initialTab || 'profile');
  // Inside the shell the page stays mounted when a link elsewhere opens /settings?tab=..., so follow the link.
  useEffect(() => { if (initialTab) setActiveTab(initialTab); }, [initialTab]);
  const [timezone, setTimezone] = useState(() => localStorage.getItem('pp_timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone);

  useEffect(() => {
    if (!currentUser) return;
    if ((currentUser as any).timezone) {
      setTimezone((currentUser as any).timezone);
      localStorage.setItem('pp_timezone', (currentUser as any).timezone);
    }
  }, [currentUser]);

  // API base URL — always relative ('') in the hosted app; kept for the API Keys fetch calls
  // API keys go to the server this browser uses (Settings > Connection), not always this page's origin.
  const [apiUrl] = useState(getApiBaseUrlFromStorage());

  // Profile state
  const [profile, setProfile] = useState({
    username: '',
    email: '',
    full_name: ''
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  // Server-truth email + any pending (unconfirmed) email change. Kept separate
  // from `profile` so the PATCH body is unaffected.
  const [serverEmail, setServerEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  
  // Password state
  const [passwordData, setPasswordData] = useState({
    current_password: '',
    new_password: '',
    confirm_password: ''
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  
  // Admin state
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [adminLoading, setAdminLoading] = useState(false);

  // Invite user state
  const [inviteData, setInviteData] = useState<{
    username: string; email: string; full_name: string; send_welcome_email: boolean; password?: string;
  }>({
    username: '',
    email: '',
    full_name: '',
    send_welcome_email: true
  });
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteFormExpanded, setInviteFormExpanded] = useState(false);
  
  // API Keys state
  const [apiKeys, setApiKeys] = useState([]);
  const [showNewKeyForm, setShowNewKeyForm] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyDescription, setNewKeyDescription] = useState('');
  const [newKeyReadOnly, setNewKeyReadOnly] = useState(false);
  const [generatedKey, setGeneratedKey] = useState(null);
  const [loadingKeys, setLoadingKeys] = useState(false);
  
  // Preferences
  const [locations, setLocations] = useState(getDefaultLocations);
  const [categories, setCategories] = useState(getDefaultCategories);
  const [newLocation, setNewLocation] = useState('');
  const [newLocationEmoji, setNewLocationEmoji] = useState('📍');
  const [newCategory, setNewCategory] = useState('');
  const [newCategoryEmoji, setNewCategoryEmoji] = useState('🏷️');
  const [editingLocation, setEditingLocation] = useState(null);
  const [editLocationValue, setEditLocationValue] = useState('');
  const [editLocationEmoji, setEditLocationEmoji] = useState('');
  const [editingCategory, setEditingCategory] = useState(null);
  const [editCategoryValue, setEditCategoryValue] = useState('');
  const [editCategoryEmoji, setEditCategoryEmoji] = useState('');

  // Import/Export
  const [exportFilter, setExportFilter] = useState('all');
  const [exportValue, setExportValue] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importOptions, setImportOptions] = useState({
    skipDuplicates: true,
    updateExisting: false,
  });

  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState({
    notify_expired: true,
    notify_tomorrow: true,
    notify_soon: true,
    notify_reminder: true,
    notification_time: '09:00',
    warning_threshold: 7,
  });
  const [notifSaving, setNotifSaving] = useState(false);

  const isAdmin = currentUser?.is_admin;

  const loadLocationsAndCategories = async () => {
    try {
      const locData = await getLocations();
      const locs = (Array.isArray(locData) ? locData : ((locData as any)?.locations ?? [])).map((l: any) => ({ name: l.name, emoji: l.emoji || '📍' }));
      setLocations([...locs].sort((a, b) => a.name.localeCompare(b.name)));
    } catch {
      setLocations(getDefaultLocations());
    }
    try {
      const catData = await getCategories();
      const cats = (Array.isArray(catData) ? catData : []).map((c: any) => ({
        id: c.id,
        name: c.name,
        emoji: c.emoji || '📦',
        user_defined: c.user_defined ?? false,
      }));
      setCategories([...cats].sort((a, b) => a.name.localeCompare(b.name)));
    } catch {
      setCategories(getDefaultCategories());
    }
  };

  useEffect(() => {
    loadLocationsAndCategories();
    loadApiKeys(apiUrl);

    if (currentUser) {
      loadProfile();
      loadNotifPrefs();
      if (isAdmin) {
        loadUsers();
        loadStats();
      }
    }
  }, [currentUser, isAdmin]);

  // Profile functions
  const loadProfile = async () => {
    try {
      const response = await fetch('/api/users/me', {
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        setProfile({
          username: data.username || '',
          email: data.email || '',
          full_name: data.full_name || ''
        });
        setServerEmail(data.email || '');
        setPendingEmail(data.pending_email || null);
      }
    } catch (error) {
      console.error('Failed to load profile:', error);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setProfileLoading(true);
    setProfileMessage('');

    const usernameChanged = profile.username !== currentUser.username;

    try {
      const response = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify(profile)
      });

      const data = await response.json();

      if (response.ok) {
        // A changed email needs confirming, and the person must hear whether the link went out (Core #44).
        const failed = data?.email_verification_sent === false;
        setProfileMessage(`${failed ? '❌' : '✅'} ${profileUpdateMessage(data, usernameChanged)}`);
        // Reload the profile to get the latest data
        await loadProfile();
        if (!profileMessageStays(data)) setTimeout(() => setProfileMessage(''), 5000);
      } else {
        setProfileMessage(`❌ ${withApiDetail(data, "We couldn't update your profile. Mind trying again?")}`);
      }
    } catch (error) {
      setProfileMessage(`❌ ${"We couldn't reach the server. Check your connection and try again."}`);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMessage('');

    if (passwordData.new_password !== passwordData.confirm_password) {
      setPasswordMessage(`❌ ${"Those passwords don't match yet."}`);
      return;
    }

    if (passwordData.new_password.length < 8) {
      setPasswordMessage(`❌ ${"Password must be at least 8 characters"}`);
      return;
    }

    setPasswordLoading(true);

    try {
      const response = await fetch('/api/users/me/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify({
          current_password: passwordData.current_password,
          new_password: passwordData.new_password
        })
      });

      const data = await response.json();

      if (response.ok) {
        setPasswordMessage(`✅ ${"Password changed successfully"}`);
        setPasswordData({ current_password: '', new_password: '', confirm_password: '' });
        setTimeout(() => setPasswordMessage(''), 3000);
      } else {
        setPasswordMessage(`❌ ${withApiDetail(data, "We couldn't change your password. Mind trying again?")}`);
      }
    } catch (error) {
      setPasswordMessage(`❌ ${"We couldn't reach the server. Check your connection and try again."}`);
    } finally {
      setPasswordLoading(false);
    }
  };

  // Recipe Integration functions
  const loadNotifPrefs = async () => {
    try {
      const response = await fetch('/api/notifications/preferences', { credentials: 'include' });
      if (response.ok) {
        const data = await response.json();
        setNotifPrefs(prev => ({ ...prev, ...data }));
      }
    } catch (error) {
      console.error('Failed to load notification preferences:', error);
    }
  };

  const saveNotifPrefs = async () => {
    setNotifSaving(true);
    try {
      const response = await fetch('/api/notifications/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(notifPrefs),
      });
      if (response.ok) {
        toast.success("Notification preferences saved.");
      } else {
        toast.error("We couldn't save your notification preferences. Mind trying again?");
      }
    } catch (error) {
      toast.error("We couldn't reach the server, so your preferences didn't save. Mind trying again?");
    } finally {
      setNotifSaving(false);
    }
  };

  // Admin functions
  const loadUsers = async () => {
    setAdminLoading(true);
    try {
      const response = await fetch('/api/admin/users', {
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        setUsers(data.users);
      }
    } catch (error) {
      console.error('Failed to load users:', error);
    } finally {
      setAdminLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await fetch('/api/admin/stats', {
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        setStats(data);
      }
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  };

  const handleToggleUserStatus = async (userId, currentStatus) => {
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify({ is_active: !currentStatus })
      });

      if (response.ok) {
        loadUsers();
        loadStats();
      }
    } catch (error) {
      console.error('Failed to toggle user status:', error);
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!await dialog.confirm("This action cannot be undone.", {
      title: "Delete user",
      confirmLabel: "Delete",
      icon: '👤',
    })) {
      return;
    }

    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        credentials: 'include'
      });

      if (response.ok) {
        loadUsers();
        loadStats();
      }
    } catch (error) {
      console.error('Failed to delete user:', error);
    }
  };

  // Email on this server? Without it no invite goes out, and the Users tab asks for a first password instead.
  const [emailConfigured, setEmailConfigured] = useState(true);
  useEffect(() => {
    fetch('/api/auth/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => { if (s && typeof s.email_configured === 'boolean') setEmailConfigured(s.email_configured); })
      .catch(() => { /* keep the email view; the server says if an invite cannot go out */ });
  }, []);

  const handleSetPassword = async (userId, password: string): Promise<string | null> => {
    try {
      const response = await fetch(`/api/admin/users/${userId}/reset-password`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_password: password }),
      });
      if (response.ok) return null;
      const data = await response.json().catch(() => ({}));
      return withApiDetail(data, "We couldn't set that password. Mind trying again?");
    } catch {
      return "We couldn't reach the server. Check your connection and try again.";
    }
  };

  const handleResendInvite = async (userId, userEmail) => {
    try {
      const response = await fetch(`/api/admin/users/${userId}/resend-invite`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json();
      if (response.ok) {
        toast.success(`Invite resent to ${userEmail}`);
      } else {
        toast.error(withApiDetail(data, "We couldn't resend the invite. Mind trying again?"));
      }
    } catch (error) {
      toast.error("We couldn't reach the server, so the invite didn't go out. Mind trying again?");
    }
  };

  const handleInviteUser = async (e) => {
    e.preventDefault();
    setInviteMessage('');

    if (!inviteData.username || !inviteData.email || (!emailConfigured && !inviteData.password)) {
      setInviteMessage(`❌ ${"A few required fields are still empty."}`);
      return;
    }

    setInviteLoading(true);

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        // With email off there is no welcome email: the first password the admin chose goes instead.
        body: JSON.stringify(emailConfigured
          ? { ...inviteData, password: undefined }
          : { ...inviteData, send_welcome_email: false })
      });

      const data = await response.json();

      if (response.ok) {
        const emailFailed = !data.email_sent && inviteData.send_welcome_email && emailConfigured;
        if (data.email_sent) {
          setInviteMessage(`✅ ${`${inviteData.username} is added. We've emailed them a link to set a password.`}`);
        } else if (emailFailed) {
          // Asked for a welcome email and it did not go out: say so, and the way in that still works.
          setInviteMessage(`❌ ${`${inviteData.username} is added, but the welcome email didn't go out. Use Set password on their row and tell them the password.`}`);
        } else if (!emailConfigured) {
          setInviteMessage(`✅ ${`${inviteData.username} is added. They can sign in with the password you chose; tell them what it is.`}`);
        } else {
          setInviteMessage(`✅ ${`${inviteData.username} is added.`}`);
        }
        setInviteData({ username: '', email: '', full_name: '', send_welcome_email: true });
        loadUsers();
        loadStats();
        // A warning stays until the admin closes the form; a plain success clears itself.
        if (!emailFailed) {
          setTimeout(() => {
            setInviteMessage('');
            setInviteFormExpanded(false);
          }, 3000);
        }
      } else {
        setInviteMessage(`❌ ${withApiDetail(data, "We couldn't create that user. Mind trying again?")}`);
      }
    } catch (error) {
      setInviteMessage(`❌ ${"We couldn't reach the server. Check your connection and try again."}`);
    } finally {
      setInviteLoading(false);
    }
  };

  // API Key functions
  const loadApiKeys = async (url) => {
    try {
      setLoadingKeys(true);
      const response = await fetch(`${url}/api/auth/keys`);
      if (response.ok) {
        const data = await response.json();
        setApiKeys(data.keys || []);
      }
    } catch (error) {
      console.log('Error loading API keys:', error);
    } finally {
      setLoadingKeys(false);
    }
  };

  const generateApiKey = async () => {
    if (!newKeyName.trim()) {
      toast.error("Please enter a name for the API key");
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/api/auth/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newKeyName,
          description: newKeyDescription || null,
          expires_in_days: null,
          is_read_only: newKeyReadOnly
        })
      });

      if (response.ok) {
        const data = await response.json();
        setGeneratedKey(data.api_key);
        setNewKeyName('');
        setNewKeyDescription('');
        setNewKeyReadOnly(false);
        setShowNewKeyForm(false);
        await loadApiKeys(apiUrl);
        toast.warning("API key generated. Copy it now, because we can't show it again.");
      } else {
        toast.error("We couldn't generate that API key. Mind trying again?");
      }
    } catch (error) {
      toast.error(`We couldn't make that API key: ${error.message} Mind trying again?`);
    }
  };

  const deleteApiKey = async (keyId, keyName) => {
    if (!await dialog.confirm(`"${keyName}" will be permanently deleted and any apps using it will lose access.`, {
      title: "Delete API key",
      confirmLabel: "Delete",
      icon: '🔑',
    })) {
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/api/auth/keys/${keyId}`, {
        method: 'DELETE'
      });
      if (response.ok) {
        await loadApiKeys(apiUrl);
        toast.success("API key deleted");
      }
    } catch (error) {
      toast.error("We couldn't delete that API key. Mind trying again?");
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).then(() => {
      toast.success("Copied.");
    }).catch(() => {
      toast.error("We couldn't copy that. Try selecting it by hand.");
    });
  };

  const formatDate = (dateString) => {
    if (!dateString) return "Never";
    return format.date(dateString);
  };

  // Preferences functions
  const addLocation = async () => {
    const name = newLocation.trim();
    if (!name || locations.find(l => l.name === name)) return;
    try {
      await createLocation(name, newLocationEmoji || '📍');
      setNewLocation('');
      setNewLocationEmoji('📍');
      await loadLocationsAndCategories();
      toast.success("Location added.");
    } catch {
      toast.error("We couldn't add that location. Mind trying again?");
    }
  };

  const removeLocation = async (location) => {
    try {
      await deleteLocation(location.name);
      await loadLocationsAndCategories();
      toast.success("Location removed");
    } catch {
      toast.error("We couldn't remove that location. Mind trying again?");
    }
  };

  const startEditLocation = (location) => {
    setEditingLocation(location);
    setEditLocationValue(location.name);
    setEditLocationEmoji(location.emoji);
  };

  const saveEditLocation = () => {
    const name = editLocationValue.trim();
    if (name) {
      const updatedLocations = locations.map(l =>
        l.name === editingLocation.name ? { name, emoji: editLocationEmoji || '📍' } : l
      );
      setLocations(updatedLocations);
    }
    setEditingLocation(null);
    setEditLocationValue('');
    setEditLocationEmoji('');
  };

  const cancelEditLocation = () => {
    setEditingLocation(null);
    setEditLocationValue('');
    setEditLocationEmoji('');
  };

  const addCategory = async () => {
    const name = newCategory.trim();
    if (!name || categories.find(c => c.name === name)) return;
    try {
      await createCategory(name, newCategoryEmoji || '📦');
      setNewCategory('');
      setNewCategoryEmoji('🏷️');
      await loadLocationsAndCategories();
      toast.success("Category added.");
    } catch {
      toast.error("We couldn't add that category. Mind trying again?");
    }
  };

  const removeCategory = async (category) => {
    if (!category.user_defined) {
      toast.error("Built-in categories cannot be deleted");
      return;
    }
    try {
      await deleteCategory(category.id);
      await loadLocationsAndCategories();
      toast.success("Category removed");
    } catch {
      toast.error("We couldn't remove that category. Mind trying again?");
    }
  };

  const startEditCategory = (category) => {
    setEditingCategory(category);
    setEditCategoryValue(category.name);
    setEditCategoryEmoji(category.emoji);
  };

  const saveEditCategory = () => {
    const name = editCategoryValue.trim();
    if (name) {
      const updatedCategories = categories.map(c =>
        c.name === editingCategory.name ? { name, emoji: editCategoryEmoji || '🏷️' } : c
      );
      setCategories(updatedCategories);
    }
    setEditingCategory(null);
    setEditCategoryValue('');
    setEditCategoryEmoji('');
  };

  const cancelEditCategory = () => {
    setEditingCategory(null);
    setEditCategoryValue('');
    setEditCategoryEmoji('');
  };

  const savePreferences = () => {
    toast.success("Preferences saved.");
  };

  // Import/Export functions
  const exportToCSV = async () => {
    setExporting(true);
    try {
      const itemsResult = await getItems();
      const items = Array.isArray(itemsResult) ? itemsResult : itemsResult.items;

      let filteredItems = items;
      if (exportFilter === 'location' && exportValue) {
        filteredItems = items.filter(item => item.location === exportValue);
      } else if (exportFilter === 'category' && exportValue) {
        filteredItems = items.filter(item => item.category === exportValue);
      }

      if (filteredItems.length === 0) {
        toast.warning("No items to export with the selected filter.");
        return;
      }

      const headers = ['ID', 'Name', 'Brand', 'Category', 'Location', 'Quantity', 'Expiry Date', 'Notes', 'Barcode', 'Added Date']; // i18n-ignore: CSV column names (file format)
      const rows = filteredItems.map(item => [
        item.id,
        `"${(item.name || '').replace(/"/g, '""')}"`,
        `"${(item.brand || '').replace(/"/g, '""')}"`,
        `"${(item.category || 'Uncategorized').replace(/"/g, '""')}"`,
        `"${(item.location || '').replace(/"/g, '""')}"`,
        item.quantity || 0,
        item.expiry_date || '',
        `"${(item.notes || '').replace(/"/g, '""')}"`,
        item.barcode || '',
        item.added_date || item.created_at || ''
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      const filterSuffix = exportFilter === 'all' ? 'all' : 
                          exportFilter === 'location' ? `location-${exportValue}` :
                          `category-${exportValue}`;
      const filename = `pantrypal-export-${filterSuffix}-${new Date().toISOString().split('T')[0]}.csv`;
      
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success((filteredItems.length === 1 ? `Exported ${filteredItems.length} item.` : `Exported ${filteredItems.length} items.`));
    } catch (error) {
      console.error('Export failed:', error);
      toast.error("We couldn't export that. Mind trying again?");
    } finally {
      setExporting(false);
    }
  };

  const handleImportFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.endsWith('.csv')) {
      toast.error("Please select a CSV file");
      return;
    }

    setImportFile(file);
    parseCSVPreview(file);
  };

  const parseCSVPreview = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = String(e.target?.result ?? '');
      const lines = text.split('\n').filter(line => line.trim());
      
      if (lines.length < 2) {
        toast.error("That CSV is empty or in a format we don't recognise.");
        return;
      }

      const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
      const rows = lines.slice(1, 6).map(line => {
        const values = [];
        let current = '';
        let inQuotes = false;
        
        for (let char of line) {
          if (char === '"') {
            inQuotes = !inQuotes;
          } else if (char === ',' && !inQuotes) {
            values.push(current.trim().replace(/^"|"$/g, ''));
            current = '';
          } else {
            current += char;
          }
        }
        values.push(current.trim().replace(/^"|"$/g, ''));
        return values;
      });

      setImportPreview({
        headers,
        rows,
        totalRows: lines.length - 1,
      });
    };
    reader.readAsText(file);
  };

  const performImport = async () => {
    if (!importFile) return;

    setImporting(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const text = String(e.target?.result ?? '');
        const lines = text.split('\n').filter(line => line.trim());
        const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));

        let successCount = 0;
        let skipCount = 0;
        let errorCount = 0;

        const existingResult = await getItems();
        const existingItems = Array.isArray(existingResult) ? existingResult : existingResult.items;
        const existingBarcodes = new Set(existingItems.map(item => item.barcode).filter(Boolean));

        for (let i = 1; i < lines.length; i++) {
          try {
            const values = [];
            let current = '';
            let inQuotes = false;
            
            for (let char of lines[i]) {
              if (char === '"') {
                inQuotes = !inQuotes;
              } else if (char === ',' && !inQuotes) {
                values.push(current.trim().replace(/^"|"$/g, ''));
                current = '';
              } else {
                current += char;
              }
            }
            values.push(current.trim().replace(/^"|"$/g, ''));

            const item: Record<string, string> = {};
            headers.forEach((header, index) => {
              item[header.toLowerCase().replace(/ /g, '_')] = values[index] || '';
            });

            if (importOptions.skipDuplicates && item.barcode && existingBarcodes.has(item.barcode)) {
              skipCount++;
              continue;
            }

            const itemData = {
              name: item.name || 'Unknown Item',
              brand: item.brand || null,
              category: item.category || 'Uncategorized',
              location: item.location || 'Basement Pantry',
              quantity: parseInt(item.quantity) || 1,
              expiry_date: item.expiry_date || null,
              notes: item.notes || '',
              barcode: item.barcode || null,
            };

            await addItemManual(itemData);
            successCount++;
          } catch (error) {
            console.error('Failed to import row:', error);
            errorCount++;
          }
        }

        const details = [
          (successCount === 1 ? `${successCount} item imported` : `${successCount} items imported`),
          skipCount > 0 ? (skipCount === 1 ? `${skipCount} duplicate skipped` : `${skipCount} duplicates skipped`) : null,
          errorCount > 0 ? (errorCount === 1 ? `${errorCount} error` : `${errorCount} errors`) : null,
        ].filter(Boolean).join(' · ');
        toast.success(`Import finished. ${details}`);

        setImportFile(null);
        setImportPreview(null);
      };
      reader.readAsText(importFile);
    } catch (error) {
      console.error('Import failed:', error);
      toast.error("We couldn't import that file. Check it's a CSV in the expected format, then try again.");
    } finally {
      setImporting(false);
    }
  };

  const cancelImport = () => {
    setImportFile(null);
    setImportPreview(null);
  };

  // Tabs configuration

  const tabs: Array<{ id: string; label: string; isHeader?: boolean; icon?: React.ComponentType<{ size?: number }> }> = [
    { id: '_account', label: "Account", isHeader: true },
    ...(currentUser ? [
      { id: 'profile', label: "Profile", icon: User },
      { id: 'security', label: "Security", icon: Lock },
    ] : []),
    { id: '_integrations', label: "Integrations", isHeader: true },
    ...(currentUser ? [
      { id: 'integrations', label: "Recipe integrations", icon: Plug },
      { id: 'apikeys', label: "API keys", icon: KeyRound },
    ] : []),
    { id: '_preferences', label: "Preferences", isHeader: true },
    { id: 'accessibility', label: "Accessibility", icon: Accessibility },
    { id: 'preferences', label: "Locations & categories", icon: Tags },
    { id: 'mealplanning', label: "Meal planning", icon: CalendarDays },
    { id: 'notifications', label: "Notifications", icon: Bell },
    { id: 'importexport', label: "Import and export", icon: Download },
    ...(isAdmin ? [
      { id: '_admin', label: "Admin", isHeader: true },
      { id: 'users', label: "User management", icon: UserCog },
      { id: 'stats', label: "Server stats", icon: BarChart3 },
    ] : []),
    { id: 'connection', label: "Connection", icon: Globe },
    { id: '_help', label: "Help", isHeader: true },
    { id: 'about', label: "About", icon: Info },
  ];

  // Design pass 2026-12-03, option B: Settings lives inside the app shell, so the side nav, its Sign out and
  // the logo are where they always are. It used to replace the whole app with its own header: a back arrow, a second
  // Sign out and a second logo. The sections are one row of tabs (palstack-ui-kit TabRow); the group headings
  // (Account, Household...) do not fit a row and the tabs keep their order instead.
  const TABS_ID = 'settings'; // i18n-ignore: an id prefix, not copy
  const sectionTabs = tabs.filter(tab => !tab.isHeader).map(tab => {
    const Icon = tab.icon;
    return { id: tab.id, label: tab.label, icon: Icon ? <Icon size={16} /> : undefined };
  });

  return (
    <div style={{ padding: spacing.xl, maxWidth: '1100px', margin: '0 auto' }}>
      <h1 style={{ margin: `0 0 ${spacing.lg}`, fontSize: '28px', fontWeight: 700, color: colors.textPrimary }}>Settings</h1>
      <div style={{ '--ui-accent': colors.primary, '--ui-ink': colors.textPrimary, '--ui-ink-muted': colors.textSecondary, '--ui-line': colors.border, marginBottom: spacing.xl } as React.CSSProperties}>
        <TabRow tabs={sectionTabs} value={activeTab} onChange={(id) => crossfade(() => setActiveTab(id))} label="Settings sections" idPrefix={TABS_ID} />
      </div>
        <div {...tabPanelProps(activeTab, TABS_ID)} style={{ maxWidth: '840px', outline: 'none' }}>
        {/* API KEYS TAB */}
        {activeTab === 'apikeys' && (
          <ApiKeysTab
            generatedKey={generatedKey}
            setGeneratedKey={setGeneratedKey}
            copyToClipboard={copyToClipboard}
            showNewKeyForm={showNewKeyForm}
            setShowNewKeyForm={setShowNewKeyForm}
            newKeyName={newKeyName}
            setNewKeyName={setNewKeyName}
            newKeyDescription={newKeyDescription}
            setNewKeyDescription={setNewKeyDescription}
            newKeyReadOnly={newKeyReadOnly}
            setNewKeyReadOnly={setNewKeyReadOnly}
            generateApiKey={generateApiKey}
            loadingKeys={loadingKeys}
            apiKeys={apiKeys}
            formatDate={formatDate}
            deleteApiKey={deleteApiKey}
          />
        )}

        {/* PROFILE TAB */}
        {activeTab === 'profile' && currentUser && (
          <ProfileTab
            profile={profile}
            setProfile={setProfile}
            profileMessage={profileMessage}
            profileLoading={profileLoading}
            handleUpdateProfile={handleUpdateProfile}
            serverEmail={serverEmail}
            pendingEmail={pendingEmail}
          />
        )}
        {/* SECURITY TAB */}
        {activeTab === 'security' && currentUser && (
          <SecurityTab
            passwordData={passwordData}
            setPasswordData={setPasswordData}
            showPasswords={showPasswords}
            setShowPasswords={setShowPasswords}
            passwordMessage={passwordMessage}
            passwordLoading={passwordLoading}
            handleChangePassword={handleChangePassword}
          />
        )}

        {/* NOTIFICATIONS TAB */}
        {activeTab === 'notifications' && (
          <NotificationsTab
            notifPrefs={notifPrefs}
            setNotifPrefs={setNotifPrefs}
            saveNotifPrefs={saveNotifPrefs}
            notifSaving={notifSaving}
          />
        )}

        {/* USER MANAGEMENT TAB */}
        {activeTab === 'users' && isAdmin && (
          <UsersTab
            currentUser={currentUser}
            users={users}
            adminLoading={adminLoading}
            inviteFormExpanded={inviteFormExpanded}
            setInviteFormExpanded={setInviteFormExpanded}
            inviteData={inviteData}
            setInviteData={setInviteData}
            inviteMessage={inviteMessage}
            setInviteMessage={setInviteMessage}
            inviteLoading={inviteLoading}
            handleInviteUser={handleInviteUser}
            handleToggleUserStatus={handleToggleUserStatus}
            handleResendInvite={handleResendInvite}
            emailConfigured={emailConfigured}
            handleSetPassword={handleSetPassword}
            handleDeleteUser={handleDeleteUser}
          />
        )}

        {/* AI USAGE TAB — pooled quota visibility (read-only) */}

        {/* SERVER STATS TAB */}
        {activeTab === 'stats' && isAdmin && (
          <StatsTab
            stats={stats}
            adminLoading={adminLoading}
            loadUsers={loadUsers}
            loadStats={loadStats}
          />
        )}

        {/* Both admin tabs are absent from the nav for a non-admin but remain
            reachable by URL, and used to render a completely empty pane -- no
            heading, no explanation. "Gated" and "does not exist" looked
            identical from the outside. */}
        {ADMIN_ONLY_TABS.includes(activeTab) && !isAdmin && (
          <EmptyState
            icon={Lock}
            title="That page is for server admins"
            body="Ask whoever runs this server if you need access to user management or server statistics."
            action={
              <button
                onClick={() => setActiveTab('profile')}
                style={{ padding: `${spacing.sm} ${spacing.lg}`, borderRadius: borderRadius.md, background: colors.primary, color: colors.onPrimary, border: 'none', fontWeight: 600, fontSize: '14px', minHeight: '44px', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Back to your profile
              </button>
            }
          />
        )}

        {/* IMPORT/EXPORT TAB */}
        {activeTab === 'importexport' && (
          <ImportExportTab
            importPreview={importPreview}
            handleImportFileSelect={handleImportFileSelect}
            importOptions={importOptions}
            setImportOptions={setImportOptions}
            performImport={performImport}
            importing={importing}
            cancelImport={cancelImport}
            exportFilter={exportFilter}
            setExportFilter={setExportFilter}
            exportValue={exportValue}
            setExportValue={setExportValue}
            locations={locations}
            categories={categories}
            exportToCSV={exportToCSV}
            exporting={exporting}
          />
        )}

        {/* PREFERENCES TAB */}
        {activeTab === 'preferences' && (
          <>
          <PreferencesTab
            locations={locations}
            editingLocation={editingLocation}
            editLocationValue={editLocationValue}
            setEditLocationValue={setEditLocationValue}
            saveEditLocation={saveEditLocation}
            cancelEditLocation={cancelEditLocation}
            editLocationEmoji={editLocationEmoji}
            setEditLocationEmoji={setEditLocationEmoji}
            startEditLocation={startEditLocation}
            removeLocation={removeLocation}
            newLocationEmoji={newLocationEmoji}
            setNewLocationEmoji={setNewLocationEmoji}
            newLocation={newLocation}
            setNewLocation={setNewLocation}
            addLocation={addLocation}
            categories={categories}
            editingCategory={editingCategory}
            editCategoryValue={editCategoryValue}
            setEditCategoryValue={setEditCategoryValue}
            saveEditCategory={saveEditCategory}
            cancelEditCategory={cancelEditCategory}
            editCategoryEmoji={editCategoryEmoji}
            setEditCategoryEmoji={setEditCategoryEmoji}
            startEditCategory={startEditCategory}
            removeCategory={removeCategory}
            newCategoryEmoji={newCategoryEmoji}
            setNewCategoryEmoji={setNewCategoryEmoji}
            newCategory={newCategory}
            setNewCategory={setNewCategory}
            addCategory={addCategory}
            savePreferences={savePreferences}
          />
          </>
        )}

        {/* Meal planning (catch-up Task 12): the household's meal times, and your allergies and diet */}
        {activeTab === 'mealplanning' && (
          <>
            <CookingTab />
            <MealTimesCard />
          </>
        )}

        {activeTab === 'accessibility' && <AccessibilityTab />}

        {/* ABOUT TAB */}
        {activeTab === 'about' && (
          <AboutTab onReplayTour={onReplayTour} userId={currentUser?.id ? String(currentUser.id) : undefined} />
        )}

        {/* CORE: RECIPE INTEGRATIONS (Mealie, Tandoor) */}
        {activeTab === 'integrations' && currentUser && <IntegrationsTab isAdmin={!!isAdmin} />}

        {/* CORE: CONNECTION */}
        {activeTab === 'connection' && <ConnectionTab />}

        </div>
    </div>
  );
}

export default SettingsPage;