// Every word of the new chores, set B (phase 5, lane chores-b). Pure (no DOM), so node can test it.
// Same voice as desktop-words.js: dry, specific, slightly too real, very sure it matters, no punchlines,
// no em dashes (tests/chores-b-words.test.js checks).

// The "Today" list's line for each chore (desktop-words.js todoLine falls back to this table).
export const TODO_B = {
  survey: 'Answer the satisfaction survey',
  compress: 'Get the attachment under 2 MB',
  notifications: 'Clear your notifications',
  training: 'Finish mandatory training, module 7',
};
export const CHORES_B_NAMES = Object.keys(TODO_B);

const pick = (list, round, n, step) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[((round | 0) * step + i) % list.length]);
  return out;
};

// ---------------------------------------------------------------- survey: two pages of 1 to 5
export const SURVEY_TITLE = 'Pulse Survey';
export const SURVEY_HEAD = 'Staff satisfaction survey';
export const SURVEY_SUB = 'This survey is anonymous. Your manager will see the results for your team.';
export const SURVEY_LOW = 'Strongly disagree';
export const SURVEY_HIGH = 'Strongly agree';
export const SURVEY_NEXT = 'Next';
export const SURVEY_SUBMIT = 'Submit';
export const SURVEY_MISSING = 'Please answer every statement to continue.';
export const SURVEY_DONE = 'Thank you. Your responses have been recorded.';
export const SURVEY_AFTER = 'Results will be shared in a future survey.';
export const SURVEY_PAGES = [5, 3];
export const surveyPage = (i, of) => 'Page ' + (i + 1) + ' of ' + of;
export const SURVEY = [
  'I feel informed about changes to how changes are communicated.',
  'I know who to ask about who to ask.',
  'My workload is manageable within the hours allocated to manage it.',
  'I have the tools I need to complete the tasks I have been given tools for.',
  'I understand how my work contributes to the quarterly objectives.',
  'Meetings start and end at the time stated in the invite.',
  'I feel comfortable raising concerns through the concerns channel.',
  'The results of the last survey were shared with me.',
  'I receive regular feedback on my feedback.',
  'I have enough time set aside for mandatory training.',
  'I know where to find the latest version of the latest version.',
  'The office temperature is appropriate for an office.',
  'I can see a clear path for progression within my current role.',
  'I believe my responses to this survey are anonymous.',
  'I would recommend this survey to a colleague.',
  'I feel recognised when I complete a task.',
];
// The eight statements for round `round`: page 1 is the first five, page 2 the last three.
export function surveyRound(round = 0) {
  const all = pick(SURVEY, round, 8, 5);
  return [all.slice(0, SURVEY_PAGES[0]), all.slice(SURVEY_PAGES[0])];
}

// ---------------------------------------------------------------- compress: an attachment too big to send
export const COMPRESS_TITLE = 'New Message';
export const COMPRESS_TO = 'To', COMPRESS_SUBJECT = 'Subject';
export const COMPRESS_SEND = 'Send';
export const COMPRESS_GO = 'Compress';
export const COMPRESS_BUSY = 'Compressing...';
export const COMPRESS_LIMIT = 'Limit 2 MB';
export const COMPRESS_TOO_BIG = 'Attachments must be under 2 MB.';
export const COMPRESS_READY = 'Under 2 MB. Ready to send.';
export const COMPRESS_DONE = 'Sent.';
export const COMPRESS_SECONDS = 0.7;      // one run of the progress bar
export const compressSaved = mb => 'Compressed. Saved ' + mb.toFixed(2) + ' MB.';
export const compressSize = mb => mb.toFixed(2) + ' MB';
export const COMPRESS_MAIL = [
  { to: 'Finance (all)', subject: 'Q3 report', file: 'Q3_report_FINAL.pdf', body: 'Hi all, please find the Q3 report attached. Let me know if you have any questions.' },
  { to: 'Dana Whitfield', subject: 'Re: Q3 report', file: 'Q3_report_FINAL_v2.pdf', body: 'Hi Dana, attached again with the changes. The numbers have not changed.' },
  { to: 'Leadership (cc: all)', subject: 'Q3 report (for visibility)', file: 'Q3_report_FINAL_v3.pdf', body: 'Sharing for visibility. No action needed. Please confirm you have read it.' },
  { to: 'Gary Pell', subject: 'Fwd: Q3 report', file: 'Q3_report_FINAL_v4_USE_THIS.pdf', body: 'Gary, as discussed. This one replaces the one that replaced the last one.' },
];
// Each round starts somewhere else and ends the same way: 2.06, 2.01, 2.00, 1.99. Always nine sizes, so
// always eight Compress clicks; every one saves less than the one before.
const SIZES = [
  [4.82, 3.91, 3.2, 2.64, 2.27, 2.06, 2.01, 2.0, 1.99],
  [5.14, 4.02, 3.27, 2.71, 2.3, 2.06, 2.01, 2.0, 1.99],
  [4.47, 3.66, 3.02, 2.55, 2.21, 2.06, 2.01, 2.0, 1.99],
  [6.03, 4.4, 3.38, 2.74, 2.31, 2.06, 2.01, 2.0, 1.99],
];
export function compressRound(round = 0) {
  const r = Math.abs(round | 0);
  return { ...COMPRESS_MAIL[r % COMPRESS_MAIL.length], sizes: SIZES[r % SIZES.length].slice() };
}

