import { describe, expect, it } from 'vitest';
import { GUIDES, GUIDE_SCREENS, guideById, guideOutline, guidesFor, nextScreen, resumeStep } from './index';

const tour = guideById('table-to-payment')!;

describe('GUIDES', () => {
  it('has unique ids', () => expect(new Set(GUIDES.map((g) => g.id)).size).toBe(GUIDES.length));
  it('only uses known screens, and every guide has steps', () => {
    for (const g of GUIDES) {
      expect(g.steps.length).toBeGreaterThan(0);
      for (const s of g.steps) expect(GUIDE_SCREENS).toContain(s.screen);
    }
  });
  it('uses an anchor once per guide and screen, so a tip never points at the wrong step', () => {
    for (const g of GUIDES) {
      const anchors = g.steps.flatMap((s) => (s.anchor ? [`${s.screen}:${s.anchor}`] : []));
      expect(new Set(anchors).size).toBe(anchors.length);
    }
  });
});

describe('guidesFor', () => {
  it('lists the guides that pass through a screen', () => {
    expect(guidesFor('pos').map((g) => g.id)).toEqual(['table-to-payment']);
    expect(guidesFor('day-close').map((g) => g.id)).toEqual(['close-shift']);
  });
});

describe('resumeStep', () => {
  it('stays on a step that belongs here', () => expect(resumeStep(tour, 1, 'floor')).toBe(1));
  it('moves on to the next step on this screen', () => {
    expect(resumeStep(tour, 2, 'pos')).toBe(3);
    expect(resumeStep(tour, 5, 'floor')).toBe(6);
  });
  it('waits, rather than skipping ahead, while the reader is still on the screen they are leaving', () => {
    expect(resumeStep(tour, 3, 'floor', true)).toBeUndefined();
    expect(resumeStep(tour, 3, 'pos', true)).toBe(3);
    expect(resumeStep(tour, 6, 'pos', true)).toBeUndefined();
    expect(resumeStep(tour, 6, 'floor', true)).toBe(6);
  });
  it('picks up further on when they come back or go straight to a later screen', () => {
    expect(resumeStep(tour, 3, 'floor')).toBe(6);
    expect(resumeStep(tour, 3, 'checkout', true)).toBe(7);
  });
  it('is not held back when the next step is on the same screen', () => expect(resumeStep(tour, 1, 'floor', true)).toBe(1));
  it('has nothing when no step is left here', () => expect(resumeStep(tour, 7, 'pos')).toBeUndefined());
  it('starts at the first step for a negative index', () => expect(resumeStep(tour, -3, 'floor')).toBe(0));
});

describe('nextScreen', () => {
  it('names the screen to go to when the next step is elsewhere', () => {
    expect(nextScreen(tour, 2)).toBe('pos');
    expect(nextScreen(tour, 1)).toBeUndefined();
    expect(nextScreen(tour, tour.steps.length - 1)).toBeUndefined();
  });
});

describe('guideOutline', () => {
  it('numbers the steps and names their screens', () => {
    const text = guideOutline(guideById('add-menu-item')!);
    expect(text.split('\n')[0]).toBe('เพิ่มเมนูใหม่');
    expect(text).toContain('2. กด “เพิ่มเมนู” (เมนูและราคา):');
  });
});
