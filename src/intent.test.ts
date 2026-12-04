import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS } from './domain';
import { parseIntent } from './intent';

describe('local intent parser', () => {
  it('understands the English default prompt and fullback constraint', () => {
    const result = parseIntent('Compare cutting inside, low crosses, cutbacks and recycling possession. Keep the right back behind the ball.', { ...DEFAULT_OPTIONS, holdFullback: false });
    expect(result.options.allowedActions).toEqual(['cross', 'cutin', 'cutback', 'recycle']);
    expect(result.options.holdFullback).toBe(true);
    expect(result.unsupported).toBe(false);
  });
  it('honors English exclusions and the retention objective', () => {
    const result = parseIntent('Do not cut inside. Prioritize keeping possession.', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).not.toContain('cutin');
    expect(result.options.objective).toBe('retain');
  });
  it('recognizes a back pass as an alternative to a cross', () => {
    const result = parseIntent('Compare a back pass and a low cross.', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).toEqual(['cross', 'recycle']);
  });
  it('separates an English exclusion from a positive alternative', () => {
    const result = parseIntent('Avoid cutting inside, but compare crossing and recycling possession. Allow the fullback to overlap.', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).toEqual(['cross', 'recycle']);
    expect(result.options.holdFullback).toBe(false);
  });
  it('compares only requested action families', () => {
    const result = parseIntent('比较内切射门和低平球传中', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).toEqual(['cross', 'cutin']);
    expect(result.unsupported).toBe(false);
  });
  it('does not turn a negated action into an allowed action', () => {
    const result = parseIntent('不要内切射门，优先保住球权', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).not.toContain('cutin');
    expect(result.options.objective).toBe('retain');
  });
  it('honors a fullback remaining behind the ball', () => {
    const result = parseIntent('右后卫保持在球后，比较传中和回做', { ...DEFAULT_OPTIONS, holdFullback: false });
    expect(result.options.holdFullback).toBe(true);
    expect(result.options.allowedActions).toEqual(['cross', 'recycle']);
  });
  it('does not pretend to understand unsupported language', () => {
    const result = parseIntent('分析一下他的心理状态', DEFAULT_OPTIONS);
    expect(result.unsupported).toBe(true);
    expect(result.options).toEqual(DEFAULT_OPTIONS);
  });
  it('rejects eliminating every supported action', () => {
    const result = parseIntent('不要传中，不要内切，不要倒三角，不要回做', DEFAULT_OPTIONS);
    expect(result.error).toBeTruthy();
  });
  it('distinguishes a negated clause from a positive alternative in the same sentence', () => {
    const result = parseIntent('不要内切但可以传中', DEFAULT_OPTIONS);
    expect(result.options.allowedActions).toEqual(['cross']);
  });
});