// ---------------------------------------------------------------- notifications: ten in a corner, and one more
// [app, message, when]
export const NOTES = [
  ['Reminders', 'Reminder: you have 1 reminder', 'now'],
  ['Security', 'Your password expires in 89 days', '1m ago'],
  ['Calendar', '3 people viewed your calendar', '2m ago'],
  ['Tips', 'Tip: you can turn off tips', '4m ago'],
  ['Updates', 'Updates are ready. Restart to update.', '6m ago'],
  ['Mail', 'You have 1 unread email in Archive', '9m ago'],
  ['Drive', 'Q3_report_FINAL.pdf was shared with you', '12m ago'],
  ['Calendar', 'Sync about the sync starts in 4 minutes', '15m ago'],
  ['HR', 'Your profile is 85% complete', '21m ago'],
  ['Security', 'A new sign-in to your account (you)', '26m ago'],
  ['Learning', 'Module 7 is overdue', '34m ago'],
  ['Chat', 'Dana Whitfield reacted to your message', '41m ago'],
  ['Updates', 'Updates were installed. Some settings were reset.', '55m ago'],
  ['Storage', 'Your mailbox is 96% full', '1h ago'],
  ['Tips', 'Tip: press F1 for help with tips', '1h ago'],
  ['Facilities', 'The kitchen fridge will be cleared on Friday', '2h ago'],
  ['Reminders', 'Reminder: check your reminders', '2h ago'],
  ['Chat', 'Gary Pell is typing', '3h ago'],
];
export const NOTES_COUNT = 10;
export const NOTES_LAST = ['System', 'You have cleared all notifications.', 'now'];
export const NOTES_DONE = 'No new notifications.';
export const NOTES_SECONDS = 0.6;          // the beat before the last one arrives
export const notesMore = n => '+ ' + n + ' more';
export const NOTES_CLEAR = 'Clear';
// Ten notifications for round `round`, newest first.
export function notesRound(round = 0) {
  return pick(NOTES, round, NOTES_COUNT, 4).map(([app, text], i) => ({ app, text, when: NOTES[i][2] }));
}

// ---------------------------------------------------------------- training: module 7 of 31, again
export const TRAIN_TITLE = 'Learning Hub';
export const TRAIN_MODULE = 'Module 7 of 31: Email etiquette (refresher)';
export const TRAIN_NEXT = 'Next';
export const TRAIN_QUIZ = 'Check your understanding';
export const TRAIN_WRONG = 'Incorrect. Try again.';
export const TRAIN_DONE = 'Module complete. Module 8 is now available.';
export const TRAIN_AFTER = 'Your progress has been saved. Module 7 will be assigned again next quarter.';
export const TRAIN_WAIT = 1.5;             // Next stays greyed out this long on every slide
export const TRAIN_SLIDES = 5;
export const trainSlide = (i, of) => 'Slide ' + (i + 1) + ' of ' + of;
export const SLIDES = [
  ['Why email etiquette matters', ['Email is a written record of your communication.', 'Every email you send represents the organisation.']],
  ['Subject lines', ['A subject line should describe the content of the email.', 'Avoid subject lines such as "Quick question" for long questions.']],
  ['Reply all', ['Use Reply all only when everyone needs the reply.', 'Do not use Reply all to ask people to stop using Reply all.']],
  ['Attachments', ['Check that the attachment is attached before sending.', 'Attachments must be under 2 MB.']],
  ['Tone', ['Read your email again before you send it.', 'Avoid writing in capital letters unless it is a heading.']],
  ['Out of office', ['Set an out of office message when you are out of the office.', 'Remove it when you are back in the office.']],
  ['Signatures', ['Your signature should include your name, role and team.', 'Quotes and images in signatures are not permitted.']],
  ['Follow-ups', ['Allow a reasonable time for a reply before following up.', 'A follow-up to a follow-up should be a meeting.']],
];
// [question, [answers], index of the right one]
export const QUIZ = [
  ['240 people have been copied on an email by mistake. One replies all asking to be removed. What should you do?',
    ['Reply all asking everyone to stop replying all.', 'Do not reply.', 'Forward it to your manager for visibility.'], 1],
  ['You are about to send a report. What should you check first?',
    ['That the report is attached.', 'That the font is the company font.', 'That your manager is in cc.'], 0],
  ['What should a subject line do?',
    ['Say "Quick question".', 'Be left empty so the email is read in full.', 'Describe the content of the email.'], 2],
  ['When should you set an out of office message?',
    ['When you are in the office.', 'When you are out of the office.', 'When you are in a meeting about the office.'], 1],
];
// Five slides and one question for round `round`.
export function trainRound(round = 0) {
  const r = Math.abs(round | 0);
  const slides = pick(SLIDES, r, TRAIN_SLIDES, 3).map(([head, bullets]) => ({ head, bullets }));
  const [question, answers, right] = QUIZ[r % QUIZ.length];
  return { slides, question, answers: answers.slice(), right };
}
