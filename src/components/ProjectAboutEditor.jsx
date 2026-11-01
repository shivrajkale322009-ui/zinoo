import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Edit, LoaderCircle } from 'lucide-react';

export default function ProjectAboutEditor({ description = '', onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(description);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dialogRef = useRef(null);
  const titleId = useId();
  const helpId = useId();

  useEffect(() => {
    if (!open || !dialogRef.current || dialogRef.current.open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current.showModal();
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  const beginEdit = () => {
    setDraft(description);
    setError('');
    setSaved(false);
    setOpen(true);
  };

  const close = () => {
    if (saving) return;
    setOpen(false);
    setError('');
    setSaved(false);
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || draft.length > 2000) return;
    setSaving(true);
    setError('');
    try {
      await onSave(draft, description);
      setSaved(true);
    } catch (saveError) {
      setError(saveError?.message || 'Could not save the About text. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return <>
    <button type="button" className="project-about-edit-trigger" onClick={beginEdit}><Edit size={15} aria-hidden="true" /> Edit About</button>
    {open && createPortal(<dialog ref={dialogRef} className="project-about-edit-dialog" aria-labelledby={titleId} aria-describedby={helpId} onCancel={(event) => { event.preventDefault(); close(); }} onClose={() => setOpen(false)}>
      <form onSubmit={save}>
        <span className="admin-panel-kicker">Project information</span>
        <h2 id={titleId}>Edit About</h2>
        <p id={helpId}>Update only the About text. Your changes will be saved to this project.</p>
        <label htmlFor={`${titleId}-text`}>About the project</label>
        <textarea id={`${titleId}-text`} autoFocus disabled={saving} maxLength={2000} rows={10} value={draft} onChange={(event) => { setDraft(event.target.value); setError(''); setSaved(false); }} />
        <small className="project-about-edit-count">{draft.length}/2000 characters</small>
        {error && <p className="project-about-edit-error" role="alert">{error}</p>}
        {saved && <p className="project-about-edit-success" role="status">About details saved.</p>}
        <footer>
          {saved
            ? <button type="button" className="btn-primary" onClick={close}>Done</button>
            : <><button type="button" className="btn-secondary" disabled={saving} onClick={close}>Cancel</button><button type="submit" className="btn-primary" disabled={saving || draft.length > 2000 || draft === description}>{saving ? <><LoaderCircle size={16} className="button-spinner" /> Saving…</> : 'Save Changes'}</button></>}
        </footer>
      </form>
    </dialog>, document.body)}
  </>;
}
