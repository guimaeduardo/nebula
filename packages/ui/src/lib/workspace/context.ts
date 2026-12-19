import { getContext, setContext } from 'svelte';
import type { WorkspaceController } from './workspace.svelte.ts';

const WORKSPACE_CONTROLLER_KEY = Symbol('nebula.workspace-controller');

export function setWorkspaceController(controller: WorkspaceController): void {
  setContext(WORKSPACE_CONTROLLER_KEY, controller);
}

export function getWorkspaceController(): WorkspaceController {
  const controller = getContext<WorkspaceController | undefined>(WORKSPACE_CONTROLLER_KEY);
  if (!controller) {
    throw new Error('WorkspaceController não foi fornecido pelo layout raiz.');
  }
  return controller;
}
