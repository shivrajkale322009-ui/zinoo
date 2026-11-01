import React, { useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { MessageCircle, Pencil, Phone, Send, X } from 'lucide-react';
import { functions } from '../../firebaseConfig';
import { createActivityRecord } from '../../utils/crmLeadModel';
import { updateNoteWithDate } from '../../utils/noteDateShortcut';
import NoteText from './NoteText';

export default function LeadNotesSection({
  lead,
  currentUser,
  onUpdateLead,
  embedded = false,
  onClose
}) {
  const [text, setText] = useState('');
  const [editingNoteIndex, setEditingNoteIndex] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deliveryNotice, setDeliveryNotice] = useState('');
  const [sendToCustomer, setSendToCustomer] = useState(false);
  const [sendingNoteId, setSendingNoteId] = useState('');
  const inFlight = useRef(false);
  const noteInput = useRef(null);

  const notes = Array.isArray(lead?.notes) ? lead.notes : [];

  const editNote = (note, index) => {
    setEditingNoteIndex(index);
    setText(note.text || '');
    setSendToCustomer(false);
    setError('');
    requestAnimationFrame(() => noteInput.current?.focus({ preventScroll: true }));
  };

  const cancelEdit = () => {
    setEditingNoteIndex(null);
    setText('');
    setSendToCustomer(false);
    setError('');
    noteInput.current?.focus();
  };

  const sendNoteToCustomer = async (note) => {
    setSendingNoteId(note.id);
    setDeliveryNotice('Sending note to customer…');
    try {
      await httpsCallable(functions, 'sendCRMLeadNote')({ leadId: lead.id, noteId: note.id });
      setDeliveryNotice('Note sent to customer on WhatsApp.');
    } catch (sendError) {
      setDeliveryNotice(`Note saved, but WhatsApp could not send it: ${sendError?.message || 'Please retry.'}`);
    } finally {
      setSendingNoteId('');
    }
  };

  const save = async (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const editorName = currentUser?.displayName || currentUser?.name || 'Admin';
      const isEditing = editingNoteIndex !== null;
      const targetExisting = isEditing ? notes[editingNoteIndex] : null;

      const note = isEditing
        ? {
            ...targetExisting,
            text: value,
            updatedAt: new Date().toISOString(),
            updatedByName: editorName
          }
        : {
            id: `note_${crypto.randomUUID()}`,
            text: value,
            createdAt: new Date().toISOString(),
            createdByName: editorName,
            ...(sendToCustomer ? { sendToCustomer: true } : {})
          };

      const activity = createActivityRecord({
        type: isEditing ? 'note_edited' : 'note_added',
        title: isEditing ? 'Internal Note Edited' : 'Internal Note Added',
        description: value.slice(0, 100) + (value.length > 100 ? '...' : ''),
        user: currentUser
      });

      const nextNotes = isEditing
        ? notes.map((item, index) => (index === editingNoteIndex ? note : item))
        : [note, ...notes];

      const result = await onUpdateLead(lead.id, {
        notes: nextNotes,
        activities: [activity, ...(lead.activities || [])]
      });

      if (result === false) throw new Error('Save failed');
      setDeliveryNotice('');
      if (sendToCustomer && !isEditing) await sendNoteToCustomer(note);
      setText('');
      setEditingNoteIndex(null);
      setSendToCustomer(false);
      if (!embedded && onClose) onClose();
    } catch {
      setError('Could not save your note. Please try again.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <div className={embedded ? 'crm-notes-embedded-wrap' : 'crm-notes-modal-wrap'}>
      {/* Note Form */}
      <form onSubmit={save} className="crm-quick-note-form" style={{ marginBottom: 16 }}>
        <textarea
          ref={noteInput}
          autoFocus={!embedded}
          aria-label={`${editingNoteIndex !== null ? 'Edit' : 'New'} note for ${lead?.name || lead?.phone || 'unnamed lead'}`}
          placeholder={
            editingNoteIndex !== null
              ? 'Edit this note…'
              : 'Write an internal note regarding buyer sentiment, payment plan discussion, or site visit feedback…'
          }
          value={text}
          disabled={saving}
          onChange={(event) => updateNoteWithDate(event, setText)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              if (!event.repeat && !inFlight.current && text.trim()) event.currentTarget.form.requestSubmit();
            }
          }}
          rows={embedded ? 3 : 4}
          style={{
            width: '100%',
            padding: 10,
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            fontSize: 13
          }}
        />

        {editingNoteIndex === null && (
          <label className="crm-note-send-customer" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#475569', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={sendToCustomer}
              disabled={saving}
              onChange={(event) => setSendToCustomer(event.target.checked)}
            />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <MessageCircle size={15} color="#059669" /> Send this note to the customer on WhatsApp
            </span>
          </label>
        )}

        <small style={{ color: '#64748b', fontSize: 11 }}>
          /, . or @ inserts today’s date · Enter to save · Shift+Enter for a new line
        </small>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          {editingNoteIndex !== null && (
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              disabled={saving}
              onClick={cancelEdit}
            >
              Cancel edit
            </button>
          )}
          {!embedded && (
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              disabled={saving}
              onClick={onClose}
            >
              Close
            </button>
          )}
          <button
            type="submit"
            className="crm-btn crm-btn-primary"
            disabled={saving || !text.trim()}
          >
            {saving ? (
              sendToCustomer ? 'Saving & sending…' : 'Saving…'
            ) : editingNoteIndex !== null ? (
              'Update note'
            ) : (
              <>
                <Send size={14} style={{ marginRight: 4 }} /> Add Note
              </>
            )}
          </button>
        </div>

        {error && <small role="alert" style={{ color: '#dc2626', fontWeight: 600 }}>{error}</small>}
        {deliveryNotice && <small className="crm-note-delivery-notice" role="status" style={{ color: '#059669', fontWeight: 600 }}>{deliveryNotice}</small>}
      </form>

      {/* Note History List */}
      {notes.length === 0 ? (
        <p style={{ fontSize: 12, color: '#64748b', textAlign: 'center', margin: '20px 0' }}>
          No internal notes recorded yet.
        </p>
      ) : (
        <div className="crm-notes-list" aria-label="Existing notes">
          {notes.map((note, index) => {
            const isCallNote = note.source === 'dialer' || Boolean(note.callActivityId);
            return (
              <div key={note.id || `note-${index}`} className="crm-note-bubble">
                <div className="crm-note-meta">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ color: '#0f172a' }}>{note.createdByName || 'Admin'}</strong>
                    <span>
                      {note.createdAt
                        ? new Date(note.createdAt).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                        : 'Recently'}
                    </span>
                    {note.updatedAt && (
                      <span style={{ color: '#94a3b8' }}>
                        · Edited {new Date(note.updatedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                    {note.sendToCustomer && (
                      <span style={{ color: '#059669', fontWeight: 600 }}>
                        · WhatsApp {note.customerMessageStatus || 'ready'}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="crm-note-edit-button"
                    aria-label={`Edit note from ${note.createdAt || 'recently'}`}
                    disabled={saving || Boolean(sendingNoteId)}
                    onClick={() => editNote(note, index)}
                  >
                    <Pencil size={12} /> Edit
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '2px 0' }}>
                  {note.stage && <span className="crm-note-stage-tag">{note.stage}</span>}
                  {isCallNote && (
                    <span
                      className="crm-note-stage-tag"
                      style={{
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        borderColor: '#bfdbfe',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4
                      }}
                    >
                      <Phone size={11} /> Call note{note.callOutcome ? ` · ${note.callOutcome}` : ''}
                    </span>
                  )}
                </div>

                <div className="crm-note-text">
                  <NoteText>{note.text}</NoteText>
                </div>

                {note.sendToCustomer && note.customerMessageStatus === 'failed' && (
                  <button
                    type="button"
                    className="crm-note-edit-button"
                    style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    disabled={Boolean(sendingNoteId)}
                    onClick={() => sendNoteToCustomer(note)}
                  >
                    {sendingNoteId === note.id ? 'Sending…' : 'Retry WhatsApp send'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

