'use client';

import { Minus, Plus, Trash2, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import {
  DRINK_PRESETS,
  matchingPresetIndex,
  drinkCategorySchema,
  type DrinkPreset,
  type PlanSetupMode,
} from '@dwd/core';
import { Button } from '@/components/ui/button';
import styles from './plan-editor.module.css';
import { newPlanItem, type PlanDraftItem } from './plan-draft';

export { draftItemsFromPlan, materializePlanDraft, newPlanItem } from './plan-draft';
export type { PlanDraftItem } from './plan-draft';

export function PlanEditor({
  items,
  onChange,
  mode = items.length === 0 ? 'water_only' : 'drinks',
  onModeChange,
}: {
  items: PlanDraftItem[];
  onChange: (items: PlanDraftItem[]) => void;
  mode?: PlanSetupMode;
  onModeChange?: (mode: PlanSetupMode) => void;
  compact?: boolean;
}) {
  const radioGroup = useId();
  const editor = useRef<HTMLDivElement>(null);
  const addedItem = useRef<string | null>(null);

  useEffect(() => {
    if (addedItem.current === null) return;
    const card = Array.from(
      editor.current?.querySelectorAll<HTMLElement>('[data-plan-item]') ?? [],
    ).find((element) => element.dataset['planItem'] === addedItem.current);
    if (!card) return;
    addedItem.current = null;
    card.focus({ preventScroll: true });
    card.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'nearest',
    });
  }, [items]);
  const setMode = (next: PlanSetupMode) => {
    onModeChange?.(next);
  };

  function addPreset(preset: DrinkPreset) {
    const index = matchingPresetIndex(items, preset);
    if (index >= 0) {
      const existing = items[index];
      if (existing) {
        update(index, { plannedQuantity: Math.min(50, Number(existing.plannedQuantity) + 1) });
      }
      return;
    }
    const next = newPlanItem(preset.id);
    const isPlaceholder = hasBlankPlaceholder(items);
    next.isQuickLog = items.length === 0 || isPlaceholder;
    onModeChange?.('drinks');
    onChange(isPlaceholder ? [next] : [...items, next]);
  }

  function addCustom() {
    const next = newPlanItem();
    addedItem.current = next.clientId ?? null;
    next.category = 'other';
    onModeChange?.('drinks');
    const isPlaceholder = hasBlankPlaceholder(items);
    next.isQuickLog = items.length === 0 || isPlaceholder;
    onChange(isPlaceholder ? [next] : [...items, next]);
  }

  function update(index: number, patch: Partial<PlanDraftItem>) {
    onModeChange?.('drinks');
    onChange(items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function chooseQuick(index: number) {
    onChange(items.map((item, itemIndex) => ({ ...item, isQuickLog: itemIndex === index })));
  }

  function remove(index: number) {
    const wasQuick = items[index]?.isQuickLog ?? false;
    const next = items.filter((_, itemIndex) => itemIndex !== index);
    if (wasQuick && next[0] !== undefined) next[0] = { ...next[0], isQuickLog: true };
    onChange(next);
  }

  return (
    <div className={`stack ${styles['editor']}`} ref={editor}>
      <fieldset className="choice-grid">
        <legend className="visually-hidden">Choose a plan</legend>
        <button
          type="button"
          className={mode === 'drinks' ? 'choice active' : 'choice'}
          aria-pressed={mode === 'drinks'}
          onClick={() => setMode('drinks')}
        >
          Plan drinks
        </button>
        <button
          type="button"
          className={mode === 'water_only' ? 'choice active' : 'choice'}
          aria-pressed={mode === 'water_only'}
          onClick={() => setMode('water_only')}
        >
          Chaser only
        </button>
      </fieldset>
      {mode === 'drinks' ? (
        <>
          <div className="row-between">
            <strong>{items.length ? 'Add to plan' : 'Choose drinks'}</strong>
            {items.length > 0 && (
              <span className="small muted" role="status">
                {items.reduce((sum, item) => sum + Number(item.plannedQuantity), 0)} planned
              </span>
            )}
          </div>
          <div className={styles['presets']} role="group" aria-label="Drink presets">
            {DRINK_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="secondary"
                disabled={items.length >= 20 && matchingPresetIndex(items, preset) === -1}
                onClick={() => addPreset(preset)}
              >
                <span>
                  {preset.label}
                  {preset.estimate && <small> (estimate)</small>}
                </span>
                <Plus aria-hidden="true" size={18} />
              </Button>
            ))}
            <Button
              type="button"
              variant="secondary"
              disabled={items.length >= 20}
              onClick={addCustom}
            >
              <span>Custom drink</span> <Plus aria-hidden="true" size={18} />
            </Button>
          </div>
          {items.length > 1 && <p className="muted small">The circle logs your main drink.</p>}
          {items.map((item, index) => {
            const domId = item.id ?? item.clientId ?? `item-${String(index)}`;
            const label = item.label || 'Custom drink';
            const quantity = Number(item.plannedQuantity);
            return (
              <div
                role="group"
                className="plan-item"
                key={domId}
                data-plan-item={domId}
                tabIndex={-1}
                aria-label={`${item.label || 'Custom drink'} details`}
              >
                <div className={styles['itemHeader']}>
                  <div>
                    <h3>{label}</h3>
                    {item.volumeMl && item.abvPercent ? (
                      <span className="muted small">
                        {item.volumeMl} ml · {item.abvPercent}%
                        {item.sharedBottleId ? ' · shared bottle' : ''}
                      </span>
                    ) : null}
                  </div>
                  <div className={styles['quantity']}>
                    <button
                      type="button"
                      aria-label={`Plan fewer ${label}`}
                      disabled={quantity <= 1}
                      onClick={() => update(index, { plannedQuantity: quantity - 1 })}
                    >
                      <Minus size={18} aria-hidden="true" />
                    </button>
                    <div className={styles['number']}>
                      <label className="visually-hidden" htmlFor={`quantity-${domId}`}>
                        {item.sharedBottleId ? 'Planned drinks' : 'Quantity'}
                      </label>
                      <input
                        className="input"
                        id={`quantity-${domId}`}
                        type="number"
                        min="1"
                        max="50"
                        required
                        inputMode="numeric"
                        value={item.plannedQuantity}
                        onChange={(event) => update(index, { plannedQuantity: event.target.value })}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Plan more ${label}`}
                      disabled={quantity >= 50}
                      onClick={() => update(index, { plannedQuantity: quantity + 1 })}
                    >
                      <Plus size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className={styles['itemActions']}>
                  <label className="radio-label">
                    <input
                      type="radio"
                      name={`quick-${radioGroup}`}
                      checked={item.isQuickLog}
                      onChange={() => chooseQuick(index)}
                    />
                    Main drink
                  </label>
                  <button
                    className="icon-text-button"
                    type="button"
                    onClick={() => remove(index)}
                    aria-label={`Remove ${item.label || 'drink'}`}
                  >
                    <Trash2 aria-hidden="true" size={18} /> Remove
                  </button>
                </div>
                <details
                  className={styles['details']}
                  ref={(element) => {
                    if (element && !item.label && !item.volumeMl) element.open = true;
                  }}
                >
                  <summary>
                    {item.sharedBottleId ? 'Edit serving size' : 'Edit drink'}
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <div className="field-grid">
                    {item.sharedBottleId && (
                      <p className="small bottle-joined" style={{ gridColumn: '1 / -1' }}>
                        From a shared bottle
                      </p>
                    )}
                    <div className="field" style={{ gridColumn: '1 / -1' }}>
                      <label htmlFor={`label-${domId}`}>Drink name</label>
                      <input
                        className="input"
                        id={`label-${domId}`}
                        readOnly={Boolean(item.sharedBottleId)}
                        value={item.label}
                        maxLength={60}
                        required
                        onChange={(event) => update(index, { label: event.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`category-${domId}`}>Category</label>
                      <select
                        className="select"
                        id={`category-${domId}`}
                        disabled={Boolean(item.sharedBottleId)}
                        value={item.category}
                        onChange={(event) => {
                          const parsed = drinkCategorySchema.safeParse(event.target.value);
                          update(index, { category: parsed.success ? parsed.data : '' });
                        }}
                      >
                        <option value="">Choose a drink</option>
                        <option value="beer">Beer</option>
                        <option value="wine">Wine</option>
                        <option value="spirit">Spirit</option>
                        <option value="cocktail">Cocktail</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`volume-${domId}`}>
                        {item.sharedBottleId && item.category === 'spirit'
                          ? 'Shot size (ml)'
                          : 'Drink size (ml)'}
                      </label>
                      <input
                        className="input"
                        id={`volume-${domId}`}
                        type="number"
                        min="1"
                        max="2000"
                        required
                        inputMode="decimal"
                        value={item.volumeMl}
                        onChange={(event) => update(index, { volumeMl: event.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`abv-${domId}`}>Alcohol strength (%)</label>
                      <input
                        className="input"
                        id={`abv-${domId}`}
                        readOnly={Boolean(item.sharedBottleId)}
                        type="number"
                        min="0.1"
                        max="95"
                        step="0.1"
                        required
                        inputMode="decimal"
                        value={item.abvPercent}
                        onChange={(event) => update(index, { abvPercent: event.target.value })}
                      />
                    </div>
                  </div>
                </details>
              </div>
            );
          })}
          <p className="muted small">A plan is not a safe drinking limit.</p>
        </>
      ) : null}
    </div>
  );
}

function hasBlankPlaceholder(items: readonly PlanDraftItem[]): boolean {
  const item = items.length === 1 ? items[0] : undefined;
  return (
    item !== undefined &&
    item.label.trim() === '' &&
    item.category === '' &&
    item.volumeMl === '' &&
    item.abvPercent === ''
  );
}
