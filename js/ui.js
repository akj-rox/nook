/* Nook — small DOM helpers shared by every panel. User text always goes in via textContent. */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  /**
   * el('button.btn.primary', { onclick, title }, 'Start') -> HTMLElement
   * Children may be strings, nodes, arrays or null.
   */
  function el(spec, attrs, ...children) {
    const [tag, ...classes] = spec.split('.');
    const node = document.createElement(tag || 'div');
    if (classes.length) node.className = classes.join(' ');
    applyAttrs(node, attrs);
    appendAll(node, children);
    return node;
  }

  function svg(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
    appendAll(node, children);
    return node;
  }

  function applyAttrs(node, attrs) {
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') {
        // custom properties (--x) need setProperty; plain assignment ignores them
        Object.entries(v).forEach(([prop, val]) => (prop.startsWith('--') ? node.style.setProperty(prop, val) : (node.style[prop] = val)));
      }
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
      else if (k in node && k !== 'list') node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    });
  }

  function appendAll(node, children) {
    children.flat(Infinity).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
  }

  function mount(container, ...children) {
    container.replaceChildren();
    appendAll(container, children);
  }

  const MESSAGE_MS = 4000;
  const QUESTION_MS = 12000;
  let toastTimer = 0;
  let question = null; // the toast with buttons that is still waiting for an answer

  function showToast(message, actions, ms, then) {
    const box = document.getElementById('toast');
    mount(box, el('span', null, message), actions.map((a) =>
      el('button.chip', { onclick: () => { question = null; box.classList.remove('show'); a.run(); } }, a.label)));
    box.classList.add('show');
    clearTimeout(toastTimer);
    if (Number.isFinite(ms)) toastTimer = setTimeout(then, ms);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    question = null;
    document.getElementById('toast').classList.remove('show');
  }

  const showQuestion = () => showToast(question.message, question.actions, question.ms, hideToast);

  /** A short message, or a question with buttons. A message never costs you an unanswered question: it comes back after.
      ms: how long a question waits (Infinity = until it is answered or dropped with dropQuestion(tag)). */
  function toast(message, actions, { ms = QUESTION_MS, tag = '' } = {}) {
    if (actions && actions.length) {
      question = { message, actions, ms, tag };
      showQuestion();
      return;
    }
    showToast(message, [], MESSAGE_MS, question ? showQuestion : hideToast);
  }

  /** Take back a waiting question, if it is still the one with this tag. */
  function dropQuestion(tag) {
    if (question && question.tag === tag) hideToast();
  }

  const pad = (n) => String(n).padStart(2, '0');
  const fmtClock = (ms) => {
    const total = Math.ceil(ms / 1000);
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  };
  const fmtMinutes = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${pad(min % 60)}m` : `${min}m`);
  const dayKey = (d) => {
    const date = d instanceof Date ? d : new Date(d);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  window.Nook = window.Nook || {};
  Object.assign(window.Nook, { el, svg, mount, toast, dropQuestion, fmtClock, fmtMinutes, dayKey, pad });
})();
