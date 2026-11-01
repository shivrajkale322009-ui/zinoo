import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { streamBuyerAssistant } from '../../../services/aiService';
import { auth } from '../../../firebaseConfig';
import { getProjectPublicPath } from '../../../utils/projectPublicUrl';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Database,
  ExternalLink,
  Info,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  FileText,
  Flag,
  History,
  Headphones,
  Home,
  Languages,
  MessageCircle,
  Plus,
  Phone,
  Share2,
  Send,
  ShieldCheck,
  UserRound,
  Wrench
} from 'lucide-react';

const SUPPORT_PHONE = '+918468845210';
const SUPPORT_PHONE_DISPLAY = SUPPORT_PHONE.replace(/^\+?91(?=\d{10}$)/, '');
const WHATSAPP_PHONE = String(import.meta.env.VITE_FLINOK_WHATSAPP_PHONE || SUPPORT_PHONE).replace(/[^\d]/g, '');

const CHAT_COPY = {
  en: {
    title: 'Zinoo AI Consultant', language: 'Switch language',
    sources: {
      selected_project: 'Based on this property', zinoo_listings: 'Based on current Zinoo listings',
      general_guidance: 'General guidance', mixed: 'Listings + general guidance',
      listing_data_unavailable: 'Current listing data unavailable', unavailable: 'Some requested listing details are not available yet.',
      viewListing: 'View listing'
    },
    suggestions: [
      ['📍', 'Find My Property', 'Help me find the right property for my budget and location.'],
      ['💰', 'Understand My Budget', 'Help me understand my property budget and affordability.'],
      ['🏦', 'Explore Loan Options', 'Explain my property financing and loan options.'],
      ['🛡️', 'Buy Property Safely', 'Explain the documents and checks needed before buying property.']
    ],
    placeholder: 'Type your question', send: 'Send', thinking: 'Thinking…', history: 'Chat history',
    recent: 'Recent chats', newChat: 'New chat', noHistory: 'No previous chats yet.',
    copy: 'Copy', share: 'Share', copied: 'Copied!', copyFailed: 'Could not copy. Please select and copy the response.',
    shareMenu: 'Share response', copyText: 'Copy text', retry: 'Try again',
    budgetOptions: ['Under ₹15 lakh', '₹15–30 lakh', '₹30–50 lakh', 'Above ₹50 lakh'],
    chooseBestPlot: 'Choose best plot',
    preferenceGroupLabels: { purpose: 'Buying purpose', type: 'Property type', zone: 'Land zone', area: 'Available area', budget: 'Budget' },
    preferenceOptions: {
      purpose: ['Build a home', 'Investment', 'Agriculture', 'Business / commercial', 'Other purpose'],
      type: ['Residential plot', 'Agricultural land', 'Commercial plot', 'Other type'],
      zone: ['NA', 'Non-NA', 'Not sure'],
      otherArea: 'Other area'
    },
    unauthenticated: 'Please sign in to use Zinoo AI chat.', limited: 'You have reached the chat limit. Please try again in a few minutes.',
    setup: 'Zinoo AI is still being set up. Please try again later.', failed: 'Zinoo AI could not complete that request. Please try again.',
    unavailable: 'Zinoo AI is temporarily unavailable. Please try again.', greeting: 'Hi! I’m Zinoo AI. What can I help you with today?'
  },
  mr: {
    title: 'Zinoo AI Consultant', language: 'भाषा बदला',
    sources: {
      selected_project: 'या प्रकल्पाच्या माहितीवर आधारित', zinoo_listings: 'Zinoo च्या सध्याच्या लिस्टिंगवर आधारित',
      general_guidance: 'सामान्य मार्गदर्शन', mixed: 'लिस्टिंग + सामान्य मार्गदर्शन',
      listing_data_unavailable: 'सध्याची लिस्टिंग माहिती उपलब्ध नाही', unavailable: 'विचारलेली काही लिस्टिंग माहिती सध्या उपलब्ध नाही.',
      viewListing: 'लिस्टिंग पहा'
    },
    suggestions: [
      ['📍', 'माझ्यासाठी योग्य मालमत्ता शोधा', 'माझ्या बजेट आणि ठिकाणानुसार योग्य मालमत्ता शोधण्यात मदत करा.'],
      ['💰', 'माझे बजेट समजून घ्या', 'माझे प्रॉपर्टी बजेट आणि परवडण्याची क्षमता समजावून सांगा.'],
      ['🏦', 'कर्जाचे पर्याय जाणून घ्या', 'प्रॉपर्टी वित्तपुरवठा आणि कर्जाचे पर्याय समजावून सांगा.'],
      ['🛡️', 'सुरक्षितपणे मालमत्ता खरेदी करा', 'मालमत्ता खरेदीपूर्वी आवश्यक कागदपत्रे आणि तपासण्या समजावून सांगा.']
    ],
    placeholder: 'तुमचा प्रश्न विचारा', send: 'पाठवा', thinking: 'विचार करत आहे…', history: 'चॅट इतिहास',
    recent: 'अलीकडील चॅट', newChat: 'नवीन चॅट', noHistory: 'अजून जुने चॅट नाहीत.',
    copy: 'कॉपी', share: 'शेअर', copied: 'कॉपी केले!', copyFailed: 'कॉपी करता आली नाही. कृपया उत्तर निवडून कॉपी करा.',
    shareMenu: 'उत्तर शेअर करा', copyText: 'मजकूर कॉपी करा', retry: 'पुन्हा प्रयत्न करा',
    budgetOptions: ['₹१५ लाखांपेक्षा कमी', '₹१५–३० लाख', '₹३०–५० लाख', '₹५० लाखांपेक्षा जास्त'],
    chooseBestPlot: 'योग्य प्लॉट निवडा',
    preferenceGroupLabels: { purpose: 'खरेदीचा उद्देश', type: 'मालमत्तेचा प्रकार', zone: 'जमिनीचा झोन', area: 'उपलब्ध ठिकाणे', budget: 'बजेट' },
    preferenceOptions: {
      purpose: ['घर बांधणे', 'गुंतवणूक', 'शेती', 'व्यवसाय / व्यावसायिक', 'इतर उद्देश'],
      type: ['निवासी प्लॉट', 'शेतीची जमीन', 'व्यावसायिक प्लॉट', 'इतर प्रकार'],
      zone: ['NA', 'Non-NA', 'माहित नाही'],
      otherArea: 'इतर ठिकाण'
    },
    unauthenticated: 'Zinoo AI चॅट वापरण्यासाठी कृपया साइन इन करा.', limited: 'चॅटची मर्यादा पूर्ण झाली आहे. काही मिनिटांनी पुन्हा प्रयत्न करा.',
    setup: 'Zinoo AI सुरू होत आहे. कृपया नंतर पुन्हा प्रयत्न करा.', failed: 'Zinoo AI हे उत्तर देऊ शकले नाही. कृपया पुन्हा प्रयत्न करा.',
    unavailable: 'Zinoo AI सध्या उपलब्ध नाही. कृपया पुन्हा प्रयत्न करा.', greeting: 'नमस्कार! मी Zinoo AI आहे. आज मी तुमची कशी मदत करू?'
  }
};

