// Browser half of the Omphalos experiment switcher.
window.__ModuleLoader__.load({
  id: 'dsh-omphalos-experiment',
  factory(require) {
    const React = require('react')
    const { useEffect, useState } = React
    const h = React.createElement
    const NAMESPACE = 'omphalosExperiment'
    const API = '/omphalos-experiment/api'
    const TAB_KIND = 'omphalos'
    const SWITCH_ID = 'dsh-omphalos-experiment'
    const HERO_ID = 'dsh-omphalos-experiment-hero'

    const DICT = {
      en: {
        'mode.label': 'Omphalos implementation',
        'mode.short': 'Omphalos',
        'mode.baseline': 'Baseline',
        'mode.main': 'Main',
        'mode.baseline.tooltip': 'Use the baseline Omphalos implementation',
        'mode.main.tooltip': 'Use the main Omphalos implementation',
        'mode.both': 'Both Omphalos implementations are active',
        'mode.none': 'No Omphalos implementation is active',
        'mode.unavailable': 'Omphalos entries are not configured',
      },
      zh: {
        'mode.label': 'Omphalos 实现',
        'mode.short': 'Omphalos',
        'mode.baseline': 'Baseline',
        'mode.main': 'Main',
        'mode.baseline.tooltip': '使用基线版 Omphalos 实现',
        'mode.main.tooltip': '使用 Main 版 Omphalos 实现',
        'mode.both': '两个 Omphalos 实现同时处于启用状态',
        'mode.none': '没有启用的 Omphalos 实现',
        'mode.unavailable': '未配置 Omphalos 实现条目',
      },
    }

    const CSS = `
.omphalos-experiment-switch {
  align-items: center;
  display: inline-flex;
  gap: 4px;
  height: 28px;
}
.omphalos-experiment-buttons {
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  display: inline-flex;
  height: 26px;
  overflow: hidden;
}
.omphalos-experiment-label {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}
.omphalos-experiment-button {
  background: transparent;
  border: 0;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  height: 100%;
  padding: 0 7px;
  white-space: nowrap;
}
.omphalos-experiment-button + .omphalos-experiment-button { border-left: 1px solid var(--dsw-alias-border-l3); }
.omphalos-experiment-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.omphalos-experiment-button[aria-pressed="true"] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.omphalos-experiment-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.omphalos-experiment-button:disabled { cursor: default; opacity: 0.5; }
.omphalos-experiment-warning {
  color: var(--dsw-alias-label-error, #dc2626);
  font-size: 11px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    async function openMapTab(ctx) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        try {
          ctx.sidebarRight.openTab(TAB_KIND)
          return true
        } catch {
          // The newly enabled map client registers its tab type asynchronously.
        }
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      return false
    }

    function ModeSwitch({ t, openMap, showLabel }) {
      const [state, setState] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')

      async function refresh() {
        try {
          const response = await fetch(`${API}/state`, { cache: 'no-store' })
          const body = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`)
          setState(body)
          setError('')
        } catch (caught) {
          setError(messageOf(caught))
        }
      }

      useEffect(() => {
        void refresh()
        const onFocus = () => { void refresh() }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [])

      async function choose(mode) {
        if (busy) return
        setBusy(true)
        setError('')
        try {
          const response = await fetch(`${API}/switch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`)
          setState(body)
          void openMap()
        } catch (caught) {
          setError(messageOf(caught))
        } finally {
          setBusy(false)
        }
      }

      const modeWarning = state?.mode === 'both'
        ? t('mode.both')
        : state?.mode === 'none'
          ? t('mode.none')
          : ''
      const unavailable = state !== null
        && (state?.main?.available !== true || state?.baseline?.available !== true)
      const warning = error || (unavailable ? t('mode.unavailable') : modeWarning)
      const baselineEnabled = state?.baseline?.enabled === true
      const mainEnabled = state?.main?.enabled === true
      const baselineAvailable = state?.baseline?.available === true
      const mainAvailable = state?.main?.available === true

      return h('div', {
        className: 'omphalos-experiment-switch',
        role: 'group',
        'aria-label': t('mode.label'),
      },
        showLabel ? h('span', { className: 'omphalos-experiment-label' }, t('mode.short')) : null,
        h('div', { className: 'omphalos-experiment-buttons' },
          h('button', {
            type: 'button',
            className: 'omphalos-experiment-button',
            'aria-pressed': baselineEnabled,
            disabled: busy || !baselineAvailable,
            title: t('mode.baseline.tooltip'),
            onClick: () => { void choose('baseline') },
          }, t('mode.baseline')),
          h('button', {
            type: 'button',
            className: 'omphalos-experiment-button',
            'aria-pressed': mainEnabled,
            disabled: busy || !mainAvailable,
            title: t('mode.main.tooltip'),
            onClick: () => { void choose('main') },
          }, t('mode.main')),
        ),
        warning
          ? h('span', {
            className: 'omphalos-experiment-warning',
            role: 'status',
            title: warning,
          }, warning)
          : null,
      )
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NAMESPACE)

      ctx.effect(() => ctx.locale.register(NAMESPACE, DICT), 'omphalos-experiment: locale')

      ctx.effect(() => {
        const id = 'dsh-omphalos-experiment-style'
        const previous = document.getElementById(id)
        if (previous) previous.remove()
        const style = document.createElement('style')
        style.id = id
        style.dataset.plugin = 'dsh-omphalos-experiment'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'omphalos-experiment: styles')

      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions',
        id: SWITCH_ID,
        order: 16,
        locale: NAMESPACE,
        inject: () => ({ openMap: () => openMapTab(ctx) }),
      }, ModeSwitch)), 'omphalos-experiment: header action')

      ctx.effect(() => ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
        name: 'conversation.hero.options',
        id: HERO_ID,
        order: 50,
        locale: NAMESPACE,
        inject: () => ({ openMap: () => openMapTab(ctx), showLabel: true }),
      }, ModeSwitch)), 'omphalos-experiment: hero options')
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight'],
      apply,
    }
  },
})
