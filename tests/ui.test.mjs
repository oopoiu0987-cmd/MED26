// SSR, DOM-lifecycle fakes, and real Tailwind/PostCSS output; not a visual-browser test.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { resolveConfig } from 'vite';

mkdirSync('node_modules/.tmp', { recursive: true });
const temporary = mkdtempSync(resolve('node_modules/.tmp/ui-test-'));
after(() => rmSync(temporary, { recursive: true, force: true }));
const compiled = resolve(temporary, 'components.mjs');
await build({
  stdin: {
    contents: `import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { StaticRouter } from 'react-router-dom';
      import Button from './src/components/Button';
      import Breadcrumbs from './src/components/Breadcrumbs';
      import ConfirmDialog from './src/components/ConfirmDialog';
      export { activateModal } from './src/components/Modal';
      export function buttonMarkup(props) { return renderToStaticMarkup(<StaticRouter location="/"><Button {...props}>فتح</Button></StaticRouter>); }
      export function crumbsMarkup(items) { return renderToStaticMarkup(<StaticRouter location="/"><Breadcrumbs items={items}/></StaticRouter>); }
      export function confirmation(props) { return ConfirmDialog({title:'تأكيد',message:'رسالة',confirmLabel:'حذف',onConfirm(){},onCancel(){},...props}); }`,
    resolveDir: process.cwd(), sourcefile: 'ui-test-entry.tsx', loader: 'tsx',
  },
  outfile: compiled, bundle: true, packages: 'external', platform: 'node', format: 'esm', jsx: 'automatic',
  define: { 'import.meta.env.BASE_URL': '"/MED26/"' },
});
const components = await import(pathToFileURL(compiled).href);
const cssSource = readFileSync(process.env.MED26_CSS_TEST_SOURCE || 'src/index.css', 'utf8');
const css = (await postcss([tailwindcss()]).process(cssSource, { from: resolve('src/index.css') })).root;

function tokens(selector) {
  const result = {};
  css.walkRules(selector, (rule) => rule.walkDecls((decl) => { result[decl.prop] = decl.value; }));
  return result;
}
function luminance(rgb) {
  const values = rgb.split(/\s+/).map(Number).map((value) => {
    const n = value / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
  });
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

test('accent controls meet 4.5:1 text contrast in both themes', () => {
  for (const selector of [':root', ':root.dark']) {
    const t = tokens(selector), value = contrast(t['--accent'], t['--accent-fg']);
    assert.ok(value >= 4.5, `${selector} contrast ${value.toFixed(2)}:1`);
    console.log(`${selector}: accent text contrast ${value.toFixed(2)}:1`);
  }
});

test('Tailwind does not conflict with a hard-coded .bg-accent base override', () => {
  const lightOverride = [];
  css.walkRules(':root:not(.dark) .bg-accent', (rule) => lightOverride.push(rule));
  assert.equal(lightOverride.length, 0);
  let selected;
  css.walkRules((rule) => {
    if (rule.selector.includes('.glass-control.bg-accent:hover')) selected = rule;
  });
  assert.ok(selected, 'selected glass hover requires an explicit preserved background');
  const values = Object.fromEntries(selected.nodes.filter((node) => node.type === 'decl').map((decl) => [decl.prop, decl.value]));
  assert.equal(values.background, 'rgb(var(--accent))');
  assert.equal(values.color, 'rgb(var(--accent-fg))');
});

test('Button forwards accessible/router link props and retains native button attributes', () => {
  const link = components.buttonMarkup({ to: '/subjects', 'aria-label': 'مواد', title: 'عنوان', target: '_blank', rel: 'noreferrer' });
  assert.match(link, /aria-label="مواد"/); assert.match(link, /title="عنوان"/);
  assert.match(link, /href="\/subjects"/); assert.match(link, /target="_blank"/);
  const button = components.buttonMarkup({ disabled: true, type: 'submit', name: 'save' });
  assert.match(button, /type="submit"/); assert.match(button, /disabled=""/);
  assert.match(button, /name="save"/); assert.doesNotMatch(button, /variant=/);
});

test('breadcrumb marks exactly the current page, with a usable accessible navigation label', () => {
  const html = components.crumbsMarkup([{ label: 'الرئيسية', to: '/' }, { label: 'المواد', to: '/subjects' }, { label: 'الدرس' }]);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /aria-label="مسار التنقل"/);
});

