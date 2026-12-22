import { useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { JoinInvite, Person, Role } from '../types';
import { formatDate, formatDateTime, ROLE_LABELS } from '../services/format';
import { Modal } from '../components/Modal';
import { PersonPicker } from '../components/PersonPicker';
import { Avatar, Banner, ErrorState, Field, SkeletonList, Spinner } from '../components/Ui';
import { PlusIcon } from '../components/Icons';

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'RSH', label: 'RSH — raises complaints, confirms for own SMs' },
  { value: 'SM', label: 'Sales Manager — raises complaints under an RSH' },
  { value: 'QC', label: 'QC / RD — observations and solution' },
  { value: 'BACK_OFFICE', label: 'Back Office — material and confirmation' },
  { value: 'MANAGEMENT', label: 'Management — closes complaints' },
  { value: 'SUPER_ADMIN', label: 'Super admin — people, catalogs, everything' },
];

/**
 * Shown once after creating a person or issuing a new join code. The
 * administrator copies the link or reads out the six digits; they never see a
 * password.
 */
function InvitePanel({ person, username, invite }: { person: string; username: string; invite: JoinInvite }) {
  const { showToast } = useToast();

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied.`, 'success');
    } catch {
      showToast('Copy it by hand: clipboard access was refused.', 'error');
    }
  }

  const message =
    `Kartar Complaints\n` +
    `Username: ${username}\n` +
    `Join link: ${invite.joinUrl}\n` +
    `Setup code: ${invite.code}`;

  return (
    <Banner tone="success" title={`Account ready for ${person}`}>
      <p>
        Send them the link, or read out the 6-digit code. They choose their own password. This
        expires {formatDateTime(invite.expiresAt)}.
      </p>

      <div className="code-box code-box--wrap">
        <span>{invite.joinUrl}</span>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => void copy('Link', invite.joinUrl)}
        >
          Copy link
        </button>
      </div>

      <div className="code-box">
        <span>{invite.code}</span>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => void copy('Code', invite.code)}
        >
          Copy code
        </button>
      </div>

      <button
        type="button"
        className="button button--ghost button--small"
        style={{ marginTop: 10 }}
        onClick={() => void copy('Message', message)}
      >
        Copy message
      </button>
    </Banner>
  );
}

export function PeoplePage() {
  const { user } = useAuth();
  const { showToast, showError } = useToast();

  const people = useAsync(async () => (await api.listPeople({ includeInactive: true })).users, []);
  const departments = useAsync(async () => (await api.listDepartments()).departments, []);

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{
    person: string;
    username: string;
    invite: JoinInvite;
  } | null>(null);
  const [showDepartments, setShowDepartments] = useState(false);
  const [newDepartment, setNewDepartment] = useState('');

  const [form, setForm] = useState({
    username: '',
    fullName: '',
    role: 'RSH' as Role,
    phone: '',
    designation: '',
    departmentId: '',
    reportsToUserId: '',
  });

  function resetForm() {
    setForm({
      username: '',
      fullName: '',
      role: 'RSH',
      phone: '',
      designation: '',
      departmentId: '',
      reportsToUserId: '',
    });
  }

  async function createPerson() {
    if (form.role === 'SM' && !form.reportsToUserId) {
      showToast('Choose the RSH this Sales Manager reports to.', 'error');
      return;
    }
    setBusy(true);
    try {
      const response = await api.createPerson({
        username: form.username.trim().toLowerCase(),
        fullName: form.fullName.trim(),
        role: form.role,
        phone: form.phone.trim() || undefined,
        designation: form.designation.trim() || undefined,
        departmentId: form.departmentId || undefined,
        reportsToUserId: form.role === 'SM' ? form.reportsToUserId : undefined,
      });
      setIssued({
        person: response.user.fullName,
        username: response.user.username,
        invite: response.invite,
      });
      setAdding(false);
      resetForm();
      people.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdits() {
    if (!editing) return;
    if (form.role === 'SM' && !form.reportsToUserId) {
      showToast('Choose the RSH this Sales Manager reports to.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.updatePerson(editing.id, {
        fullName: form.fullName.trim(),
        role: form.role,
        phone: form.phone.trim() || undefined,
        clearPhone: !form.phone.trim(),
        designation: form.designation.trim(),
        departmentId: form.departmentId || undefined,
        clearDepartment: !form.departmentId,
        reportsToUserId: form.role === 'SM' ? form.reportsToUserId : undefined,
        clearReportsTo: form.role !== 'SM',
      });
      showToast('Saved.', 'success');
      setEditing(null);
      people.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(person: Person) {
    const warning = person.joinedAt
      ? `${person.fullName} will not be able to sign in until they use the new code. Continue?`
      : `Issue a new join code for ${person.fullName}? The previous link and code will stop working.`;
    if (!window.confirm(warning)) return;

    setBusy(true);
    try {
      const { invite } = await api.resetPersonPassword(person.id);
      setIssued({ person: person.fullName, username: person.username, invite });
      setEditing(null);
      people.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function deletePerson(person: Person) {
    if (person.openTaskCount) {
      showToast(
        `${person.fullName} still has ${person.openTaskCount} open complaint(s). Close that work first.`,
        'error'
      );
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete ${person.fullName}'s account?\n\n` +
        'They will not be able to sign in. Closed complaints stay in history. ' +
        'Recurring templates they created will be removed. This cannot be undone.'
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      await api.deletePerson(person.id);
      showToast(`${person.fullName}'s account has been deleted.`, 'success');
      setEditing(null);
      people.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(person: Person) {
    setBusy(true);
    try {
      const response = await api.setPersonStatus(person.id, !person.isActive);
      showToast(
        person.isActive
          ? `${person.fullName} has been deactivated${
              response.openTaskCount > 0
                ? `. They still have ${response.openTaskCount} open complaint(s).`
                : '.'
            }`
          : `${person.fullName} can sign in again.`,
        person.isActive && response.openTaskCount > 0 ? 'error' : 'success'
      );
      setEditing(null);
      people.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  function startEditing(person: Person) {
    setForm({
      username: person.username,
      fullName: person.fullName,
      role: person.role,
      phone: person.phone || '',
      designation: person.designation || '',
      departmentId: person.departmentId ? String(person.departmentId) : '',
      reportsToUserId: person.reportsToUserId ? String(person.reportsToUserId) : '',
    });
    setEditing(person);
  }

  const rshPeople = (people.data || []).filter(
    (person) => person.role === 'RSH' && person.isActive
  );

  if (people.loading && !people.data) return <SkeletonList rows={5} />;
  if (people.error) return <ErrorState message={people.error} onRetry={people.reload} />;

  const list = people.data || [];
  const withoutPush = list.filter((person) => person.isActive && !person.pushEnabled).length;
  // Admins can see who is who; only super admins can change anything.
  const canManage = Boolean(user?.isSuperAdmin);

  return (
    <>
      {issued && (
        <div style={{ marginBottom: 16 }}>
          <InvitePanel person={issued.person} username={issued.username} invite={issued.invite} />
          <button
            type="button"
            className="button button--ghost button--small"
            style={{ marginTop: 12 }}
            onClick={() => setIssued(null)}
          >
            Done
          </button>
        </div>
      )}

      <div className="row row--between" style={{ marginBottom: 14 }}>
        <span className="text-small text-muted">
          {list.filter((person) => person.isActive).length} active
        </span>
        {canManage && (
          <button
            type="button"
            className="button button--primary button--small"
            onClick={() => {
              resetForm();
              setAdding(true);
            }}
          >
            <PlusIcon size={16} /> Add person
          </button>
        )}
      </div>

      {withoutPush > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Banner tone="warning" title={`${withoutPush} people are not receiving push alerts`}>
            They have not installed the app or have not allowed notifications. They still get
            WhatsApp messages if a mobile number is on file.
          </Banner>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        {list.map((person) => (
          <button
            key={person.id}
            type="button"
            className="person-row"
            onClick={() => canManage && startEditing(person)}
            disabled={!canManage}
          >
            <Avatar name={person.fullName} muted={!person.isActive} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="person-row__name">
                {person.fullName}
                {person.id === user?.id && <span className="text-muted"> (you)</span>}
              </span>
              <span className="person-row__meta">
                {ROLE_LABELS[person.role]}
                {person.role === 'SM' && person.reportsToName
                  ? ` \u00b7 under ${person.reportsToName}`
                  : ''}
                {person.departmentName ? ` \u00b7 ${person.departmentName}` : ''}
                {person.openTaskCount ? ` \u00b7 ${person.openTaskCount} open` : ''}
              </span>
            </span>
            <span className="person-row__badges">
              {!person.isActive && <span className="badge badge--grey">Inactive</span>}
              {person.isActive && person.pushEnabled && (
                <span className="badge badge--green badge--dot">Push on</span>
              )}
              {person.isActive && !person.pushEnabled && (
                <span className="badge badge--amber badge--dot">No push</span>
              )}
              {person.isActive && !person.joinedAt && (
                <span className="badge badge--amber">Not joined yet</span>
              )}
              {person.mustChangePassword && person.isActive && person.joinedAt && (
                <span className="badge badge--grey">New password pending</span>
              )}
            </span>
          </button>
        ))}
      </div>

      {canManage && (
        <button
          type="button"
          className="button button--secondary button--block"
          onClick={() => setShowDepartments((value) => !value)}
        >
          {showDepartments ? 'Hide departments' : 'Manage departments'}
        </button>
      )}

      {showDepartments && canManage && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="card__body">
            <div className="row" style={{ gap: 8, marginBottom: 12, alignItems: 'stretch' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 0 }}
                placeholder="New department name"
                value={newDepartment}
                onChange={(event) => setNewDepartment(event.target.value)}
              />
              <button
                type="button"
                className="button button--primary"
                style={{ flexShrink: 0 }}
                disabled={!newDepartment.trim() || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api.createDepartment(newDepartment.trim());
                    setNewDepartment('');
                    departments.reload();
                  } catch (caught) {
                    showError(caught);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Add
              </button>
            </div>

            {(departments.data || []).map((department) => (
              <div className="row row--between" key={department.id} style={{ padding: '8px 0' }}>
                <span>
                  {department.name}{' '}
                  <span className="pill-count">{department.memberCount ?? 0}</span>
                </span>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={async () => {
                    if (!window.confirm(`Remove the department "${department.name}"?`)) return;
                    try {
                      await api.deleteDepartment(department.id);
                      departments.reload();
                      people.reload();
                    } catch (caught) {
                      showError(caught);
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            ))}

            {(departments.data || []).length === 0 && (
              <p className="text-small text-muted">
                No departments yet. They are optional, and only used for grouping reports.
              </p>
            )}
          </div>
        </div>
      )}

      {/* --- Add person -------------------------------------------------- */}
      <Modal
        open={adding}
        title="Add a person"
        description="They get a join link and a 6-digit code, then choose their own password."
        onClose={() => setAdding(false)}
        footer={
          <div className="button-row">
            <button type="button" className="button button--secondary" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={createPerson}
              disabled={busy || !form.username.trim() || !form.fullName.trim()}
            >
              {busy ? <Spinner /> : null}
              Create account
            </button>
          </div>
        }
      >
        <Field label="Full name" htmlFor="fullName">
          <input
            id="fullName"
            className="input"
            value={form.fullName}
            onChange={(event) => setForm({ ...form, fullName: event.target.value })}
          />
        </Field>

        <Field label="Username" htmlFor="username" hint="Lowercase, no spaces. This is what they type to sign in.">
          <input
            id="username"
            className="input"
            value={form.username}
            onChange={(event) => setForm({ ...form, username: event.target.value })}
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>

        <Field
          label="Mobile number"
          htmlFor="phone"
          hint="Used for WhatsApp alerts when push notifications are not available."
        >
          <input
            id="phone"
            className="input"
            type="tel"
            inputMode="numeric"
            placeholder="9876543210"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
          />
        </Field>

        <Field label="Role" htmlFor="role">
          <select
            id="role"
            className="select"
            value={form.role}
            onChange={(event) => {
              const role = event.target.value as Role;
              setForm({
                ...form,
                role,
                reportsToUserId: role === 'SM' ? form.reportsToUserId : '',
              });
            }}
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>

        {form.role === 'SM' && (
          <Field
            label="Reports to RSH"
            htmlFor="reportsTo"
            hint="Required. This RSH confirms the Sales Manager’s complaints."
          >
            <PersonPicker
              id="reportsTo"
              people={rshPeople}
              value={form.reportsToUserId}
              onChange={(reportsToUserId) => setForm({ ...form, reportsToUserId })}
              placeholder="Type an RSH name"
              required
            />
          </Field>
        )}

        <Field label="Department" htmlFor="department">
          <select
            id="department"
            className="select"
            value={form.departmentId}
            onChange={(event) => setForm({ ...form, departmentId: event.target.value })}
          >
            <option value="">None</option>
            {(departments.data || []).map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Designation (optional)" htmlFor="designation">
          <input
            id="designation"
            className="input"
            value={form.designation}
            onChange={(event) => setForm({ ...form, designation: event.target.value })}
          />
        </Field>
      </Modal>

      {/* --- Edit person -------------------------------------------------- */}
      <Modal
        open={Boolean(editing)}
        title={editing?.fullName || ''}
        description={editing ? `@${editing.username}` : undefined}
        onClose={() => setEditing(null)}
        footer={
          <div className="stack">
            <div className="button-row">
              <button type="button" className="button button--secondary" onClick={() => setEditing(null)}>
                Close
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={saveEdits}
                disabled={busy}
              >
                {busy ? <Spinner /> : null}
                Save
              </button>
            </div>

            <div className="button-row">
              {editing && editing.id !== user?.id && (
                <button
                  type="button"
                  className="button button--secondary button--small"
                  onClick={() => resetPassword(editing)}
                  disabled={busy}
                >
                  New join code
                </button>
              )}
              {editing && editing.id !== user?.id && (
                <button
                  type="button"
                  className={`button button--small ${
                    editing.isActive ? 'button--danger' : 'button--success'
                  }`}
                  onClick={() => toggleActive(editing)}
                  disabled={busy}
                >
                  {editing.isActive ? 'Deactivate' : 'Reactivate'}
                </button>
              )}
            </div>

            {editing && editing.id !== user?.id && (
              <button
                type="button"
                className="button button--danger button--small"
                onClick={() => deletePerson(editing)}
                disabled={busy}
              >
                Delete account
              </button>
            )}
          </div>
        }
      >
        <Field label="Full name" htmlFor="editName">
          <input
            id="editName"
            className="input"
            value={form.fullName}
            onChange={(event) => setForm({ ...form, fullName: event.target.value })}
          />
        </Field>

        <Field label="Mobile number" htmlFor="editPhone">
          <input
            id="editPhone"
            className="input"
            type="tel"
            inputMode="numeric"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
          />
        </Field>

        <Field label="Role" htmlFor="editRole">
          <select
            id="editRole"
            className="select"
            value={form.role}
            onChange={(event) => {
              const role = event.target.value as Role;
              setForm({
                ...form,
                role,
                reportsToUserId: role === 'SM' ? form.reportsToUserId : '',
              });
            }}
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>

        {form.role === 'SM' && (
          <Field
            label="Reports to RSH"
            htmlFor="editReportsTo"
            hint="Required. This RSH confirms the Sales Manager’s complaints."
          >
            <PersonPicker
              id="editReportsTo"
              people={rshPeople.filter((person) => person.id !== editing?.id)}
              value={form.reportsToUserId}
              onChange={(reportsToUserId) => setForm({ ...form, reportsToUserId })}
              placeholder="Type an RSH name"
              required
            />
          </Field>
        )}

        <Field label="Department" htmlFor="editDepartment">
          <select
            id="editDepartment"
            className="select"
            value={form.departmentId}
            onChange={(event) => setForm({ ...form, departmentId: event.target.value })}
          >
            <option value="">None</option>
            {(departments.data || []).map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Designation" htmlFor="editDesignation">
          <input
            id="editDesignation"
            className="input"
            value={form.designation}
            onChange={(event) => setForm({ ...form, designation: event.target.value })}
          />
        </Field>

        {editing && (
          <p className="text-small text-muted">
            {editing.openTaskCount ? `${editing.openTaskCount} open complaint(s). ` : ''}
            {editing.pushEnabled
              ? `Push notifications working on ${editing.deviceCount} device(s). `
              : 'Not receiving push notifications. '}
            {editing.lastLoginAt
              ? `Last signed in ${formatDate(editing.lastLoginAt.slice(0, 10))}.`
              : 'Has never signed in.'}
          </p>
        )}
      </Modal>
    </>
  );
}
