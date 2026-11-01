import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { deleteObject, getBlob, ref, uploadBytes } from 'firebase/storage';
import { Download, FileText, Folder, FolderPlus, Trash2, Upload } from 'lucide-react';
import { auth, db, storage } from '../firebaseConfig';

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const displayTime = (value) => value?.toDate?.()?.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) || 'Just now';
const safeFileName = (value) => String(value || 'document').replace(/[\\/:*?"<>|#%{}^`]/g, '_').slice(0, 140);
const readableSize = (bytes = 0) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export default function AdminDocumentsManager({ user, onSuccess, onError }) {
  const [folders, setFolders] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [folderName, setFolderName] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const fileInput = useRef(null);
  const uid = user?.uid || auth.currentUser?.uid;

  useEffect(() => {
    const stopFolders = onSnapshot(query(collection(db, 'adminDocumentFolders'), orderBy('createdAt', 'desc')),
      (snapshot) => setFolders(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
      () => onError('Unable to load document folders.'));
    const stopDocuments = onSnapshot(query(collection(db, 'adminDocuments'), orderBy('createdAt', 'desc')),
      (snapshot) => setDocuments(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
      () => onError('Unable to load saved documents.'));
    return () => { stopFolders(); stopDocuments(); };
  }, [onError]);

  const visibleDocuments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return documents.filter((item) => (!selectedFolderId || item.folderId === selectedFolderId)
      && (!term || `${item.name || ''} ${item.originalFileName || ''}`.toLowerCase().includes(term)));
  }, [documents, search, selectedFolderId]);

  const createFolder = async (event) => {
    event.preventDefault();
    const name = folderName.trim();
    if (!name || !uid || busy) return;
    setBusy(true);
    try {
      const created = await addDoc(collection(db, 'adminDocumentFolders'), { name: name.slice(0, 80), createdAt: serverTimestamp(), createdBy: uid });
      setSelectedFolderId(created.id);
      setFolderName('');
      setShowFolderForm(false);
      onSuccess('Folder created.');
    } catch (error) { onError(error?.message || 'Unable to create folder.'); }
    finally { setBusy(false); }
  };

  const saveDocument = async (event) => {
    event.preventDefault();
    if (!file || !uid || busy) return;
    if (file.size > MAX_FILE_SIZE) return onError('Choose a document smaller than 50 MB.');
    const path = `admin-documents/${uid}/${selectedFolderId || 'unfiled'}/${Date.now()}-${safeFileName(file.name)}`;
    setBusy(true);
    let uploadedRef;
    try {
      uploadedRef = ref(storage, path);
      const uploaded = await uploadBytes(uploadedRef, file, { contentType: file.type || 'application/octet-stream', customMetadata: { ownerId: uid } });
      await addDoc(collection(db, 'adminDocuments'), {
        name: (fileName.trim() || file.name).slice(0, 160), originalFileName: file.name.slice(0, 255),
        folderId: selectedFolderId || null, storagePath: uploaded.ref.fullPath,
        contentType: file.type || 'application/octet-stream', size: file.size,
        createdAt: serverTimestamp(), createdBy: uid
      });
      setFile(null);
      setFileName('');
      if (fileInput.current) fileInput.current.value = '';
      onSuccess('Document saved.');
    } catch (error) {
      if (uploadedRef) await deleteObject(uploadedRef).catch(() => undefined);
      onError(error?.message || 'Unable to save this document.');
    } finally { setBusy(false); }
  };

  const downloadDocument = async (item) => {
    setBusy(true);
    try {
      const blob = await getBlob(ref(storage, item.storagePath));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = item.originalFileName || item.name || 'document';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) { onError(error?.message || 'Unable to download this document.'); }
    finally { setBusy(false); }
  };

  const removeDocument = async (item) => {
    if (!window.confirm(`Delete “${item.name || item.originalFileName}”? This permanently removes the saved document.`)) return;
    setBusy(true);
    try {
      if (item.storagePath) await deleteObject(ref(storage, item.storagePath));
      await deleteDoc(doc(db, 'adminDocuments', item.id));
      onSuccess('Document deleted.');
    } catch (error) { onError(error?.message || 'Unable to delete this document.'); }
    finally { setBusy(false); }
  };

  const removeFolder = async (folder) => {
    if (documents.some((item) => item.folderId === folder.id)) return onError('Move or delete the folder’s documents before deleting this folder.');
    if (!window.confirm(`Delete the empty folder “${folder.name}”?`)) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'adminDocumentFolders', folder.id));
      if (selectedFolderId === folder.id) setSelectedFolderId('');
      onSuccess('Folder deleted.');
    } catch (error) { onError(error?.message || 'Unable to delete this folder.'); }
    finally { setBusy(false); }
  };

  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId);

  return <section className="admin-panel-section admin-documents-manager">
    <div className="admin-panel-section-head"><div><span className="admin-panel-kicker">Admin files</span><h3>Documents and folders</h3><p>Upload and organize documents for your admin team. Files are private to admins.</p></div><button type="button" className="btn-secondary" onClick={() => setShowFolderForm((open) => !open)}><FolderPlus size={16} /> New folder</button></div>
    {showFolderForm && <form className="admin-document-folder-form" onSubmit={createFolder}><label>Folder name<input autoFocus maxLength={80} value={folderName} onChange={(event) => setFolderName(event.target.value)} placeholder="e.g. Agreements" /></label><button className="btn-primary" type="submit" disabled={busy || !folderName.trim()}>{busy ? 'Creating…' : 'Create folder'}</button></form>}
    <div className="admin-document-toolbar"><label>Folder<select value={selectedFolderId} onChange={(event) => setSelectedFolderId(event.target.value)}><option value="">All documents</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label><label>Search documents<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name" /></label></div>
    {folders.length > 0 && <div className="admin-document-folder-list" aria-label="Folders">{folders.map((folder) => <div key={folder.id} className={selectedFolderId === folder.id ? 'active' : ''}><button type="button" onClick={() => setSelectedFolderId(selectedFolderId === folder.id ? '' : folder.id)}><Folder size={16} /><span>{folder.name}</span><small>{documents.filter((item) => item.folderId === folder.id).length}</small></button><button type="button" aria-label={`Delete empty folder ${folder.name}`} disabled={busy || documents.some((item) => item.folderId === folder.id)} title={documents.some((item) => item.folderId === folder.id) ? 'Delete or move its documents first' : 'Delete folder'} onClick={() => removeFolder(folder)}><Trash2 size={14} /></button></div>)}</div>}
    <form className="admin-document-upload" onSubmit={saveDocument}><div><strong>Save a document{selectedFolder ? ` in ${selectedFolder.name}` : ''}</strong><small>PDF, Word, spreadsheets, images, and other files up to 50 MB.</small></div><input ref={fileInput} type="file" onChange={(event) => { const next = event.target.files?.[0] || null; setFile(next); setFileName(next?.name || ''); }} /><label>Display name<input maxLength={160} value={fileName} onChange={(event) => setFileName(event.target.value)} placeholder="Optional document name" /></label><button type="submit" className="btn-primary" disabled={busy || !file}><Upload size={16} /> {busy ? 'Saving…' : 'Save document'}</button></form>
    <div className="admin-document-list">{visibleDocuments.length ? visibleDocuments.map((item) => <article key={item.id}><span className="admin-document-icon"><FileText size={19} /></span><div><strong>{item.name || item.originalFileName}</strong><small>{folders.find((folder) => folder.id === item.folderId)?.name || 'Unfiled'} · {readableSize(item.size)} · {displayTime(item.createdAt)}</small></div><button type="button" className="btn-secondary admin-document-download" disabled={busy} onClick={() => downloadDocument(item)} aria-label={`Download ${item.name || item.originalFileName}`}><Download size={16} /> Download</button><button type="button" className="admin-document-delete" disabled={busy} onClick={() => removeDocument(item)} aria-label={`Delete ${item.name || item.originalFileName}`}><Trash2 size={16} /></button></article>) : <div className="admin-empty-state-card"><Folder size={28} /><h4>No documents here yet</h4><p>Choose a file above to save the first document{selectedFolder ? ` in ${selectedFolder.name}` : ''}.</p></div>}</div>
  </section>;
}
