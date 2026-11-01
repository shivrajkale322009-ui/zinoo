import { useEffect, useState } from 'react';
import { ArrowRight, Bell, CheckCircle2, CircleCheck, CircleX, Clock3, RefreshCw, Send, Smartphone } from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebaseConfig';
import { isProjectPublishable } from '../utils/projectVisibility';

const DESTINATIONS = [
  { value: '', label: 'No destination' },
  { value: 'home', label: 'Home' },
  { value: 'map', label: 'Explore map' },
  { value: 'saved', label: 'Saved properties' },
  { value: 'cashback', label: 'Cashback' },
  { value: 'nearby', label: 'Nearby' },
  { value: 'support', label: 'Support' }
];

export default function PushNotificationManager({ projects = [] }) {
  const [draft, setDraft] = useState({ title: '', body: '', destination: '', audienceType: 'all_android', projectId: '' });
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [campaigns, setCampaigns] = useState([]);
  const [campaignCounts, setCampaignCounts] = useState({ total: 0, accepted: 0, failed: 0, sending: 0, opened: 0 });
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState('');
  const [projectAudienceSize, setProjectAudienceSize] = useState(null);
  const [audienceSizeLoading, setAudienceSizeLoading] = useState(false);
  const availableProjects = projects.filter((project) => isProjectPublishable(project) && (project.id || project.projectId));
  const selectedProject = availableProjects.find((project) => (project.id || project.projectId) === draft.projectId);

  const loadCampaignAnalytics = async () => {
    setAnalyticsLoading(true);
    setAnalyticsError('');
    try {
      const getAnalytics = httpsCallable(functions, 'getBuyerPushCampaignAnalytics');
      const result = await getAnalytics();
      setCampaigns(result.data.campaigns || []);
      setCampaignCounts(result.data.counts || { total: 0, accepted: 0, failed: 0, sending: 0 });
    } catch (loadError) {
      console.error('Unable to load push campaign analytics:', loadError);
      setAnalyticsError('Could not load campaign history. Try refreshing.');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  useEffect(() => { loadCampaignAnalytics(); }, []);

  useEffect(() => {
    if (draft.audienceType !== 'project_savers' || !draft.projectId) {
      setProjectAudienceSize(null);
      setAudienceSizeLoading(false);
      return undefined;
    }
    let active = true;
    setProjectAudienceSize(null);
    setAudienceSizeLoading(true);
    httpsCallable(functions, 'getBuyerPushAudienceSize')({ projectId: draft.projectId })
      .then((result) => { if (active) setProjectAudienceSize(result.data.registeredDevices || 0); })
      .catch((audienceError) => {
        console.error('Unable to estimate notification audience:', audienceError);
        if (active) setProjectAudienceSize(0);
      })
      .finally(() => { if (active) setAudienceSizeLoading(false); });
    return () => { active = false; };
  }, [draft.audienceType, draft.projectId]);

  const updateDraft = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError('');
    setSuccess('');
  };

  const sendNotification = async () => {
    setSending(true);
    setError('');
    setSuccess('');
    try {
      const sendPush = httpsCallable(functions, 'sendBuyerPushNotification');
      const result = await sendPush({
        title: draft.title.trim(),
        body: draft.body.trim(),
        destination: draft.destination,
        audienceType: draft.audienceType,
        projectId: draft.audienceType === 'project_savers' ? draft.projectId : ''
      });
      const outcome = result.data.status === 'partial'
        ? `Partially sent: Firebase accepted the notification for ${result.data.acceptedCount} devices before the send stopped.`
        : result.data.acceptedCount === null
        ? 'Firebase accepted the all-Android notification for sending.'
        : `Firebase accepted it for ${result.data.acceptedCount} saved-project devices${result.data.failedCount ? `; ${result.data.failedCount} were rejected` : ''}.`;
      setSuccess(`${outcome} Campaign: ${result.data.campaignId}`);
      setDraft({ title: '', body: '', destination: '', audienceType: 'all_android', projectId: '' });
      setReviewing(false);
      await loadCampaignAnalytics();
    } catch (sendError) {
      console.error('Unable to send buyer push notification:', sendError);
      if (sendError?.code === 'functions/internal') {
        setError('The server could not complete the send. Confirm the latest push function is deployed and Firebase Cloud Messaging is enabled.');
      } else {
        setError(sendError?.message || 'The notification could not be sent. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="admin-push-manager" aria-label="Send push notification">
      <div className="admin-push-manager-heading">
        <span className="admin-push-manager-icon"><Bell size={20} aria-hidden="true" /></span>
        <div>
          <h2>{reviewing ? 'Review notification' : 'Compose notification'}</h2>
          <p>Send a phone notification to the Zinoo Android audience.</p>
        </div>
      </div>

      <div className="admin-push-audience" role="note">
        <Smartphone size={19} aria-hidden="true" />
        <span><strong>Choose who receives this</strong><small>Target all Android installs, or people who saved one specific project on this signed-in device.</small></span>
      </div>

      {error && <p className="admin-push-feedback is-error" role="alert">{error}</p>}
      {success && <p className="admin-push-feedback is-success" role="status"><CheckCircle2 size={18} />{success}</p>}

      {!reviewing ? (
        <form className="admin-push-form" onSubmit={(event) => { event.preventDefault(); setReviewing(true); setSuccess(''); }}>
          <label>
            <span>Audience</span>
            <select value={draft.audienceType} onChange={(event) => setDraft((current) => ({ ...current, audienceType: event.target.value, projectId: '' }))}>
              <option value="all_android">All Android app users</option>
              <option value="project_savers">People who saved a project</option>
            </select>
          </label>
          {draft.audienceType === 'project_savers' && <label>
            <span>Saved project</span>
            <select value={draft.projectId} onChange={(event) => setDraft((current) => ({ ...current, projectId: event.target.value }))} required>
              <option value="">Choose a project</option>
              {availableProjects.map((project) => <option key={project.id || project.projectId} value={project.id || project.projectId}>{project.name || project.projectName || 'Project'}</option>)}
            </select>
            <small>{audienceSizeLoading ? 'Checking registered devices…' : projectAudienceSize === null ? 'Choose a project to check the audience size.' : `${projectAudienceSize} registered Android device${projectAudienceSize === 1 ? '' : 's'} saved this project.`}</small>
          </label>}
          <label>
            <span>Notification title</span>
            <input value={draft.title} onChange={(event) => updateDraft('title', event.target.value)} maxLength={80} minLength={2} required placeholder="Example: New projects near you" />
            <small>{draft.title.length}/80 characters</small>
          </label>
          <label>
            <span>Message</span>
            <textarea value={draft.body} onChange={(event) => updateDraft('body', event.target.value)} maxLength={240} minLength={2} required rows={4} placeholder="Write a short message for buyers" />
            <small>{draft.body.length}/240 characters</small>
          </label>
          <label>
            <span>Open when tapped <em>Optional</em></span>
            <select value={draft.destination} onChange={(event) => updateDraft('destination', event.target.value)}>
              {DESTINATIONS.map((item) => <option key={item.value || 'none'} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <p className="admin-push-notice">{draft.audienceType === 'project_savers' ? 'Only signed-in Android devices with notification permission that saved this project are included. Review before sending; a sent notification cannot be recalled.' : 'This sends to the entire Android audience. Review the message before sending; a sent notification cannot be recalled.'}</p>
          <button type="submit" className="admin-push-primary-button" disabled={draft.title.trim().length < 2 || draft.body.trim().length < 2 || (draft.audienceType === 'project_savers' && (!draft.projectId || audienceSizeLoading || !projectAudienceSize))}>
            Review notification <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
      ) : (
        <div className="admin-push-review">
          <div className="admin-push-preview-label">Android notification preview</div>
          <article className="admin-push-preview-card">
            <div className="admin-push-preview-brand"><img src="/zinoo-app-icon.png" alt="" /><strong>Zinoo</strong><small>now</small></div>
            <strong className="admin-push-preview-title">{draft.title.trim()}</strong>
            <p>{draft.body.trim()}</p>
          </article>
          <p className="admin-push-review-destination">{draft.audienceType === 'project_savers' ? `Audience: ${projectAudienceSize} registered devices that saved ${selectedProject?.name || selectedProject?.projectName || 'this project'}.` : 'Audience: all Android app users.'} {draft.destination ? `Opens ${DESTINATIONS.find((item) => item.value === draft.destination)?.label} when tapped.` : 'Opens the app home screen when tapped.'}</p>
          <div className="admin-push-review-actions">
            <button type="button" className="admin-push-secondary-button" disabled={sending} onClick={() => { setReviewing(false); setError(''); }}>Edit</button>
            <button type="button" className="admin-push-primary-button" disabled={sending} onClick={sendNotification}>
              <Send size={17} aria-hidden="true" /> {sending ? 'Sending…' : draft.audienceType === 'project_savers' ? `Send to ${projectAudienceSize} interested devices` : 'Send to all Android users'}
            </button>
          </div>
        </div>
      )}

      <section className="admin-push-analytics" aria-labelledby="admin-push-analytics-title">
        <header className="admin-push-analytics-heading">
          <div><h3 id="admin-push-analytics-title">Campaign activity</h3><p>Latest 50 campaigns · Firebase acceptance is not delivery. Opens count signed-in users who tapped.</p></div>
          <button type="button" className="admin-push-refresh" onClick={loadCampaignAnalytics} disabled={analyticsLoading} aria-label="Refresh campaign activity">
            <RefreshCw size={16} aria-hidden="true" /> {analyticsLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </header>
        <div className="admin-push-metrics" aria-live="polite">
          <article><span>Campaigns</span><strong>{campaignCounts.total}</strong></article>
          <article><span>Accepted by Firebase</span><strong><CircleCheck size={16} />{campaignCounts.accepted}</strong></article>
          <article><span>Partially sent</span><strong>{campaignCounts.partial || 0}</strong></article>
          <article><span>Failed</span><strong><CircleX size={16} />{campaignCounts.failed}</strong></article>
          <article><span>Unique opens</span><strong>{campaignCounts.opened}</strong></article>
          {campaignCounts.sending > 0 && <article><span>In progress</span><strong><Clock3 size={16} />{campaignCounts.sending}</strong></article>}
        </div>
        {analyticsError ? <p className="admin-push-analytics-feedback" role="alert">{analyticsError}</p> : analyticsLoading && campaigns.length === 0 ? <p className="admin-push-analytics-feedback" role="status">Loading campaign activity…</p> : campaigns.length === 0 ? <p className="admin-push-analytics-feedback">No push campaigns have been sent yet.</p> : (
          <div className="admin-push-campaign-list">
            {campaigns.map((campaign) => (
              <article key={campaign.id}>
                <span><strong>{campaign.title}</strong><small>{campaign.createdAt ? new Date(campaign.createdAt).toLocaleString() : 'Time unavailable'} · {campaign.audience === 'project_savers' ? `Saved ${availableProjects.find((project) => (project.id || project.projectId) === campaign.projectId)?.name || 'project'}` : 'All Android users'} · {campaign.openCount || 0} unique opens{campaign.acceptedCount === null ? '' : ` · ${campaign.acceptedCount}/${campaign.totalRecipients} accepted`}</small></span>
                <b className={`admin-push-status is-${campaign.status}`}>{campaign.status === 'accepted' ? 'Accepted by Firebase' : campaign.status === 'partial' ? 'Partially sent' : campaign.status === 'failed' ? 'Failed' : campaign.status === 'sending' ? 'Sending' : 'Unknown'}</b>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
