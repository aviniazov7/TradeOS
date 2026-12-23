// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEndButton, createLegend, createWatermark, legendEnd, setLegendSize } from './chartLegend';

const LOOK = { color: '#c8cdd6', background: 'rgba(0, 0, 0, 0.65)', width: 600 };
const line = (...texts) => texts.map((text) => ({ text }));
const ema = (value) => ({ key: 'a', name: 'EMA 50', values: [{ text: value, color: '#f59e0b' }] });
let host;
let size;

const spans = () => [...host.querySelectorAll('span')].map((s) => (s.dataset.label || '') + s.textContent);
const button = (label) => host.querySelector(`button[aria-label="${label}"]`);

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  size = { width: 200, height: 40 };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.height);
});
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('the words over a chart', () => {
  it('are a line for the candle and a row for each indicator', () => {
    const legend = createLegend(host, () => {});
    legend.show({ ...LOOK, lines: [[{ text: 'BTCUSDT · 5m', bold: true }, { label: 'C', text: '48,242.28', color: '#30d158' }]], list: [ema('48,167.21')] });
    expect(spans()).toEqual(['BTCUSDT · 5m', 'C48,242.28', 'EMA 50', '48,167.21']);
    expect(host.querySelectorAll('span')[1].style.color).toBe('#30d158');
    // A second line in a narrow window, and an indicator that was removed.
    legend.show({ ...LOOK, lines: [line('BTCUSDT · 5m'), line('O1', 'H2'), line('L3', 'C4')], list: [] });
    expect(spans()).toEqual(['BTCUSDT · 5m', 'O1', 'H2', 'L3', 'C4']);
    legend.show({ ...LOOK, lines: [line('BTCUSDT · 5m')], list: [] });
    expect(spans()).toEqual(['BTCUSDT · 5m']);
  });

  it('are changed in place, and measured only when they can take another room', () => {
    const legend = createLegend(host, () => {});
    const show = (price, value) => legend.show({ ...LOOK, lines: [line('BTCUSDT', price)], list: [ema(value)] });
    expect(show('48,242.28', '48,167.21')).toEqual({ width: 200, height: 40 });
    const [, price] = host.querySelectorAll('span');
    size = { width: 260, height: 40 };
    expect(show('48,242.99', '48,167.99')).toBeNull(); // as long as before
    expect(host.querySelectorAll('span')[1]).toBe(price);
    expect(price.textContent).toBe('48,242.99');
    expect(show('148,242.99', '48,167.99')).toEqual({ width: 260, height: 40 });
    expect(show('8,242.99', '48,167.99')).toBeNull(); // another length, and it takes the same room
  });

  it('change and remove an indicator, and the chart under them does not hear the press', () => {
    const onPress = vi.fn();
    const chart = vi.fn();
    for (const type of ['mousedown', 'click', 'dblclick', 'touchstart']) host.addEventListener(type, chart);
    const legend = createLegend(host, onPress);
    legend.show({ ...LOOK, lines: [], list: [ema('1')] });
    const press = (label) => {
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      button(label).dispatchEvent(down);
      button(label).click();
      return down.defaultPrevented; // the focus stays where the arrow keys move the simulation
    };
    expect(press('הגדרות EMA 50')).toBe(true);
    press('הסרת EMA 50');
    expect(onPress.mock.calls).toEqual([['a', 'edit'], ['a', 'remove']]);
    expect(chart).not.toHaveBeenCalled();
    // With other numbers it is called by its new name.
    legend.show({ ...LOOK, lines: [], list: [{ ...ema('1'), name: 'EMA 20' }] });
    expect(button('הסרת EMA 50')).toBeNull();
    expect(button('הסרת EMA 20')).not.toBeNull();
  });

  it('begin with a handle only when the window can be moved', () => {
    const legend = createLegend(host, () => {});
    expect(host.querySelector('[data-grip]')).toBeNull();
    legend.setGrip(true);
    legend.setGrip(true);
    expect(host.querySelectorAll('button[data-grip]')).toHaveLength(1);
    legend.setGrip(false);
    expect(host.querySelector('[data-grip]')).toBeNull();
  });

  it('tell what is drawn on the chart how far down they reach', () => {
    const chart = {};
    expect(legendEnd(chart, 10)).toBe(0);
    setLegendSize(chart, { width: 200, height: 58 });
    expect([legendEnd(chart, 10), legendEnd(chart, 199), legendEnd(chart, 200)]).toEqual([58, 58, 0]);
  });
});

it('writes the name of the chart behind its candles, as large as there is room for', () => {
  const mark = createWatermark(host);
  const box = host.firstElementChild;
  mark.show({ text: 'BTCUSDT, 5m', color: 'rgba(255, 255, 255, 0.07)', width: 900, height: 800 });
  expect([box.textContent, box.style.fontSize, box.getAttribute('aria-hidden')]).toEqual(['BTCUSDT, 5m', '88px', 'true']);
  mark.show({ text: 'BTCUSDT, 5m', color: '', width: 400, height: 90 });
  expect(box.style.fontSize).toBe('30px');
  mark.show({ text: '', color: '', width: 10, height: 10 });
  expect([box.textContent, box.style.fontSize]).toEqual(['', '16px']);
});

it('has a way back to the last candle while it is out of sight', () => {
  const back = vi.fn();
  const end = createEndButton(host, back);
  const node = button('לנר האחרון');
  expect(node.hidden).toBe(true);
  end.show(true);
  expect(node.hidden).toBe(false);
  node.click();
  expect(back).toHaveBeenCalledTimes(1);
  end.show(false);
  expect(node.hidden).toBe(true);
});
