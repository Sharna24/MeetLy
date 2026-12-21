import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, CircleCheck, ClipboardList, Flag, Ghost, Medal, PartyPopper, TriangleAlert, UserRound, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import {
  createAdminTask,
  deleteAdminTask,
  getAdminTasks,
  getTaskAdmins,
  markAdminTaskDone,
  updateAdminTask,
} from '../../services/adminTasksApi';
import {
  AdminLite,
  AdminTaskItem,
  TaskPriority,
  TaskReport,
  TaskStatus,
  TaskType,
  TaskUser,
} from '../../types/adminTasks';

type TabKey = 'pending' | 'in_progress' | 'done' | 'overdue';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'done', label: 'Done' },
  { key: 'overdue', label: 'Overdue' },
];

const TYPE_LABELS: Record<TaskType, string> = {
  manual: 'Manual',
  report_review: 'Report review',
  faculty_verification: 'Faculty verification',
  block_review: 'Block review',
  other: 'Other',
};

const PRIORITY_STYLES: Record<TaskPriority, React.CSSProperties> = {
  high: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' },
  medium: { background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' },
  low: { background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' },
};

const STATUS_STYLES: Record<TaskStatus, React.CSSProperties> = {
  pending: { background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' },
  in_progress: { background: '#dbeafe', color: '#1d4ed8', border: '1px solid #bfdbfe' },
  done: { background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' },
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  done: 'Done',
};

const inputStyle: React.CSSProperties = {
  padding: '9px 12px',
  borderRadius: 10,
  border: '1px solid #f9a8d4',
  outline: 'none',
  fontSize: 14,
  width: '100%',
  boxSizing: 'border-box',
  background: '#ffffff',
  color: '#4a044e',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 700,
  color: '#9d174d',
  marginBottom: 5,
};

const badgeBase: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 9px',
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(74, 4, 78, 0.45)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  zIndex: 80,
};

const modalCard: React.CSSProperties = {
  width: 'min(620px, 100%)',
  maxHeight: '90vh',
  overflowY: 'auto',
  background: '#ffffff',
  borderRadius: 18,
  border: '1px solid #fbcfe8',
  padding: 22,
  boxSizing: 'border-box',
  boxShadow: '0 24px 60px rgba(74, 4, 78, 0.25)',
};

function pad(n: number) {
  return String(n).padStart(2, '0');
}

// ISO string -> value accepted by <input type="datetime-local"> in the browser's timezone.
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultDueInput(hoursFromNow = 24): string {
  const d = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return toLocalInput(d.toISOString());
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function taskIsOverdue(task: AdminTaskItem): boolean {
  return task.status !== 'done' && (task.isOverdue || new Date(task.dueDate).getTime() < Date.now());
}

function isInTab(task: AdminTaskItem, tab: TabKey): boolean {
  const overdue = taskIsOverdue(task);
  if (tab === 'overdue') return overdue;
  if (tab === 'done') return task.status === 'done';
  return !overdue && task.status === tab;
}

interface TaskFormState {
  title: string;
  description: string;
  type: TaskType;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  assignedToId: string;
}

const emptyForm = (assignedToId: string): TaskFormState => ({
  title: '',
  description: '',
  type: 'manual',
  status: 'pending',
  priority: 'medium',
  dueDate: defaultDueInput(),
  assignedToId,
});

export default function AdminTasksPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [tasks, setTasks] = useState<AdminTaskItem[]>([]);
  const [admins, setAdmins] = useState<AdminLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState>(() => emptyForm(''));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminTaskItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [viewing, setViewing] = useState<AdminTaskItem | null>(null);
  const [reportPopup, setReportPopup] = useState<TaskReport | null>(null);
  const [userPopup, setUserPopup] = useState<TaskUser | null>(null);
  const openedTaskId = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [taskList, adminList] = await Promise.all([getAdminTasks(), getTaskAdmins()]);
      setTasks(taskList);
      setAdmins(adminList);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load tasks.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Notifications link to /admin/tasks?task=<id>. Open that task's details once it is loaded.
  // If the bell sends a different task while this page is already open, open the new one too.
  useEffect(() => {
    if (loading) return;
    const taskId = searchParams.get('task');
    if (!taskId) {
      openedTaskId.current = null;
      return;
    }
    if (openedTaskId.current === taskId) return;
    const match = tasks.find((t) => t.id === taskId);
    if (match) {
      openedTaskId.current = taskId;
      setViewing(match);
    }
  }, [loading, tasks, searchParams]);

  const counts = useMemo(() => {
    const result: Record<TabKey, number> = { pending: 0, in_progress: 0, done: 0, overdue: 0 };
    for (const task of tasks) {
      for (const tab of TABS) {
        if (isInTab(task, tab.key)) result[tab.key] += 1;
      }
    }
    return result;
  }, [tasks]);

  const visibleTasks = useMemo(
    () => tasks.filter((t) => isInTab(t, activeTab)),
    [tasks, activeTab],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm(user?.id ?? ''));
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (task: AdminTaskItem) => {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description || '',
      type: task.type,
      status: task.status,
      priority: task.priority,
      dueDate: toLocalInput(task.dueDate),
      assignedToId: task.assignedToId ?? '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!form.dueDate) {
      setFormError('Due date is required.');
      return;
    }
    const due = new Date(form.dueDate);
    if (Number.isNaN(due.getTime())) {
      setFormError('Due date is not valid.');
      return;
    }

    setSaving(true);
    setFormError('');
    setSuccess('');
    try {
      if (editing) {
        await updateAdminTask(editing.id, {
          title: form.title.trim(),
          description: form.description.trim(),
          type: form.type,
          status: form.status,
          priority: form.priority,
          dueDate: due.toISOString(),
          assignedToId: form.assignedToId || null,
        });
        setSuccess('Task updated.');
      } else {
        await createAdminTask({
          title: form.title.trim(),
          description: form.description.trim(),
          type: form.type,
          status: form.status,
          priority: form.priority,
          dueDate: due.toISOString(),
          assignedToId: form.assignedToId || undefined,
        });
        setSuccess('Task created.');
      }
      setFormOpen(false);
      setEditing(null);
      setViewing(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not save the task.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDone = async (task: AdminTaskItem) => {
    setBusyId(task.id);
    setError('');
    setSuccess('');
    try {
      await markAdminTaskDone(task.id);
      setSuccess(`"${task.title}" marked as done.`);
      setViewing(null);
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Could not mark the task as done.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      await deleteAdminTask(deleteTarget.id);
      setSuccess('Task deleted.');
      setDeleteTarget(null);
      setViewing(null);
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the task.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, color: '#9d174d' }}>Task Scheduler</h3>
          <p style={{ margin: '4px 0 0', color: '#be185d', fontSize: 13 }}>
            {counts.overdue > 0
              ? `${counts.overdue} overdue task${counts.overdue === 1 ? '' : 's'} need attention.`
              : 'Everything is on track.'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            border: 'none',
            background: '#db2777',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          + Add Task
        </button>
      </div>

      {error && (
        <div
          style={{
            padding: '10px 14px',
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
            padding: '10px 14px',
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

      <div
        role="tablist"
        aria-label="Task filters"
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 14,
          padding: 8,
        }}
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          const isOverdueTab = tab.key === 'overdue';
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 10,
                border: active
                  ? `1px solid ${isOverdueTab ? '#fca5a5' : '#f9a8d4'}`
                  : '1px solid transparent',
                background: active ? (isOverdueTab ? '#fee2e2' : '#fce7f3') : 'transparent',
                color: active ? (isOverdueTab ? '#b91c1c' : '#be185d') : '#9d174d',
                fontWeight: active ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {tab.label}
              <span
                style={{
                  minWidth: 20,
                  padding: '1px 6px',
                  borderRadius: 999,
                  fontSize: 11,
                  background: isOverdueTab && counts.overdue > 0 ? '#dc2626' : '#fce7f3',
                  color: isOverdueTab && counts.overdue > 0 ? '#ffffff' : '#be185d',
                  boxSizing: 'border-box',
                }}
              >
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <p style={{ color: '#9d174d' }}>Loading tasks...</p>
      ) : visibleTasks.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px dashed #f9a8d4',
            borderRadius: 16,
            padding: 36,
            textAlign: 'center',
            color: '#be185d',
          }}
        >
          <div style={{ fontSize: 28, marginBottom: 8 }}>
            {activeTab === 'done' ? <CircleCheck size={30} /> : activeTab === 'overdue' ? <PartyPopper size={30} /> : <ClipboardList size={30} />}
          </div>
          <strong style={{ color: '#9d174d' }}>
            {activeTab === 'overdue'
              ? 'No overdue tasks'
              : activeTab === 'done'
                ? 'No completed tasks yet'
                : `No ${activeTab === 'in_progress' ? 'in-progress' : 'pending'} tasks`}
          </strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            {activeTab === 'pending'
              ? 'Create a task or wait for a report / faculty sign-up to create one automatically.'
              : 'Switch tabs to see other tasks.'}
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 14,
          }}
        >
          {visibleTasks.map((task) => {
            const overdue = taskIsOverdue(task);
            return (
              <article
                key={task.id}
                style={{
                  background: '#ffffff',
                  border: overdue ? '1px solid #fca5a5' : '1px solid #fbcfe8',
                  borderRadius: 16,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  boxShadow: overdue
                    ? '0 6px 18px rgba(220, 38, 38, 0.08)'
                    : '0 4px 14px rgba(219, 39, 119, 0.05)',
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <h4
                    style={{
                      margin: 0,
                      color: task.status === 'done' ? '#9ca3af' : '#831843',
                      fontSize: 15,
                      lineHeight: 1.35,
                      textDecoration: task.status === 'done' ? 'line-through' : 'none',
                      wordBreak: 'break-word',
                      flex: 1,
                    }}
                  >
                    {task.title}
                  </h4>
                  <span style={{ ...badgeBase, ...PRIORITY_STYLES[task.priority], textTransform: 'capitalize' }}>
                    {task.priority}
                  </span>
                </div>

                {task.description && (
                  <p
                    style={{
                      margin: 0,
                      color: '#6b2153',
                      fontSize: 13,
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {task.description}
                  </p>
                )}

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ ...badgeBase, ...STATUS_STYLES[task.status] }}>
                    {STATUS_LABELS[task.status]}
                  </span>
                  <span style={{ ...badgeBase, background: '#fce7f3', color: '#9d174d', border: '1px solid #fbcfe8' }}>
                    {TYPE_LABELS[task.type]}
                  </span>
                  <span
                    style={{
                      ...badgeBase,
                      background: overdue ? '#fee2e2' : task.status === 'done' ? '#f3f4f6' : '#fff5f7',
                      color: overdue ? '#b91c1c' : task.status === 'done' ? '#4b5563' : '#9d174d',
                      border: `1px solid ${overdue ? '#fca5a5' : '#fbcfe8'}`,
                    }}
                    title={new Date(task.dueDate).toLocaleString()}
                  >
                    {overdue ? <><TriangleAlert size={13} className="ico-inline" /> Overdue · </> : <><AlarmClock size={13} className="ico-inline" /> Due </>}
                    {formatDate(task.dueDate)}
                  </span>
                </div>

                <div style={{ fontSize: 12, color: '#9d174d' }}>
                  {task.status === 'done'
                    ? `Completed ${task.completedAt ? formatDate(task.completedAt) : ''}`
                    : task.assignedTo
                      ? `Assigned to ${task.assignedTo.name || task.assignedTo.email}`
                      : 'Unassigned · all admins notified'}
                </div>

                {(task.relatedReport || task.relatedUser) && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {task.relatedReport && (
                      <button
                        type="button"
                        onClick={() => setReportPopup(task.relatedReport)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          border: '1px solid #f9a8d4',
                          background: '#fff5f7',
                          color: '#be185d',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Flag size={14} className="ico-inline" /> View report
                      </button>
                    )}
                    {task.relatedUser && (
                      <button
                        type="button"
                        onClick={() => setUserPopup(task.relatedUser)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          border: '1px solid #f9a8d4',
                          background: '#fff5f7',
                          color: '#be185d',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <UserRound size={14} className="ico-inline" /> View user
                      </button>
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    gap: 6,
                    flexWrap: 'wrap',
                    marginTop: 'auto',
                    paddingTop: 8,
                    borderTop: '1px solid #fce7f3',
                  }}
                >
                  {task.status !== 'done' && (
                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => handleMarkDone(task)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#16a34a',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {busyId === task.id ? 'Saving...' : 'Mark done'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewing(task)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid #f9a8d4',
                      background: '#ffffff',
                      color: '#9d174d',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid #f9a8d4',
                      background: '#fce7f3',
                      color: '#be185d',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(task)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid #fecaca',
                      background: '#ffffff',
                      color: '#b91c1c',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      marginLeft: 'auto',
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / edit modal */}
      {formOpen && (
        <div style={modalOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setFormOpen(false); }}>
          <form style={modalCard} onSubmit={handleSubmit}>
            <h3 style={{ margin: '0 0 14px', color: '#9d174d' }}>
              {editing ? 'Edit Task' : 'Add Task'}
            </h3>

            {formError && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 13,
                }}
              >
                {formError}
              </div>
            )}

            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle} htmlFor="task-title">Title *</label>
              <input
                id="task-title"
                style={inputStyle}
                maxLength={150}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Review reported conversation"
                required
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle} htmlFor="task-description">Description</label>
              <textarea
                id="task-description"
                style={{ ...inputStyle, minHeight: 84, resize: 'vertical' }}
                maxLength={2000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="What needs to be done?"
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div>
                <label style={labelStyle} htmlFor="task-type">Type</label>
                <select
                  id="task-type"
                  style={inputStyle}
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as TaskType })}
                >
                  <option value="manual">Manual</option>
                  <option value="other">Other</option>
                  <option value="report_review">Report review</option>
                  <option value="faculty_verification">Faculty verification</option>
                  <option value="block_review">Block review</option>
                </select>
              </div>
              <div>
                <label style={labelStyle} htmlFor="task-priority">Priority</label>
                <select
                  id="task-priority"
                  style={inputStyle}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label style={labelStyle} htmlFor="task-status">Status</label>
                <select
                  id="task-status"
                  style={inputStyle}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                </select>
              </div>
              <div>
                <label style={labelStyle} htmlFor="task-due">Due date *</label>
                <input
                  id="task-due"
                  type="datetime-local"
                  style={inputStyle}
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  required
                />
              </div>
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle} htmlFor="task-assignee">Assign to</label>
              <select
                id="task-assignee"
                style={inputStyle}
                value={form.assignedToId}
                onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
              >
                <option value="">Unassigned (notify all admins)</option>
                {admins.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name ? `${a.name} (${a.email})` : a.email}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 10,
                  border: '1px solid #f9a8d4',
                  background: '#ffffff',
                  color: '#9d174d',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{
                  padding: '9px 18px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#db2777',
                  color: '#ffffff',
                  fontWeight: 700,
                  cursor: saving ? 'wait' : 'pointer',
                }}
              >
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create task'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Task details modal */}
      {viewing && (
        <div style={modalOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setViewing(null); }}>
          <div style={modalCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <h3 style={{ margin: 0, color: '#831843' }}>{viewing.title}</h3>
              <button
                type="button"
                onClick={() => setViewing(null)}
                aria-label="Close details"
                style={{
                  border: 'none',
                  background: '#fce7f3',
                  color: '#be185d',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                <X size={16} className="ico-block" />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '12px 0' }}>
              <span style={{ ...badgeBase, ...STATUS_STYLES[viewing.status] }}>
                {STATUS_LABELS[viewing.status]}
              </span>
              <span style={{ ...badgeBase, ...PRIORITY_STYLES[viewing.priority], textTransform: 'capitalize' }}>
                {viewing.priority} priority
              </span>
              <span style={{ ...badgeBase, background: '#fce7f3', color: '#9d174d', border: '1px solid #fbcfe8' }}>
                {TYPE_LABELS[viewing.type]}
              </span>
              {taskIsOverdue(viewing) && (
                <span style={{ ...badgeBase, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5' }}>
                  <TriangleAlert size={13} className="ico-inline" /> Overdue
                </span>
              )}
            </div>

            {viewing.description && (
              <p style={{ whiteSpace: 'pre-wrap', color: '#6b2153', fontSize: 14, lineHeight: 1.5, marginTop: 0 }}>
                {viewing.description}
              </p>
            )}

            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 10,
                margin: '0 0 16px',
                fontSize: 13,
              }}
            >
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Due</dt>
                <dd style={{ margin: '3px 0 0', color: taskIsOverdue(viewing) ? '#b91c1c' : '#831843', fontWeight: 600 }}>
                  {formatDate(viewing.dueDate)}
                </dd>
              </div>
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Assigned to</dt>
                <dd style={{ margin: '3px 0 0', color: '#831843', fontWeight: 600 }}>
                  {viewing.assignedTo ? viewing.assignedTo.name || viewing.assignedTo.email : 'Unassigned'}
                </dd>
              </div>
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Created</dt>
                <dd style={{ margin: '3px 0 0', color: '#831843', fontWeight: 600 }}>
                  {formatDate(viewing.createdAt)}
                  {viewing.createdBy ? ` · ${viewing.createdBy.name || viewing.createdBy.email}` : ' · Automatic'}
                </dd>
              </div>
              {viewing.completedAt && (
                <div style={{ background: '#f0fdf4', borderRadius: 10, padding: 10 }}>
                  <dt style={{ color: '#166534', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Completed</dt>
                  <dd style={{ margin: '3px 0 0', color: '#166534', fontWeight: 600 }}>
                    {formatDate(viewing.completedAt)}
                  </dd>
                </div>
              )}
            </dl>

            {(viewing.relatedReport || viewing.relatedUser) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                {viewing.relatedReport && (
                  <button
                    type="button"
                    onClick={() => setReportPopup(viewing.relatedReport)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid #f9a8d4',
                      background: '#fff5f7',
                      color: '#be185d',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Flag size={14} className="ico-inline" /> Open related report
                  </button>
                )}
                {viewing.relatedUser && (
                  <button
                    type="button"
                    onClick={() => setUserPopup(viewing.relatedUser)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid #f9a8d4',
                      background: '#fff5f7',
                      color: '#be185d',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <UserRound size={14} className="ico-inline" /> Open related user
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(viewing)}
                style={{
                  padding: '9px 14px',
                  borderRadius: 10,
                  border: '1px solid #fecaca',
                  background: '#ffffff',
                  color: '#b91c1c',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => { setViewing(null); openEdit(viewing); }}
                style={{
                  padding: '9px 14px',
                  borderRadius: 10,
                  border: '1px solid #f9a8d4',
                  background: '#fce7f3',
                  color: '#be185d',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>
              {viewing.status !== 'done' && (
                <button
                  type="button"
                  disabled={busyId === viewing.id}
                  onClick={() => handleMarkDone(viewing)}
                  style={{
                    padding: '9px 16px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {busyId === viewing.id ? 'Saving...' : 'Mark as done'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          style={{ ...modalOverlay, zIndex: 85 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setDeleteTarget(null); }}
        >
          <div style={{ ...modalCard, width: 'min(440px, 100%)' }}>
            <h3 style={{ margin: '0 0 8px', color: '#9d174d' }}>Delete this task?</h3>
            <p style={{ margin: '0 0 18px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
              “{deleteTarget.title}” will be permanently removed. This cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 10,
                  border: '1px solid #f9a8d4',
                  background: '#ffffff',
                  color: '#9d174d',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                style={{
                  padding: '9px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#dc2626',
                  color: '#ffffff',
                  fontWeight: 700,
                  cursor: deleting ? 'wait' : 'pointer',
                }}
              >
                {deleting ? 'Deleting...' : 'Delete task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Related report popup */}
      {reportPopup && (
        <div
          style={{ ...modalOverlay, zIndex: 90 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setReportPopup(null); }}
        >
          <div style={{ ...modalCard, width: 'min(520px, 100%)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <h3 style={{ margin: 0, color: '#831843' }}><Flag size={18} className="ico-inline" /> Related Report</h3>
              <button
                type="button"
                onClick={() => setReportPopup(null)}
                aria-label="Close report"
                style={{
                  border: 'none',
                  background: '#fce7f3',
                  color: '#be185d',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                <X size={16} className="ico-block" />
              </button>
            </div>
            <div style={{ display: 'grid', gap: 8, marginTop: 14, fontSize: 13 }}>
              <div>
                <span style={{ color: '#be185d', fontWeight: 700 }}>Category: </span>
                <span style={{ color: '#831843', fontWeight: 600 }}>{reportPopup.category}</span>
              </div>
              <div>
                <span style={{ color: '#be185d', fontWeight: 700 }}>Status: </span>
                <span style={{ color: '#831843', textTransform: 'capitalize' }}>{reportPopup.status}</span>
              </div>
              <div>
                <span style={{ color: '#be185d', fontWeight: 700 }}>Reported on: </span>
                <span style={{ color: '#831843' }}>{formatDate(reportPopup.createdAt)}</span>
              </div>
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <div style={{ color: '#be185d', fontWeight: 700, marginBottom: 4 }}>Details</div>
                <div style={{ color: '#6b2153', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{reportPopup.note}</div>
              </div>
              {reportPopup.adminNote && (
                <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                  <div style={{ color: '#be185d', fontWeight: 700, marginBottom: 4 }}>Admin note</div>
                  <div style={{ color: '#6b2153', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                    {reportPopup.adminNote}
                  </div>
                </div>
              )}
              <div style={{ fontSize: 11, color: '#9d174d', wordBreak: 'break-all' }}>
                Report ID: {reportPopup.id}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Related user popup */}
      {userPopup && (
        <div
          style={{ ...modalOverlay, zIndex: 90 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setUserPopup(null); }}
        >
          <div style={{ ...modalCard, width: 'min(480px, 100%)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <h3 style={{ margin: 0, color: '#831843' }}><UserRound size={18} className="ico-inline" /> Related User</h3>
              <button
                type="button"
                onClick={() => setUserPopup(null)}
                aria-label="Close user details"
                style={{
                  border: 'none',
                  background: '#fce7f3',
                  color: '#be185d',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                <X size={16} className="ico-block" />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '14px 0' }}>
              {userPopup.avatarUrl ? (
                <img
                  src={userPopup.avatarUrl}
                  alt=""
                  style={{ width: 48, height: 48, borderRadius: 999, objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 999,
                    background: '#fce7f3',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 20,
                  }}
                >
                  <UserRound size={22} />
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: '#831843', fontSize: 16, wordBreak: 'break-word' }}>
                  {userPopup.name || 'Unnamed user'}
                </div>
                <div style={{ color: '#be185d', fontSize: 13, wordBreak: 'break-all' }}>{userPopup.email}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              <span style={{ ...badgeBase, background: '#fce7f3', color: '#9d174d', border: '1px solid #fbcfe8', textTransform: 'capitalize' }}>
                {userPopup.role}
              </span>
              <span
                style={{
                  ...badgeBase,
                  background: userPopup.status === 'blocked' ? '#fee2e2' : '#dcfce7',
                  color: userPopup.status === 'blocked' ? '#b91c1c' : '#166534',
                  border: `1px solid ${userPopup.status === 'blocked' ? '#fca5a5' : '#bbf7d0'}`,
                  textTransform: 'capitalize',
                }}
              >
                {userPopup.status}
              </span>
              <span
                style={{
                  ...badgeBase,
                  background: userPopup.isVerified ? '#dcfce7' : '#fef3c7',
                  color: userPopup.isVerified ? '#166534' : '#92400e',
                  border: `1px solid ${userPopup.isVerified ? '#bbf7d0' : '#fde68a'}`,
                }}
              >
                {userPopup.isVerified ? 'Verified' : 'Awaiting verification'}
              </span>
              {userPopup.ghostMode && (
                <span style={{ ...badgeBase, background: '#ede9fe', color: '#5b21b6', border: '1px solid #ddd6fe' }}>
                  <Ghost size={13} className="ico-inline" /> Ghost Mode
                </span>
              )}
              {userPopup.badgeTitle && (
                <span style={{ ...badgeBase, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
                  <Medal size={13} className="ico-inline" /> {userPopup.badgeTitle}
                </span>
              )}
            </div>

            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
                margin: 0,
                fontSize: 13,
              }}
            >
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Department</dt>
                <dd style={{ margin: '3px 0 0', color: '#831843', fontWeight: 600 }}>{userPopup.department || '—'}</dd>
              </div>
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Warnings</dt>
                <dd style={{ margin: '3px 0 0', color: '#831843', fontWeight: 600 }}>{userPopup.warningCount}</dd>
              </div>
              <div style={{ background: '#fff5f7', borderRadius: 10, padding: 10 }}>
                <dt style={{ color: '#be185d', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Blocks</dt>
                <dd style={{ margin: '3px 0 0', color: '#831843', fontWeight: 600 }}>{userPopup.blockCount}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
