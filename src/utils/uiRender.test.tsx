import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../App';
import { LiveRatingGraphs } from '../components/LiveRatingGraphs';
import { VisitorFeedbackView } from '../components/VisitorFeedbackView';
import { WelcomeIntro } from '../components/WelcomeIntro';
import { getDefaultExhibitionSettings } from '../services/feedbackService';
import { applySubmissionToPublicStats, createEmptyPublicRatingStats } from './analytics';

test('WelcomeIntro renders welcome heading and school name', () => {
  const html = renderToStaticMarkup(
    <WelcomeIntro
      schoolName="Lakshmipat Singhania Public School"
      exhibitionTitle="Annual Science Exhibition 2026"
      projectName="Solar-Powered Water Purification & Optical Sensor Array"
    />,
  );
  assert.ok(html.includes('Welcome'));
  assert.ok(html.includes('Lakshmipat Singhania Public School'));
});

test('VisitorFeedbackView renders both star systems, custom written review, and bottom dual bar graphs', () => {
  const settings = getDefaultExhibitionSettings();
  const html = renderToStaticMarkup(
    <VisitorFeedbackView settings={settings} loadingSettings={false} />,
  );

  assert.ok(html.includes('1. Students Behaviour'));
  assert.ok(html.includes('2. Project Review'));
  assert.ok(html.includes('3. Overall impression'));
  assert.ok(html.includes('4. Custom Written Review'));
  assert.ok(html.includes('Exhibition Star Rating Breakdown'));
  assert.ok(html.includes('behaviour-bar-graph-card'));
  assert.ok(html.includes('project-bar-graph-card'));
});

test('LiveRatingGraphs updates displayed counts and averages accurately from stats', () => {
  let stats = createEmptyPublicRatingStats();
  stats = applySubmissionToPublicStats(stats, 5, 4);
  stats = applySubmissionToPublicStats(stats, 4, 5);

  const html = renderToStaticMarkup(<LiveRatingGraphs stats={stats} />);
  assert.ok(html.includes('Students Behaviour'));
  assert.ok(html.includes('Project Review'));
  assert.ok(html.includes('4.50'));
  assert.ok(html.includes('live-total-ratings-count'));
});

test('App renders footer cleanly', () => {
  const html = renderToStaticMarkup(<App />);
  assert.ok(html.includes('Lakshmipat Singhania Public School'));
});
