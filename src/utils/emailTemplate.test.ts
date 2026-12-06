import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_EMAILS,
  EMAILJS_HTML_TEMPLATE,
  buildEmailJsParams,
  buildNotificationRecipientList,
  resolveEmailJsConfig,
} from './emailTemplate';

test('resolveEmailJsConfig ignores placeholder strings and resolves real credentials', () => {
  const unconfigured = resolveEmailJsConfig(
    {
      emailjsServiceId: 'YOUR_EMAILJS_SERVICE_ID',
      emailjsTemplateId: '',
      emailjsPublicKey: 'PLACEHOLDER_KEY',
    },
    { teacherEmail: 'YOUR_SCIENCE_TEACHER_EMAIL@school.edu' },
    {},
  );
  assert.equal(unconfigured.isConfigured, false);
  assert.equal(unconfigured.teacherEmail, DEFAULT_NOTIFICATION_EMAILS[0]);

  const configured = resolveEmailJsConfig(
    {
      emailjsServiceId: 'service_expo123',
      emailjsTemplateId: 'template_fb456',
      emailjsPublicKey: 'pk_live_abc789',
    },
    { teacherEmail: 'science.teacher@school.edu' },
    {},
  );
  assert.equal(configured.isConfigured, true);
  assert.equal(configured.serviceId, 'service_expo123');
  assert.equal(configured.teacherEmail, 'science.teacher@school.edu');
});

test('buildNotificationRecipientList always includes akshatsrivastava472@gmail.com and rasmitac4@gmail.com without duplicates', () => {
  const list = buildNotificationRecipientList('akshatsrivastava472@gmail.com');
  assert.deepEqual(list, ['akshatsrivastava472@gmail.com', 'rasmitac4@gmail.com']);

  const extraList = buildNotificationRecipientList('teacher@school.edu');
  assert.deepEqual(extraList, [
    'akshatsrivastava472@gmail.com',
    'rasmitac4@gmail.com',
    'teacher@school.edu',
  ]);
});

test('buildEmailJsParams populates dual rating fields and review summary', () => {
  const params = buildEmailJsParams({
    feedbackId: 'EXH-2026-XY123456',
    schoolName: 'Lakshmipat Singhania Public School',
    projectName: 'Smart Hydroponics Lab',
    visitorName: '',
    rating: 5,
    behaviourRating: 5,
    projectRating: 4,
    category: 'Good',
    comment: 'Very clear demonstration of nutrient recycling.',
    submittedAt: new Date('2026-12-05T14:30:00Z'),
    teacherEmail: 'teacher@school.edu',
  });

  assert.equal(params.visitor_name, 'Anonymous Visitor');
  assert.equal(params.project_name, 'Smart Hydroponics Lab');
  assert.equal(params.behaviour_rating, '5 / 5');
  assert.equal(params.behaviour_stars_visual, '★★★★★');
  assert.equal(params.project_rating, '4 / 5');
  assert.equal(params.project_stars_visual, '★★★★☆');
  assert.equal(params.feedback_category, 'Good');
  assert.equal(params.feedback_id, 'EXH-2026-XY123456');
  assert.ok(params.to_email.includes('akshatsrivastava472@gmail.com'));
  assert.ok(params.to_email.includes('rasmitac4@gmail.com'));
  assert.ok(params.review_summary.includes('Students Behaviour: 5/5'));
  assert.ok(params.review_summary.includes('Project Review: 4/5'));
});

test('EMAILJS_HTML_TEMPLATE contains all expected EmailJS handlebars placeholders', () => {
  const expectedPlaceholders = [
    '{{school_name}}',
    '{{project_name}}',
    '{{visitor_name}}',
    '{{star_rating}}',
    '{{rating_stars_visual}}',
    '{{behaviour_rating}}',
    '{{behaviour_stars_visual}}',
    '{{project_rating}}',
    '{{project_stars_visual}}',
    '{{feedback_category}}',
    '{{comments}}',
    '{{submitted_at}}',
    '{{feedback_id}}',
  ];
  for (const token of expectedPlaceholders) {
    assert.ok(EMAILJS_HTML_TEMPLATE.includes(token), `Missing template placeholder ${token}`);
  }
});
