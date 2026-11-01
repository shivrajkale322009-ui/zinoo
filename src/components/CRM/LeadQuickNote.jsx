import React, { useEffect, useId, useRef, useState } from 'react';
import { Phone, X } from 'lucide-react';
import NoteText from './NoteText';
import LeadNotesSection from './LeadNotesSection';

export default function LeadQuickNote({ lead, currentUser, onUpdateLead }) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef(null);
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (editing) {
      if (!dialog.current.open) dialog.current.showModal();
    }
    if (!editing && dialog.current?.open) dialog.current.close();
  }, [editing]);

  const close = () => {
    setEditing(false);
    trigger.current?.focus();
  };

  const notes = Array.isArray(lead?.notes) ? lead.notes : [];

  return (
    <div className="crm-quick-note">
      <button
        ref={trigger}
        type="button"
        className="crm-notes-area"
        aria-label={`Open notes for ${lead?.name || lead?.phone || 'unnamed lead'}`}
        aria-haspopup="dialog"
        disabled={!onUpdateLead}
        onClick={() => setEditing(true)}
      >
        {notes.length ? (
          notes.map((note, index) => {
            const isCallNote = note.source === 'dialer' || Boolean(note.callActivityId);
            return (
              <span className="crm-inline-note-entry" key={note.id || `${note.createdAt || 'note'}-${index}`}>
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
                    <Phone size={10} /> Call note{note.callOutcome ? ` · ${note.callOutcome}` : ''}
                  </span>
                )}
                <span className="crm-quick-note-preview">
                  <NoteText>{note.text}</NoteText>
                </span>
              </span>
            );
          })
        ) : (
          <span className="crm-quick-note-preview crm-notes-placeholder">Click to write a note…</span>
        )}
      </button>

      <dialog
        ref={dialog}
        className="crm-note-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <header className="crm-note-dialog-header">
          <div>
            <h3 id={titleId}>Internal notes</h3>
            <p>
              {lead?.name && !/^unnamed(?:\s+lead)?$/i.test(lead.name.trim())
                ? lead.name
                : lead?.phone || 'Sir/Madam'}
            </p>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            aria-label="Close note editor"
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>

        {editing && (
          <LeadNotesSection
            lead={lead}
            currentUser={currentUser}
            onUpdateLead={onUpdateLead}
            embedded={false}
            onClose={close}
          />
        )}
      </dialog>
    </div>
  );
}
