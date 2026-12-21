import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Link2 } from 'lucide-react';
import { api, errorMessage } from '../../services/api';
import {
  createNotice,
  deleteNotice,
  downloadNoticePdf,
  getAdminNotices,
  NoticeAttachment,
  NoticeAttachmentInput,
  NoticeItem,
  updateNotice,
  uploadNoticePdf,
} from '../../services/noticesApi';

interface UserOption {
  id: string;
  name: string | null;
  email: string;
  role: string;
  department: string | null;
}

const inputStyle: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 10,
  border: '1px solid #f9a8d4',
  outline: 'none',
  fontSize: 14,
  width: '100%',
  marginTop: 0,
};

export default function AdminNoticesPage() {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audienceType, setAudienceType] = useState<'all' | 'departments'>('all');
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<NoticeAttachmentInput[]>([]);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [uploading, setUploading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    try {
      const [noticesRes, dashboardRes] = await Promise.all([
        getAdminNotices(),
        api.get('/admin/dashboard'),
      ]);
      setNotices(noticesRes || []);
      const allUsers: UserOption[] = (dashboardRes.data.allUsers || [])
        .filter((u: UserOption) => u.role !== 'admin')
        .map((u: UserOption) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          department: u.department,
        }));
      setUsers(allUsers);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load the noticeboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Unique department names (with user counts) taken from real users.
  const departments = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of users) {
      const dept = (u.department || '').trim();
      if (!dept) continue;
      counts.set(dept, (counts.get(dept) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [users]);

  // Drop selections for departments that no longer exist.
  useEffect(() => {
    setSelectedDepartments((prev) => prev.filter((d) => departments.some((x) => x.name === d)));
  }, [departments]);

  const recipientCount = useMemo(() => {
    if (audienceType === 'all') return users.length;
    return users.filter((u) => selectedDepartments.includes((u.department || '').trim())).length;
  }, [audienceType, users, selectedDepartments]);

  const toggleDepartment = (name: string) => {
    setSelectedDepartments((prev) =>
      prev.includes(name) ? prev.filter((d) => d !== name) : [...prev, name],
    );
  };

  const resetForm = () => {
    setTitle('');
    setBody('');
    setAudienceType('all');
    setSelectedDepartments([]);
    setAttachments([]);
    setLinkUrl('');
    setLinkName('');
    setEditingId(null);
  };

  const startEdit = (n: NoticeItem) => {
    setEditingId(n.id);
    setTitle(n.title);
    setBody(n.body);
    // Legacy notices targeted named users; editing re-asks for all users or departments.
    setAudienceType(n.audienceType === 'departments' ? 'departments' : 'all');
    setSelectedDepartments([...n.departments]);
    setAttachments(
      (n.attachments || []).map((a) => ({
        id: a.id,
        type: a.type,
        name: a.name,
        url: a.url,
      })),
    );
    setLinkUrl('');
    setLinkName('');
    setError('');
    setSuccess('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          setError(`"${file.name}" is larger than 10 MB.`);
          continue;
        }
        const uploaded = await uploadNoticePdf(file);
        setAttachments((prev) => [
          ...prev,
          { id: uploaded.id, type: 'pdf', name: uploaded.name },
        ]);
      }
    } catch (err) {
      setError(errorMessage(err, 'Could not upload the PDF.'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const addLink = () => {
    const url = linkUrl.trim();
    if (!url) return setError('Enter a link URL first.');
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return setError('Link must start with http:// or https://');
      }
    } catch {
      return setError('Enter a valid link URL (http:// or https://).');
    }
    setAttachments((prev) => [
      ...prev,
      { type: 'link', name: linkName.trim() || url, url },
    ]);
    setLinkUrl('');
    setLinkName('');
    setError('');
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDownloadPdf = async (attachment: NoticeAttachment) => {
    setDownloadingId(attachment.id);
    setError('');
    try {
      await downloadNoticePdf(attachment);
    } catch (e) {
      setError(errorMessage(e, `Could not download "${attachment.name}".`));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (n: NoticeItem) => {
    if (!window.confirm(`Delete notice "${n.title}"? This cannot be undone.`)) return;
    setBusyId(n.id);
    setError('');
    setSuccess('');
    try {
      await deleteNotice(n.id);
      if (editingId === n.id) resetForm();
      setSuccess('Notice deleted.');
      await loadData();
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the notice.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!title.trim()) return setError('Please enter a notice title.');
    if (!body.trim()) return setError('Please write the notice message.');
    if (audienceType === 'departments' && selectedDepartments.length === 0) {
      return setError('Choose at least one department.');
    }
    if (uploading) return setError('Please wait for the PDF upload to finish.');

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        audienceType,
        departments: audienceType === 'departments' ? selectedDepartments : [],
        attachments: attachments.map((a) =>
          a.type === 'pdf'
            ? { id: a.id, type: 'pdf' as const, name: a.name }
            : { type: 'link' as const, name: a.name, url: a.url },
        ),
      };
      if (editingId) {
        await updateNotice(editingId, payload);
        setSuccess('Notice updated.');
      } else {
        await createNotice(payload);
        setSuccess('Notice published.');
      }
      resetForm();
      await loadData();
    } catch (err) {
      setError(errorMessage(err, editingId ? 'Could not update the notice.' : 'Could not publish the notice.'));
    } finally {
      setSaving(false);
    }
  };

  const audienceLabel = (n: NoticeItem) => {
    const count = n.recipients.length;
    if (n.audienceType === 'all') return `All users (${count} recipient${count === 1 ? '' : 's'})`;
    if (n.audienceType === 'departments') {
      return `${n.departments.join(', ')} department (${count} recipient${count === 1 ? '' : 's'})`;
    }
    // Notices created before audience targeting existed.
    return n.recipients.map((r) => r.name || r.email).join(', ') || 'Selected users';
  };

  if (loading) return <p style={{ color: '#9d174d' }}>Loading noticeboard...</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        style={{
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 16,
          padding: 20,
        }}
      >
        <h3 style={{ margin: '0 0 14px', color: '#9d174d' }}>
          {editingId ? 'Edit notice' : 'Write a new notice'}
        </h3>

        {error && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 12px',
              borderRadius: 10,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}
        {success && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 12px',
              borderRadius: 10,
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              color: '#166534',
              fontSize: 13,
            }}
          >
            {success}
          </div>
        )}

        <label style={{ display: 'grid', gap: 6, fontSize: 13, color: '#9d174d', fontWeight: 600 }}>
          Title
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={150}
            placeholder="e.g. Midterm schedule update"
            style={inputStyle}
          />
        </label>

        <label
          style={{
            display: 'grid',
            gap: 6,
            fontSize: 13,
            color: '#9d174d',
            fontWeight: 600,
            marginTop: 14,
          }}
        >
          Message
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="Write the notice here..."
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </label>

        <div style={{ marginTop: 16 }}>
          <strong style={{ fontSize: 13, color: '#9d174d' }}>Who can see this?</strong>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                margin: 0,
                padding: '8px 14px',
                borderRadius: 10,
                border: `1px solid ${audienceType === 'all' ? '#db2777' : '#f9a8d4'}`,
                background: audienceType === 'all' ? '#fce7f3' : '#fffafc',
                fontSize: 13,
                fontWeight: 600,
                color: '#831843',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="audienceType"
                checked={audienceType === 'all'}
                onChange={() => setAudienceType('all')}
                style={{ width: 'auto', margin: 0 }}
              />
              All users ({users.length})
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                margin: 0,
                padding: '8px 14px',
                borderRadius: 10,
                border: `1px solid ${audienceType === 'departments' ? '#db2777' : '#f9a8d4'}`,
                background: audienceType === 'departments' ? '#fce7f3' : '#fffafc',
                fontSize: 13,
                fontWeight: 600,
                color: '#831843',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="audienceType"
                checked={audienceType === 'departments'}
                onChange={() => setAudienceType('departments')}
                style={{ width: 'auto', margin: 0 }}
              />
              By department
            </label>
          </div>

          {audienceType === 'departments' && (
            <div style={{ marginTop: 12 }}>
              {departments.length === 0 ? (
                <div style={{ padding: 10, fontSize: 13, color: '#be185d' }}>
                  No users have a department set yet.
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    maxHeight: 220,
                    overflowY: 'auto',
                    border: '1px solid #fbcfe8',
                    borderRadius: 10,
                    padding: 10,
                    background: '#fffafc',
                  }}
                >
                  {departments.map((dept) => {
                    const checked = selectedDepartments.includes(dept.name);
                    return (
                      <label
                        key={dept.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          margin: 0,
                          padding: '6px 12px',
                          borderRadius: 999,
                          border: `1px solid ${checked ? '#db2777' : '#f9a8d4'}`,
                          background: checked ? '#fce7f3' : '#ffffff',
                          fontSize: 13,
                          fontWeight: 500,
                          color: '#831843',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDepartment(dept.name)}
                          style={{ width: 'auto', margin: 0 }}
                        />
                        {dept.name}
                        <span style={{ fontSize: 11, color: '#be185d' }}>({dept.count})</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: 8, fontSize: 12, color: '#9d174d' }}>
            This notice will be shown to <strong>{recipientCount}</strong> user
            {recipientCount === 1 ? '' : 's'}.
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <strong style={{ fontSize: 13, color: '#9d174d' }}>Attachments (optional)</strong>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 10,
              alignItems: 'center',
            }}
          >
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com/page"
              style={{ ...inputStyle, flex: '1 1 260px', width: 'auto' }}
            />
            <input
              type="text"
              value={linkName}
              onChange={(e) => setLinkName(e.target.value)}
              maxLength={150}
              placeholder="Link label (optional)"
              style={{ ...inputStyle, flex: '1 1 180px', width: 'auto' }}
            />
            <button
              type="button"
              onClick={addLink}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                background: '#fff5f7',
                color: '#be185d',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: 0,
              }}
            >
              Add link
            </button>
          </div>

          <div style={{ marginTop: 10 }}>
            <label
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 600,
                color: '#9d174d',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'block', marginBottom: 4 }}>
                Add PDF file(s) — up to 10 MB each:
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                disabled={uploading}
                onChange={handleUploadPdf}
                style={{
                  width: 'auto',
                  maxWidth: '100%',
                  display: 'inline-block',
                  marginTop: 0,
                  padding: 6,
                  fontSize: 13,
                  border: '1px dashed #f9a8d4',
                  background: '#fffafc',
                  borderRadius: 10,
                  cursor: 'pointer',
                }}
              />
            </label>
            {uploading && (
              <span style={{ marginLeft: 10, fontSize: 12, color: '#be185d' }}>
                Uploading PDF...
              </span>
            )}
          </div>

          {attachments.length > 0 && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {attachments.map((a, i) => (
                <div
                  key={`${a.type}-${a.id || a.url || i}-${i}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid #fbcfe8',
                    background: '#fffafc',
                    fontSize: 13,
                  }}
                >
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', color: '#831843' }}>
                    {a.type === 'pdf' ? <FileText size={14} className="ico-inline" /> : <Link2 size={14} className="ico-inline" />} {a.name || a.url}
                    {a.type === 'link' && a.name && a.name !== a.url && (
                      <span style={{ color: '#be185d' }}> — {a.url}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(i)}
                    style={{
                      padding: '3px 9px',
                      borderRadius: 8,
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      marginTop: 0,
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="submit"
            disabled={saving || uploading}
            style={{
              marginTop: 16,
              padding: '9px 18px',
              borderRadius: 10,
              border: 'none',
              background: '#db2777',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            {saving
              ? editingId
                ? 'Updating...'
                : 'Publishing...'
              : editingId
                ? 'Update notice'
                : 'Publish notice'}
          </button>
          {editingId && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                resetForm();
                setError('');
                setSuccess('');
              }}
              style={{
                marginTop: 16,
                padding: '9px 18px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                background: '#ffffff',
                color: '#be185d',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      <div
        style={{
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 16,
          padding: 20,
        }}
      >
        <h3 style={{ margin: '0 0 14px', color: '#9d174d' }}>
          Earlier notices ({notices.length})
        </h3>

        {notices.length === 0 ? (
          <p style={{ margin: 0, color: '#be185d', fontSize: 14 }}>No notices have been added yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {notices.map((n) => (
              <div
                key={n.id}
                style={{
                  border: '1px solid #fbcfe8',
                  borderRadius: 12,
                  padding: 14,
                  background: '#fffafc',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <strong style={{ color: '#831843', fontSize: 15 }}>{n.title}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: '#be185d' }}>
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => startEdit(n)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 8,
                        border: '1px solid #f9a8d4',
                        background: '#fff5f7',
                        color: '#be185d',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        marginTop: 0,
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => handleDelete(n)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 8,
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#b91c1c',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        marginTop: 0,
                      }}
                    >
                      {busyId === n.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
                <p style={{ margin: '8px 0', color: '#4a044e', fontSize: 14, whiteSpace: 'pre-wrap' }}>
                  {n.body}
                </p>
                {n.attachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
                    {n.attachments.map((a) => {
                      if (a.type === 'pdf') {
                        const href = `${api.defaults.baseURL ?? ''}/notices/attachments/${a.id}`;
                        const busy = downloadingId === a.id;
                        return (
                          <span key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                padding: '4px 10px',
                                borderRadius: 999,
                                background: '#fce7f3',
                                color: '#9d174d',
                                fontSize: 12,
                                fontWeight: 600,
                                textDecoration: 'none',
                                border: '1px solid #fbcfe8',
                              }}
                            >
                              <FileText size={14} className="ico-inline" /> {a.name}
                            </a>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDownloadPdf(a)}
                              aria-label={`Download ${a.name}`}
                              title={`Download ${a.name}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '4px 10px',
                                borderRadius: 999,
                                background: '#ffffff',
                                color: '#be185d',
                                fontSize: 12,
                                fontWeight: 600,
                                border: '1px solid #f9a8d4',
                                cursor: busy ? 'wait' : 'pointer',
                                marginTop: 0,
                              }}
                            >
                              <Download size={13} className="ico-inline" /> {busy ? 'Downloading…' : 'Download'}
                            </button>
                          </span>
                        );
                      }
                      return (
                        <a
                          key={a.id}
                          href={a.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: '4px 10px',
                            borderRadius: 999,
                            background: '#fce7f3',
                            color: '#9d174d',
                            fontSize: 12,
                            fontWeight: 600,
                            textDecoration: 'none',
                            border: '1px solid #fbcfe8',
                          }}
                        >
                          <Link2 size={14} className="ico-inline" /> {a.name}
                        </a>
                      );
                    })}
                  </div>
                )}
                <div style={{ fontSize: 12, color: '#9d174d' }}>
                  <strong>Visible to:</strong> {audienceLabel(n)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
