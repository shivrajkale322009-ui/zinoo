import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, AudioLines, Bot, Building, History, Mic, Paperclip, Plus, Send, Sparkles, Trash2, Users } from 'lucide-react';
import { clearAssistantHistory, getAssistantHistory, streamProjectAssistant } from '../services/aiService';

const STARTERS = [
  { icon: '🏘️', title: 'Review a property listing', description: 'Find missing details, risks, and the next steps.', prompt: "What's missing from this listing? Summarize key gaps, risks, and next steps." },
  { icon: '📋', title: 'Summarize pending approvals', description: 'Get a clear overview of listings and seller requests.', prompt: 'Summarize the current pending property and seller approvals. Call out anything that needs urgent review.' },
  { icon: '🛡️', title: 'Check documents and compliance', description: 'Spot missing paperwork and follow-up items.', prompt: 'Which documents are missing or need follow-up across the listings?' },
  { icon: '✨', title: 'Write a property caption', description: 'Draft clear, trustworthy marketing copy.', prompt: 'Write a clear, compliant marketing caption for the selected property.' }
];

export default function AdminAIAssistant({ projects, leads = [], contextProjectId, contextLeadId, onContextChange, onLeadContextChange }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [listening, setListening] = useState(false);
  const messagesRef = useRef(null);
  const inputRef = useRef(null);
  const propertySelectRef = useRef(null);
  const recognitionRef = useRef(null);
  const project = projects.find((item) => item.id === contextProjectId) || null;
  const lead = useMemo(() => leads.find((item) => item.id === contextLeadId) || null, [leads, contextLeadId]);
  const orderedLeads = useMemo(() => [...leads].sort((left, right) => String(left.name || left.phone || '').localeCompare(String(right.name || right.phone || ''))), [leads]);
  const visibleStarters = lead
    ? [{
      icon: '📋',
      title: 'Read this lead fully',
      description: 'Read its status, reason, location, and every saved note.',
      prompt: 'Read the attached CRM lead context fully. Summarize the status, loss reason, saved locations, and every saved note in chronological order where dates are available. Include undated notes too and label their date as not recorded. Preserve each note’s original wording, cite the supplied fields, and keep recommendations separate from saved facts.'
    }]
    : STARTERS;

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setError('');
    setHistoryLoading(true);
    getAssistantHistory(contextProjectId, contextLeadId)
      .then((savedMessages) => { if (!cancelled) setMessages(savedMessages); })
      .catch((historyError) => { if (!cancelled) setError(historyError?.message || 'Could not load assistant history.'); })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [contextProjectId, contextLeadId]);

  useEffect(() => {
    const messageList = messagesRef.current;
    if (messageList) messageList.scrollTo({ top: messageList.scrollHeight, behavior: 'auto' });
  }, [messages]);

  useEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 100)}px`;
  }, [input]);

  const ask = async (text) => {
    const question = text.trim();
    if (!question || streaming) return;
    const requestQuestion = `${question}\n\nInclude concise citations to the exact source record, collection, and fields for factual claims drawn from Zinoo data. Clearly distinguish sourced facts from general knowledge.`;
    const history = messages.map(({ role, content }) => ({ role, content }));
    setInput('');
    setError('');
    setStreaming(true);
    setMessages((current) => [...current, { role: 'user', content: question }, { role: 'assistant', content: '' }]);
    try {
      const result = await streamProjectAssistant({
        projectId: project?.id || null,
        leadId: contextLeadId || null,
        conversation: history,
        question: requestQuestion,
        onChunk: (delta) => setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: message.content + delta } : message))
      });
      setMessages((current) => current.map((message, index) => index === current.length - 1 && !message.content ? { ...message, content: result.answer } : message));
      if (voiceReplies && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(result.answer));
      }
    } catch (requestError) {
      setMessages((current) => current.filter((_, index) => index !== current.length - 1));
      setError(requestError?.message || 'The AI Assistant is temporarily unavailable.');
    } finally {
      setStreaming(false);
    }
  };

  const openPropertyPicker = () => {
    const selector = propertySelectRef.current;
    if (!selector) return;
    selector.focus();
    if (typeof selector.showPicker === 'function') {
      selector.showPicker();
      return;
    }
    selector.click();
  };

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      setError('Voice input is not supported by this browser.');
      return;
    }
    const recognition = new SpeechRecognitionApi();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput((current) => `${current}${current ? ' ' : ''}${transcript}`);
    };
    recognition.onerror = () => setError('Could not capture voice input. Please try again.');
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    recognition.start();
  };

  const clearHistory = async () => {
    try {
      await clearAssistantHistory(contextProjectId, contextLeadId);
      setMessages([]);
      setError('');
    } catch (clearError) {
      setError(clearError?.message || 'Could not clear assistant history.');
    }
  };

  const reloadHistory = async () => {
    setHistoryLoading(true);
    try {
      setMessages(await getAssistantHistory(contextProjectId, contextLeadId));
      setError('');
    } catch (historyError) {
      setError(historyError?.message || 'Could not load assistant history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <section className="admin-ai-workspace">
      <header className="admin-ai-toolbar">
        <div className="admin-ai-brand"><span><Sparkles size={20} /></span><div><h2>Zinoo AI Assistant</h2><p>Admin tools for property insights and reviews</p></div></div>
        <div className="admin-ai-context-controls">
          <label><Building size={15} /><select ref={propertySelectRef} aria-label="Property context" value={contextProjectId || ''} onChange={(event) => onContextChange(event.target.value || null)}><option value="">All admin data</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name || 'Untitled Property'}</option>)}</select></label>
          <label><Users size={15} /><select aria-label="CRM lead context" value={contextLeadId || ''} onChange={(event) => onLeadContextChange?.(event.target.value || null)}><option value="">Attach a CRM lead</option>{orderedLeads.map((item) => <option key={item.id} value={item.id}>{item.name || item.phone || 'Unnamed lead'} · {item.stage || 'New'}{item.phone ? ` · ${item.phone}` : ''}</option>)}</select></label>
          <button type="button" className="admin-ai-toolbar-icon" onClick={reloadHistory} disabled={historyLoading || streaming} aria-label="Reload conversation" title="Reload conversation"><History size={18} /></button>
          {messages.length > 0 && <button type="button" className="admin-ai-toolbar-icon" onClick={clearHistory} disabled={streaming || historyLoading} aria-label="Clear conversation" title="Clear conversation"><Trash2 size={17} /></button>}
      {(project || lead) && <button type="button" className="btn-secondary" onClick={() => { onContextChange(null); onLeadContextChange?.(null); }}><Trash2 size={15} /> Clear context</button>}
        </div>
      </header>

      {lead ? <div className="admin-ai-context-badge"><Paperclip size={14} /> Lead context attached: <strong>{lead.name || 'Selected lead'}</strong>{lead.stage ? ` · ${lead.stage}` : ''}. AI gets status, loss reason, locations, and all saved note text. Lead name/contact fields are excluded; notes may contain personal information.</div> : project ? <div className="admin-ai-context-badge"><Paperclip size={14} /> Currently analyzing: <strong>{project.name || 'Untitled Property'}</strong></div> : <div className="admin-ai-context-empty">Select a property or attach a CRM lead to include its saved details.</div>}

      <div className="admin-ai-chat">
        <div ref={messagesRef} className="admin-ai-messages" aria-live="polite">
          {!messages.length && !historyLoading && (
            <div className="admin-ai-welcome"><span><Bot size={30} /></span><h3>Hi, I&apos;m Zinoo AI. {project ? `What should we review for ${project.name || 'this property'}?` : lead ? `What should we review for ${lead.name || 'this lead'}?` : 'What would you like to review today?'}</h3><p>{lead ? 'I can read the lead’s saved status, loss reason, locations, and all saved notes.' : project ? 'I can review its saved details and point out gaps, risks, and useful next steps.' : 'Get data-backed help with properties, CRM leads, documents, and admin reviews.'}</p><div className="admin-ai-starters">{visibleStarters.map((starter) => <button type="button" key={starter.title} onClick={() => ask(starter.prompt)}><span aria-hidden="true">{starter.icon}</span><span><strong>{starter.title}</strong><small>{starter.description}</small></span><ArrowUpRight size={17} aria-hidden="true" /></button>)}</div></div>
          )}
          {historyLoading && <div className="admin-ai-history-loading">Loading conversation…</div>}
          {messages.map((message, index) => <article key={`${message.role}-${index}`} className={`admin-ai-message ${message.role}`}><div>{message.content || <i className="admin-ai-thinking">Thinking…</i>}</div></article>)}
          {error && <div className="app-error" role="alert">{error}</div>}
        </div>
        <form className="admin-ai-composer" onSubmit={(event) => { event.preventDefault(); ask(input); }}>
          <button type="button" className="admin-ai-composer-plus" aria-label="Attach a property" title="Attach a property" onClick={openPropertyPicker}><Plus size={22} /></button>
          <textarea ref={inputRef} aria-label="Message Zinoo AI" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(input); } }} disabled={streaming} placeholder="Ask anything" rows="1" />
          <button type="button" className={`admin-ai-composer-mic${listening ? ' active' : ''}`} aria-label={listening ? 'Stop voice input' : 'Start voice input'} title={listening ? 'Stop voice input' : 'Start voice input'} onClick={toggleListening}><Mic size={19} /></button>
          <button type="button" className={`admin-ai-composer-voice${voiceReplies ? ' active' : ''}`} aria-label={voiceReplies ? 'Turn voice replies off' : 'Turn voice replies on'} title={voiceReplies ? 'Voice replies on' : 'Turn voice replies on'} onClick={() => setVoiceReplies((value) => !value)} disabled={streaming}><AudioLines size={19} /></button>
          <button type="submit" className="admin-ai-composer-send" aria-label="Send message" title="Send message" disabled={streaming || !input.trim()}><Send size={19} /></button>
        </form>
      </div>
    </section>
  );
}
