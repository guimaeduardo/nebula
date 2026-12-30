import type { Hono } from 'hono';

/**
 * Envolve o app em testes de rotas que não exercitam autenticação, injetando
 * um Bearer de override apenas quando a requisição não traz Authorization.
 */
export function appWithDefaultBearer(app: Hono, token: string): Hono {
  return new Proxy(app, {
    get(target, property, receiver) {
      if (property === 'request') {
        return (
          input: Parameters<Hono['request']>[0],
          init?: Parameters<Hono['request']>[1]
        ) => {
          const requestInit = init as RequestInit | undefined;
          const headers = new Headers(requestInit?.headers);
          if (!headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${token}`);
          }
          return target.request(input, { ...requestInit, headers });
        };
      }
      const value: unknown = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}