const createChatMessageId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function copyResponseText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch { /* Try the compatible document copy fallback below. */ }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Clipboard copy failed');
}

function formatAssistantInline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part.replace(/(^|\s)\*([^*]+)\*(?=\s|$)/g, '$1$2');
  });
}

function AssistantMessage({ content }) {
  const lines = String(content || '').replace(/\\n/g, '\n').split('\n');
  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = null;

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ').trim() });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: listType, items: list });
    list = [];
    listType = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const parts = line.split(/(?=\s(?:\d+\.|[-*])\s)/).map(part => part.trim()).filter(Boolean);
    for (const part of parts) {
      const match = part.match(/^(?:(\d+)\.|[-*])\s+(.+)$/);
      if (match) {
        flushParagraph();
        const type = match[1] ? 'ordered' : 'unordered';
        if (listType && listType !== type) flushList();
        listType = type;
        list.push(match[2]);
      } else {
        flushList();
        paragraph.push(part);
      }
    }
  }
  flushParagraph();
  flushList();

  return <div className="buyer-support-message-content">
    {blocks.map((block, index) => {
      if (block.type === 'ordered' || block.type === 'unordered') {
        const ListTag = block.type === 'ordered' ? 'ol' : 'ul';
        return <ListTag key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{formatAssistantInline(item)}</li>)}</ListTag>;
      }
      return <p key={index}>{formatAssistantInline(block.text)}</p>;
    })}
  </div>;
}

