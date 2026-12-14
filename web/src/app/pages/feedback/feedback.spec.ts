import { describe, expect, it } from 'vitest';
import { buildBody, draftProblem, MAX_MESSAGE, pageOf } from './feedback';

const draft = { kind: 'bug' as const, message: 'The JSON page drops my text.', contact: '' };

describe('feedback form rules', () => {
  it('accepts a normal message and trims it before sending', () => {
    expect(draftProblem(draft)).toBeNull();
    expect(buildBody({ ...draft, message: '  hello there friend  ', contact: ' a@b.c ' }, '0.1.0', '/json', '')).toEqual({
      kind: 'bug', message: 'hello there friend', contact: 'a@b.c', appVersion: '0.1.0', page: '/json', website: '',
    });
  });
  it('treats an empty contact as absent', () => {
    expect(buildBody(draft, '0.1.0', null, '').contact).toBeUndefined();
    expect(buildBody(draft, '0.1.0', null, '').page).toBeUndefined();
  });
  it('rejects messages that are too short or too long', () => {
    expect(draftProblem({ ...draft, message: '   short  ' })).toMatch(/at least/);
    expect(draftProblem({ ...draft, message: 'x'.repeat(MAX_MESSAGE + 1) })).toMatch(/under/);
    expect(draftProblem({ ...draft, message: 'x'.repeat(MAX_MESSAGE) })).toBeNull();
  });
  it('rejects control and text-direction characters but allows line breaks', () => {
    expect(draftProblem({ ...draft, message: 'line one\nline two is here' })).toBeNull();
    expect(draftProblem({ ...draft, message: 'bad \u0001 character here' })).toMatch(/control/);
    expect(draftProblem({ ...draft, message: 'spoofed \u202E text here' })).toMatch(/control/);
  });
  it('rejects a very long contact', () => {
    expect(draftProblem({ ...draft, contact: 'c'.repeat(201) })).toMatch(/contact/);
  });
  it('keeps only a plain first path segment as the page', () => {
    expect(pageOf('/json?x=1#y')).toBe('/json');
    expect(pageOf('/')).toBe('/');
    expect(pageOf('/color/extra')).toBe('/color');
    expect(pageOf('/Bad Page')).toBeNull();
    expect(pageOf(null)).toBeNull();
  });
});
