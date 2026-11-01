import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Edit,
  Plus,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import './weeklyOutcomes.css';

export const OUTCOME_STATUS = Object.freeze({
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  MISSED: 'Missed'
});

export const OUTCOME_CATEGORIES = Object.freeze([
  'Product',
  'Sales',
  'Marketing',
  'Growth',
  'Operations',
  'Other'
]);

const formatWeekRange = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const formatDate = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `${formatDate(start)}–${formatDate(end)} ${start.getFullYear()}`;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
};

const getStatusTone = (status) => {
  switch (status) {
    case OUTCOME_STATUS.COMPLETED: return 'completed';
    case OUTCOME_STATUS.MISSED: return 'missed';
    case OUTCOME_STATUS.IN_PROGRESS: return 'in-progress';
    default: return 'not-started';
  }
};

const getStatusIcon = (status) => {
  switch (status) {
    case OUTCOME_STATUS.COMPLETED: return <CheckCircle2 size={16} />;
    case OUTCOME_STATUS.MISSED: return <XCircle size={16} />;
    case OUTCOME_STATUS.IN_PROGRESS: return <Clock size={16} />;
    default: return <Clock size={16} />;
  }
};

function getWeekStart(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getWeekEnd(date) {
  const d = getWeekStart(date);
  d.setDate(d.getDate() + 6);
  d.setHours(23, 59, 59, 999);
  return d;
}

function OutcomeForm({ outcome, onSave, onCancel, isEditing }) {
  const [title, setTitle] = useState(outcome?.title || '');
  const [category, setCategory] = useState(outcome?.category || 'Product');
  const [startDate, setStartDate] = useState(outcome?.startDate || new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(outcome?.endDate || new Date().toISOString().split('T')[0]);
  const [target, setTarget] = useState(outcome?.target || '');
  const [status, setStatus] = useState(outcome?.status || OUTCOME_STATUS.NOT_STARTED);
  const [actualResult, setActualResult] = useState(outcome?.actualResult || '');
  const [notes, setNotes] = useState(outcome?.notes || '');

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      title,
      category,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      target: target || null,
      status,
      actualResult: actualResult || null,
      notes: notes || null,
      updatedAt: new Date()
    };
    if (!isEditing) {
      data.createdBy = outcome?.createdBy || null;
      data.createdAt = outcome?.createdAt || new Date();
    }
    onSave(data);
  };

  return (
    <form className="weekly-outcome-form" onSubmit={handleSubmit}>
      <div className="form-row">
        <label>
          <span>Title *</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g., Launch new feature"
            maxLength={200}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Category *</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {OUTCOME_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Start Date *</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            required
          />
        </label>
        <label>
          <span>End Date *</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            required
            min={startDate}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Expected Result / Target</span>
          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="e.g., 50 new signups"
            maxLength={500}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Status *</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.values(OUTCOME_STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Actual Result</span>
          <input
            type="text"
            value={actualResult}
            onChange={(e) => setActualResult(e.target.value)}
            placeholder="e.g., 45 new signups"
            maxLength={500}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Notes</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Additional context or observations..."
            rows={3}
            maxLength={1000}
          />
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn-primary">
          {isEditing ? 'Update Outcome' : 'Create Outcome'}
        </button>
      </div>
    </form>
  );
}

export default function WeeklyOutcomesWorkspace({ user, onSuccess, onError }) {
  const [outcomes, setOutcomes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState(new Date());
  const [editingOutcome, setEditingOutcome] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [working, setWorking] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const weekStart = getWeekStart(selectedWeek);
  const weekEnd = getWeekEnd(selectedWeek);

  useEffect(() => {
    setLoading(true);
    const q = query(
      collection(db, 'weeklyOutcomes'),
      orderBy('startDate', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const loaded = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setOutcomes(loaded);
      setLoading(false);
    }, (err) => {
      console.error('Error loading outcomes:', err);
      setError('Failed to load outcomes. Please try again.');
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const filteredOutcomes = outcomes.filter((outcome) => {
    const start = new Date(outcome.startDate);
    const end = new Date(outcome.endDate);
    return start <= weekEnd && end >= weekStart;
  });

  const summary = {
    total: filteredOutcomes.length,
    completed: filteredOutcomes.filter((o) => o.status === OUTCOME_STATUS.COMPLETED).length,
    inProgress: filteredOutcomes.filter((o) => o.status === OUTCOME_STATUS.IN_PROGRESS).length,
    missed: filteredOutcomes.filter((o) => o.status === OUTCOME_STATUS.MISSED).length,
    completionRate: filteredOutcomes.length > 0
      ? Math.round((filteredOutcomes.filter((o) => o.status === OUTCOME_STATUS.COMPLETED).length / filteredOutcomes.length) * 100)
      : 0
  };

  const handleCreate = async (data) => {
    setWorking('create');
    setError('');
    try {
      await addDoc(collection(db, 'weeklyOutcomes'), {
        ...data,
        createdBy: user.uid,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      setShowForm(false);
      setMessage('Outcome created successfully.');
      onSuccess?.('Outcome created successfully.');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Error creating outcome:', err);
      setError('Failed to create outcome. Please try again.');
      onError?.(err);
    } finally {
      setWorking('');
    }
  };

  const handleUpdate = async (outcomeId, data) => {
    setWorking(`update-${outcomeId}`);
    setError('');
    try {
      await updateDoc(doc(db, 'weeklyOutcomes', outcomeId), data);
      setEditingOutcome(null);
      setShowForm(false);
      setMessage('Outcome updated successfully.');
      onSuccess?.('Outcome updated successfully.');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Error updating outcome:', err);
      setError('Failed to update outcome. Please try again.');
      onError?.(err);
    } finally {
      setWorking('');
    }
  };

  const handleDelete = async (outcomeId) => {
    if (!confirm('Are you sure you want to delete this outcome?')) return;
    setWorking(`delete-${outcomeId}`);
    setError('');
    try {
      await deleteDoc(doc(db, 'weeklyOutcomes', outcomeId));
      setMessage('Outcome deleted successfully.');
      onSuccess?.('Outcome deleted successfully.');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Error deleting outcome:', err);
      setError('Failed to delete outcome. Please try again.');
      onError?.(err);
    } finally {
      setWorking('');
    }
  };

  const handleCarryForward = async (outcome) => {
    setWorking(`carry-forward-${outcome.id}`);
    setError('');
    try {
      const newWeekStart = getWeekStart(new Date(weekEnd.getTime() + 86400000));
      const newWeekEnd = getWeekEnd(new Date(weekEnd.getTime() + 86400000));
      
      await addDoc(collection(db, 'weeklyOutcomes'), {
        title: outcome.title,
        category: outcome.category,
        startDate: newWeekStart,
        endDate: newWeekEnd,
        target: outcome.target,
        status: OUTCOME_STATUS.NOT_STARTED,
        actualResult: null,
        notes: outcome.notes,
        createdBy: user.uid,
        createdAt: new Date(),
        updatedAt: new Date(),
        carriedForwardFrom: outcome.id
      });
      
      await updateDoc(doc(db, 'weeklyOutcomes', outcome.id), {
        status: OUTCOME_STATUS.IN_PROGRESS,
        updatedAt: new Date()
      });
      
      setMessage('Outcome carried forward to next week.');
      onSuccess?.('Outcome carried forward to next week.');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Error carrying forward outcome:', err);
      setError('Failed to carry forward outcome. Please try again.');
      onError?.(err);
    } finally {
      setWorking('');
    }
  };

  const handleSave = (data) => {
    if (editingOutcome) {
      handleUpdate(editingOutcome.id, data);
    } else {
      handleCreate(data);
    }
  };

  const navigateWeek = (direction) => {
    const days = direction === 'prev' ? -7 : 7;
    setSelectedWeek(new Date(selectedWeek.getTime() + days * 86400000));
  };

  const goToCurrentWeek = () => {
    setSelectedWeek(new Date());
  };

  const openCreateForm = () => {
    setEditingOutcome(null);
    setShowForm(true);
  };

  const openEditForm = (outcome) => {
    setEditingOutcome(outcome);
    setShowForm(true);
  };

  const closeForm = () => {
    setEditingOutcome(null);
    setShowForm(false);
  };

  if (showForm) {
    return (
      <div className="weekly-outcomes-workspace">
        <div className="admin-section-header">
          <button type="button" className="btn-secondary" onClick={closeForm}>
            <ArrowLeft size={16} /> Back to Outcomes
          </button>
        </div>
        <div className="weekly-outcome-form-container">
          <h2>{editingOutcome ? 'Edit Outcome' : 'Create New Outcome'}</h2>
          <OutcomeForm
            outcome={editingOutcome}
            onSave={handleSave}
            onCancel={closeForm}
            isEditing={!!editingOutcome}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="weekly-outcomes-workspace">
      {message && <div className="app-success" role="status">{message}</div>}
      {error && <div className="app-error" role="alert">{error}</div>}

      <div className="weekly-outcomes-header">
        <div className="weekly-outcomes-title">
          <Calendar size={24} />
          <div>
            <h2>Weekly Outcomes</h2>
            <p>Track and review business outcomes across any week</p>
          </div>
        </div>
        <button type="button" className="btn-primary" onClick={openCreateForm}>
          <Plus size={16} /> Add Outcome
        </button>
      </div>

      <div className="week-navigation">
        <button type="button" className="btn-secondary" onClick={() => navigateWeek('prev')}>
          <ArrowLeft size={16} /> Previous Week
        </button>
        <button type="button" className="btn-secondary" onClick={goToCurrentWeek}>
          Current Week
        </button>
        <button type="button" className="btn-secondary" onClick={() => navigateWeek('next')}>
          Next Week <ArrowRight size={16} />
        </button>
        <span className="week-range-display">{formatWeekRange(weekStart, weekEnd)}</span>
      </div>

      <div className="weekly-summary">
        <div className="summary-card">
          <span className="summary-label">Total</span>
          <strong className="summary-value">{summary.total}</strong>
        </div>
        <div className="summary-card completed">
          <span className="summary-label">Completed</span>
          <strong className="summary-value">{summary.completed}</strong>
        </div>
        <div className="summary-card in-progress">
          <span className="summary-label">In Progress</span>
          <strong className="summary-value">{summary.inProgress}</strong>
        </div>
        <div className="summary-card missed">
          <span className="summary-label">Missed</span>
          <strong className="summary-value">{summary.missed}</strong>
        </div>
        <div className="summary-card rate">
          <span className="summary-label">Completion</span>
          <strong className="summary-value">{summary.completionRate}%</strong>
        </div>
      </div>

      {loading ? (
        <div className="admin-loading-state">Loading outcomes...</div>
      ) : filteredOutcomes.length === 0 ? (
        <div className="admin-empty-state-card">
          <Calendar size={48} />
          <h3>No outcomes for this week</h3>
          <p>Click "Add Outcome" to create your first outcome for this week.</p>
        </div>
      ) : (
        <div className="outcomes-list">
          {filteredOutcomes.map((outcome) => (
            <article key={outcome.id} className="outcome-card">
              <div className="outcome-header">
                <span className={`badge badge-status-${getStatusTone(outcome.status)}`}>
                  {getStatusIcon(outcome.status)} {outcome.status}
                </span>
                <span className="outcome-category">{outcome.category}</span>
              </div>
              <h3>{outcome.title}</h3>
              <div className="outcome-dates">
                <span>{formatDate(outcome.startDate)} – {formatDate(outcome.endDate)}</span>
              </div>
              {outcome.target && (
                <div className="outcome-target">
                  <strong>Target:</strong> <span>{outcome.target}</span>
                </div>
              )}
              {outcome.actualResult && (
                <div className="outcome-actual">
                  <strong>Actual:</strong> <span>{outcome.actualResult}</span>
                </div>
              )}
              {outcome.notes && (
                <div className="outcome-notes">
                  <p>{outcome.notes}</p>
                </div>
              )}
              {outcome.carriedForwardFrom && (
                <div className="outcome-carried-forward">
                  <small>Carried forward from previous week</small>
                </div>
              )}
              <div className="outcome-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openEditForm(outcome)}
                  disabled={working === `update-${outcome.id}`}
                >
                  <Edit size={14} /> Edit
                </button>
                {outcome.status !== OUTCOME_STATUS.COMPLETED && outcome.status !== OUTCOME_STATUS.MISSED && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleCarryForward(outcome)}
                    disabled={working === `carry-forward-${outcome.id}`}
                  >
                    <Copy size={14} /> Carry Forward
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary danger"
                  onClick={() => handleDelete(outcome.id)}
                  disabled={working === `delete-${outcome.id}`}
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