const ACTIONS = [
  {
    id: 'ai',
    title: 'Chat with AI',
    subtitle: 'Get instant answers 24×7',
    icon: Bot,
    tone: 'blue'
  },
  {
    id: 'whatsapp',
    title: 'WhatsApp Support',
    subtitle: 'Chat directly with our support team',
    icon: MessageCircle,
    tone: 'green'
  },
  {
    id: 'call',
    title: 'Call Support',
    subtitle: SUPPORT_PHONE_DISPLAY,
    icon: Phone,
    tone: 'gold'
  }
];

const CATEGORIES = [
  { label: 'Cashback', icon: CircleDollarSign },
  { label: 'Property Information', icon: Home },
  { label: 'Site Visit', icon: CalendarDays },
  { label: 'Seller Issue', icon: UserRound },
  { label: 'Documents', icon: FileText },
  { label: 'Payments', icon: CreditCard },
  { label: 'Technical Issue', icon: Wrench },
  { label: 'Report Listing', icon: Flag },
  { label: 'Other', icon: Headphones }
];

const FAQS = [
  ['How does cashback work?', 'Book an eligible plot through Zinoo and submit the required purchase proof. Your eligible cashback is verified before payout.'],
  ['How do I book a site visit?', 'Open a project, choose Book Site Visit, and select your preferred date and time. Our team will confirm the visit.'],
  ['How is a property verified?', 'Zinoo checks the project information and available legal documents before showing the Verified status.'],
  ['When will I receive cashback?', 'The payout timeline starts after your booking and documents are verified. You can follow its progress in Cashback.'],
  ['How do I contact a seller?', 'Open the property details and use the call or WhatsApp action to contact the seller directly.']
];

