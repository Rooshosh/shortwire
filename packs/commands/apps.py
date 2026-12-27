"""Apps, links, the clipboard and notifications."""
from pack import CONTAINS, LIMIT, Pack, arg
from shortcut import CLIPBOARD, text


def make(only):
    p = Pack('apps', 'Apps', 'Open apps and links, clipboard, notify', only)

    @p.command('app', 'read', 'The app on the screen now.')
    def _():
        p.give(p.do('getcurrentapp', 'Current App'))

    @p.command('apps.find', 'read', 'Apps on the phone by name.', arg('text', 'string', 'part of the name'), LIMIT)
    def _():
        p.give_list(p.find('filter.apps', ('Name', CONTAINS, p.arg('text')), limit=p.number_or('limit', 10), sort='Name', order='A to Z'),
                    lambda a: {'name': a.prop('Name'), 'bundle_id': a.prop('Bundle Identifier')})

    @p.command('app.open', 'change', 'Open an app.', arg('name', 'string', 'the name under its icon, or its bundle id'), unlocked=True)
    def _():
        p.do('openapp', WFSelectedApp=p.text(p.arg('name')))

    @p.command('url.open', 'change', 'Open a web address or an app link.', arg('url', 'string', 'https://… or a link an app understands'), unlocked=True)
    def _():
        p.do('openurl', WFInput=text(p.arg('url')))

    @p.command('home-screen', 'change', 'Go to the Home Screen.', unlocked=True)
    def _():
        p.do('returntohomescreen')

    @p.command('clipboard', 'read', 'The text on the clipboard.')
    def _():
        p.give(CLIPBOARD)

    @p.command('clipboard.set', 'change', 'Put text on the clipboard.', arg('text', 'string', 'the text'))
    def _():
        p.do('setclipboard', WFInput=p.text(p.arg('text')))

    @p.command('notify', 'change', 'Show a notification on the phone.', arg('title', 'string', 'first line'), arg('body', 'string', 'text below', required=False))
    def _():
        p.do('notification', WFNotificationActionTitle=text(p.arg('title')), WFNotificationActionBody=text(p.arg('body')))
    return p
