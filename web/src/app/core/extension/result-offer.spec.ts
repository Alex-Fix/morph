import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ResultOffer } from './result-offer';

@Component({ selector: 'app-offering', template: '' })
class Offering {
  constructor() { inject(ResultOffer).offer('json', () => 'result'); }
}

describe('ResultOffer', () => {
  it('knows the result of a tool while it is on screen, and forgets it when the tool is left', () => {
    const offers = TestBed.inject(ResultOffer);
    expect(offers.resultOf('json')).toBeUndefined();
    const fixture = TestBed.createComponent(Offering);
    expect(offers.resultOf('json')?.()).toBe('result');
    expect(offers.resultOf('hash')).toBeUndefined();
    fixture.destroy();
    expect(offers.resultOf('json')).toBeUndefined();
  });
});
