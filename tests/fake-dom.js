/*
 * A very small stand-in for the browser document, just big enough to run the
 * three renderers in Node. Elements keep their children, classes and styles;
 * a canvas hands out a 2D context that accepts every drawing call and counts
 * them. Nothing is actually drawn: the tests look for errors, leaks and the
 * structure each renderer builds.
 */
'use strict';

const assert = require('node:assert/strict');

const CONTEXT_DEFAULTS = {
  globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000',
  lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'start',
  textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)', imageSmoothingEnabled: true, filter: 'none'
};

function makeContext2d(canvas) {
  const calls = {};
  const state = Object.assign({ canvas, calls }, CONTEXT_DEFAULTS);
  const gradient = { addColorStop() {} };
  const special = {
    measureText: (text) => ({ width: String(text).length * 7 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => gradient,
    getLineDash: () => [],
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(4, w * h * 4)) }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(4, w * h * 4)) })
  };
  return new Proxy(state, {
    get(target, key) {
      if (typeof key === 'symbol' || key in target) return target[key];
      const fn = special[key];
      return function (...args) {
        calls[key] = (calls[key] || 0) + 1;
        return fn ? fn(...args) : undefined;
      };
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}

/**
 * @param options { no2d: true } makes canvas.getContext('2d') return null,
 *                like a browser without Canvas support.
 */
function makeDocument(options) {
  options = options || {};
  const created = { total: 0, canvas: 0 };

  class ClassList {
    constructor(el) { this.el = el; }
    _list() { return this.el.className.split(/\s+/).filter(Boolean); }
    contains(c) { return this._list().includes(c); }
    add(c) { if (!this.contains(c)) this.el.className = this._list().concat(c).join(' '); }
    remove(c) { this.el.className = this._list().filter((x) => x !== c).join(' '); }
    toggle(c, on) { if (on === undefined ? !this.contains(c) : on) this.add(c); else this.remove(c); }
  }

  class Element {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.className = '';
      this.childNodes = [];
      this.parentNode = null;
      this.clientWidth = 0;
      this.clientHeight = 0;
      this.width = 300;
      this.height = 150;
      this.classList = new ClassList(this);
      this.listeners = {};
      const props = {};
      this.style = {
        transform: '',                // browsers report '' for a supported, unset property
        setProperty(name, value) { props[name] = value; },
        getPropertyValue(name) { return props[name] || ''; }
      };
      this._text = '';
      this._ctx = null;
    }
    get children() { return this.childNodes; }
    get textContent() { return this._text; }
    set textContent(v) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = [];
      this._text = String(v);
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    removeChild(child) {
      const i = this.childNodes.indexOf(child);
      assert.ok(i >= 0, 'removeChild called with a node that is not a child');
      this.childNodes.splice(i, 1);
      child.parentNode = null;
      return child;
    }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
    }
    /** Test helper: fire an event and report whether preventDefault was called. */
    dispatch(type) {
      const event = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      for (const fn of (this.listeners[type] || []).slice()) fn(event);
      return event;
    }
    listenerCount() { return Object.values(this.listeners).reduce((n, list) => n + list.length, 0); }
    getContext(kind) {
      if (this.tagName !== 'CANVAS' || kind !== '2d' || options.no2d) return null;
      if (!this._ctx) this._ctx = makeContext2d(this);
      return this._ctx;
    }
    _walk(fn) { for (const c of this.childNodes) { fn(c); c._walk(fn); } }
    querySelectorAll(selector) {
      const out = [];
      this._walk((n) => {
        if (selector[0] === '.' ? n.classList.contains(selector.slice(1)) : n.tagName === selector.toUpperCase()) out.push(n);
      });
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }

  return {
    created,
    createElement(tag) {
      created.total++;
      if (String(tag).toLowerCase() === 'canvas') created.canvas++;
      return new Element(tag);
    }
  };
}

/** Install a fake document as the global one and return it with a 1280x720 host element. */
function install(options) {
  const doc = makeDocument(options);
  globalThis.document = doc;
  const host = doc.createElement('div');
  host.clientWidth = 1280;
  host.clientHeight = 720;
  return { doc, host };
}

function uninstall() { delete globalThis.document; }

module.exports = { makeDocument, install, uninstall };