function loadRecentRequests() {
  try {
    const stored = JSON.parse(localStorage.getItem('flinokSupportRequests') || '[]');
    return Array.isArray(stored) ? stored.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export default function BuyerSupportScreen({ openAiChat = false, onClose, projectContext = null, projects = [] }) {
  const [openFaq, setOpenFaq] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [chatSessions, setChatSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [showChatHistory, setShowChatHistory] = useState(false);
  const [chatLanguage, setChatLanguage] = useState(() => {
    try { return localStorage.getItem('flinok-language') === 'mr' ? 'mr' : 'en'; }
    catch { return 'en'; }
  });
  const [copiedMessageId, setCopiedMessageId] = useState('');
  const [copyErrorMessageId, setCopyErrorMessageId] = useState('');
  const [shareMessageId, setShareMessageId] = useState('');
  const [shareMenuMessageId, setShareMenuMessageId] = useState('');
  const [selectedBudgets, setSelectedBudgets] = useState([]);
  const [selectedPreferences, setSelectedPreferences] = useState({});
  const chatBodyRef = useRef(null);
  const ui = CHAT_COPY[chatLanguage];
  const recentRequests = useMemo(loadRecentRequests, []);

  const getChatHistoryKey = () => `zinoo-buyer-chat-history:${auth.currentUser?.uid || 'guest'}`;

  useEffect(() => {
    let cancelled = false;
    auth.authStateReady().then(() => {
      if (cancelled) return;
      try {
        const saved = JSON.parse(localStorage.getItem(getChatHistoryKey()) || '[]');
        setChatSessions(Array.isArray(saved) ? saved.slice(0, 30) : []);
      } catch { setChatSessions([]); }
    }).catch(() => { if (!cancelled) setChatSessions([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!activeSessionId || !messages.length) return;
    const finishedMessages = messages.filter((item) => !item.pending && item.content);
    if (!finishedMessages.some((item) => item.role === 'user')) return;
    const firstQuestion = finishedMessages.find((item) => item.role === 'user')?.content || 'New chat';
    const session = {
      id: activeSessionId,
      title: firstQuestion.slice(0, 64),
      preview: finishedMessages.at(-1)?.content?.slice(0, 100) || '',
      updatedAt: Date.now(),
      messages: finishedMessages,
      language: chatLanguage
    };
    setChatSessions((current) => {
      const next = [session, ...current.filter((item) => item.id !== session.id)].slice(0, 30);
      try { localStorage.setItem(getChatHistoryKey(), JSON.stringify(next)); } catch { /* Local history is optional. */ }
      return next;
    });
  }, [messages, activeSessionId, chatLanguage]);

  useEffect(() => {
    chatBodyRef.current?.scrollTo({ top: chatBodyRef.current.scrollHeight, behavior: sending ? 'auto' : 'smooth' });
  }, [messages, sending]);

  const openChat = (topic = '') => {
    const sessionId = createChatMessageId();
    setActiveSessionId(sessionId);
    setShowChatHistory(false);
    setMessages([
      { id: createChatMessageId(), role: 'assistant', content: ui.greeting, pending: false }
    ]);
    setMessage(topic ? `Tell me about ${topic}.` : '');
    setNotice('');
    setChatOpen(true);
  };

  const closeChat = () => {
    setShowChatHistory(false);
    if (openAiChat) onClose?.();
    else setChatOpen(false);
  };

  useEffect(() => {
    if (openAiChat) openChat(projectContext?.name || '');
  }, [openAiChat, projectContext?.projectId]);

  const openWhatsApp = () => {
    if (!WHATSAPP_PHONE) {
      setNotice('WhatsApp support is being configured. Please use AI Assistant for immediate help.');
      return;
    }
    const text = encodeURIComponent('Hi Zinoo Support, I need help with my property search.');
    window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const callSupport = () => {
    if (!SUPPORT_PHONE) {
      setNotice('Call support is being configured. Please use AI Assistant for immediate help.');
      return;
    }
    window.location.href = `tel:${SUPPORT_PHONE}`;
  };

  const handleAction = (id) => {
    if (id === 'ai') openChat();
    if (id === 'whatsapp') openWhatsApp();
    if (id === 'call') callSupport();
  };

  const sendQuestion = async (rawQuestion, { retryAssistantId = '' } = {}) => {
    const question = String(rawQuestion || '').trim();
    if (!question || sending) return;
    setSelectedBudgets([]);
    setSelectedPreferences({});
    let conversation = messages.filter((item) => !item.pending && item.id !== retryAssistantId);
    if (retryAssistantId) {
      const previousUserIndex = conversation.map((item) => item.role).lastIndexOf('user');
      if (previousUserIndex >= 0 && conversation[previousUserIndex]?.content === question) conversation.splice(previousUserIndex, 1);
    }
    conversation = conversation.slice(-12);
    setMessage('');
    setSending(true);
    const userMessageId = createChatMessageId();
    const assistantMessageId = createChatMessageId();
    setMessages([...conversation, { id: userMessageId, role: 'user', content: question }, { id: assistantMessageId, role: 'assistant', content: '', pending: true }]);
    try {
      const result = await streamBuyerAssistant({
        conversation: conversation.map(({ role, content }) => ({ role, content })),
        question,
        language: chatLanguage,
        projectId: projectContext?.projectId,
        onChunk: (delta) => setMessages((current) => {
          const next = [...current];
          const last = next[next.length - 1];
          if (last?.id === assistantMessageId) next[next.length - 1] = { ...last, content: `${last.content}${delta}` };
          return next;
        })
      });
      setMessages((current) => current.map((item) => item.id === assistantMessageId ? {
        ...item,
        pending: false,
        sourceType: result.sourceType,
        sources: Array.isArray(result.sources) ? result.sources : [],
        unavailable: result.unavailable === true
      } : item));
    } catch (error) {
      console.error('[Zinoo AI] Buyer assistant request failed.', {
        code: error?.code || null,
        message: error?.message || String(error),
        details: error?.customData || null
      });
      const code = String(error?.code || '').replace(/^functions\//, '');
      const content = code === 'unauthenticated'
        ? ui.unauthenticated
        : code === 'resource-exhausted'
          ? ui.limited
          : code === 'not-found'
            ? ui.setup
            : code === 'internal' || code === 'unavailable'
              ? ui.failed
              : ui.unavailable;
      setMessages((current) => current.map((item) => item.id === assistantMessageId ? { ...item, content, pending: false, failed: true, retryQuestion: question } : item));
    } finally {
      setSending(false);
    }
  };

  const handleCopyResponse = async (item) => {
    try {
      await copyResponseText(item.content);
      setCopiedMessageId(item.id);
      setCopyErrorMessageId('');
      window.setTimeout(() => setCopiedMessageId((current) => current === item.id ? '' : current), 1800);
    } catch {
      setCopyErrorMessageId(item.id);
    }
  };

  const shareVia = (target, text) => {
    const encodedText = encodeURIComponent(text);
    const url = encodeURIComponent('https://druvio.web.app');
    const urls = {
      whatsapp: `https://wa.me/?text=${encodedText}`,
      telegram: `https://t.me/share/url?url=${url}&text=${encodedText}`,
      email: `mailto:?subject=${encodeURIComponent('Zinoo AI')}&body=${encodedText}`
    };
    if (target === 'copy') {
      void copyResponseText(text).then(() => {
        setCopiedMessageId(shareMessageId);
        setShareMenuMessageId('');
      }).catch(() => setCopyErrorMessageId(shareMessageId));
      return;
    }
    const opened = window.open(urls[target], '_blank', 'noopener,noreferrer');
    if (opened || target === 'email') setShareMenuMessageId('');
  };

  const handleShareResponse = async (item) => {
    setShareMessageId(item.id);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Zinoo AI', text: item.content });
        setShareMessageId('');
        return;
      } catch (error) {
        if (error?.name === 'AbortError') { setShareMessageId(''); return; }
      }
    }
    setShareMenuMessageId((current) => current === item.id ? '' : item.id);
  };

  const submitQuestion = (event) => {
    event.preventDefault();
    void sendQuestion(message);
  };

  const latestAssistantMessageId = [...messages].reverse().find((item) => item.role === 'assistant' && item.content && !item.pending && !item.failed)?.id;
  const latestUserQuestion = [...messages].reverse().find((item) => item.role === 'user')?.content || '';
  const shouldOfferPropertyPreferences = !/\b(how many|count)\b|कितने|कितनी/i.test(latestUserQuestion)
    && /\b(buy|purchase|looking for|find|search|recommend|choose|best plot|budget|afford|property type|zone|land|plot)\b|खरेदी|शोध|बजेट|जमीन|प्लॉट/i.test(latestUserQuestion);
  const activeAreaOptions = useMemo(() => [...new Set(projects.flatMap((item) => [item.village, item.locality, item.area]
    .filter((value) => typeof value === 'string' && value.trim())
    .map((value) => value.trim())))].slice(0, 8), [projects]);
  const activeTypeOptions = useMemo(() => [...new Set(projects.flatMap((item) => [item.propertyType, item.plotType, item.landType]
    .filter((value) => typeof value === 'string' && value.trim())
    .map((value) => value.trim())))].slice(0, 8), [projects]);
  const shouldOfferBudgetOptions = (item) => item.id === latestAssistantMessageId
    && shouldOfferPropertyPreferences
    && /\b(budget|afford|spend|price range|how much)\b|बजेट|किंमत|परवड/i.test(item.content)
    && /\?|what|how|could you|tell me|किती|तुमचे/i.test(item.content);
  const preferenceGroupsFor = (item) => {
    if (item.id !== latestAssistantMessageId || !shouldOfferPropertyPreferences) return [];
    const content = item.content.toLowerCase();
    const asksQuestion = /\?|what|which|where|could you|tell me|किती|कोणता|कुठे|काय/i.test(content);
    if (!asksQuestion) return [];
    const groups = [];
    if (/purpose|what will you use|using it for|plan to use|buying for|उद्देश|वापरणार/i.test(content)) {
      groups.push({ id: 'purpose', options: ui.preferenceOptions.purpose });
    }
    if (/property type|type of property|what kind of property|which kind of property|प्रकारची मालमत्ता|मालमत्तेचा प्रकार/i.test(content)) {
      const types = activeTypeOptions.length ? activeTypeOptions : ui.preferenceOptions.type.slice(0, -1);
      groups.push({ id: 'type', options: [...new Set([...types, ui.preferenceOptions.type.at(-1)])] });
    }
    if (/zone|na status|non[- ]?na|non agricultural|झोन|एनए|नॉन-?एनए/i.test(content)) {
      groups.push({ id: 'zone', options: ui.preferenceOptions.zone });
    }
    if (/where|which area|which city|location|area.*buy|कुठे|कोणत्या भागात|ठिकाण/i.test(content)) {
      groups.push({ id: 'area', options: [...new Set([...activeAreaOptions, ui.preferenceOptions.otherArea])] });
    }
    return groups;
  };
  const chooseBudget = (budget) => {
    setSelectedBudgets((current) => current.includes(budget) ? current.filter((item) => item !== budget) : [...current, budget]);
  };
  const choosePreference = (groupId, option) => {
    setSelectedPreferences((current) => {
      const values = current[groupId] || [];
      const nextValues = values.includes(option) ? values.filter((value) => value !== option) : [...values, option];
      return { ...current, [groupId]: nextValues };
    });
  };
  const submitSelectedPreferences = () => {
    const selections = [];
    if (selectedBudgets.length) selections.push(`${ui.preferenceGroupLabels.budget || 'Budget'}: ${selectedBudgets.join(', ')}`);
    Object.entries(selectedPreferences).forEach(([groupId, values]) => {
      if (values.length) selections.push(`${ui.preferenceGroupLabels[groupId]}: ${values.join(', ')}`);
    });
    if (!selections.length) return;
    const preferenceSummary = selections.join('; ');
    void sendQuestion(chatLanguage === 'mr'
      ? `माझ्या पसंती: ${preferenceSummary}. सध्या उपलब्ध असलेला योग्य प्लॉट निवडण्यात मदत करा. आणखी माहिती हवी असल्यास एका वेळी एकच प्रश्न विचारा.`
      : `My preferences are: ${preferenceSummary}. Help me choose the best plot currently available. Ask one question at a time if you need more information.`);
  };
  const hasChosenPreferences = selectedBudgets.length > 0 || Object.values(selectedPreferences).some((values) => values.length > 0);

  const chatPortalTarget = openAiChat && typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches
    ? document.querySelector('.buyer-map-first-root') || document.body
    : document.body;

  return (
    <>
      {!openAiChat && (
        <main className="buyer-support-screen" aria-label="Customer Support">
      <div className="buyer-support-container">
        <header className="buyer-support-header">
          <h1>Customer Support</h1>
          <p>How can we help you today?</p>
        </header>

        <section className="buyer-support-primary" aria-label="Contact support">
          {ACTIONS.map(({ id, title, subtitle, icon: Icon, tone }) => (
            <button
              key={id}
              type="button"
              className={`buyer-support-action support-tone-${tone}`}
              onClick={() => handleAction(id)}
            >
              <span className="buyer-support-action-icon"><Icon aria-hidden="true" /></span>
              <span className="buyer-support-action-copy">
                <strong>{title}</strong>
                <span>{subtitle}</span>
              </span>
              <ChevronRight className="buyer-support-chevron" aria-hidden="true" />
            </button>
          ))}
        </section>

        {notice && <div className="buyer-support-notice" role="status">{notice}</div>}

        <section className="buyer-support-section">
          <div className="buyer-support-section-title">
            <h2>What do you need help with?</h2>
          </div>
          <div className="buyer-support-category-grid">
            {CATEGORIES.map(({ label, icon: Icon }) => (
              <button key={label} type="button" className="buyer-support-category" onClick={() => openChat(label)}>
                <span><Icon aria-hidden="true" /></span>
                <strong>{label}</strong>
              </button>
            ))}
          </div>
        </section>

        <section className="buyer-support-section">
          <div className="buyer-support-section-title">
            <h2>Recent Requests</h2>
          </div>
          {recentRequests.length ? (
            <div className="buyer-support-requests">
              {recentRequests.map((request) => (
                <button key={request.id} type="button" onClick={() => openChat(request.title)}>
                  <span>
                    <strong>{request.title}</strong>
                    <small>{request.createdDate || 'Recently'}</small>
                  </span>
                  <em className={`support-status support-status-${String(request.status || 'waiting').toLowerCase().replace(/\s+/g, '-')}`}>
                    {request.status || 'Waiting'}
                  </em>
                  <ChevronRight aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : (
            <div className="buyer-support-empty">
              <span><ShieldCheck aria-hidden="true" /></span>
              <div>
                <strong>No support requests yet</strong>
                <p>When you contact Zinoo, your conversations will appear here.</p>
              </div>
            </div>
          )}
        </section>

        <section className="buyer-support-section buyer-support-faq">
          <div className="buyer-support-section-title">
            <h2>Frequently Asked Questions</h2>
          </div>
          <div className="buyer-support-accordion">
            {FAQS.map(([question, answer], index) => {
              const expanded = openFaq === index;
              return (
                <div key={question} className={expanded ? 'expanded' : ''}>
                  <button type="button" onClick={() => setOpenFaq(expanded ? null : index)} aria-expanded={expanded}>
                    <strong>{question}</strong>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  {expanded && <p>{answer}</p>}
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </main>
      )}

      {(openAiChat || chatOpen) && createPortal((
        <div className={`buyer-support-chat-backdrop ${openAiChat ? 'buyer-ai-chat-fullscreen' : ''}`} role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeChat();
        }}>
          <section className="buyer-support-chat" role="dialog" aria-modal="true" aria-labelledby="support-chat-title">
            <header>
              <button type="button" className="buyer-support-chat-back" onClick={closeChat} aria-label={ui.closeChat || 'Back'} title={ui.closeChat || 'Back'}><ArrowLeft aria-hidden="true" /></button>
              <span><Bot aria-hidden="true" /></span>
              <div>
                <h2 id="support-chat-title">{ui.title}</h2>
              </div>
              <button type="button" className="buyer-support-language-select" aria-label={ui.language} title={ui.language} onClick={() => {
                const nextLanguage = chatLanguage === 'mr' ? 'en' : 'mr';
                setChatLanguage(nextLanguage);
                  if (!messages.some((item) => item.role === 'user')) {
                    setMessages([{ id: createChatMessageId(), role: 'assistant', content: CHAT_COPY[nextLanguage].greeting, pending: false }]);
                  }
                try { localStorage.setItem('flinok-language', nextLanguage); } catch { /* Preference is optional. */ }
              }}><Languages aria-hidden="true" /><span>{chatLanguage === 'mr' ? 'मराठी' : 'English'}</span></button>
              <button type="button" className="buyer-support-history-toggle" onClick={() => setShowChatHistory((current) => !current)} aria-label={ui.history} aria-expanded={showChatHistory} title={ui.history}><History /></button>
            </header>
            {showChatHistory && <aside className="buyer-support-history" aria-label={ui.history}>
              <div className="buyer-support-history-heading"><strong>{ui.recent}</strong><button type="button" onClick={() => openChat()}><Plus size={13} /> {ui.newChat}</button></div>
              {chatSessions.length ? chatSessions.map((session) => <button key={session.id} type="button" className="buyer-support-history-item" onClick={() => {
                setActiveSessionId(session.id);
                setMessages(session.messages || []);
                const nextLanguage = session.language === 'mr' ? 'mr' : 'en';
                setChatLanguage(nextLanguage);
                try { localStorage.setItem('flinok-language', nextLanguage); } catch { /* Preference is optional. */ }
                setShowChatHistory(false);
              }}><strong>{session.title || ui.newChat}</strong><span>{session.preview}</span><small>{new Date(session.updatedAt).toLocaleDateString()}</small></button>) : <p>{ui.noHistory}</p>}
            </aside>}
            <div className="buyer-support-chat-body" ref={chatBodyRef}>
              {messages.map((item, index) => <div key={item.id || `${item.role}-${index}`} className={`buyer-support-message-row buyer-support-message-row-${item.role}`} role={item.failed ? 'alert' : undefined}>
                <div className={`buyer-support-message buyer-support-message-${item.role}`}>
                  {item.role === 'assistant'
                    ? <AssistantMessage content={item.content || ''} />
                    : <p>{item.content}</p>}
                  {item.role === 'assistant' && !item.pending && !item.failed && item.content && item.sourceType && <div className="buyer-support-source-meta" aria-label={ui.sources[item.sourceType] || ui.sources.general_guidance}>
                    <span className={`buyer-support-source-label buyer-support-source-${item.sourceType}`}><Database size={12} aria-hidden="true" />{ui.sources[item.sourceType] || ui.sources.general_guidance}</span>
                    {(item.sources || []).map((source) => {
                      const project = projects.find((candidate) => String(candidate.id) === String(source.id));
                      const href = getProjectPublicPath(project
                        ? { ...project, canonicalSlug: project.canonicalSlug || project.publicSlug || project.slug || source.slug }
                        : { canonicalSlug: source.slug });
                      return href
                        ? <a key={source.id} href={href} className="buyer-support-source-link">{ui.sources.viewListing}: {source.name}<ExternalLink size={12} aria-hidden="true" /></a>
                        : <span key={source.id} className="buyer-support-source-name">{source.name}</span>;
                    })}
                    {item.unavailable && <span className="buyer-support-source-unavailable"><Info size={12} aria-hidden="true" />{ui.sources.unavailable}</span>}
                  </div>}
                  {item.role === 'assistant' && !item.pending && !item.failed && item.content && <div className="buyer-support-response-actions">
                    <button type="button" className={copiedMessageId === item.id ? 'is-copied' : ''} onClick={() => void handleCopyResponse(item)} aria-label={copiedMessageId === item.id ? ui.copied : ui.copy} title={copiedMessageId === item.id ? ui.copied : ui.copy}>{copiedMessageId === item.id ? <Check size={14} /> : <Copy size={14} />}</button>
                    <div className="buyer-support-share-wrap">
                      <button type="button" onClick={() => void handleShareResponse(item)} aria-label={ui.share} title={ui.share}><Share2 size={14} /></button>
                      {shareMenuMessageId === item.id && <div className="buyer-support-share-menu" role="menu" aria-label={ui.shareMenu}>
                        <strong>{ui.shareMenu}</strong>
                        <button type="button" role="menuitem" onClick={() => shareVia('whatsapp', item.content)}>WhatsApp</button>
                        <button type="button" role="menuitem" onClick={() => shareVia('telegram', item.content)}>Telegram</button>
                        <button type="button" role="menuitem" onClick={() => shareVia('email', item.content)}>Email</button>
                        <button type="button" role="menuitem" onClick={() => shareVia('copy', item.content)}>{ui.copyText}</button>
                      </div>}
                    </div>
                    {copyErrorMessageId === item.id && <span className="buyer-support-copy-error" role="status">{ui.copyFailed}</span>}
                  </div>}
                  {item.role === 'assistant' && shouldOfferBudgetOptions(item) && <div className="buyer-support-budget-options">
                    <strong>{ui.preferenceGroupLabels.budget}</strong>
                    <div>{ui.budgetOptions.map((budget) => <button key={budget} type="button" disabled={sending} aria-pressed={selectedBudgets.includes(budget)} onClick={() => chooseBudget(budget)}>{budget}</button>)}</div>
                  </div>}
                  {item.role === 'assistant' && preferenceGroupsFor(item).map((group) => <div className="buyer-support-budget-options" key={`${item.id}-${group.id}`}>
                    <strong>{ui.preferenceGroupLabels[group.id]}</strong>
                    <div>{group.options.map((option) => <button key={option} type="button" disabled={sending} aria-pressed={(selectedPreferences[group.id] || []).includes(option)} onClick={() => choosePreference(group.id, option)}>{option}</button>)}</div>
                  </div>)}
                  {item.role === 'assistant' && item.id === latestAssistantMessageId && hasChosenPreferences && <button type="button" className="buyer-support-budget-submit" disabled={sending} onClick={submitSelectedPreferences}>{ui.chooseBestPlot}</button>}
                </div>
                {item.role === 'assistant' && item.pending && <div className="buyer-support-thinking" role="status"><span />{ui.thinking}</div>}
                {item.role === 'assistant' && item.failed && <button type="button" className="buyer-support-retry" disabled={sending} onClick={() => void sendQuestion(item.retryQuestion, { retryAssistantId: item.id })}>{ui.retry}</button>}
              </div>)}
              {!messages.some((item) => item.role === 'user') && <div className="buyer-support-suggestions">
                {ui.suggestions.map(([icon, title, question]) => <button key={title} type="button" disabled={sending} onClick={() => void sendQuestion(question)}>
                  <span aria-hidden="true">{icon}</span><strong>{title}</strong><small>{question}</small>
                </button>)}
              </div>}
            </div>
            <form onSubmit={submitQuestion}>
              <input
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={ui.placeholder}
                aria-label={ui.placeholder}
                autoFocus
                disabled={sending}
              />
              <button type="submit" aria-label={ui.send} title={ui.send} disabled={sending || !message.trim()}>{sending ? <span className="buyer-support-send-loading" aria-hidden="true" /> : <Send />}</button>
            </form>
          </section>
        </div>
      ), chatPortalTarget)}
    </>
  );
}
