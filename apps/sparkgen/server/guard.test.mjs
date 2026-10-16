import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createGuard } from './guard.mjs';

const jobDir = resolve(join(homedir(), 'sg-test-job'));
const skillsDir = join(homedir(), '.agents', 'skills');
const { guard } = createGuard({ jobDir, skillsDir });

test('commandes de rendu autorisées, réseau et sous-shell refusés', () => {
  assert.equal(guard({ kind: 'shell', fullCommandText: 'ls composition' }).kind, 'approve-once');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'npx --yes hyperframes render' }).kind, 'approve-once');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'curl http://example.com' }).kind, 'reject');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'echo $(whoami)' }).kind, 'reject');
});

test('lecture et écriture bornées au dossier du job et aux skills', () => {
  assert.equal(guard({ kind: 'write', path: 'video.mp4' }).kind, 'approve-once');
  assert.equal(guard({ kind: 'write', path: join(jobDir, '..', 'autre', 'x.html') }).kind, 'reject');
  assert.equal(guard({ kind: 'read', path: join(skillsDir, 'hyperframes', 'SKILL.md') }).kind, 'approve-once');
  assert.equal(guard({ kind: 'read', path: join(jobDir, '..', '..', 'secret.txt') }).kind, 'reject');
});

test('commandes qui sortent du dossier du job refusées', () => {
  assert.equal(guard({ kind: 'shell', fullCommandText: 'npx --yes hyperframes render --output video.mp4' }).kind, 'approve-once');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'cd ../.. && npx --yes hyperframes render' }).kind, 'reject');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'npx --yes hyperframes render --output C:\\Devs\\TeamSpark\\apps\\video.mp4' }).kind, 'reject');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'npx --yes hyperframes render --output /tmp/video.mp4' }).kind, 'reject');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'cp video.mp4 ~/video.mp4' }).kind, 'reject');
  assert.equal(guard({ kind: 'shell', fullCommandText: 'cp video.mp4 $env:USERPROFILE\\v.mp4' }).kind, 'reject');
});

test('URL et serveurs MCP refusés', () => {
  assert.equal(guard({ kind: 'url', fullCommandText: 'https://example.com' }).kind, 'reject');
  assert.equal(guard({ kind: 'mcp' }).kind, 'reject');
});
