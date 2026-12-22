import { describe, expect, it } from 'vitest';
import { baht } from './money';
import { checkModifierChoice, chosenModifiers, groupRule, modifierKey, modifiersPrice, toggleModifier, withModifiers, type ModifierGroup } from './modifiers';

const sweet: ModifierGroup = {
  id: 'g1', name: 'ความหวาน', minSelect: 1, maxSelect: 1,
  options: [{ id: 'a', name: 'หวานปกติ', price: 0 }, { id: 'b', name: 'หวานน้อย', price: 0 }],
};
const topping: ModifierGroup = {
  id: 'g2', name: 'ท็อปปิ้ง', minSelect: 0, maxSelect: 2,
  options: [{ id: 'x', name: 'ไข่ดาว', price: baht(10) }, { id: 'y', name: 'ไข่เจียว', price: baht(15) }, { id: 'z', name: 'กุ้ง', price: baht(30) }],
};

describe('modifiers', () => {
  it('describes each group rule', () => {
    expect(groupRule(sweet)).toBe('เลือก 1 อย่าง');
    expect(groupRule(topping)).toBe('ไม่บังคับ เลือกได้ถึง 2');
    expect(groupRule({ minSelect: 1, maxSelect: 3 })).toBe('เลือก 1-3 อย่าง');
  });

  it('checks min and max per group, like the database', () => {
    expect(checkModifierChoice([sweet, topping], [])).toEqual({ g1: 'ความหวาน: เลือก 1 อย่าง' });
    expect(checkModifierChoice([sweet, topping], ['b', 'x', 'y', 'z'])).toEqual({ g2: 'ท็อปปิ้ง: ไม่บังคับ เลือกได้ถึง 2' });
    expect(checkModifierChoice([sweet, topping], ['b', 'x'])).toEqual({});
  });

  it('single-choice groups swap; multi-choice groups stop at the maximum', () => {
    expect(toggleModifier(sweet, ['a'], 'b')).toEqual(['b']);
    expect(toggleModifier(sweet, ['b'], 'b')).toEqual([]);
    expect(toggleModifier(topping, ['a', 'x', 'y'], 'z')).toEqual(['a', 'x', 'y']);
    expect(toggleModifier(topping, ['a', 'x'], 'z')).toEqual(['a', 'x', 'z']);
  });

  it('prices, names and keys a choice', () => {
    const mods = chosenModifiers([sweet, topping], ['z', 'b', 'x']);
    expect(mods.map((m) => m.name)).toEqual(['หวานน้อย', 'ไข่ดาว', 'กุ้ง']);
    expect(modifiersPrice(mods)).toBe(baht(40));
    expect(withModifiers('ข้าวผัด', mods)).toBe('ข้าวผัด · หวานน้อย, ไข่ดาว, กุ้ง');
    expect(withModifiers('ข้าวผัด', [])).toBe('ข้าวผัด');
    expect(modifierKey(mods)).toBe(modifierKey([...mods].reverse()));
  });
});
