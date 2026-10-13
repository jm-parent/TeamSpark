import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepFromTool } from './steps.mjs';

test('étapes déduites des appels d\'outils', () => {
  assert.equal(stepFromTool('skill', { skill: 'spark-gen' }), undefined);
  assert.equal(stepFromTool('skill', { skill: 'brag' }), 'plan');
  assert.equal(stepFromTool('skill', { skill: 'brag-slim' }), 'plan');
  assert.equal(stepFromTool('create', { path: '/data/jobs/x/brag-output/brag-plan.md' }), 'plan');
  assert.equal(stepFromTool('create', { path: '/data/jobs/x/brag-output/composition/index.html' }), 'video-compose');
  assert.equal(stepFromTool('view', { path: '/data/jobs/x/brag-output/composition/a.png' }), undefined);
  assert.equal(stepFromTool('bash', { command: 'cd c && hyperframes init composition' }), 'video-compose');
  assert.equal(stepFromTool('bash', { command: 'timeout 590 npx -y hyperframes@0.8.152 render --output ../brag.mp4' }), 'video-render');
  assert.equal(stepFromTool('bash', { command: 'ls' }), undefined);
});
