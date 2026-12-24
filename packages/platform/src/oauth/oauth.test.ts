import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN, afterSignIn, allowsRedirect, answerUrl, challengeOf, grantScopes, newSecret, readClientDocument, sameResource } from './index';

const ID = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const doc = { client_id: ID, client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], token_endpoint_auth_method: 'none' };

describe('readClientDocument', () => {
  it('reads the documents Claude and ChatGPT publish', () => {
    expect(readClientDocument(ID, doc)).toEqual({ id: ID, name: 'Claude', redirectUris: doc.redirect_uris });
    const gpt = 'https://chatgpt.com/oauth/client.json';
    expect(readClientDocument(gpt, {
      client_id: gpt, client_name: 'ChatGPT', redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
      token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    })?.name).toBe('ChatGPT');
  });
  it('refuses a document that is about another app, or needs a secret', () => {
    expect(readClientDocument(ID, { ...doc, client_id: 'https://evil.test/x' })).toBeNull();
    expect(readClientDocument(ID, { ...doc, token_endpoint_auth_method: 'client_secret_basic' })).toBeNull();
    for (const bad of [null, 'x', [], {}]) expect(readClientDocument(ID, bad)).toBeNull();
  });
  it('drops addresses that could run something or go unencrypted', () => {
    const uris = ['javascript:alert(1)', 'http://evil.test/cb', 'https://a:b@x.test', 'https://x.test/#a', 'data:text/html,x', 5];
    expect(readClientDocument(ID, { ...doc, redirect_uris: uris })).toBeNull();
  });
  it('cleans the name, and falls back to the address', () => {
    expect(readClientDocument(ID, { ...doc, client_name: ' Cla\u202Eude\n ' })?.name).toBe('Cla ude');
    expect(readClientDocument(ID, { ...doc, client_name: '' })?.name).toBe('claude.ai');
  });
});

it('sends back only to a published address, any port on the own computer', () => {
  const web = readClientDocument(ID, doc)!;
  expect(allowsRedirect(web, doc.redirect_uris[0]!)).toBe(true);
  for (const bad of ['https://claude.ai/api/mcp/auth_callback/../x', 'https://claude.ai/api/mcp/auth_callback?x=1', 'https://claude.ai:444/api/mcp/auth_callback', 'http://localhost/callback']) expect(allowsRedirect(web, bad)).toBe(false);
  const code = readClientDocument(ID, { ...doc, redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'] })!;
  expect(allowsRedirect(code, 'http://localhost:3118/callback')).toBe(true);
  expect(allowsRedirect(code, 'http://127.0.0.1:9/callback')).toBe(true);
  for (const bad of ['http://localhost:3118/other', 'http://localhost.evil.test/callback', 'https://localhost/callback']) expect(allowsRedirect(code, bad)).toBe(false);
});

it('scopes: what was asked of what there is', () => {
  expect(grantScopes(undefined)).toEqual(['shop.read']);
  expect(grantScopes('shop.read offline_access')).toEqual(['shop.read']);
  expect(grantScopes('promo.write')).toEqual(['shop.read', 'promo.write']);
  expect(grantScopes('email')).toBeNull();
});

it('knows its own address', () => {
  expect(sameResource('https://APP.test/api/mcp/', 'https://app.test/api/mcp')).toBe(true);
  expect(sameResource('https://app.test/api', 'https://app.test/api/mcp')).toBe(false);
  expect(sameResource('x', 'https://app.test/api/mcp')).toBe(false);
});

it('adds the answer to the address', () => expect(answerUrl('https://a.test/cb?x=1', { code: 'a b', state: undefined })).toBe('https://a.test/cb?x=1&code=a+b'));

it('PKCE matches the example in RFC 7636', async () =>
  expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'));

it('after signing in, only the consent page or home', () => {
  expect(afterSignIn('/oauth/authorize?client_id=x&state=%2F')).toBe('/oauth/authorize?client_id=x&state=%2F');
  for (const bad of [null, '', '//evil.test', 'https://evil.test/oauth/authorize?', '/oauth/authorize/../x?', '/admin', '/oauth/authorize?'.padEnd(5000, 'x')]) expect(afterSignIn(bad)).toBe('/home');
});

it('tokens have a shape', () => expect(newSecret('rma')).toMatch(ACCESS_TOKEN));
