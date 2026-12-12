import { css } from 'lit';

export const styles = css`
  :host {
    --eec-solar: var(--energy-solar-color, #ff9800);
    --eec-grid: var(--energy-grid-consumption-color, #488fc2);
    --eec-low-carbon: var(--energy-non-fossil-color, #0f9d58);
    --eec-water: var(--energy-water-color, #00bcd4);
    --eec-device: var(--energie-eau-device-color, #8353d1);
    --eec-others: var(--secondary-text-color, #6b6f76);
    --eec-home: var(--primary-text-color, #4a4f57);
    --eec-idle: var(--divider-color, rgba(127, 127, 127, 0.3));
    --eec-quiet: var(--secondary-text-color, #6b6f76);
    --eec-bg: var(--ha-card-background, var(--card-background-color, #fff));
    display: block;
    height: 100%;
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
  }
  ha-card {
    display: block;
    position: relative;
    height: 100%;
    min-height: 376px;
    overflow: hidden;
    box-sizing: border-box;
  }
  .canvas {
    position: absolute;
    inset: 0;
  }
  svg.flows {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .flow {
    fill: none;
    stroke-width: 1.5;
  }
  .flow.idle {
    stroke: var(--eec-idle);
  }
  .flow.active {
    opacity: 0.55;
  }
  .flow.dashed {
    stroke-dasharray: 4 4;
  }
  @media (prefers-reduced-motion: reduce) {
    .dot {
      display: none;
    }
  }
  .header {
    position: absolute;
    top: 12px;
    left: 16px;
    right: 16px;
    font-size: 13px;
    color: var(--eec-quiet);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .header .title {
    color: var(--primary-text-color);
    font-weight: 500;
    font-size: 15px;
  }
  .node {
    position: absolute;
    transform: translate(-50%, -50%);
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid var(--c);
    background: var(--eec-bg);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    cursor: pointer;
    color: var(--primary-text-color);
    padding: 0;
    /* font first: it resets line-height, and the dashboard's own (1.5 or more) does not fit a 60 px circle. */
    font: inherit;
    font-size: 14px;
    line-height: 1.15;
  }
  .node:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 4px;
  }
  .node.static {
    cursor: default;
  }
  .node.dashed {
    border-style: dashed;
  }
  .node ha-icon {
    --mdc-icon-size: 20px;
    display: flex;
    line-height: 0;
    color: var(--c);
    margin-bottom: 2px;
  }
  .node.small ha-icon {
    margin: 0;
  }
  .node b {
    font-weight: 500;
    font-size: 14px;
    line-height: 1.15;
    white-space: nowrap;
  }
  .node small {
    font-size: 12px;
    line-height: 1.15;
    color: var(--eec-quiet);
    white-space: nowrap;
  }
  .label {
    position: absolute;
    transform: translateX(-50%);
    font-size: 13px;
    line-height: 18px;
    padding: 0 6px;
    color: var(--eec-quiet);
    background: var(--eec-bg);
    white-space: nowrap;
  }
  .low-carbon {
    position: absolute;
    transform: translateX(-50%);
    font-size: 12px;
    line-height: 1.3;
    color: var(--eec-low-carbon);
    text-align: center;
    white-space: nowrap;
    font-weight: 500;
  }
  .mix {
    position: absolute;
    transform: translateX(-50%);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    display: flex;
    gap: 6px;
  }
  .dname {
    position: absolute;
    transform: translateY(-50%);
    font-size: 13px;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--primary-text-color);
  }
  .dname span {
    display: block;
    color: var(--eec-quiet);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  svg.flows .hub {
    fill: var(--eec-home);
  }
  svg.pie {
    position: absolute;
    overflow: visible;
  }
  svg.pie .slice {
    cursor: pointer;
    pointer-events: visibleStroke;
  }
  svg.pie .slice:hover {
    opacity: 0.8;
  }
  .legend-row {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 2px;
    box-sizing: border-box;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 13px;
    line-height: 1.2;
    text-align: left;
    cursor: pointer;
  }
  .legend-row:hover {
    background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
  }
  .legend-row:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
  }
  .legend-row i {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
  }
  .legend-row i.dashed {
    background: none;
    border: 2px dashed var(--c);
    box-sizing: border-box;
  }
  .lname {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lval {
    flex: none;
    color: var(--eec-quiet);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .narrow .legend-row {
    font-size: 12px;
    gap: 6px;
  }
  .narrow .lval {
    font-size: 11px;
  }
  .narrow .node ha-icon {
    --mdc-icon-size: 16px;
    margin-bottom: 1px;
  }
  .narrow .node b {
    font-size: 12px;
  }
  .narrow .node small,
  .narrow .dname span {
    font-size: 11px;
  }
  .narrow .dname {
    font-size: 12px;
  }
  .narrow .low-carbon {
    font-size: 11px;
  }
  .narrow .mix {
    display: none;
  }
`;
