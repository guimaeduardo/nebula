import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProjectManifest } from '@nebula/shared';
import { chooseNextProject, canDeleteProject } from '../src/lib/workspace/projectDeletion.ts';
import type { Project } from '../src/lib/workspace/workspaceRepository.ts';

function project(slug: string): Project {
  const manifest: ProjectManifest = {
    version: 1,
    name: slug,
    icon: null,
    color: null,
    theme: null,
    createdAt: '2026-12-22T12:00:00.000Z'
  };
  return { slug, manifest };
}

const projects = [project('alfa'), project('beta'), project('gama')];

test('impede excluir o último setor ou um slug inexistente', () => {
  assert.equal(canDeleteProject([], 'alfa'), false);
  assert.equal(canDeleteProject([project('alfa')], 'alfa'), false);
  assert.equal(canDeleteProject(projects, 'alfa'), true);
  assert.equal(canDeleteProject(projects, 'inexistente'), false);
});

test('escolhe o próximo setor ou o anterior quando o excluído é o último', () => {
  assert.equal(chooseNextProject(projects, 'alfa')?.slug, 'beta');
  assert.equal(chooseNextProject(projects, 'beta')?.slug, 'gama');
  assert.equal(chooseNextProject(projects, 'gama')?.slug, 'beta');
  assert.equal(chooseNextProject([project('alfa')], 'alfa'), null);
  assert.equal(chooseNextProject(projects, 'inexistente'), null);
});