test('confirmation explicitly chooses cancel as its safe initial focus and disables close while busy', () => {
  const modal = components.confirmation({ busy: true });
  assert.equal(modal.props.closeDisabled, true);
  const buttons = modal.props.children.props.children[1].props.children;
  assert.equal(buttons[0].props['data-modal-autofocus'], true);
  assert.equal(buttons[0].props.children, 'إلغاء');
  assert.equal(buttons[1].props['data-modal-autofocus'], undefined);
});

class Element {
  constructor(name, { tabIndex = 0, auto = false, inert = false } = {}) {
    Object.assign(this, { name, tabIndex, auto, inert, isConnected: true, style: {}, children: [], parentElement: null });
  }
  add(element) { this.children.push(element); element.parentElement = this; return element; }
  contains(element) { return element === this || this.children.some((child) => child.contains(element)); }
  querySelectorAll() { return this.children; }
  getClientRects() { return [1]; }
  hasAttribute(name) { return name === 'data-modal-autofocus' && this.auto; }
  closest() { for (let element = this; element; element = element.parentElement) if (element.inert) return element; return null; }
  focus() { globalThis.document.activeElement = this; }
}

test('actual modal DOM lifecycle: nested Escape, initial focus, Tab, inert preservation, scrolling and focus restore', () => {
  const originalDocument = globalThis.document, originalHTMLElement = globalThis.HTMLElement;
  const listeners = new Map();
  const body = new Element('body'), root = body.add(new Element('root')), alreadyInert = body.add(new Element('already-inert', { inert: true }));
  const trigger = root.add(new Element('trigger'));
  const layer1 = body.add(new Element('layer1')), dialog1 = layer1.add(new Element('dialog1', { tabIndex: -1 }));
  const close1 = dialog1.add(new Element('close1')), cancel1 = dialog1.add(new Element('cancel1', { auto: true }));
  let closeOuter = 0, closeInner = 0;
  globalThis.HTMLElement = Element;
  globalThis.document = {
    body, activeElement: trigger,
    addEventListener: (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener: (name, fn) => listeners.get(name)?.delete(fn),
  };
  body.style.overflow = 'auto';
  const key = (name, shiftKey = false) => {
    let prevented = false;
    const event = { key: name, shiftKey, preventDefault() { prevented = true; }, stopPropagation() {} };
    for (const fn of [...(listeners.get('keydown') || [])]) fn(event);
    return prevented;
  };
  let cleanup1, cleanup2;
  try {
    cleanup1 = components.activateModal(dialog1, () => { closeOuter++; });
    assert.equal(document.activeElement, cancel1);
    assert.equal(root.inert, true); assert.equal(alreadyInert.inert, true);
    assert.equal(body.style.overflow, 'hidden');
    assert.equal(key('Tab'), true); assert.equal(document.activeElement, close1);
    document.activeElement = dialog1;
    assert.equal(key('Tab', true), true); assert.equal(document.activeElement, cancel1);
    const layer2 = body.add(new Element('layer2')), dialog2 = layer2.add(new Element('dialog2', { tabIndex: -1 }));
    const cancel2 = dialog2.add(new Element('cancel2', { auto: true }));
    cleanup2 = components.activateModal(dialog2, () => { closeInner++; });
    assert.equal(layer1.inert, true); assert.equal(layer2.inert, false);
    assert.equal(document.activeElement, cancel2);
    key('Escape'); assert.equal(closeOuter, 0); assert.equal(closeInner, 1);
    cleanup2(); cleanup2 = null;
    assert.equal(body.style.overflow, 'hidden'); assert.equal(document.activeElement, cancel1);
    key('Escape'); assert.equal(closeOuter, 1);
    cleanup1(); cleanup1 = null;
    assert.equal(body.style.overflow, 'auto'); assert.equal(root.inert, false);
    assert.equal(alreadyInert.inert, true); assert.equal(document.activeElement, trigger);
  } finally {
    cleanup2?.(); cleanup1?.(); globalThis.document = originalDocument; globalThis.HTMLElement = originalHTMLElement;
  }
});

test('manifest uses relative deployment-safe URLs and real 192/512 square icons', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  for (const base of ['https://test.invalid/', 'https://test.invalid/MED26/', 'https://test.invalid/another/']) {
    const scope = new URL(manifest.scope, base).href;
    assert.ok(new URL(manifest.start_url, base).href.startsWith(scope));
    assert.equal(scope, base);
    for (const icon of manifest.icons) assert.ok(new URL(icon.src, base).href.startsWith(base));
  }
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((entry) => entry.sizes === `${size}x${size}`);
    assert.ok(icon);
    const png = readFileSync(`public/${icon.src}`);
    assert.equal(png.readUInt32BE(16), size); assert.equal(png.readUInt32BE(20), size);
  }
});

