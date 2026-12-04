// Stand-ins for <ha-card> and <ha-icon> so the card can be viewed outside Home Assistant.
import * as mdi from '../node_modules/@mdi/js/mdi.js';

const toKey = (name) =>
  'mdi' + name.replace(/^mdi:/, '').split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');

customElements.define('ha-card', class extends HTMLElement {
  connectedCallback() {
    Object.assign(this.style, {
      display: 'block', background: 'var(--ha-card-background)', borderRadius: '12px',
      border: '1px solid var(--divider-color)', fontFamily: 'Roboto, system-ui, sans-serif',
    });
  }
});

customElements.define('ha-icon', class extends HTMLElement {
  set icon(v) { this._icon = v; this.render(); }
  get icon() { return this._icon; }
  connectedCallback() { this.render(); }
  render() {
    const d = mdi[toKey(this._icon || '')] || mdi.mdiHelpCircleOutline;
    const s = 'var(--mdc-icon-size, 24px)';
    this.style.display = 'inline-flex';
    this.innerHTML = `<svg viewBox="0 0 24 24" style="width:${s};height:${s};fill:currentColor"><path d="${d}"/></svg>`;
  }
});
