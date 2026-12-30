import { getContext, setContext } from 'svelte';
import type { AuthController } from './AuthController.svelte.ts';

const AUTH_CONTROLLER_KEY = Symbol('nebula.auth-controller');

export function setAuthController(controller: AuthController): void {
  setContext(AUTH_CONTROLLER_KEY, controller);
}

export function getAuthController(): AuthController {
  const controller = getContext<AuthController | undefined>(AUTH_CONTROLLER_KEY);
  if (!controller) {
    throw new Error('AuthController não foi fornecido pelo layout raiz.');
  }
  return controller;
}