test('simultaneous nested mount remains child-topmost even when its effect runs first', () => {
  const originalDocument = globalThis.document, originalHTMLElement = globalThis.HTMLElement;
  const body = new Element('body'), root = body.add(new Element('root'));
  const trigger = root.add(new Element('trigger'));
  const outerLayer = body.add(new Element('outer')), outer = outerLayer.add(new Element('outer-dialog', { tabIndex: -1 }));
  outer.add(new Element('outer-close'));
  const innerLayer = body.add(new Element('inner')), inner = innerLayer.add(new Element('inner-dialog', { tabIndex: -1 }));
  const cancel = inner.add(new Element('inner-cancel', { auto: true }));
  const keys = new Set(); let outerClosed = 0, innerClosed = 0;
  globalThis.HTMLElement = Element;
  globalThis.document = { body, activeElement: trigger,
    addEventListener(name, fn) { if (name === 'keydown') keys.add(fn); },
    removeEventListener(name, fn) { if (name === 'keydown') keys.delete(fn); },
  };
  let cleanupOuter, cleanupInner;
  try {
    cleanupInner = components.activateModal(inner, () => { innerClosed++; }, 1);
    cleanupOuter = components.activateModal(outer, () => { outerClosed++; }, 0);
    assert.equal(document.activeElement, cancel);
    assert.equal(outerLayer.inert, true); assert.equal(innerLayer.inert, false);
    const event = { key: 'Escape', preventDefault() {}, stopPropagation() {} };
    for (const fn of keys) fn(event);
    assert.equal(innerClosed, 1); assert.equal(outerClosed, 0);
  } finally {
    cleanupOuter?.(); cleanupInner?.(); globalThis.document = originalDocument; globalThis.HTMLElement = originalHTMLElement;
  }
});

test('Vite respects explicit production/preview context and normalizes base without exposing secrets', async () => {
  const original = { base: process.env.VITE_BASE, context: process.env.VITE_DEPLOY_CONTEXT, netlify: process.env.CONTEXT };
  try {
    process.env.VITE_BASE = '/MED26'; process.env.VITE_DEPLOY_CONTEXT = 'production'; process.env.CONTEXT = 'deploy-preview';
    const config = await resolveConfig({ configFile: 'vite.config.ts' }, 'build', 'production');
    assert.equal(config.base, '/MED26/');
    assert.equal(config.define['import.meta.env.VITE_DEPLOY_CONTEXT'], '"production"');
    assert.deepEqual(Object.keys(config.define), ['import.meta.env.VITE_DEPLOY_CONTEXT']);
    process.env.VITE_BASE = 'https://outside.invalid/';
    await assert.rejects(() => resolveConfig({ configFile: 'vite.config.ts' }, 'build', 'production'), /VITE_BASE/);
  } finally {
    for (const [key, value] of [['VITE_BASE', original.base], ['VITE_DEPLOY_CONTEXT', original.context], ['CONTEXT', original.netlify]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
