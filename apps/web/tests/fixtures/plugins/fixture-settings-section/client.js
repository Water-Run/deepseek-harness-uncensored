/** Settings page contributed by a live fixture plugin. */
window.__ModuleLoader__.load({
  id: '@fixture/settings-section',
  factory(require) {
    const React = require('react')
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('fixtureSection', {
          en: { title: 'Fixture preferences', field: 'Greeting', done: 'Apply preferences' },
          zh: { title: '示例偏好', field: '问候语', done: '应用偏好' },
        }))
        const t = ctx.locale.bind('fixtureSection')
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'fixture-settings-section', label: () => t('title'), locale: 'fixtureSection',
        }, ({ t, close }) => React.createElement('form', {
          'aria-label': t('title'),
          onSubmit: (event) => {
            event.preventDefault()
            document.documentElement.dataset.fixtureGreeting = new FormData(event.currentTarget).get('greeting')
            close()
          },
        },
        React.createElement('label', null, t('field'), React.createElement('input', { name: 'greeting', defaultValue: 'hello' })),
        React.createElement('button', { type: 'submit' }, t('done')))))
      },
    }
  },
})
