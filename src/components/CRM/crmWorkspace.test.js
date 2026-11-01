import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const currentDir = dirname(fileURLToPath(import.meta.url));
const read = (filename) => readFileSync(resolve(currentDir, filename), 'utf8');

test('LeadManagementWorkspace exports coordinator and handles Firestore collections', () => {
  const code = read('LeadManagementWorkspace.jsx');
  assert.ok(code.includes('export default function LeadManagementWorkspace'));
  assert.ok(code.includes('LeadTable'));
  assert.ok(code.includes('LeadDetailWorkspace'));
  assert.ok(code.includes('AddLeadModal'));
  assert.ok(code.includes('CRMMetricsModal'));
  assert.ok(code.includes('/admin/leads'));
});

test('AddLeadModal contains duplicate lead detection and all required buyer fields', () => {
  const code = read('AddLeadModal.jsx');
  assert.ok(code.includes('checkDuplicateLead'));
  assert.ok(code.includes('Duplicate Lead Detected'));
  assert.ok(code.includes('preferredLocations'));
  assert.ok(code.includes('purchaseTimeline'));
  assert.ok(code.includes('loanRequired'));
  assert.ok(code.includes('nextFollowUpDate'));
  assert.ok(code.includes('budgetMin'));
  assert.ok(code.includes('budgetMax'));
});

test('LeadDetailWorkspace implements customer requirements, projects, visits, followups, notes, and won/lost', () => {
  const code = read('LeadDetailWorkspace.jsx');
  assert.ok(code.includes('getProjectShareData'));
  assert.ok(code.includes('getProjectPublicUrl'));
  assert.ok(code.includes('Closed Lost'));
  assert.ok(code.includes('Closed Won'));
  assert.ok(code.includes('commissionPercent'));
  assert.ok(code.includes('expectedCommission'));
  assert.ok(code.includes('Site Visit'));
  assert.ok(code.includes('Activity History'));
  assert.ok(code.includes('Internal Notes'));
});

test('LeadTable provides summary metrics, quick filters, mobile cards, and mobile column visibility', () => {
  const code = read('LeadTable.jsx');
  assert.ok(code.includes('getLeadSummaryMetrics'));
  assert.ok(code.includes('crm-mobile-card-list'));
  assert.ok(code.includes('crm-table'));
  const chips = code.slice(code.indexOf('{/* Quick Filter Chips */}'), code.indexOf('{/* Advanced Filter Drawer */}'));
  assert.ok(chips.includes('...LEAD_STAGES.map'));
  assert.ok(chips.includes('setStageFilter(chip.key)'));
  assert.ok(!chips.includes('Today Follow-ups'));
  assert.ok(!chips.includes('Overdue Follow-ups'));
  assert.ok(code.includes('Hot Leads'));
  assert.ok(code.includes('crm-column-picker'));
  assert.ok(code.includes('hiddenColumns.includes'));
  // Ensure mobile cards conditionally render fields based on hiddenColumns
  assert.ok(code.includes("!hiddenColumns.includes('Customer Name')"));
  assert.ok(code.includes("!hiddenColumns.includes('Budget')"));
  assert.ok(code.includes("!hiddenColumns.includes('Uploaded Date')"));
  assert.ok(code.includes("!hiddenColumns.includes('Location & Size')"));
  assert.ok(code.includes("!hiddenColumns.includes('Assigned Agent')"));
  assert.ok(code.includes("!hiddenColumns.includes('Next Follow-up')"));
});

test('AdminPanel includes Lead CRM before WhatsApp leads', () => {
  const adminCode = readFileSync(resolve(currentDir, '../AdminPanel.jsx'), 'utf8');
  assert.ok(adminCode.includes("label: 'Lead CRM'"));
  assert.ok(adminCode.includes("key: 'crm_leads'"));
  assert.ok(adminCode.includes('<LeadManagementWorkspace'));

  // Verify it appears after WhatsApp leads in the file
  const whatsappPos = adminCode.indexOf("key: 'whatsapp'");
  const crmPos = adminCode.indexOf("key: 'crm_leads'");
  assert.ok(whatsappPos > 0);
  assert.ok(crmPos > 0 && crmPos < whatsappPos, 'Lead CRM must appear before WhatsApp Leads');
});

test('NoteText preserves text content before and after date tokens without dropping notes', () => {
  const code = read('NoteText.jsx');
  assert.ok(code.includes('DATE_SPLIT'));
  assert.ok(code.includes('filter(Boolean)'));
  assert.ok(code.includes('crm-note-date-pill'));
});

test('LeadNotesSection provides unified note editing, date shortcuts, and call note badges', () => {
  const code = read('LeadNotesSection.jsx');
  assert.ok(code.includes('export default function LeadNotesSection'));
  assert.ok(code.includes('updateNoteWithDate'));
  assert.ok(code.includes('note_edited'));
  assert.ok(code.includes('note_added'));
  assert.ok(code.includes('sendCRMLeadNote'));
  assert.ok(code.includes('Call note'));
  assert.ok(code.includes('callActivityId'));
});

test('LeadQuickNote integrates with unified LeadNotesSection and shows call note tag', () => {
  const code = read('LeadQuickNote.jsx');
  assert.ok(code.includes('LeadNotesSection'));
  assert.ok(code.includes('Call note'));
  assert.ok(code.includes('crm-note-dialog'));
});

test('LogCallModal implements manual call logging with outcomes, notes, and follow-ups', () => {
  const code = read('LogCallModal.jsx');
  assert.ok(code.includes('export default function LogCallModal'));
  assert.ok(code.includes('recordDialerCall'));
  assert.ok(code.includes('CALL_OUTCOMES'));
  assert.ok(code.includes('updateNoteWithDate'));
  assert.ok(code.includes('Previous notes'));
});

test('LeadManagementWorkspace integrates built-in ZinooDialer with note sync', () => {
  const code = read('LeadManagementWorkspace.jsx');
  assert.ok(code.includes('ZinooDialerPreview'));
  assert.ok(code.includes('handleCallLogged'));
  assert.ok(code.includes('onCallLogged={handleCallLogged}'));
});

test('ZinooDialerPreview implements in-call screen, hang-up, wrap-up notes, and callable sync', () => {
  const dialerCode = readFileSync(resolve(currentDir, '../Finance/ZinooDialerPreview.jsx'), 'utf8');
  assert.ok(dialerCode.includes('startCall'));
  assert.ok(dialerCode.includes('endCall'));
  assert.ok(dialerCode.includes('recordDialerCall'));
  assert.ok(dialerCode.includes('formatTimer'));
  assert.ok(dialerCode.includes('updateNoteWithDate'));
  assert.ok(dialerCode.includes('CALL_OUTCOMES'));
  assert.ok(dialerCode.includes('existingNotes'));
  assert.ok(dialerCode.includes('Previous notes'));
  assert.ok(dialerCode.includes('zinoo-dialer-existing-notes-section'));
});

